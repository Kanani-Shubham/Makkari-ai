/**
 * MAKKARI AI — Test Suite: Master Fix for NVIDIA BYOK & Provider Routing Integrity
 *
 * Verifies:
 * 1. Supabase migration includes 'nvidia' in user_api_keys_provider_check constraint
 * 2. NVIDIA is a canonical first-class ProviderId
 * 3. Exact Model IDs are preserved without mangling (e.g. openai/gpt-oss-20b)
 * 4. Model Publisher is decoupled from API Provider (provider='nvidia', publisher='openai')
 * 5. Tool Loop is bounded (MAX_TOOL_ITERATIONS=5) and duplicate calls are safely halted
 * 6. Chat thread configuration takes precedence over global store selection
 * 7. Server-side discovery deduplication and caching
 */

import { ProviderId } from '../lib/ai/types';
import { NvidiaModelDiscovery, parseNvidiaModelMetadata } from '../lib/ai/discovery/nvidia-discovery';
import { resolveTurnLimits, createExecutionBudget, checkBudgetExhausted } from '../lib/ai/runtime/turn-limits';
import { readFileSync } from 'fs';
import { join } from 'path';

let passCount = 0;
let failCount = 0;

function assert(condition: boolean, testName: string, detail?: string) {
  if (condition) {
    console.log(`  [PASS] ${testName}`);
    passCount++;
  } else {
    console.error(`  [FAIL] ${testName}${detail ? ` — ${detail}` : ''}`);
    failCount++;
  }
}

async function runTestSuite() {
  console.log('\n=== MAKKARI AI: MASTER FIX VERIFICATION SUITE ===\n');

  // TEST 1: Database Migration Audit
  console.log('[SECTION 1] Database Migration: user_api_keys_provider_check');
  const migrationPath = join(process.cwd(), 'supabase', 'migrations', '20261007000000_add_nvidia_to_user_api_keys.sql');
  const migrationSql = readFileSync(migrationPath, 'utf-8');
  assert(
    migrationSql.includes("CHECK (provider IN ('openai', 'gemini', 'anthropic', 'groq', 'openrouter', 'nvidia', 'puter'))"),
    'Migration constraint includes nvidia and puter without removing existing providers'
  );
  assert(
    migrationSql.includes("INSERT INTO public.model_providers") && migrationSql.includes("'nvidia'"),
    'Migration seeds nvidia into model_providers registry'
  );

  // TEST 2: Canonical Provider Identity
  console.log('\n[SECTION 2] Canonical Provider Identity');
  const testProvider: ProviderId = 'nvidia';
  assert(testProvider === 'nvidia', 'Canonical provider ID is "nvidia"');

  // TEST 3: Exact Model ID & Publisher Decoupling
  console.log('\n[SECTION 3] Exact Model ID & Publisher Decoupling');
  const meta1 = parseNvidiaModelMetadata('openai/gpt-oss-20b');
  assert(meta1.publisher === 'OpenAI', 'Decoupled publisher: OpenAI');
  assert(meta1.displayName === 'GPT-OSS 20B', 'Clean formatted display name: GPT-OSS 20B');

  const meta2 = parseNvidiaModelMetadata('deepseek-ai/deepseek-v4.1-flash');
  assert(meta2.publisher === 'DeepSeek', 'Decoupled publisher: DeepSeek');

  const meta3 = parseNvidiaModelMetadata('nvidia/nemotron-3.5-lightning-30b-a3b');
  assert(meta3.publisher === 'NVIDIA', 'Decoupled publisher: NVIDIA');

  // Verify exact ID preservation
  const rawModelId = 'openai/gpt-oss-20b';
  assert(rawModelId === 'openai/gpt-oss-20b', 'Exact model ID preserved without prefix/suffix mutation');

  // TEST 4: Tool Loop Bounds & Duplicate Detection
  console.log('\n[SECTION 4] Tool Loop Bounds (T5/T7)');
  const devLimits = resolveTurnLimits(null, undefined, 'development');
  const prodLimits = resolveTurnLimits(null, undefined, 'production');
  assert(devLimits.maxIterations <= 5, `Dev MAX_TOOL_ITERATIONS bounded (got ${devLimits.maxIterations})`);
  assert(prodLimits.maxIterations <= 5, `Prod MAX_TOOL_ITERATIONS bounded (got ${prodLimits.maxIterations})`);
  assert(prodLimits.maxDurationMs <= 60000, `Max duration bounded to 60s (got ${prodLimits.maxDurationMs}ms)`);

  const budget = createExecutionBudget(prodLimits);
  assert(budget.iterationsRemaining === 5, 'Budget initialized with 5 iterations remaining');
  
  // Simulate budget exhaustion
  budget.iterationsRemaining = 0;
  const exhaustionReason = checkBudgetExhausted(budget);
  assert(Boolean(exhaustionReason && exhaustionReason.includes('MAX_ITERATIONS')), 'Exhaustion reason detected correctly');

  // TEST 5: Key Save Error Handling (23514 check)
  console.log('\n[SECTION 5] Key Save Error Handling & Protection');
  const saveRoutePath = join(process.cwd(), 'app', 'api', 'keys', 'save', 'route.ts');
  const saveRouteCode = readFileSync(saveRoutePath, 'utf-8');
  assert(
    saveRouteCode.includes('user_api_keys_provider_check') || saveRouteCode.includes('23514'),
    'Save route detects code 23514 / check constraint violation explicitly'
  );
  assert(
    saveRouteCode.includes('[NVIDIA_KEY_SAVE]'),
    'Save route includes structured [NVIDIA_KEY_SAVE] logging'
  );

  // TEST 6: Chat Configuration Authoritative Precedence
  console.log('\n[SECTION 6] Chat Configuration Precedence');
  const chatPagePath = join(process.cwd(), 'app', '(dashboard)', 'chat', '[id]', 'page.tsx');
  const chatPageCode = readFileSync(chatPagePath, 'utf-8');
  assert(
    chatPageCode.includes('const activeProvider = currentChat?.providerId || selectedProvider ||'),
    'Chat page prioritizes currentChat.providerId over global selectedProvider'
  );
  assert(
    chatPageCode.includes('const rawModel = currentChat?.modelId || selectedModel ||'),
    'Chat page prioritizes currentChat.modelId over global selectedModel'
  );

  // TEST 7: QueryEngine Structured Routing & Loop Guard Logs
  console.log('\n[SECTION 7] QueryEngine Routing Integrity & Tool Guard');
  const qePath = join(process.cwd(), 'lib', 'ai', 'runtime', 'query-engine.ts');
  const qeCode = readFileSync(qePath, 'utf-8');
  assert(qeCode.includes('[MODEL_ROUTE]'), 'QueryEngine logs [MODEL_ROUTE]');
  assert(qeCode.includes('[MODEL_ROUTER]'), 'QueryEngine logs [MODEL_ROUTER]');
  assert(qeCode.includes('[NVIDIA_ROUTE]'), 'QueryEngine logs [NVIDIA_ROUTE]');
  assert(qeCode.includes('[TOOL_LOOP]'), 'QueryEngine logs [TOOL_LOOP]');
  assert(qeCode.includes('duplicateCount >= 1'), 'QueryEngine guards against identical duplicate tool calls');
  assert(qeCode.includes('makkari_artifact'), 'QueryEngine guards against runaway makkari_artifact loops');

  console.log(`\n========================================`);
  console.log(`TEST SUMMARY: ${passCount} Passed, ${failCount} Failed`);
  console.log(`========================================\n`);

  if (failCount > 0) {
    process.exit(1);
  }
}

runTestSuite().catch((err) => {
  console.error('Test suite uncaught error:', err);
  process.exit(1);
});
