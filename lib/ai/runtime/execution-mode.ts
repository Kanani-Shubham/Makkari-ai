/**
 * MAKKARI AI — Execution Mode & Model Capability Router
 *
 * ARCHITECTURAL CONTRACT:
 * Resolves whether a turn should execute in 'image' or 'text' mode.
 * Single source of truth across UI, API routes, and Provider adapters.
 *
 * Guarantees:
 * - google/gemini-2.5-flash-image -> 'image'
 * - google/gemini-2.5-flash-lite -> 'text' (NEVER image)
 * - State does NOT leak between turns.
 */

export type ExecutionMode = 'image' | 'text';

export interface ExecutionModeParams {
  providerId?: string;
  modelId?: string;
  capabilities?: {
    imageGeneration?: boolean;
    text?: boolean;
    [key: string]: unknown;
  };
  userPrompt?: string;
}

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

/**
 * Resolves the deterministic execution mode ('image' | 'text') for a given provider + model.
 */
export function resolveExecutionMode(params: ExecutionModeParams): ExecutionMode {
  const { providerId = '', modelId = '', capabilities } = params;
  const lowerModel = modelId.toLowerCase().trim();

  // 1. Puter provider image routing
  if (providerId.toLowerCase() === 'puter') {
    console.log(`[MODEL_ROUTE] provider=puter model=${modelId} executionMode=image (Puter image provider)`);
    return 'image';
  }

  // 2. Explicit exclusion check (e.g. gemini-2.5-flash-lite must NEVER be image)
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

  const mode: ExecutionMode = isImageModel ? 'image' : 'text';
  console.log(`[MODEL_ROUTE] provider=${providerId} model=${modelId} executionMode=${mode}`);
  return mode;
}

/**
 * Resolves the appropriate model-specific max_tokens budget.
 *
 * - google/gemini-2.5-flash-image -> 2048 (budget optimization for OpenRouter credits)
 * - flux models -> 1024
 * - other image models -> 2048
 * - normal text models -> 4096 (preserving existing standard text generation limits)
 */
export function getModelMaxTokens(modelId: string, executionMode?: ExecutionMode): number {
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
