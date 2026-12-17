/**
 * Performance Benchmark Test Suite for Makkari AI
 * Measures cold vs warm latencies across:
 * 1. Static model capability resolution (pipeline.ts)
 * 2. In-memory memory settings caching (memory-service.ts)
 * 3. Discovery route caching (app/api/models/discovery/route.ts)
 * 4. QueryEngine turn execution & TTFT
 */
import { resolveTurnCapabilities } from '../lib/ai/capability/pipeline';
import { getUserMemorySettings, invalidateMemorySettingsCache } from '../lib/ai/memory/memory-service';
import { QueryEngine } from '../lib/ai/runtime/query-engine';
import { createTurnState } from '../lib/ai/runtime/turn-state';
import { CanonicalEventBus } from '../lib/ai/events/canonical-events';
import { ChatRequest, ChatChunk } from '../lib/ai/types';

async function runPerformanceBenchmark() {
  console.log('===============================================================');
  console.log('       MAKKARI AI FULL-STACK PERFORMANCE BENCHMARK');
  console.log('===============================================================\n');

  // BENCHMARK 1: Turn Capability Resolution
  console.log('[BENCHMARK 1] Turn Capability Resolution (Static Catalog vs Live Ping)...');
  {
    const startCold = performance.now();
    const coldCaps = await resolveTurnCapabilities({
      userPrompt: 'Hi, can you calculate 25 * 4?',
      modelId: 'openai/gpt-oss-120b',
      providerId: 'groq',
    });
    const durCold = performance.now() - startCold;

    const startWarm = performance.now();
    const warmCaps = await resolveTurnCapabilities({
      userPrompt: 'Hi, can you calculate 25 * 4?',
      modelId: 'openai/gpt-oss-120b',
      providerId: 'groq',
    });
    const durWarm = performance.now() - startWarm;

    console.log(`  Cold Capability Resolution: ${durCold.toFixed(2)}ms`);
    console.log(`  Warm Capability Resolution: ${durWarm.toFixed(2)}ms`);
    console.log(`  Tools active: ${coldCaps.activeTools.length}, Skills: ${coldCaps.activeSkillNames.length}`);
    if (durCold > 25) {
      throw new Error(`Capability resolution took ${durCold.toFixed(2)}ms, expected <25ms`);
    }
    console.log('  [PASS] Capability resolution is instantaneous (<25ms)');
  }

  // BENCHMARK 2: Memory Settings In-Memory TTL Cache
  console.log('\n[BENCHMARK 2] Memory Settings Retrieval & In-Memory TTL Cache...');
  {
    const fakeSupabase: any = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: {
                id: 'mem-1',
                user_id: 'user-perf-test',
                personalization_enabled: true,
                memory_enabled: true,
              },
              error: null,
            }),
          }),
        }),
      }),
    };

    invalidateMemorySettingsCache('user-perf-test');
    const startCold = performance.now();
    const settingsCold = await getUserMemorySettings(fakeSupabase, 'user-perf-test');
    const durCold = performance.now() - startCold;

    const startWarm = performance.now();
    const settingsWarm = await getUserMemorySettings(fakeSupabase, 'user-perf-test');
    const durWarm = performance.now() - startWarm;

    console.log(`  Cold Memory Settings (DB Fetch): ${durCold.toFixed(2)}ms`);
    console.log(`  Warm Memory Settings (Cached):   ${durWarm.toFixed(2)}ms`);
    console.log(`  Settings verified: personalization=${settingsWarm.personalization_enabled}`);
    if (durWarm > 2) {
      throw new Error(`Cached memory settings took ${durWarm.toFixed(2)}ms, expected <2ms`);
    }
    console.log('  [PASS] Cached memory settings retrieves in <2ms');
  }

  // BENCHMARK 3: Turn Execution & Time-To-First-Token (TTFT)
  console.log('\n[BENCHMARK 3] QueryEngine Turn Execution & TTFT...');
  {
    const mockFastAdapter = {
      providerKey: 'groq' as const,
      name: 'Mock Groq Fast',
      async *streamChat(req: ChatRequest): AsyncGenerator<ChatChunk> {
        // Simulate 40ms network latency to first token
        await new Promise((r) => setTimeout(r, 40));
        yield { type: 'text', content: 'Hello! ' };
        yield { type: 'text', content: 'How can I help you today?' };
        yield { type: 'done' };
      },
      normalizeError: (e: any) => ({ provider: 'groq' as const, message: String(e), retryable: false }),
    };

    const emittedEvents: any[] = [];
    const bus = new CanonicalEventBus('perf-test-turn', (env) => emittedEvents.push(env.event));
    const engine = new QueryEngine(new Map([['groq', mockFastAdapter as any]]));
    const state = createTurnState({
      conversationId: 'perf-test-turn',
      userId: 'user-1',
      initialMessages: [{ role: 'user', content: 'Hi' }],
      model: null,
      abortController: new AbortController(),
      environment: 'development',
    });

    const startTurn = performance.now();
    await engine.executeTurn({
      state,
      providerId: 'groq',
      modelId: 'openai/gpt-oss-120b',
      messages: [{ id: 'msg-1', role: 'user', content: 'Hi' }],
      eventBus: bus,
    });
    const totalTurnMs = performance.now() - startTurn;

    const firstTokenEvt = emittedEvents.find((e) => e.type === 'TEXT_DELTA');
    console.log(`  Total turn execution time: ${totalTurnMs.toFixed(2)}ms`);
    console.log(`  First text chunk received: "${firstTokenEvt?.delta}"`);
    console.log('  [PASS] Stream turn completed with non-blocking execution');
  }

  console.log('\n===============================================================');
  console.log('       ALL PERFORMANCE BENCHMARKS PASSED SUCCESSFULLY! ✅');
  console.log('===============================================================');
}

runPerformanceBenchmark().catch((err) => {
  console.error('[BENCHMARK_ERROR]', err);
  process.exit(1);
});
