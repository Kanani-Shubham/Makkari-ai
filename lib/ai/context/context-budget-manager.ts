import { ProviderId } from '../types';

/**
 * Makkari AI — Context Budget Manager
 * Adaptively manages prompt and context tokens based on:
 * - Model request & context limits
 * - Conversation history size
 * - Tool definition overhead
 * - File attachment size & structure
 */

export interface ContextBudgetAssessment {
  modelLimitTokens: number;
  safeInputBudgetTokens: number;
  estimatedPromptTokens: number;
  fileStrategy: 'compact' | 'retrieval' | 'full';
  isOversized: boolean;
}

// Known per-request token limits (especially for strict free-tier rate/request caps)
const PROVIDER_MODEL_LIMITS: Record<string, number> = {
  // Groq per-request caps
  'groq/openai/gpt-oss-120b': 8000,
  'groq/openai/gpt-oss-20b': 16000,
  'groq/llama-3.1-8b-instant': 64000,
  'groq/deepseek-r1-distill-llama-70b': 32000,
  // NVIDIA NIM endpoints (typically 128k context)
  'nvidia/openai/gpt-oss-20b': 128000,
  'nvidia/meta/llama-3.3-70b-instruct': 128000,
  'nvidia/meta/llama-3.1-70b-instruct': 128000,
  'nvidia/nvidia/nemotron-4-340b-instruct': 128000,
  'nvidia/nvidia/nemotron-3-nano-omni-30b-a3b-reasoning': 128000,
  'nvidia/nvidia/nemotron-3.5-lightning-30b-a3b': 128000,
  // Gemini (1M context)
  'gemini/gemini-2.0-flash': 1000000,
  'gemini/gemini-2.0-flash-lite': 1000000,
  'gemini/gemini-3.1-flash-lite-preview': 1000000,
  'gemini/gemini-3.7-flash': 1000000,
  'gemini/gemini-3.1-pro-preview': 2000000,
  // OpenAI
  'openai/gpt-4o': 128000,
  'openai/gpt-4o-mini': 128000,
  // Anthropic
  'anthropic/claude-3-5-sonnet-latest': 200000,
};

export class ContextBudgetManager {
  /**
   * Fast, conservative token estimation
   * English text ~ 4 chars/token; JSON/Code ~ 3.2 chars/token
   */
  public static estimateTokens(text: string): number {
    if (!text) return 0;
    const isCodeOrJson = text.includes('{') || text.includes(';') || text.includes('":');
    const divisor = isCodeOrJson ? 3.3 : 3.8;
    return Math.ceil(text.length / divisor);
  }

  /**
   * Resolves safe budget and file strategy for a turn
   */
  public static assessBudget(options: {
    providerId: ProviderId;
    modelId: string;
    systemPrompt: string;
    conversationText: string;
    hasAttachments: boolean;
    forcedStrategy?: 'compact' | 'retrieval' | 'full';
  }): ContextBudgetAssessment {
    const { providerId, modelId, systemPrompt, conversationText, hasAttachments, forcedStrategy } = options;

    const key = `${providerId}/${modelId}`;
    const defaultLimit =
      providerId === 'gemini'
        ? 1000000
        : providerId === 'nvidia'
        ? 128000
        : providerId === 'openrouter'
        ? 128000
        : providerId === 'groq'
        ? 16000
        : 64000;

    const modelLimit = PROVIDER_MODEL_LIMITS[key] || defaultLimit;

    // Reserve 20% of the limit for reasoning / output tokens
    const safeInputBudgetTokens = Math.max(2000, Math.floor(modelLimit * 0.8));

    const promptTokens = this.estimateTokens(systemPrompt);
    const convTokens = this.estimateTokens(conversationText);
    const estimatedTotal = promptTokens + convTokens;

    if (forcedStrategy) {
      return {
        modelLimitTokens: modelLimit,
        safeInputBudgetTokens,
        estimatedPromptTokens: estimatedTotal,
        fileStrategy: forcedStrategy,
        isOversized: estimatedTotal > safeInputBudgetTokens,
      };
    }

    const isTightModel = modelLimit <= 8000;
    const exceedsBudget = estimatedTotal > safeInputBudgetTokens * 0.8;

    const fileStrategy: 'compact' | 'retrieval' | 'full' =
      !hasAttachments
        ? 'compact'
        : isTightModel || exceedsBudget
        ? 'retrieval'
        : 'full';

    console.log(
      `[CONTEXT_BUDGET] provider=${providerId} model=${modelId} limit=${modelLimit} estTokens=${estimatedTotal} safeBudget=${safeInputBudgetTokens} strategy=${fileStrategy}`
    );

    return {
      modelLimitTokens: modelLimit,
      safeInputBudgetTokens,
      estimatedPromptTokens: estimatedTotal,
      fileStrategy,
      isOversized: estimatedTotal > safeInputBudgetTokens,
    };
  }
}
