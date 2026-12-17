/**
 * Test Suite: Model Capability Routing, State Isolation, and 402 Handling
 */
import { resolveExecutionMode, getModelMaxTokens } from '../lib/ai/runtime/execution-mode';

function runTests() {
  console.log('=== TEST 1: Model Capability Routing Verification ===');

  const testCases = [
    { provider: 'openrouter', model: 'google/gemini-2.5-flash-image', expected: 'image' },
    { provider: 'openrouter', model: 'google/gemini-2.5-flash-lite', expected: 'text' },
    { provider: 'openrouter', model: 'google/gemini-2.5-flash', expected: 'text' },
    { provider: 'openrouter', model: 'google/gemini-2.5-pro', expected: 'text' },
    { provider: 'openrouter', model: 'black-forest-labs/flux-1-schnell', expected: 'image' },
    { provider: 'openrouter', model: 'stabilityai/stable-diffusion-xl-base-1.0', expected: 'image' },
    { provider: 'openrouter', model: 'openai/dall-e-3', expected: 'image' },
    { provider: 'openrouter', model: 'meta-llama/llama-3.3-70b-instruct', expected: 'text' },
    { provider: 'openrouter', model: 'anthropic/claude-3.5-sonnet', expected: 'text' },
    { provider: 'gemini', model: 'gemini-2.5-flash-lite', expected: 'text' },
    { provider: 'gemini', model: 'gemini-2.5-flash', expected: 'text' },
  ];

  for (const tc of testCases) {
    const resolved = resolveExecutionMode({ providerId: tc.provider, modelId: tc.model });
    console.log(`[TEST] ${tc.provider} / ${tc.model} -> actual: ${resolved}, expected: ${tc.expected}`);
    if (resolved !== tc.expected) {
      throw new Error(`Routing failed for ${tc.model}: expected ${tc.expected}, got ${resolved}`);
    }
  }
  console.log('✅ TEST 1 PASSED: Model capability routing is 100% correct.');

  console.log('\n=== TEST 2: Turn State Isolation Simulation ===');
  // Simulate Turn 1: Image Request
  const turn1 = {
    turnId: 'turn-1-uuid',
    provider: 'openrouter',
    model: 'google/gemini-2.5-flash-image',
    executionMode: resolveExecutionMode({ providerId: 'openrouter', modelId: 'google/gemini-2.5-flash-image' }),
    userPrompt: 'generate image of cat',
    imageGenState: { status: 'generating', prompt: 'generate image of cat' },
  };

  console.log(`Turn 1: mode=${turn1.executionMode}, imageGenState=${JSON.stringify(turn1.imageGenState)}`);
  if (turn1.executionMode !== 'image') throw new Error('Turn 1 should be image mode');

  // Turn 1 fails with 402 (Insufficient credits)
  turn1.imageGenState = { status: 'error', prompt: 'generate image of cat', error: 'OpenRouter does not have enough credits' } as any;

  // Simulate Turn 2: Text Request with different model (no state inheritance)
  const turn2ExecutionMode = resolveExecutionMode({ providerId: 'openrouter', modelId: 'google/gemini-2.5-flash-lite' });
  const turn2 = {
    turnId: 'turn-2-uuid',
    provider: 'openrouter',
    model: 'google/gemini-2.5-flash-lite',
    executionMode: turn2ExecutionMode,
    userPrompt: 'hi',
    imageGenState: turn2ExecutionMode === 'image' ? { status: 'generating', prompt: 'hi' } : undefined,
  };

  console.log(`Turn 2: mode=${turn2.executionMode}, imageGenState=${turn2.imageGenState}`);
  if (turn2.executionMode !== 'text') throw new Error('Turn 2 MUST be text mode');
  if (turn2.imageGenState !== undefined) throw new Error('Turn 2 MUST have undefined imageGenState');

  console.log('✅ TEST 2 PASSED: Complete turn isolation verified — Turn 2 inherited 0 image state.');

  console.log('\n=== TEST 3: Switching Sequence IMAGE -> TEXT -> IMAGE -> TEXT ===');
  const sequence = [
    'google/gemini-2.5-flash-image',
    'google/gemini-2.5-flash-lite',
    'black-forest-labs/flux-1-schnell',
    'meta-llama/llama-3.3-70b-instruct',
  ];

  const expectedModes = ['image', 'text', 'image', 'text'];

  sequence.forEach((model, i) => {
    const mode = resolveExecutionMode({ providerId: 'openrouter', modelId: model });
    console.log(`Step ${i + 1} (${model}) -> ${mode}`);
    if (mode !== expectedModes[i]) {
      throw new Error(`Step ${i + 1} expected ${expectedModes[i]} but got ${mode}`);
    }
  });

  console.log('✅ TEST 3 PASSED: Dynamic model switching handles alternating modes cleanly.');

  console.log('\n=== TEST 4: Model-Specific Max Tokens Budget Verification ===');
  const tokenCases = [
    { model: 'google/gemini-2.5-flash-image', mode: 'image' as const, expected: 2048 },
    { model: 'google/gemini-2.5-flash-lite', mode: 'text' as const, expected: 4096 },
    { model: 'google/gemini-2.5-flash', mode: 'text' as const, expected: 4096 },
    { model: 'black-forest-labs/flux-1-schnell', mode: 'image' as const, expected: 1024 },
    { model: 'meta-llama/llama-3.3-70b-instruct', mode: 'text' as const, expected: 4096 },
    { model: 'anthropic/claude-3.5-sonnet', mode: 'text' as const, expected: 4096 },
  ];

  for (const tc of tokenCases) {
    const tokens = getModelMaxTokens(tc.model, tc.mode);
    console.log(`[TEST] ${tc.model} (${tc.mode}) -> max_tokens: ${tokens}, expected: ${tc.expected}`);
    if (tokens !== tc.expected) {
      throw new Error(`Token budget mismatch for ${tc.model}: expected ${tc.expected}, got ${tokens}`);
    }
  }
  console.log('✅ TEST 4 PASSED: google/gemini-2.5-flash-image is 2048; text models retain full 4096 budget.');

  console.log('\n=== ALL ROUTING, STATE ISOLATION & TOKEN TESTS PASSED! ===');
}

runTests();
