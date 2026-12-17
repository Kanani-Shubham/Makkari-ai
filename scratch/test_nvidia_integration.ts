import assert from 'assert';
import { getAIProvider } from '../lib/ai/adapter';
import { NvidiaProviderAdapter } from '../lib/ai/providers/nvidia';
import { AI_PROVIDERS_CONFIG } from '../lib/ai/provider-registry';
import { CANONICAL_FALLBACK_MODELS } from '../lib/ai/discovery-service';
import { INITIAL_PROVIDERS_STATE } from '../lib/store/use-model-store';
import { ModelCapabilitiesRegistry } from '../lib/ai/providers/capabilities';
import { parseNvidiaModelMetadata, NvidiaModelDiscovery } from '../lib/ai/discovery/nvidia-discovery';

async function runNvidiaTests() {
  console.log('=== MAKKARI NVIDIA INTEGRATION TEST SUITE ===\n');

  // Test 1: Provider Config
  console.log('Test 1: Provider Registry Configuration');
  const nvidiaConfig = AI_PROVIDERS_CONFIG.nvidia;
  assert(nvidiaConfig, 'AI_PROVIDERS_CONFIG.nvidia must be defined');
  assert.strictEqual(nvidiaConfig.id, 'nvidia', 'Provider ID must be "nvidia"');
  assert.strictEqual(nvidiaConfig.name, 'NVIDIA', 'Display name must be "NVIDIA"');
  assert.strictEqual(nvidiaConfig.type, 'cloud', 'Type must be "cloud"');
  console.log('✓ Test 1 Passed: AI_PROVIDERS_CONFIG.nvidia configured correctly.');

  // Test 2: Adapter Registration
  console.log('Test 2: Adapter Registration in getAIProvider');
  const adapter = getAIProvider('nvidia') as NvidiaProviderAdapter;
  assert(adapter instanceof NvidiaProviderAdapter, 'getAIProvider("nvidia") must return NvidiaProviderAdapter');
  assert.strictEqual(adapter.name, 'NVIDIA');
  assert.strictEqual(adapter.providerKey, 'nvidia');
  console.log('✓ Test 2 Passed: getAIProvider("nvidia") successfully resolves NvidiaProviderAdapter.');

  // Test 3: Model Name and Publisher Parsing
  console.log('Test 3: Model Name & Publisher Parsing');
  const gptOss = parseNvidiaModelMetadata('openai/gpt-oss-20b');
  assert.strictEqual(gptOss.publisher, 'OpenAI', 'Publisher should be OpenAI');
  assert.strictEqual(gptOss.displayName, 'GPT-OSS 20B', 'Display name should be GPT-OSS 20B');

  const glm = parseNvidiaModelMetadata('z-ai/glm-5.3');
  assert.strictEqual(glm.publisher, 'Z.ai', 'Publisher should be Z.ai');
  assert.strictEqual(glm.displayName, 'GLM 5.3', 'Display name should be GLM 5.3');

  const gemma = parseNvidiaModelMetadata('google/gemma-4-31b-it');
  assert.strictEqual(gemma.publisher, 'Google', 'Publisher should be Google');
  assert.strictEqual(gemma.displayName, 'Gemma 4 31B IT', 'Display name should be Gemma 4 31B IT');

  const nemotron = parseNvidiaModelMetadata('nvidia/nemotron-3.5-lightning-30b-a3b');
  assert.strictEqual(nemotron.publisher, 'NVIDIA', 'Publisher should be NVIDIA');
  assert.strictEqual(nemotron.displayName, 'Nemotron 3.5 Lightning 30B A3B', 'Display name should be Nemotron 3.5 Lightning 30B A3B');
  console.log('✓ Test 3 Passed: Accurate publisher and display name parsing verified.');

  // Test 4: Dynamic Discovery Fallback & Filtering
  console.log('Test 4: NvidiaModelDiscovery');
  const discovery = new NvidiaModelDiscovery();
  const models = await discovery.discoverModels({});
  assert(Array.isArray(models) && models.length > 0, 'Discovery must return models array');
  const hasGptOss = models.some((m) => m.id === 'openai/gpt-oss-20b');
  assert(hasGptOss, 'Catalog must contain openai/gpt-oss-20b');
  const gptModel = models.find((m) => m.id === 'openai/gpt-oss-20b')!;
  assert.strictEqual(gptModel.capabilities.reasoning, true, 'GPT-OSS 20B must have reasoning: true');
  assert.strictEqual(gptModel.capabilities.tools, true, 'GPT-OSS 20B must have tools: true');
  assert.strictEqual(gptModel.badge, 'Fast Reasoning', 'Reasoning badge applied');
  console.log(`✓ Test 4 Passed: Model discovery returns ${models.length} valid models.`);

  // Test 5: Capabilities Registry
  console.log('Test 5: ModelCapabilitiesRegistry');
  const caps = ModelCapabilitiesRegistry.getCapabilities('nvidia', 'openai/gpt-oss-20b');
  assert.strictEqual(caps.streaming, true);
  assert.strictEqual(caps.tools, true);
  assert.strictEqual(caps.contextWindow, 128000);
  console.log('✓ Test 5 Passed: Capabilities registry resolves NVIDIA models accurately.');

  // Test 6: Health Check
  console.log('Test 6: Health Check without Key');
  const healthWithoutKey = await adapter.healthCheck();
  assert.strictEqual(healthWithoutKey.status, 'not_configured');
  console.log('✓ Test 6 Passed: Health check handles missing key safely.');

  // Test 7: Existing Providers Regression Check
  console.log('Test 7: Existing Providers Regression Check');
  const existingProviders = ['gemini', 'groq', 'openrouter', 'openai', 'anthropic', 'ollama', 'puter'] as const;
  for (const p of existingProviders) {
    assert(getAIProvider(p), `Existing provider ${p} must remain active`);
    assert(AI_PROVIDERS_CONFIG[p], `Existing config ${p} must remain active`);
    assert(INITIAL_PROVIDERS_STATE[p], `Existing store state ${p} must remain active`);
    assert(CANONICAL_FALLBACK_MODELS[p], `Existing fallback models for ${p} must remain active`);
  }
  console.log('✓ Test 7 Passed: All 7 existing providers remain fully intact and operational.');

  console.log('\n=== ALL NVIDIA INTEGRATION TESTS PASSED SUCCESSFULLY! ===');
}

runNvidiaTests().catch((err) => {
  console.error('Test Suite Failed:', err);
  process.exit(1);
});
