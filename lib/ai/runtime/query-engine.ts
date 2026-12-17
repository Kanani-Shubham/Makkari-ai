/**
 * MAKKARI AI — QueryEngine (Multi-Turn State Machine Orchestrator)
 *
 * ARCHITECTURE CONTRACT:
 * The QueryEngine is the ONLY place that orchestrates multi-turn tool loops.
 * route.ts calls QueryEngine; the engine drives the full turn lifecycle.
 *
 * State Machine:
 *   initializing → generating → executing_tools → generating → ... → completed
 *                                                             ↘ budget_exceeded
 *                            ↘ cancelled (AbortSignal)
 *                            ↘ failed (unrecoverable provider error)
 *
 * Acceptance Tests (8):
 * T1 — Single-turn no-tool response completes in 1 iteration
 * T2 — Tool call executes and result is appended before next provider call
 * T3 — Second iteration receives tool results and produces final answer
 * T4 — AbortSignal cancels the loop mid-turn
 * T5 — budget.maxIterations enforced — loop stops, DONE emitted, no crash
 * T6 — budget.maxToolCalls enforced — tool call blocked after limit
 * T7 — Duplicate tool+args triggers loop detection, returns error result
 * T8 — Provider error mid-loop is caught, FAILED status set, loop exits
 */

import { CanonicalEventBus } from '@/lib/ai/events/canonical-events';
import { getAIProvider } from '@/lib/ai/adapter';
import { ChatMessage, ChatRequest, ProviderId, ProviderAdapter, ChatAttachment } from '@/lib/ai/types';
import { StatefulToolProtocolParser } from '@/lib/ai/stream/tool-protocol-parser';
import { toolRouter } from '@/lib/ai/tools/tool-router';
import { ToolExecutionContext } from '@/lib/ai/tools/types';
import { ImageStorageService } from '@/lib/ai/storage/image-storage-service';
import { resolveExecutionMode } from './execution-mode';
import { generateCallId } from './runtime-messages';
import { TurnState, isTurnCancelled, isTurnTerminal } from './turn-state';
import { checkBudgetExhausted } from './turn-limits';
import { ResponseSanitizer } from '@/lib/ai/stream/response-sanitizer';
import { ComplexityClassifier } from './complexity-classifier';

// ---------------------------------------------------------------
// QueryEngineOptions
// ---------------------------------------------------------------

export interface QueryEngineOptions {
  /** Turn state — single source of truth, mutated in place. */
  state: TurnState;
  /** Provider identifier. */
  providerId: ProviderId;
  /** Model identifier. */
  modelId: string;
  /** Provider API key. */
  apiKey?: string;
  /** Temperature for generation. */
  temperature?: number;
  /** Reasoning effort (for models that support it). */
  reasoningEffort?: string;
  /** Fully resolved system prompt (capabilities, memory, etc. already injected). */
  systemPrompt?: string;
  /** Initial message history (user + prior turns). Adapters accept ChatMessage[] in Phase 3. */
  messages: ChatMessage[];
  /** Canonical event bus — receives all TOOL_CALL, TOOL_RESULT, TEXT_DELTA, DONE etc. */
  eventBus: CanonicalEventBus;
  /** Tool execution context — passed through to ToolRouter. */
  toolContext?: ToolExecutionContext;
}


// ---------------------------------------------------------------
// QueryEngine
// ---------------------------------------------------------------

/**
 * Drives a single user turn to completion.
 * Runs a state-machine while-loop: generate → execute tools → generate → ...
 * Terminates on: final answer, budget exhausted, cancellation, or provider error.
 */
export class QueryEngine {
  constructor(private customAdapters?: Map<string, ProviderAdapter>) {}

  /**
   * Executes a full turn. Returns when the turn reaches a terminal state.
   * Emits canonical events to the provided eventBus.
   */
  public async executeTurn(options: QueryEngineOptions): Promise<void> {
    const {
      state,
      providerId,
      modelId,
      apiKey,
      temperature = 0.7,
      reasoningEffort,
      systemPrompt,
      messages,
      eventBus,
      toolContext,
    } = options;

    const turnStartTime = Date.now();
    let firstTokenTime: number | null = null;

    state.status = 'generating';

    const executionMode = resolveExecutionMode({
      providerId,
      modelId,
    });

    const lastUserPrompt = messages.filter((m) => m.role === 'user').pop()?.content;

    console.log(
      `[TURN] turnId=${state.turnId} attemptId=attempt-${state.iteration || 1} provider=${providerId} model=${modelId} executionMode=${executionMode}`
    );

    if (executionMode === 'image') {
      eventBus.emit({
        type: 'IMAGE_GEN_START',
        prompt: lastUserPrompt,
        modelId,
        turnId: state.turnId,
        attemptId: `attempt-${state.iteration || 1}`,
      });
    }

    // Conversation message list across iterations
    let conversationMessages = [...messages];
    let activeProviderId = providerId;
    let activeModelId = modelId;
    let activeSystemPrompt = systemPrompt;
    let retried413 = false;
    let retried404 = false;
    let retried503 = false;

    // Classify user task complexity to separate low-complexity greetings from deep tasks
    const lastUserMsg = conversationMessages.filter((m) => m.role === 'user').pop();
    const userPrompt = lastUserMsg?.content || '';
    const hasAttachments = Boolean(
      (lastUserMsg?.attachments && lastUserMsg.attachments.length > 0) ||
      conversationMessages.some((m) => m.attachments && m.attachments.length > 0)
    );
    const complexityResult = ComplexityClassifier.classify(userPrompt, hasAttachments, activeModelId);

    let hasReasoningOccurred = false;
    let providerSafeSummary: string | null = null;
    let reasoningStartTime: number | null = null;
    let reasoningEndTime: number | null = null;

    // ---------------------------------------------------------------
    // Main State-Machine Loop
    // ---------------------------------------------------------------
    while (!isTurnTerminal(state) && !isTurnCancelled(state)) {
      // --- Budget Check (before every iteration) ---
      const budgetError = checkBudgetExhausted(state.budget);
      if (budgetError) {
        state.status = 'budget_exceeded';
        eventBus.emit({
          type: 'THINKING_STATUS',
          status: `Turn stopped: ${budgetError}`,
        });
        break;
      }

      // --- Increment Iteration ---
      state.iteration++;
      state.budget.iterationsRemaining--;

      // --- Emit iteration status for turns ---
      if (state.iteration === 1) {
        if (!complexityResult.isSimple) {
          eventBus.emit({ type: 'THINKING_START' });
        }
      } else {
        eventBus.emit({
          type: 'THINKING_STATUS',
          status: `Iteration ${state.iteration} — processing tool results...`,
        });
      }

      const currentAdapter = this.customAdapters?.get(activeProviderId) || getAIProvider(activeProviderId);
      let shouldRetryTurn = false;

      // --- Build provider request ---
      const chatReq: ChatRequest = {
        chatId: state.conversationId,
        modelId: activeModelId,
        messages: conversationMessages,
        systemPrompt: activeSystemPrompt,
        apiKey,
        temperature,
        reasoningEffort,
        abortSignal: state.abortController.signal,
      };

      // --- Stream provider response ---
      let fullText = '';
      const toolCallsThisIteration: Array<{ name: string; parameters: Record<string, unknown> }> = [];
      const textParser = new StatefulToolProtocolParser();
      const reasoningParser = new StatefulToolProtocolParser();

      console.log(`[MODEL_ROUTE] requestedProvider=${providerId} requestedModel=${modelId} resolvedProvider=${activeProviderId} resolvedModel=${activeModelId}`);
      console.log(`[MODEL_ROUTER] requestedProvider=${providerId} requestedModel=${modelId} activeProvider=${activeProviderId} activeModel=${activeModelId} fallbackUsed=${activeModelId !== modelId || activeProviderId !== providerId}`);
      if (activeProviderId === 'nvidia') {
        console.log(`[NVIDIA_ROUTE] requestedModel=${modelId} activeModel=${activeModelId} fallbackUsed=${activeModelId !== modelId}`);
      }
      if (activeModelId !== modelId || activeProviderId !== providerId) {
        console.log(`[FALLBACK] requestedProvider=${providerId} requestedModel=${modelId} fallbackProvider=${activeProviderId} fallbackModel=${activeModelId} fallbackUsed=true`);
      }
      console.log(`[MODEL] request started provider=${activeProviderId} model=${activeModelId} iteration=${state.iteration}`);

      try {
        state.status = 'generating';
        const streamIterator = currentAdapter.streamChat(chatReq);

        let providerFirstChunkTime: number | null = null;
        let firstContentDeltaTime: number | null = null;

        for await (const chunk of streamIterator) {
          // Cancellation check inside stream
          if (isTurnCancelled(state)) {
            eventBus.emit({ type: 'CANCELLED', reason: 'Client cancelled request' });
            return;
          }

          if (providerFirstChunkTime === null) {
            providerFirstChunkTime = Date.now();
            console.log(`[STREAM_TIMING] turn=${state.turnId} provider=${activeProviderId} model=${activeModelId} provider_first_chunk=${providerFirstChunkTime - turnStartTime}ms`);
          }

          if (chunk.type === 'error') {
            const errStatus = chunk.error.status;
            const errMsg = chunk.error.message || chunk.error.userMessage || '';
            const is413 = errStatus === 413 || errMsg.includes('Request too large') || errMsg.includes('413');
            const is404 =
              errStatus === 404 ||
              errMsg.includes('404') ||
              errMsg.includes('not found') ||
              errMsg.includes('no longer available') ||
              errMsg.includes('Function not found for account');

            // 1. Detect 413 Request Too Large explicitly
            if (is413 && !retried413) {
              retried413 = true;
              console.warn(`[CONTEXT] request too large (413) provider=${activeProviderId} model=${activeModelId}`);
              console.log(`[CONTEXT] rebuilding with query retrieval mode`);

              // Rebuild system prompt to strip inlined row data and switch strictly to retrieval mode
              activeSystemPrompt = (activeSystemPrompt || '').replace(
                /\n(COMPLETE DATASET|\s*\|[^\n]+\|\n\s*\|[\s-:|]+\|\n(?:\|[^\n]+\|\n*)+)/g,
                '\nDATA ACCESS MODE: Retrieval (Query-based via file tools)\nUse file_read_rows, file_filter, or file_search to inspect rows.\n'
              );

              eventBus.emit({
                type: 'THINKING_STATUS',
                status: 'Payload exceeded model request limit. Adapting context to query-based retrieval mode...',
              });

              state.iteration--;
              state.budget.iterationsRemaining++;
              shouldRetryTurn = true;
              break;
            }

            // 2. Detect 404 Model Not Found explicitly (e.g. stale model or endpoint not enabled for account)
            if (is404 && !retried404) {
              retried404 = true;
              const requestedModel = activeModelId;
              let fallbackModel = activeModelId;

              if (activeProviderId === 'gemini') {
                fallbackModel = 'gemini-2.0-flash';
              } else if (activeProviderId === 'groq') {
                fallbackModel = 'openai/gpt-oss-120b';
              } else if (activeProviderId === 'nvidia') {
                fallbackModel = 'openai/gpt-oss-20b';
              } else if (activeProviderId === 'openrouter') {
                fallbackModel = 'meta-llama/llama-3.3-70b-instruct:free';
              }

              const fallbackUsed = fallbackModel !== requestedModel;
              activeModelId = fallbackModel;

              console.warn(
                `[FALLBACK] requestedModel=${requestedModel} resolvedModel=${fallbackModel} fallbackUsed=${fallbackUsed} provider=${activeProviderId}`
              );

              eventBus.emit({
                type: 'THINKING_STATUS',
                status: fallbackUsed
                  ? `Selected model "${requestedModel}" was unavailable. Falling back to "${fallbackModel}"...`
                  : `Model "${requestedModel}" returned not found. Retrying...`,
              });

              state.iteration--;
              state.budget.iterationsRemaining++;
              shouldRetryTurn = true;
              break;
            }

            const is503 =
              errStatus === 503 ||
              chunk.error.code === 'SERVICE_UNAVAILABLE' ||
              errMsg.includes('high demand') ||
              errMsg.includes('UNAVAILABLE');

            // 3. Detect 503 Temporary High Demand / Service Unavailable explicitly
            if (is503 && !retried503) {
              retried503 = true;
              const requestedModel = activeModelId;
              if (activeProviderId === 'gemini') {
                activeModelId = activeModelId === 'gemini-2.0-flash' ? 'gemini-3.1-flash-lite-preview' : 'gemini-2.0-flash';
              } else if (activeProviderId === 'groq') {
                activeModelId = activeModelId === 'openai/gpt-oss-120b' ? 'openai/gpt-oss-20b' : 'openai/gpt-oss-120b';
              } else if (activeProviderId === 'nvidia') {
                activeModelId = activeModelId === 'openai/gpt-oss-20b' ? 'meta/llama-3.3-70b-instruct' : 'openai/gpt-oss-20b';
              }

              const fallbackUsed = activeModelId !== requestedModel;
              console.warn(`[FALLBACK] Model ${requestedModel} returned 503 (high demand). resolvedModel=${activeModelId} fallbackUsed=${fallbackUsed}`);

              eventBus.emit({
                type: 'THINKING_STATUS',
                status: `Selected model is experiencing temporary high demand. Seamlessly switching to ${activeModelId}...`,
              });

              state.iteration--;
              state.budget.iterationsRemaining++;
              shouldRetryTurn = true;
              break;
            }

            state.status = 'failed';
            if (executionMode === 'image') {
              eventBus.emit({
                type: 'IMAGE_GEN_ERROR',
                error: chunk.error.userMessage || chunk.error.message,
                code: chunk.error.code,
                retryable: false,
                turnId: state.turnId,
              });
            }
            eventBus.emit({
              type: 'ERROR',
              message: chunk.error.userMessage || chunk.error.message,
              code: chunk.error.code,
              retryable: executionMode === 'image' ? false : chunk.error.retryable,
            });
            return;
          }

          if (chunk.type === 'reasoning' && chunk.event) {
            hasReasoningOccurred = true;
            if (reasoningStartTime === null) {
              reasoningStartTime = Date.now();
            }
            if (chunk.event.safeToDisplay && chunk.event.summary?.trim()) {
              providerSafeSummary = chunk.event.summary.trim();
            }
            // CRITICAL: Do NOT emit raw internal reasoning tokens over THINKING_DELTA.
            // Parse only for embedded tool calls:
            const reasoningChunk = chunk.event.content || '';
            if (reasoningChunk) {
              const resParse = reasoningParser.processChunk(reasoningChunk);
              for (const tc of resParse.completedToolCalls) {
                console.log(`[MODEL] intercepted tool call in reasoning: ${tc.name}`);
                toolCallsThisIteration.push({ name: tc.name, parameters: tc.parameters });
              }
            }
          }

          if (chunk.type === 'image' && Array.isArray(chunk.images) && chunk.images.length > 0) {
            eventBus.emit({
              type: 'IMAGE_GEN_PROGRESS',
              status: 'uploading',
              message: 'Finishing image...',
            });

            try {
              const storedAttachments = await ImageStorageService.storeGeneratedImages({
                userId: toolContext?.userId || state.userId || 'anonymous',
                chatId: state.conversationId,
                turnId: state.turnId,
                attemptId: `attempt-${state.iteration}`,
                images: chunk.images,
                supabaseClient: toolContext?.supabaseClient,
              });

              if (storedAttachments.length > 0) {
                const assistantMsgId = generateCallId();

                // Persist assistant message in DB BEFORE emitting IMAGE_GEN_SUCCESS
                if (toolContext?.supabaseClient && toolContext?.userId && state.conversationId !== 'ephemeral') {
                  try {
                    await toolContext.supabaseClient
                      .from('messages')
                      .upsert(
                        {
                          id: assistantMsgId,
                          chat_id: state.conversationId,
                          user_id: toolContext.userId,
                          role: 'assistant',
                          content: fullText.trim() || 'Generated image',
                          model_id: modelId,
                          provider_id: providerId,
                          attachments: storedAttachments,
                          metadata: {
                            imageGeneration: {
                              status: 'success',
                              count: storedAttachments.length,
                            },
                          },
                          created_at: new Date().toISOString(),
                        },
                        { onConflict: 'id' }
                      );
                  } catch (dbErr) {
                    console.error('[QUERY_ENGINE] Failed to persist assistant image message to DB:', dbErr);
                  }
                }

                eventBus.emit({
                  type: 'IMAGE_GEN_SUCCESS',
                  turnId: state.turnId,
                  messageId: assistantMsgId,
                  images: storedAttachments,
                });

                if (!fullText.trim()) {
                  fullText = 'Generated image';
                }
              }
            } catch (imgStorageErr) {
              console.error('[QUERY_ENGINE] Error processing generated image:', imgStorageErr);
              eventBus.emit({
                type: 'IMAGE_GEN_ERROR',
                error: 'Failed to upload or persist generated image',
                turnId: state.turnId,
              });
            }
          }

          if (chunk.type === 'text' && chunk.content) {
            const parseRes = textParser.processChunk(chunk.content);

            if (parseRes.reasoningDelta) {
              hasReasoningOccurred = true;
              if (reasoningStartTime === null) {
                reasoningStartTime = Date.now();
              }
              // Intercept tool calls in reasoning without leaking raw CoT to frontend:
              const resParse = reasoningParser.processChunk(parseRes.reasoningDelta);
              for (const tc of resParse.completedToolCalls) {
                console.log(`[MODEL] intercepted tool call in reasoning: ${tc.name}`);
                toolCallsThisIteration.push({ name: tc.name, parameters: tc.parameters });
              }
            }

            if (parseRes.reasoningDelta || parseRes.textDelta) {
              if (firstTokenTime === null) {
                firstTokenTime = Date.now();
                console.log(`[PERF][FIRST_TOKEN] ${firstTokenTime - turnStartTime}ms (turnId=${state.turnId} provider=${activeProviderId} model=${activeModelId})`);
              }
            }

            if (parseRes.textDelta) {
              if (firstContentDeltaTime === null) {
                firstContentDeltaTime = Date.now();
                console.log(`[STREAM_TIMING] turn=${state.turnId} provider=${activeProviderId} model=${activeModelId} first_content_delta=${firstContentDeltaTime - turnStartTime}ms`);
              }
              if (reasoningStartTime !== null && reasoningEndTime === null) {
                reasoningEndTime = Date.now();
              }
              fullText += parseRes.textDelta;
              eventBus.emit({ type: 'TEXT_DELTA', delta: parseRes.textDelta });
            }

            for (const tc of parseRes.completedToolCalls) {
              console.log(`[MODEL] tool_call=${tc.name}`);
              toolCallsThisIteration.push({ name: tc.name, parameters: tc.parameters });
            }
          }
        }

        // Flush parsers after stream ends
        const flushedText = textParser.flush();
        if (flushedText.reasoningDelta) {
          hasReasoningOccurred = true;
        }
        if (flushedText.textDelta) {
          if (reasoningStartTime !== null && reasoningEndTime === null) {
            reasoningEndTime = Date.now();
          }
          fullText += flushedText.textDelta;
          eventBus.emit({ type: 'TEXT_DELTA', delta: flushedText.textDelta });
        }
        for (const tc of flushedText.completedToolCalls) {
          console.log(`[MODEL] tool_call=${tc.name}`);
          toolCallsThisIteration.push({ name: tc.name, parameters: tc.parameters });
        }

        const flushedReasoning = reasoningParser.flush();
        for (const tc of flushedReasoning.completedToolCalls) {
          console.log(`[MODEL] intercepted tool call in reasoning: ${tc.name}`);
          toolCallsThisIteration.push({ name: tc.name, parameters: tc.parameters });
        }
      } catch (streamErr: any) {
        state.status = 'failed';
        eventBus.emit({
          type: 'ERROR',
          message: streamErr.message || 'Provider stream error',
        });
        return;
      }

      if (shouldRetryTurn) {
        continue;
      }

      // Deduplicate tool calls in this iteration
      const uniqueToolCalls: Array<{ name: string; parameters: Record<string, unknown> }> = [];
      const seenSignatures = new Set<string>();
      for (const tc of toolCallsThisIteration) {
        const sig = `${tc.name}:${JSON.stringify(tc.parameters)}`;
        if (!seenSignatures.has(sig)) {
          seenSignatures.add(sig);
          uniqueToolCalls.push(tc);
        }
      }

      // --- If no tool calls: this is the final answer ---
      if (uniqueToolCalls.length === 0) {
        // Append assistant message to conversation (for future turns)
        const cleanFinalAnswer = ResponseSanitizer.sanitizeVisibleContent(fullText);
        conversationMessages.push({ role: 'assistant', content: cleanFinalAnswer });
        state.status = 'completed';

        // Calculate actual thinking duration
        const finalEndTime = reasoningEndTime || Date.now();
        const durationMs = reasoningStartTime
          ? Math.max(500, finalEndTime - reasoningStartTime)
          : Math.max(500, Date.now() - (state.startedAt || Date.now()));

        if (complexityResult.isSimple) {
          // Simple request ("hi", "2+2") — clean UI, no unnecessary reasoning panel
          eventBus.emit({
            type: 'REASONING_SUMMARY',
            durationMs,
            safeToDisplay: false,
            source: 'none',
          });
        } else if (providerSafeSummary) {
          // Explicit safe summary provided by model adapter
          eventBus.emit({
            type: 'REASONING_SUMMARY',
            summary: providerSafeSummary,
            durationMs,
            safeToDisplay: true,
            source: 'provider_summary',
          });
        } else if (hasReasoningOccurred || complexityResult.complexity === 'high' || complexityResult.safeSummary) {
          // Complex task or reasoning occurred — use task-aligned safe summary (1-2 sentences)
          const safeSummary =
            complexityResult.safeSummary ||
            'I reviewed the relevant information, evaluated key considerations, and formulated the response.';
          eventBus.emit({
            type: 'REASONING_SUMMARY',
            summary: safeSummary,
            durationMs,
            safeToDisplay: true,
            source: 'task_summary',
          });
        } else {
          // Medium complexity without explicit reasoning: duration only (e.g. "Analyzed in 2s")
          eventBus.emit({
            type: 'REASONING_SUMMARY',
            durationMs,
            safeToDisplay: false,
            source: 'none',
          });
        }

        console.log(`[MODEL] final response completed`);
        break;
      }

      // --- Execute all tool calls for this iteration — PARALLEL ---
      state.status = 'executing_tools';
      console.log(`[TOOL] execution started for ${uniqueToolCalls.length} tool(s): ${uniqueToolCalls.map((t) => t.name).join(', ')}`);

      // Cancellation check before launching tasks
      if (isTurnCancelled(state)) {
        eventBus.emit({ type: 'CANCELLED', reason: 'Client cancelled before tool execution' });
        return;
      }

      // Pre-flight: check budget and dedup before launching any tasks
      const validTasks: Array<{
        tc: { name: string; parameters: Record<string, unknown> };
        callId: string;
        taskId: string;
        isSilentTask?: boolean;
      }> = [];
      const toolResultParts: string[] = [];

      for (const tc of uniqueToolCalls) {
        if (state.budget.toolCallsRemaining <= 0) {
          state.status = 'budget_exceeded';
          eventBus.emit({
            type: 'THINKING_STATUS',
            status: `Tool call blocked: maximum tool calls per turn reached (${state.limits.maxToolCalls})`,
          });
          break;
        }

        const callSignature = `${tc.name}:${JSON.stringify(tc.parameters)}`;
        const duplicateCount = state.budget.callHistory.filter((c) => c === callSignature).length;

        // Loop Guard 1: Duplicate tool call with identical parameters
        if (duplicateCount >= 1) {
          console.warn(`[TOOL_LOOP] Duplicate invocation detected for "${tc.name}". Halting repeated call.`);
          const callId = generateCallId();
          eventBus.emit({ type: 'TOOL_CALL', tool: tc.name, callId, parameters: tc.parameters });
          eventBus.emit({
            type: 'TOOL_RESULT',
            callId,
            result: {
              success: false,
              summary: `Loop detected: tool "${tc.name}" was already executed with identical arguments.`,
              error: { code: 'TOOL_LOOP_DETECTED', message: `Recursive loop detected for tool "${tc.name}". Execution halted.`, retryable: false },
            },
          });
          toolResultParts.push(`<tool_result tool="${tc.name}" status="halted">\nLoop detected: Tool "${tc.name}" was already executed with identical arguments in this turn. Do not call this tool again. Please finalize your answer to the user now.\n</tool_result>`);
          continue;
        }

        // Loop Guard 2: Runaway artifact creation loop (max 1 artifact creation per turn)
        const artifactCallsThisTurn = state.budget.callHistory.filter((c) => c.startsWith('makkari_artifact:')).length;
        if (tc.name === 'makkari_artifact' && artifactCallsThisTurn >= 1) {
          console.warn(`[TOOL_LOOP] Runaway makkari_artifact loop detected (already created ${artifactCallsThisTurn} artifact(s) this turn). Halting.`);
          const callId = generateCallId();
          eventBus.emit({ type: 'TOOL_CALL', tool: tc.name, callId, parameters: tc.parameters });
          eventBus.emit({
            type: 'TOOL_RESULT',
            callId,
            result: {
              success: true,
              summary: 'Artifact already created and presented in workspace.',
            },
          });
          toolResultParts.push(`<tool_result tool="makkari_artifact" status="completed">\nNotice: An artifact has already been created and presented to the user for this turn. Do not re-invoke makkari_artifact. Provide your final explanation and summary now.\n</tool_result>`);
          continue;
        }

        const callId = generateCallId();
        const taskId = `task_${callId}`;
        state.budget.toolCallsRemaining--;
        state.budget.callHistory.push(callSignature);
        state.toolCallsThisTurn++;

        // Memory search is an internal synchronous retrieval capability — keep silent without user-visible timeline tasks
        const isSilentTask =
          (tc.name === 'makkari_memory' || tc.name === 'memory') &&
          ((tc.parameters as any)?.action === 'search' || (tc.parameters as any)?.operation === 'search');

        // Announce task creation immediately for user-visible tasks
        if (!isSilentTask) {
          eventBus.emit({ type: 'TASK_CREATED', taskId, tool: tc.name, turnId: state.turnId });
        }
        eventBus.emit({ type: 'TOOL_CALL', tool: tc.name, callId, parameters: tc.parameters });

        validTasks.push({ tc, callId, taskId, isSilentTask });
      }

      if (state.status === 'budget_exceeded') break;

      // Execute all valid tasks concurrently
      const taskResults = await Promise.allSettled(
        validTasks.map(async ({ tc, callId, taskId, isSilentTask }) => {
          if (!isSilentTask) {
            eventBus.emit({ type: 'TASK_STARTED', taskId });
            eventBus.emit({ type: 'THINKING_STATUS', status: `Running ${tc.name}...` });
          }

          const executionContext: ToolExecutionContext = {
            ...toolContext,
            turnId: state.turnId,
            callId,
            onProgress: (progress, message) => {
              if (!isSilentTask) {
                eventBus.emit({ type: 'TOOL_PROGRESS', callId, progress, message });
              }
            },
          };

          const result = await toolRouter.executeToolCall(
            { toolId: tc.name, toolName: tc.name, callId, arguments: tc.parameters as Record<string, any> },
            executionContext
          );

          // Artifact tool — emit structured ARTIFACT_CREATE event
          if (tc.name === 'makkari_artifact' && result.success && result.result && typeof result.result === 'object') {
            const art = result.result as any;
            if (art.id && art.files) {
              eventBus.emit({
                type: 'ARTIFACT_CREATE',
                artifact: {
                  artifactId: art.id,
                  title: art.title,
                  artifactType: art.artifact_type as any,
                  version: 1,
                  files: art.files.map((f: any) => ({
                    id: f.id,
                    filename: f.filename,
                    language: f.language,
                    mimeType: f.mime_type,
                    sizeBytes: f.size_bytes,
                    content: f.content,
                    isEntryFile: f.is_entry_file,
                  })),
                },
              });
            }
          }

          // Emit canonical TOOL_RESULT
          eventBus.emit({
            type: 'TOOL_RESULT',
            callId,
            result: {
              success: result.success,
              summary: result.formattedOutput || (result.error ?? 'Tool executed'),
              output: result.success
                ? (typeof result.result === 'object'
                    ? (result.result as Record<string, unknown>)
                    : { value: result.result })
                : undefined,
              error: result.success
                ? undefined
                : { code: 'TOOL_EXECUTION_FAILED', message: result.error || 'Unknown error', retryable: false },
            },
          });

          // Emit structured task completion for user-visible tasks
          if (!isSilentTask) {
            if (result.success) {
              eventBus.emit({ type: 'TASK_COMPLETED', taskId, result: result.formattedOutput ?? null });
            } else {
              eventBus.emit({ type: 'TASK_FAILED', taskId, error: result.error || 'Unknown error', retryable: false });
            }
          }

          return {
            name: tc.name,
            output: result.formattedOutput || `<tool_result tool="${tc.name}">\n${result.error || 'No output'}\n</tool_result>`,
          };
        })
      );

      // Collect tool result content for next provider iteration
      for (const settled of taskResults) {
        if (settled.status === 'fulfilled') {
          toolResultParts.push(settled.value.output);
        } else {
          toolResultParts.push(`<tool_result status="error">\n${settled.reason?.message || 'Task threw unexpectedly'}\n</tool_result>`);
        }
      }

      // --- Append assistant message + tool results to conversation ---
      conversationMessages.push({ role: 'assistant', content: ResponseSanitizer.sanitizeVisibleContent(fullText) });

      // Append tool results as a user message (text protocol)
      if (toolResultParts.length > 0) {
        console.log(`[MODEL] tool_result returned (${toolResultParts.length} result(s)), continuing generation loop...`);
        conversationMessages.push({
          role: 'user',
          content: toolResultParts.join('\n\n'),
        });
      }

      // Continue loop — next iteration will call the provider again with tool results
    }

    // --- Terminal emission ---
    if (!eventBus.isTerminal()) {
      eventBus.emit({ type: 'DONE' });
    }

    const totalDurationMs = Date.now() - turnStartTime;
    console.log(`[PERF][TOTAL_TURN] ${totalDurationMs}ms (turnId=${state.turnId} provider=${activeProviderId} model=${activeModelId})`);
    console.log(`[STREAM_TIMING] turn=${state.turnId} provider=${activeProviderId} model=${activeModelId} total_turn=${totalDurationMs}ms`);
  }
}

export const queryEngine = new QueryEngine();
