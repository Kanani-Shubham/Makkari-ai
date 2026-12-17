import assert from 'assert';
import { PUTER_IMAGE_MODELS, PuterAdapter } from '../lib/ai/providers/puter';
import { resolveExecutionMode } from '../lib/ai/runtime/execution-mode';
import { getProviderModels, CANONICAL_FALLBACK_MODELS } from '../lib/ai/discovery-service';
import { getAIProvider } from '../lib/ai/adapter';
import { AI_PROVIDERS_CONFIG } from '../lib/ai/provider-registry';

async function runPuterTests() {
  console.log('===============================================================');
  console.log('MAKKARI AI — PUTER.JS INTEGRATION ACCEPTANCE TESTS');
  console.log('===============================================================\n');

  // Test 1: Provider Registry Integrity
  console.log('Test 1: Provider Registry Configuration');
  assert.strictEqual(AI_PROVIDERS_CONFIG.puter.id, 'puter');
  assert.strictEqual(AI_PROVIDERS_CONFIG.puter.defaultModelId, 'google/gemini-2.5-flash-image');
  assert.strictEqual(AI_PROVIDERS_CONFIG.puter.type, 'cloud');
  console.log('✓ Test 1 Passed: AI_PROVIDERS_CONFIG.puter registered correctly.');

  // Test 2: Adapter Resolution
  console.log('\nTest 2: Adapter Registry Resolution');
  const adapter = getAIProvider('puter');
  assert(adapter instanceof PuterAdapter, 'getAIProvider("puter") must return instance of PuterAdapter');
  assert.strictEqual(adapter.providerKey, 'puter');
  assert.strictEqual(adapter.name, 'Puter');
  console.log('✓ Test 2 Passed: getAIProvider("puter") resolves PuterAdapter.');

  // Test 3: Model Capabilities & Discovery
  console.log('\nTest 3: Puter Image Models & Capability Metadata');
  const discovered = await adapter.discoverModels();
  assert(discovered.length >= 8, `Expected at least 8 models, got ${discovered.length}`);

  const nanoBanana = discovered.find((m) => m.id === 'google/gemini-2.5-flash-image');
  assert(nanoBanana, 'Nano banana (google/gemini-2.5-flash-image) must exist in Puter models');
  assert.strictEqual(nanoBanana?.capabilities.imageGeneration, true);
  assert.strictEqual(nanoBanana?.providerId, 'puter');

  const gptImage2 = discovered.find((m) => m.id === 'openai/gpt-image-2');
  assert(gptImage2, 'GPT Image 2 must exist in Puter models');
  assert.strictEqual(gptImage2?.capabilities.imageGeneration, true);

  const imagen4 = discovered.find((m) => m.id === 'google/imagen-4.0-fast');
  assert(imagen4, 'Imagen 4 Fast must exist in Puter models');
  console.log(`✓ Test 3 Passed: ${discovered.length} Puter image models verified with correct capabilities.`);

  // Test 4: Discovery Service Fallback & Cache
  console.log('\nTest 4: Discovery Service Integration');
  const modelsFromService = await getProviderModels('puter');
  assert.strictEqual(modelsFromService.length, CANONICAL_FALLBACK_MODELS.puter.length);
  assert.strictEqual(modelsFromService[0].id, 'google/gemini-2.5-flash-image');
  console.log('✓ Test 4 Passed: getProviderModels("puter") returns canonical models.');

  // Test 5: Execution Mode Determination
  console.log('\nTest 5: Execution Mode Determination for Puter');
  for (const m of PUTER_IMAGE_MODELS) {
    const mode = resolveExecutionMode({ providerId: 'puter', modelId: m.id });
    assert.strictEqual(mode, 'image', `Expected mode 'image' for Puter model ${m.id}`);
  }
  console.log('✓ Test 5 Passed: All Puter models resolve deterministically to executionMode: "image".');

  // Test 6: Error Normalization
  console.log('\nTest 6: Puter Error Normalization');
  const testErrors = [
    { raw: { code: 'AUTH_REQUIRED', message: 'User not signed in' }, expectedCode: 'AUTH_REQUIRED', expectedStatus: 401 },
    { raw: { message: 'Puter monthly allowance exceeded' }, expectedCode: 'USER_QUOTA_EXHAUSTED', expectedStatus: 402 },
    { raw: { message: 'Too many requests / 429' }, expectedCode: 'RATE_LIMITED', expectedStatus: 429 },
    { raw: { message: 'Model not found on Puter' }, expectedCode: 'MODEL_UNAVAILABLE', expectedStatus: 404 },
    { raw: { message: 'Prompt violated safety policy' }, expectedCode: 'SAFETY_REJECTED', expectedStatus: 400 },
    { raw: new Error('Failed to fetch from network'), expectedCode: 'NETWORK_ERROR', expectedStatus: 0 },
  ];

  for (const tc of testErrors) {
    const normalized = adapter.normalizeError(tc.raw);
    assert.strictEqual(normalized.code, tc.expectedCode, `Error code mismatch for ${JSON.stringify(tc.raw)}`);
    assert.strictEqual(normalized.status, tc.expectedStatus, `Error status mismatch for ${JSON.stringify(tc.raw)}`);
    assert(normalized.userMessage && normalized.userMessage.length > 0, 'User message must not be empty');
  }
  console.log('✓ Test 6 Passed: All Puter error classes correctly normalized.');

  // Test 7: Non-Regress Existing Providers
  console.log('\nTest 7: Verification of Non-Regression for Existing Providers');
  assert(getAIProvider('openrouter'), 'OpenRouter must remain active');
  assert(getAIProvider('gemini'), 'Google Gemini must remain active');
  assert(getAIProvider('ollama'), 'Ollama must remain active');
  assert(getAIProvider('groq'), 'Groq must remain active');
  assert(getAIProvider('anthropic'), 'Anthropic must remain active');
  console.log('✓ Test 7 Passed: All existing providers intact.');

  console.log('\n===============================================================');
  console.log('ALL PUTER INTEGRATION TESTS PASSED SUCCESSFULLY ✅');
  console.log('===============================================================');
}

runPuterTests().catch((err) => {
  console.error('Puter test failure:', err);
  process.exit(1);
});
