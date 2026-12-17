// Pure JS verification script for model routing and token budget resolution

const KNOWN_IMAGE_MODEL_PATTERNS = [
  /\/.*-image$/i,
  /\/.*image.*$/i,
  /gemini-.*-image/i,
  /imagen/i,
  /flux/i,
  /dall-e/i,
  /recraft/i,
  /stable-diffusion/i,
  /sdxl/i,
  /midjourney/i,
];

const KNOWN_TEXT_EXCLUSIONS = [
  /gemini-.*-lite/i,
  /flash-lite/i,
  /flash-8b/i,
  /llama/i,
  /claude/i,
  /deepseek/i,
  /mistral/i,
  /qwen/i,
  /gemma/i,
];

function resolveExecutionMode(params) {
  const { providerId = '', modelId = '', capabilities } = params;
  const lowerModel = modelId.toLowerCase().trim();

  // 1. Explicit exclusion check (e.g. gemini-2.5-flash-lite must NEVER be image)
  const isExplicitText = KNOWN_TEXT_EXCLUSIONS.some((pattern) => pattern.test(lowerModel));
  if (isExplicitText && !lowerModel.includes('image')) {
    console.log(`[MODEL_ROUTE] provider=${providerId} model=${modelId} executionMode=text (explicit text exclusion)`);
    return 'text';
  }

  // 2. Capability-based check if model metadata provides it
  if (capabilities && typeof capabilities.imageGeneration === 'boolean') {
    const mode = capabilities.imageGeneration ? 'image' : 'text';
    console.log(`[MODEL_ROUTE] provider=${providerId} model=${modelId} executionMode=${mode} (from capabilities.imageGeneration)`);
    return mode;
  }

  // 3. Known image model pattern matching
  const isImageModel = KNOWN_IMAGE_MODEL_PATTERNS.some((pattern) => pattern.test(lowerModel));

  const mode = isImageModel ? 'image' : 'text';
  console.log(`[MODEL_ROUTE] provider=${providerId} model=${modelId} executionMode=${mode}`);
  return mode;
}

function getModelMaxTokens(modelId, executionMode) {
  const lowerModel = modelId.toLowerCase().trim();

  if (lowerModel === 'google/gemini-2.5-flash-image' || lowerModel.includes('gemini-2.5-flash-image')) {
    return 2048;
  }

  if (lowerModel.includes('flux')) {
    return 1024;
  }

  const mode = executionMode || resolveExecutionMode({ modelId });
  if (mode === 'image') {
    return 2048;
  }

  return 4096;
}

console.log('=== TEST 1: Model Capability Routing ===');
const testCases = [
  { provider: 'openrouter', model: 'google/gemini-2.5-flash-image', expected: 'image' },
  { provider: 'openrouter', model: 'google/gemini-2.5-flash-lite', expected: 'text' },
  { provider: 'openrouter', model: 'google/gemini-2.5-flash', expected: 'text' },
  { provider: 'openrouter', model: 'black-forest-labs/flux-1-schnell', expected: 'image' },
  { provider: 'openrouter', model: 'meta-llama/llama-3.3-70b-instruct', expected: 'text' },
];

for (const tc of testCases) {
  const mode = resolveExecutionMode({ providerId: tc.provider, modelId: tc.model });
  if (mode !== tc.expected) throw new Error(`Routing failed for ${tc.model}`);
}
console.log('✅ TEST 1 PASSED');

console.log('\n=== TEST 2: Model-Specific Max Tokens Configuration ===');
const tokenCases = [
  { model: 'google/gemini-2.5-flash-image', mode: 'image', expected: 2048 },
  { model: 'google/gemini-2.5-flash-lite', mode: 'text', expected: 4096 },
  { model: 'google/gemini-2.5-flash', mode: 'text', expected: 4096 },
  { model: 'black-forest-labs/flux-1-schnell', mode: 'image', expected: 1024 },
  { model: 'meta-llama/llama-3.3-70b-instruct', mode: 'text', expected: 4096 },
];

for (const tc of tokenCases) {
  const maxTokens = getModelMaxTokens(tc.model, tc.mode);
  console.log(`[TEST] ${tc.model} (${tc.mode}) -> max_tokens: ${maxTokens} (expected: ${tc.expected})`);
  if (maxTokens !== tc.expected) throw new Error(`Token mismatch for ${tc.model}`);
}
console.log('✅ TEST 2 PASSED: google/gemini-2.5-flash-image sends 2048; text models send 4096.');

console.log('\n🎉 ALL TESTS PASSED SUCCESSFULLY!');
