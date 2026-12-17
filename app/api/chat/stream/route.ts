import { NextRequest, NextResponse } from 'next/server';
import { ProviderId, ChatMessage, ChatAttachment } from '@/lib/ai/types';
import { decryptKey } from '@/lib/ai/encryption';
import { createClient } from '@/lib/supabase/server';
import { ensureAttachmentIntelligence, buildFilePromptContext } from '@/lib/files/file-prompt-context';
import { FileIntelligence } from '@/lib/files/file-intelligence';
import {
  shouldSearchMemory,
  getUserMemorySettings,
} from '@/lib/ai/memory/memory-service';
import {
  memorySearch,
  formatMemoryResultsForPrompt,
} from '@/lib/ai/memory/memory-search';
import {
  resolveProjectContext,
  extractProjectFromContent,
} from '@/lib/ai/memory/project-context';
import { processPostChatJobs } from '@/lib/ai/memory/post-chat-worker';
import { detectMemoryIntent } from '@/lib/ai/memory/memory-intent';
import { resolveTurnCapabilities } from '@/lib/ai/capability/pipeline';
import { CanonicalEventBus } from '@/lib/ai/events/canonical-events';
import { PendingActionStore } from '@/lib/ai/actions/pending-action-store';
import { toolRouter } from '@/lib/ai/tools/tool-router';
import { generateCallId } from '@/lib/ai/runtime/runtime-messages';
import { createTurnState } from '@/lib/ai/runtime/turn-state';
import { queryEngine } from '@/lib/ai/runtime/query-engine';
import { ToolExecutionContext } from '@/lib/ai/tools/types';
import { VOICE_SYSTEM_PROMPT } from '@/lib/ai/voice/voice-system-prompt';

import { ContextBudgetManager } from '@/lib/ai/context/context-budget-manager';

/**
 * Chat Stream Route Handler
 *
 * ARCHITECTURAL CONTRACT:
 * Route authenticates, decrypts keys, resolves capabilities & memory,
 * constructs TurnState, and hands execution directly to QueryEngine.
 * QueryEngine is the ONLY place that invokes provider streaming and drives tool loops.
 */
const DEFAULT_PROVIDER_MODELS: Record<ProviderId, string> = {
  gemini: 'gemini-2.0-flash',
  groq: 'openai/gpt-oss-120b',
  ollama: 'llama3.2',
  openai: 'gpt-4o',
  anthropic: 'claude-3-5-sonnet-latest',
  openrouter: 'anthropic/claude-3.5-sonnet',
  puter: 'google/gemini-2.5-flash-image',
  nvidia: 'openai/gpt-oss-20b',
};

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const providerId: ProviderId = body.providerId || 'gemini';
    const rawModel: string | undefined = body.modelId;
    let modelId = (!rawModel || rawModel === 'default') ? (DEFAULT_PROVIDER_MODELS[providerId] || 'gemini-2.0-flash') : rawModel;
    if (
      providerId === 'gemini' &&
      (modelId.includes('gemini-2.5') || modelId.includes('gemini-1.5') || modelId === 'models/gemini-2.5-flash')
    ) {
      console.warn(`[MODEL_MIGRATION] Migrating unsupported model "${modelId}" to "gemini-2.0-flash"`);
      modelId = 'gemini-2.0-flash';
    }
    if (
      providerId === 'groq' &&
      (modelId === 'llama-3.3-70b-versatile' || modelId.includes('llama-3.3-70b'))
    ) {
      console.warn(`[MODEL_MIGRATION] Migrating deprecated Groq model "${modelId}" to "openai/gpt-oss-120b"`);
      modelId = 'openai/gpt-oss-120b';
    }
    const messages: ChatMessage[] = body.messages || [];
    const customApiKey: string | undefined = body.customApiKey || body.customKey;
    const {
      chatId = 'ephemeral',
      systemPrompt = '',
      temperature = 0.7,
      reasoningEffort,
      inputMode = 'text',
    } = body;

    const lastMsg = messages[messages.length - 1];
    const safePreview = (lastMsg?.content || '').slice(0, 50).replace(/\n/g, ' ');

    console.log(
      `[CHAT_RUNTIME] chatId=${chatId} provider=${providerId} model=${modelId} messageCount=${messages.length} lastRole=${lastMsg?.role} preview="${safePreview}"`
    );

    if (!providerId || !modelId || messages.length === 0) {
      return NextResponse.json(
        { error: 'Missing required parameters: providerId, modelId, messages' },
        { status: 400 }
      );
    }

    let apiKey = customApiKey;

    // 1. Authenticate user and fetch stored encrypted BYOK key if not provided directly
    // (Precedence: User BYOK key > Server configured env key > No key)
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (providerId !== 'ollama' && !apiKey && user) {
      try {
        const { data: keyRecord } = await supabase
          .from('user_api_keys')
          .select('encrypted_key, iv')
          .eq('user_id', user.id)
          .eq('provider', providerId)
          .single();

        if (keyRecord) {
          apiKey = await decryptKey(keyRecord.encrypted_key, keyRecord.iv);
        }
      } catch (err) {
        console.warn('[AI_STREAM] Warning fetching stored API key:', err);
      }
    }

    // 2. Server configured environment variable fallback
    if (!apiKey) {
      if (providerId === 'groq' && process.env.GROQ_API_KEY) {
        apiKey = process.env.GROQ_API_KEY;
      } else if (providerId === 'gemini' && (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY)) {
        apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
      } else if (providerId === 'openrouter' && process.env.OPENROUTER_API_KEY) {
        apiKey = process.env.OPENROUTER_API_KEY;
      } else if (providerId === 'openai' && process.env.OPENAI_API_KEY) {
        apiKey = process.env.OPENAI_API_KEY;
      } else if (providerId === 'anthropic' && process.env.ANTHROPIC_API_KEY) {
        apiKey = process.env.ANTHROPIC_API_KEY;
      } else if (providerId === 'nvidia' && process.env.NVIDIA_API_KEY) {
        apiKey = process.env.NVIDIA_API_KEY;
      }
    }

    const validInputMode: 'voice' | 'text' = inputMode === 'voice' ? 'voice' : 'text';
    let finalSystemPrompt = systemPrompt || '';

    // 2.5 Resolve File Intelligence for all attachments in this turn
    const bodyAttachments: ChatAttachment[] = Array.isArray(body.attachments) ? body.attachments : [];
    const explicitAttachmentIds: string[] = Array.isArray(body.attachmentIds) ? body.attachmentIds : [];
    const allAttachments: ChatAttachment[] = [...bodyAttachments];

    for (const msg of messages) {
      if (msg.attachments && Array.isArray(msg.attachments)) {
        for (const att of msg.attachments) {
          if (!allAttachments.some((a) => a.id === att.id)) {
            allAttachments.push(att);
          }
        }
      }
    }

    // Resolve any explicit attachment IDs missing from the payload
    if (explicitAttachmentIds.length > 0 && user && chatId) {
      const missingIds = explicitAttachmentIds.filter((id) => !allAttachments.some((a) => a.id === id));
      if (missingIds.length > 0) {
        try {
          const { data: dbRecords } = await supabase
            .from('message_attachments')
            .select('*')
            .in('id', missingIds)
            .eq('chat_id', chatId);

          if (dbRecords && dbRecords.length > 0) {
            for (const r of dbRecords) {
              allAttachments.push({
                id: r.id,
                name: r.filename,
                mimeType: r.mime_type,
                size: r.size_bytes,
                storagePath: r.storage_path,
                kind: r.mime_type.includes('spreadsheet') || r.filename.endsWith('.csv') ? 'spreadsheet' : 'file',
                status: 'ready',
                content: r.content,
                processing: { status: 'ready', extracted: true },
              });
            }
          }
        } catch (dbErr) {
          console.warn('[ATTACHMENT] Error querying missing attachments by ID:', dbErr);
        }
      }
    }

    const turnId = `turn_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const fileIntelList: FileIntelligence[] = [];
    if (allAttachments.length > 0) {
      try {
        const { fileContextStore } = await import('@/lib/files/file-context-store');

        for (const att of allAttachments) {
          // If attachment content is missing in payload, try fetching from DB
          if (!att.content && user && chatId) {
            const { data: dbAtt } = await supabase
              .from('message_attachments')
              .select('content')
              .eq('id', att.id)
              .maybeSingle();
            if (dbAtt?.content) {
              att.content = dbAtt.content;
            }
          }
          const intel = await ensureAttachmentIntelligence(att, chatId, supabase);
          fileIntelList.push(intel);
          // Register in conversation file context store so all tools can query it immediately
          fileContextStore.registerFile(chatId, intel);

          console.log(
            `[ATTACHMENT] status=READY id=${intel.id} name=${intel.name} rows=${intel.metadata.rowCount ?? intel.previewRows?.length ?? 'N/A'} cols=${intel.metadata.columnCount ?? intel.schema?.columns.length ?? 'N/A'}`
          );
        }

        const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user');
        const userQuery = lastUserMsg?.content || '';

        // Capability-aware model routing for file understanding
        try {
          const { ModelRouter } = await import('@/lib/ai/model-router');
          const { FileRetriever } = await import('@/lib/files/file-retriever');
          const classified = FileRetriever.classifyQuery(userQuery);
          const routed = ModelRouter.resolveModelForTask({
            requestedModelId: modelId,
            providerId,
            hasAttachments: true,
            taskType: classified.taskType,
            isSimpleWordsMode: classified.isSimpleWordsMode,
          });
          if (routed.upgradedFromLite) {
            console.log(`[MODEL_ROUTER] Upgraded model from ${modelId} to ${routed.modelId} (${routed.reason})`);
            modelId = routed.modelId;
          }
        } catch {
          // Keep current model if routing check fails
        }

        const conversationText = messages.map((m) => `${m.role}: ${m.content}`).join('\n');
        const budget = ContextBudgetManager.assessBudget({
          providerId,
          modelId,
          systemPrompt: finalSystemPrompt,
          conversationText,
          hasAttachments: fileIntelList.length > 0,
        });

        const filePromptContext = buildFilePromptContext(fileIntelList, {
          mode: budget.fileStrategy,
          userQuery,
        });
        if (filePromptContext) {
          finalSystemPrompt = (finalSystemPrompt ? finalSystemPrompt + '\n\n' : '') + filePromptContext;
          console.log(`[FILE_CONTEXT] ready with ${fileIntelList.length} attachment(s) (strategy=${budget.fileStrategy})`);
        }
      } catch (fileErr) {
        console.warn('[FILE_INTELLIGENCE] Error building file prompt context:', fileErr);
      }
    }

    let lastUserMsg = [...messages].reverse().find((m) => m.role === 'user');
    const rawUserPrompt = (lastUserMsg?.content || '').trim();
    const effectiveUserPrompt = rawUserPrompt || (allAttachments.length > 0 ? 'Analyze the attached file and respond based on its contents.' : '');

    // Critical Assertion: If non-image attachments exist, ensure extractable content exists
    if (fileIntelList.length > 0) {
      for (const f of fileIntelList) {
        if (f.category !== 'image') {
          const extractedChars = (f.extractedText || f.pdfStructure?.fullText || (f.allRows?.length ? JSON.stringify(f.allRows) : '')).length;
          if (extractedChars === 0) {
            console.error(`[FILE_INJECTION_ERROR] fileId=${f.id} fileName="${f.name}" reason=content_not_available`);
            return NextResponse.json(
              {
                error: `Unable to extract content from "${f.name}". The file appears to be empty or unreadable.`,
                code: 'FILE_INJECTION_ERROR',
              },
              { status: 422 }
            );
          }
        }
      }

      // Inject canonical user request + full extracted file content into user message
      const { FileContextBuilder } = await import('@/lib/files/file-context-builder');
      const canonicalUserMessage = FileContextBuilder.formatCanonicalUserMessage({
        userQuery: effectiveUserPrompt,
        files: fileIntelList,
      });

      if (lastUserMsg) {
        lastUserMsg.content = canonicalUserMessage;
      } else {
        lastUserMsg = { role: 'user', content: canonicalUserMessage };
        messages.push(lastUserMsg);
      }
    } else if (!lastUserMsg && effectiveUserPrompt) {
      lastUserMsg = { role: 'user', content: effectiveUserPrompt };
      messages.push(lastUserMsg);
    }

    // Required Structured Debug Logging
    const totalAttachmentChars = fileIntelList.reduce((acc, f) => {
      const c = f.extractedText || f.pdfStructure?.fullText || (f.allRows ? JSON.stringify(f.allRows) : '');
      return acc + (c ? c.length : 0);
    }, 0);
    const totalAttachmentTokens = ContextBudgetManager.estimateTokens(
      fileIntelList.map((f) => f.extractedText || f.pdfStructure?.fullText || '').join('\n')
    );
    const effectiveInputTokens = ContextBudgetManager.estimateTokens(
      messages.map((m) => m.content).join('\n') + (finalSystemPrompt || '')
    );

    console.log(
      `[REQUEST_BUILD] turnId=${turnId} userMessageLength=${rawUserPrompt.length} attachmentCount=${allAttachments.length} attachmentIds=${allAttachments.map((a) => a.id).join(',')} attachmentNames=${allAttachments.map((a) => a.name).join(',')} attachmentContentAvailable=${totalAttachmentChars > 0} attachmentContextLength=${totalAttachmentChars} attachmentContextTokens=${totalAttachmentTokens} effectiveInputTokens=${effectiveInputTokens}`
    );

    for (const f of fileIntelList) {
      const extractedLen = (f.extractedText || f.pdfStructure?.fullText || (f.allRows ? JSON.stringify(f.allRows) : '')).length;
      console.log(
        `[FILE_INJECTION] turnId=${turnId} fileId=${f.id} fileName="${f.name}" fileType=${f.category} status=${f.status} extracted=${extractedLen > 0} extractedCharacters=${extractedLen} injected=true injectedCharacters=${extractedLen} injectedTokens=${ContextBudgetManager.estimateTokens(f.extractedText || '')}`
      );
    }

    console.log(
      `[MODEL_INPUT] turnId=${turnId} provider=${providerId} model=${modelId} userMessagePresent=${Boolean(rawUserPrompt)} userMessageLength=${rawUserPrompt.length} attachmentCount=${fileIntelList.length} attachmentContextInjected=${totalAttachmentChars > 0} attachmentContextCharacters=${totalAttachmentChars} estimatedTotalTokens=${effectiveInputTokens}`
    );

    const queryText = (rawUserPrompt || '').toLowerCase();

    // Shared ToolExecutionContext for this turn
    const toolContext: ToolExecutionContext = {
      userId: user?.id,
      chatId,
      providerId,
      modelId,
      supabaseClient: supabase,
    };

    // 3. Multi-turn Pending Action Confirmation
    if (user && chatId) {
      const isAffirmative = /^(yes|yeah|yep|sure|proceed|confirm|do it|create it|go ahead|please do)$/i.test(queryText);
      if (isAffirmative) {
        const activeAction = await PendingActionStore.getActiveActionForConversation(supabase, user.id, chatId);
        if (activeAction) {
          const execRes = await PendingActionStore.executeAction(
            supabase,
            user.id,
            activeAction.id,
            `exec_${generateCallId()}`,
            toolContext
          );

          finalSystemPrompt += `\n\n<runtime_action_execution>
Action: ${activeAction.tool}
Status: ${execRes.success ? 'SUCCESS' : 'FAILED'}
${execRes.error ? `Error: ${execRes.error}` : `Result: ${JSON.stringify(execRes.result)}`}
Directive: The pending action execution has ALREADY completed. Acknowledge and explain the result directly to the user.
</runtime_action_execution>`;
        }
      }
    }

    const tPreflightStart = Date.now();

    // 4. Concurrently launch Capability Resolution (<1ms) alongside Memory/Action preflight
    const capsPromise = resolveTurnCapabilities({
      userId: user?.id,
      chatId,
      userPrompt: lastUserMsg?.content || '',
      modelId,
      providerId,
    });

    // 4a. Memory 2.0: Intent Execution & Gated Retrieval (Store broadly, retrieve narrowly)
    if (user) {
      try {
        const userPrompt = lastUserMsg?.content || '';
        const intent = detectMemoryIntent(userPrompt);
        let toolExecutionBlock = '';

        // Explicit User Memory Directives (e.g. "Remember that...")
        if (intent.category !== 'NONE') {
          if (intent.category === 'REMEMBER' && intent.extractedFact) {
            const memoryCallId = generateCallId();
            const detectedProject = extractProjectFromContent(intent.extractedFact);

            const memoryResult = await toolRouter.executeToolCall(
              {
                toolId: 'memory',
                toolName: 'makkari_memory',
                callId: memoryCallId,
                arguments: {
                  action: 'remember',
                  content: intent.extractedFact,
                  type: intent.inferredType,
                  scope: detectedProject ? 'project' : 'global',
                  projectName: detectedProject,
                  isUserExplicit: true, // Guarantees source = 'user' ("👤 Added by you")
                },
              },
              toolContext
            );

            if (memoryResult.success) {
              toolExecutionBlock = `\n\n<runtime_tool_execution>
Tool: memory
Operation: remember
Status: SUCCESS
Memory Content: "${intent.extractedFact}"
Directive: Memory persistence has ALREADY completed successfully for this fact. Do NOT call the memory tool again in this response. Acknowledge naturally and concisely that you have saved/updated this in memory.
</runtime_tool_execution>`;
            }
          }
        }

        // Selective, Project-Aware Active Memory Retrieval (bounded to 1000ms to eliminate preflight stall)
        if (shouldSearchMemory(userPrompt)) {
          const memoryFetchPromise = (async () => {
            const [memSettings, chatData] = await Promise.all([
              getUserMemorySettings(supabase, user.id),
              chatId && chatId !== 'ephemeral'
                ? supabase.from('chats').select('project_name').eq('id', chatId).maybeSingle()
                : Promise.resolve({ data: null }),
            ]);

            if (memSettings.personalization_enabled) {
              const chatProjectName = chatData?.data?.project_name || null;
              const projectName = await resolveProjectContext(
                supabase,
                user.id,
                userPrompt,
                chatProjectName
              );

              console.log(
                `[MEMORY] search triggered query="${userPrompt.slice(0, 60)}" project=${projectName || 'none'} chat=${chatId || 'none'}`
              );

              const searchResults = await memorySearch(supabase, {
                userId: user.id,
                query: userPrompt,
                projectName,
                conversationId: chatId,
                limit: 5,
              });

              if (searchResults.length > 0) {
                console.log(
                  `[MEMORY] retrieved ${searchResults.length} active memories (topScore=${searchResults[0].score.toFixed(2)})`
                );
                return formatMemoryResultsForPrompt(searchResults);
              }
            }
            return '';
          })();

          const memoryTimeoutPromise = new Promise<string>((resolve) =>
            setTimeout(() => resolve(''), 1000)
          );

          const formattedMem = await Promise.race([memoryFetchPromise, memoryTimeoutPromise]);
          if (formattedMem) {
            finalSystemPrompt += '\n\n' + formattedMem;
          }
        } else {
          console.log(`[MEMORY] search skipped (trivial or non-memory query)`);
        }

        if (toolExecutionBlock) {
          finalSystemPrompt += toolExecutionBlock;
        }
      } catch (memErr) {
        // Memory failure MUST NEVER break the main chat conversation
        console.warn('[MEMORY] Memory retrieval or persistence failed safely:', memErr);
      }
    }

    // 5. Await Concurrent Capability Resolution
    const resolvedCaps = await capsPromise;
    if (resolvedCaps.systemPromptAdditions) {
      finalSystemPrompt += '\n\n' + resolvedCaps.systemPromptAdditions;
    }

    // 5b. Authoritative Voice Conversation Override (highest priority)
    // Ensures conversational brevity, direct spoken phrasing, and anti-markdown rules override standard defaults.
    if (validInputMode === 'voice') {
      finalSystemPrompt += '\n\n' + VOICE_SYSTEM_PROMPT;
    }

    const preflightMs = Date.now() - tPreflightStart;
    console.log(`[PERF][PREFLIGHT] completed in ${preflightMs}ms (chatId=${chatId} provider=${providerId} model=${modelId})`);
    console.log(`[STREAM_TIMING] chatId=${chatId} provider=${providerId} model=${modelId} preflight_duration=${preflightMs}ms`);

    // 6. TurnState Initialization
    const abortController = new AbortController();
    req.signal.addEventListener('abort', () => abortController.abort());

    const turnState = createTurnState({
      turnId,
      conversationId: chatId,
      userId: user?.id,
      initialMessages: messages,
      model: null,
      abortController,
      environment: process.env.NODE_ENV === 'development' ? 'development' : 'production',
    });

    // Attach turnId to toolContext
    toolContext.turnId = turnState.turnId;

    const encoder = new TextEncoder();

    // 7. Hand off completely to QueryEngine inside the streaming response
    const stream = new ReadableStream({
      async start(controller) {
        const eventBus = new CanonicalEventBus(chatId, (envelope) => {
          controller.enqueue(encoder.encode(CanonicalEventBus.formatSSE(envelope)));
        });

        eventBus.emit({ type: 'STREAM_START' });

        try {
          await queryEngine.executeTurn({
            state: turnState,
            providerId,
            modelId,
            apiKey,
            temperature,
            reasoningEffort,
            systemPrompt: finalSystemPrompt,
            messages,
            eventBus,
            toolContext,
          });
        } catch (streamErr: any) {
          if (!eventBus.isTerminal()) {
            eventBus.emit({
              type: 'ERROR',
              message: streamErr.message || 'Stream execution failed',
            });
          }
        } finally {
          controller.close();

          // Background post-chat memory ingestion
          if (user) {
            processPostChatJobs(supabase).catch((err) =>
              console.error('[AI_STREAM] Post-chat worker background error:', err)
            );
          }
        }
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      },
    });
  } catch (err: unknown) {
    console.error('[AI_STREAM] Fatal route error:', err);
    return NextResponse.json(
      { error: 'INTERNAL_SERVER_ERROR', message: 'An unexpected internal error occurred.' },
      { status: 500 }
    );
  }
}
