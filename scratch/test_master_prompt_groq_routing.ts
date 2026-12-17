/**
 * Master Verification Test Suite for Makkari Groq Model Routing & Deprecated Model Eradication
 * Tests all 10 success conditions from the master prompt.
 */
import { QueryEngine } from '../lib/ai/runtime/query-engine';
import { ModelRouter } from '../lib/ai/model-router';
import { GroqAdapter } from '../lib/ai/providers/groq';
import { CanonicalEventBus, MakkariEventEnvelope } from '../lib/ai/events/canonical-events';
import { createTurnState } from '../lib/ai/runtime/turn-state';
import { ContextBudgetManager } from '../lib/ai/context/context-budget-manager';
import { useModelStore } from '../lib/store/use-model-store';
import { ChatRequest, ChatChunk } from '../lib/ai/types';

type MakkariEvent = any;

function assert(description: string, condition: boolean, detail?: string) {
  if (!condition) {
    console.error(`  [FAIL] ${description}${detail ? ` (${detail})` : ''}`);
    throw new Error(`Assertion failed: ${description}`);
  }
  console.log(`  [PASS] ${description}`);
}

async function runMasterPromptVerification() {
  console.log('===============================================================');
  console.log('  MASTER VERIFICATION: GROQ MODEL ROUTING & LLAMA ELIMINATION');
  console.log('===============================================================\n');

  // TEST 1: User selection of groq / openai/gpt-oss-120b passes through to adapter
  console.log('[TEST 1 & 3 & 5] User Selection: groq / openai/gpt-oss-120b Passthrough & Streaming...');
  {
    let receivedModel = '';
    let streamChunks: any[] = [];
    const mockAdapter = {
      providerKey: 'groq' as const,
      name: 'Mock Groq',
      async *streamChat(req: ChatRequest): AsyncGenerator<ChatChunk> {
        receivedModel = req.modelId;
        yield { type: 'text', content: 'Verified GPT-OSS 120B response' };
        yield { type: 'done' };
      },
      normalizeError: (e: any) => ({ provider: 'groq' as const, message: String(e), retryable: false }),
    };

    const emittedEvents: MakkariEvent[] = [];
    const bus = new CanonicalEventBus('test-chat-1', (env) => {
      emittedEvents.push(env.event);
      streamChunks.push(env.event);
    });

    const engine = new QueryEngine(new Map([['groq', mockAdapter as any]]));
    const state = createTurnState({
      conversationId: 'test-chat-1',
      userId: 'user-1',
      initialMessages: [{ role: 'user', content: 'Analyze this data' }],
      model: null,
      abortController: new AbortController(),
      environment: 'development',
    });

    await engine.executeTurn({
      state,
      providerId: 'groq',
      modelId: 'openai/gpt-oss-120b',
      messages: [{ role: 'user', content: 'Analyze this data' }],
      eventBus: bus,
    });

    assert('Actual Groq adapter model matches user-selected "openai/gpt-oss-120b"', receivedModel === 'openai/gpt-oss-120b');
    assert('Streaming chunks emitted with user content', emittedEvents.some((e) => e.type === 'TEXT_DELTA'));
  }

  // TEST 4: File Upload + GPT-OSS 120B Context Budget & Retrieval Strategy
  console.log('\n[TEST 4] File Upload + GPT-OSS 120B Budget & Retrieval Strategy...');
  {
    const budget = ContextBudgetManager.assessBudget({
      providerId: 'groq',
      modelId: 'openai/gpt-oss-120b',
      systemPrompt: 'You are Makkari.',
      conversationText: 'User: Attached is opportunities_rows.csv with 100 rows',
      hasAttachments: true,
    });

    assert('File strategy resolves to "retrieval" mode for GPT-OSS 120B to avoid 413 payload limits', budget.fileStrategy === 'retrieval');
    assert('Context limit recognizes 8000 safe token boundary', budget.modelLimitTokens === 8000);
  }

  // TEST 6: Tool Calling + GPT-OSS 120B
  console.log('\n[TEST 6] Tool Call Execution with GPT-OSS 120B...');
  {
    let toolModelUsed = '';
    const mockToolAdapter = {
      providerKey: 'groq' as const,
      name: 'Mock Groq Tools',
      async *streamChat(req: ChatRequest): AsyncGenerator<ChatChunk> {
        toolModelUsed = req.modelId;
        if (req.messages.length <= 1) {
          yield {
            type: 'text',
            content: '<dots_function_call>\n{"name": "calculator", "parameters": {"expression": "50 * 2"}}\n</dots_function_call>',
          };
        } else {
          yield { type: 'text', content: 'Result is 100.' };
        }
      },
      normalizeError: (e: any) => ({ provider: 'groq' as const, message: String(e), retryable: false }),
    };

    const emittedEvents: MakkariEvent[] = [];
    const bus = new CanonicalEventBus('test-chat-tools', (env) => emittedEvents.push(env.event));
    const engine = new QueryEngine(new Map([['groq', mockToolAdapter as any]]));
    const state = createTurnState({
      conversationId: 'test-chat-tools',
      userId: 'user-1',
      initialMessages: [{ role: 'user', content: 'Calculate 50 * 2' }],
      model: null,
      abortController: new AbortController(),
      environment: 'development',
    });

    await engine.executeTurn({
      state,
      providerId: 'groq',
      modelId: 'openai/gpt-oss-120b',
      messages: [{ role: 'user', content: 'Calculate 50 * 2' }],
      eventBus: bus,
      toolContext: { chatId: 'test-chat-tools' },
    });

    assert('Tool turn preserves exact model "openai/gpt-oss-120b"', toolModelUsed === 'openai/gpt-oss-120b');
    assert('TOOL_CALL event emitted', emittedEvents.some((e) => e.type === 'TOOL_CALL'));
    assert('TOOL_RESULT event emitted', emittedEvents.some((e) => e.type === 'TOOL_RESULT'));
  }

  // TEST 7: Reasoning + GPT-OSS 120B Normalized Pipeline
  console.log('\n[TEST 7] Reasoning Pipeline with GPT-OSS 120B (No Private Reasoning Leak)...');
  {
    const mockReasoningAdapter = {
      providerKey: 'groq' as const,
      name: 'Mock Groq Reasoning',
      async *streamChat(req: ChatRequest): AsyncGenerator<ChatChunk> {
        yield {
          type: 'reasoning',
          event: {
            visibility: 'internal',
            content: 'Private step 1: analyze graph',
            safeToDisplay: false,
            provider: 'groq',
          },
        };
        yield { type: 'text', content: 'Final public answer.' };
      },
      normalizeError: (e: any) => ({ provider: 'groq' as const, message: String(e), retryable: false }),
    };

    const emittedEvents: MakkariEvent[] = [];
    const bus = new CanonicalEventBus('test-reasoning', (env) => emittedEvents.push(env.event));
    const engine = new QueryEngine(new Map([['groq', mockReasoningAdapter as any]]));
    const state = createTurnState({
      conversationId: 'test-reasoning',
      userId: 'user-1',
      initialMessages: [{ role: 'user', content: 'Prove theorem' }],
      model: null,
      abortController: new AbortController(),
      environment: 'development',
    });

    await engine.executeTurn({
      state,
      providerId: 'groq',
      modelId: 'openai/gpt-oss-120b',
      messages: [{ role: 'user', content: 'Prove theorem' }],
      eventBus: bus,
    });

    const textDeltas = emittedEvents
      .filter((e) => e.type === 'TEXT_DELTA')
      .map((e: any) => e.delta)
      .join('');

    assert('Public text deltas do NOT contain private reasoning content', !textDeltas.includes('Private step 1'));
    assert('Public text delta contains user-facing answer', textDeltas.includes('Final public answer.'));
  }

  // TEST 8 & 9: Model Router and Store Normalization from Stale/Deprecated Llama
  console.log('\n[TEST 8 & 9] Automatic Normalization of Deprecated Llama Model...');
  {
    const routed = ModelRouter.resolveModelForTask({
      requestedModelId: 'llama-3.3-70b-versatile',
      providerId: 'groq',
      hasAttachments: true,
      taskType: 'project_understanding',
    });

    assert('ModelRouter normalizes requested "llama-3.3-70b-versatile" to "openai/gpt-oss-120b"', routed.modelId === 'openai/gpt-oss-120b');

    // Test Zustand Store sanitization
    useModelStore.getState().setSelectedModel('llama-3.3-70b-versatile');
    const storeModel = useModelStore.getState().selectedModel;
    assert('useModelStore sanitizes setSelectedModel("llama-3.3-70b-versatile") to "openai/gpt-oss-120b"', storeModel === 'openai/gpt-oss-120b');
  }

  // TEST 10: 413 & 404 Recovery Fallbacks use openai/gpt-oss-120b, NOT stale Llama
  console.log('\n[TEST 10] Error Recovery & Fallbacks Never Use Deprecated Llama...');
  {
    let fallbackModelReported = '';
    const mock404Adapter = {
      providerKey: 'groq' as const,
      name: 'Mock Groq 404',
      async *streamChat(req: ChatRequest): AsyncGenerator<ChatChunk> {
        fallbackModelReported = req.modelId;
        if (req.modelId === 'stale-test-model') {
          yield {
            type: 'error',
            error: {
              provider: 'groq' as const,
              status: 404,
              message: 'Model stale-test-model is no longer available',
              userMessage: 'Model stale-test-model is no longer available',
              retryable: true,
            },
          };
        } else {
          yield { type: 'text', content: 'Recovered with active model.' };
        }
      },
      normalizeError: (e: any) => ({ provider: 'groq' as const, message: String(e), retryable: false }),
    };

    const emittedEvents: MakkariEvent[] = [];
    const bus = new CanonicalEventBus('test-404-recovery', (env) => emittedEvents.push(env.event));
    const engine = new QueryEngine(new Map([['groq', mock404Adapter as any]]));
    const state = createTurnState({
      conversationId: 'test-404-recovery',
      userId: 'user-1',
      initialMessages: [{ role: 'user', content: 'Help' }],
      model: null,
      abortController: new AbortController(),
      environment: 'development',
    });

    await engine.executeTurn({
      state,
      providerId: 'groq',
      modelId: 'stale-test-model',
      messages: [{ role: 'user', content: 'Help' }],
      eventBus: bus,
    });

    assert('404 unavailable model falls back to active "openai/gpt-oss-120b", never deprecated Llama', fallbackModelReported === 'openai/gpt-oss-120b');
  }

  console.log('\n===============================================================');
  console.log('  ALL MASTER PROMPT VERIFICATION TESTS PASSED SUCCESSFULLY! ✅');
  console.log('===============================================================');
}

runMasterPromptVerification().catch((err) => {
  console.error('\nMaster prompt verification suite failed:', err);
  process.exit(1);
});
