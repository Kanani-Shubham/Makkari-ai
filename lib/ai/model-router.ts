/**
 * Makkari AI — Model Capability Registry & Intelligent Router
 * Routes tasks to optimal models based on task complexity, context size,
 * file analysis needs, and capability requirements.
 */

import { ProviderId } from './types';

export type ModelQualityTier = 'ultra' | 'strong' | 'fast';

export interface ModelCapabilityProfile {
  id: string;
  providerId: ProviderId;
  name: string;
  qualityTier: ModelQualityTier;
  contextWindow: number;
  supportsTools: boolean;
  supportsVision: boolean;
  supportsReasoning: boolean;
  isLite: boolean;
}

export const KNOWN_MODEL_PROFILES: Record<string, ModelCapabilityProfile> = {
  // Gemini
  'gemini-2.0-flash': {
    id: 'gemini-2.0-flash',
    providerId: 'gemini',
    name: 'Gemini 2.0 Flash',
    qualityTier: 'strong',
    contextWindow: 1048576,
    supportsTools: true,
    supportsVision: true,
    supportsReasoning: true,
    isLite: false,
  },
  'gemini-2.5-flash': {
    id: 'gemini-2.5-flash',
    providerId: 'gemini',
    name: 'Gemini 2.5 Flash',
    qualityTier: 'ultra',
    contextWindow: 1048576,
    supportsTools: true,
    supportsVision: true,
    supportsReasoning: true,
    isLite: false,
  },
  'gemini-2.0-flash-lite': {
    id: 'gemini-2.0-flash-lite',
    providerId: 'gemini',
    name: 'Gemini 2.0 Flash Lite',
    qualityTier: 'fast',
    contextWindow: 1048576,
    supportsTools: true,
    supportsVision: true,
    supportsReasoning: false,
    isLite: true,
  },
  'gemini-flash-lite-latest': {
    id: 'gemini-flash-lite-latest',
    providerId: 'gemini',
    name: 'Gemini Flash Lite Latest',
    qualityTier: 'fast',
    contextWindow: 1048576,
    supportsTools: true,
    supportsVision: true,
    supportsReasoning: false,
    isLite: true,
  },
  // Groq
  'openai/gpt-oss-120b': {
    id: 'openai/gpt-oss-120b',
    providerId: 'groq',
    name: 'GPT-OSS 120B',
    qualityTier: 'strong',
    contextWindow: 128000,
    supportsTools: true,
    supportsVision: false,
    supportsReasoning: true,
    isLite: false,
  },
  'openai/gpt-oss-20b': {
    id: 'openai/gpt-oss-20b',
    providerId: 'groq',
    name: 'GPT-OSS 20B',
    qualityTier: 'fast',
    contextWindow: 128000,
    supportsTools: true,
    supportsVision: false,
    supportsReasoning: true,
    isLite: false,
  },
  'llama-3.1-8b-instant': {
    id: 'llama-3.1-8b-instant',
    providerId: 'groq',
    name: 'Llama 3.1 8B Instant',
    qualityTier: 'fast',
    contextWindow: 128000,
    supportsTools: true,
    supportsVision: false,
    supportsReasoning: false,
    isLite: true,
  },
  // OpenAI
  'gpt-4o': {
    id: 'gpt-4o',
    providerId: 'openai',
    name: 'GPT-4o',
    qualityTier: 'ultra',
    contextWindow: 128000,
    supportsTools: true,
    supportsVision: true,
    supportsReasoning: true,
    isLite: false,
  },
  'gpt-4o-mini': {
    id: 'gpt-4o-mini',
    providerId: 'openai',
    name: 'GPT-4o Mini',
    qualityTier: 'fast',
    contextWindow: 128000,
    supportsTools: true,
    supportsVision: true,
    supportsReasoning: false,
    isLite: true,
  },
  // OpenRouter Verified Free Ecosystem
  'nvidia/nemotron-3-ultra-550b-a55b:free': {
    id: 'nvidia/nemotron-3-ultra-550b-a55b:free',
    providerId: 'openrouter',
    name: 'NVIDIA: Nemotron 3 Ultra (free)',
    qualityTier: 'ultra',
    contextWindow: 1048576,
    supportsTools: true,
    supportsVision: false,
    supportsReasoning: true,
    isLite: false,
  },
  'nvidia/nemotron-3.5-lightning:free': {
    id: 'nvidia/nemotron-3.5-lightning:free',
    providerId: 'openrouter',
    name: 'NVIDIA: Nemotron 3.5 Lightning (free)',
    qualityTier: 'strong',
    contextWindow: 1048576,
    supportsTools: true,
    supportsVision: false,
    supportsReasoning: true,
    isLite: false,
  },
  'nvidia/nemotron-3-super-120b-a12b:free': {
    id: 'nvidia/nemotron-3-super-120b-a12b:free',
    providerId: 'openrouter',
    name: 'NVIDIA: Nemotron 3 Super (free)',
    qualityTier: 'strong',
    contextWindow: 262144,
    supportsTools: true,
    supportsVision: false,
    supportsReasoning: true,
    isLite: false,
  },
  'poolside/laguna-s-2.1:free': {
    id: 'poolside/laguna-s-2.1:free',
    providerId: 'openrouter',
    name: 'Poolside: Laguna S 2.1 (free)',
    qualityTier: 'strong',
    contextWindow: 262144,
    supportsTools: true,
    supportsVision: false,
    supportsReasoning: true,
    isLite: false,
  },
  'poolside/laguna-xs-2.1:free': {
    id: 'poolside/laguna-xs-2.1:free',
    providerId: 'openrouter',
    name: 'Poolside: Laguna XS 2.1 (free)',
    qualityTier: 'fast',
    contextWindow: 262144,
    supportsTools: true,
    supportsVision: false,
    supportsReasoning: true,
    isLite: true,
  },
  'inclusionai/ling-3.0-flash-sante:free': {
    id: 'inclusionai/ling-3.0-flash-sante:free',
    providerId: 'openrouter',
    name: 'inclusionAI: Ling 3.0 Flash Sante (free)',
    qualityTier: 'fast',
    contextWindow: 262144,
    supportsTools: true,
    supportsVision: false,
    supportsReasoning: true,
    isLite: true,
  },
  'inclusionai/ling-3.0-flash:free': {
    id: 'inclusionai/ling-3.0-flash:free',
    providerId: 'openrouter',
    name: 'inclusionAI: Ling 3.0 Flash (free)',
    qualityTier: 'fast',
    contextWindow: 262144,
    supportsTools: true,
    supportsVision: false,
    supportsReasoning: false,
    isLite: true,
  },
  'inclusionai/ling-3.1-flash': {
    id: 'inclusionai/ling-3.1-flash',
    providerId: 'openrouter',
    name: 'inclusionAI: Ling 3.1 Flash',
    qualityTier: 'fast',
    contextWindow: 262144,
    supportsTools: true,
    supportsVision: false,
    supportsReasoning: true,
    isLite: true,
  },
  'thinkingmachines/inkling:free': {
    id: 'thinkingmachines/inkling:free',
    providerId: 'openrouter',
    name: 'Thinking Machines: Inkling (free)',
    qualityTier: 'strong',
    contextWindow: 1048576,
    supportsTools: true,
    supportsVision: true,
    supportsReasoning: true,
    isLite: false,
  },
  'thinkingmachines/inkling-small:free': {
    id: 'thinkingmachines/inkling-small:free',
    providerId: 'openrouter',
    name: 'Thinking Machines: Inkling Small (free)',
    qualityTier: 'fast',
    contextWindow: 1048576,
    supportsTools: true,
    supportsVision: true,
    supportsReasoning: false,
    isLite: true,
  },
  'apodex/apodex-1.1-mini:free': {
    id: 'apodex/apodex-1.1-mini:free',
    providerId: 'openrouter',
    name: 'Apodex: Apodex 1.1 Mini (free)',
    qualityTier: 'fast',
    contextWindow: 262144,
    supportsTools: true,
    supportsVision: false,
    supportsReasoning: true,
    isLite: true,
  },
  'cohere/north-mini-code:free': {
    id: 'cohere/north-mini-code:free',
    providerId: 'openrouter',
    name: 'Cohere: North Mini Code (free)',
    qualityTier: 'strong',
    contextWindow: 256000,
    supportsTools: true,
    supportsVision: false,
    supportsReasoning: true,
    isLite: false,
  },
  'anthropic/claude-3.5-sonnet': {
    id: 'anthropic/claude-3.5-sonnet',
    providerId: 'openrouter',
    name: 'Claude 3.5 Sonnet (OpenRouter)',
    qualityTier: 'ultra',
    contextWindow: 200000,
    supportsTools: true,
    supportsVision: true,
    supportsReasoning: true,
    isLite: false,
  },
};

export class ModelRouter {
  /**
   * Resolves the most capable model for a document intelligence request.
   * If the user or system defaults to a 'lite' model for a deep document understanding task,
   * upgrade to a strong tier model within the same provider family.
   */
  public static resolveModelForTask(options: {
    requestedModelId: string;
    providerId: ProviderId;
    hasAttachments: boolean;
    taskType?: string;
    isSimpleWordsMode?: boolean;
  }): {
    modelId: string;
    upgradedFromLite: boolean;
    reason?: string;
  } {
    const { requestedModelId, providerId, hasAttachments, taskType } = options;

    // 1. Safe deprecation handling: Dots3-Note Preview retired Sept 30, 2026
    if (
      providerId === 'openrouter' &&
      (requestedModelId.includes('dots-3-note') || requestedModelId.includes('dots3-note'))
    ) {
      console.warn(
        `[MODEL_ROUTER] Retired OpenRouter model "${requestedModelId}" detected. Rerouting to verified active free flagship "nvidia/nemotron-3-ultra-550b-a55b:free"`
      );
      return {
        modelId: 'nvidia/nemotron-3-ultra-550b-a55b:free',
        upgradedFromLite: false,
        reason: 'Dots3-Note Preview retired Sept 30, 2026. Migrated to NVIDIA Nemotron 3 Ultra (free).',
      };
    }

    if (!hasAttachments) {
      return { modelId: requestedModelId, upgradedFromLite: false };
    }

    const isDeepTask =
      taskType === 'project_understanding' ||
      taskType === 'simple_explanation' ||
      taskType === 'technical_deep_dive' ||
      taskType === 'technology_extraction';

    // Check if the requested model is a known lightweight model
    const isGeminiLite =
      requestedModelId.includes('lite') ||
      requestedModelId.includes('flash-lite') ||
      requestedModelId === 'gemini-1.5-flash-8b';

    if (providerId === 'gemini' && isGeminiLite && isDeepTask) {
      console.log(
        `[MODEL_ROUTER] Upgrading lightweight model "${requestedModelId}" to "gemini-2.0-flash" for deep document understanding`
      );
      return {
        modelId: 'gemini-2.0-flash',
        upgradedFromLite: true,
        reason: 'Upgraded from lite model to Gemini 2.0 Flash for comprehensive document analysis.',
      };
    }

    if (providerId === 'groq' && requestedModelId.includes('8b-instant') && isDeepTask) {
      console.log(
        `[MODEL_ROUTER] Upgrading 8B instant model "${requestedModelId}" to "openai/gpt-oss-120b" for document analysis`
      );
      return {
        modelId: 'openai/gpt-oss-120b',
        upgradedFromLite: true,
        reason: 'Upgraded to GPT-OSS 120B for deeper reasoning.',
      };
    }

    if (providerId === 'groq' && (requestedModelId === 'llama-3.3-70b-versatile' || requestedModelId.includes('llama-3.3-70b'))) {
      console.warn(`[MODEL_ROUTER] Deprecated model "${requestedModelId}" detected. Normalizing to "openai/gpt-oss-120b"`);
      return {
        modelId: 'openai/gpt-oss-120b',
        upgradedFromLite: false,
        reason: 'Migrated deprecated Groq model to active replacement openai/gpt-oss-120b.',
      };
    }

    return { modelId: requestedModelId, upgradedFromLite: false };
  }
}
