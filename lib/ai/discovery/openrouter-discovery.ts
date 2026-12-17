import { ProviderModelDiscovery, DiscoveredModel, DiscoveryContext } from './types';

/**
 * OpenRouter Model Discovery
 * Dynamically queries https://openrouter.ai/api/v1/models with caching,
 * verified free pricing detection ($0 prompt + completion or :free suffix),
 * capability extraction, and automatic filtering of retired/sunset models.
 */
export class OpenRouterModelDiscovery implements ProviderModelDiscovery {
  providerId = 'openrouter' as const;

  async discoverModels(context: DiscoveryContext): Promise<DiscoveredModel[]> {
    const key = context.apiKey || process.env.OPENROUTER_API_KEY;

    try {
      const headers: Record<string, string> = {
        'HTTP-Referer': process.env.NEXT_PUBLIC_APP_URL || 'https://makkari.ai',
        'X-Title': 'Makkari AI Workspace',
      };
      if (key) {
        headers['Authorization'] = `Bearer ${key}`;
      }

      const res = await fetch('https://openrouter.ai/api/v1/models', {
        headers,
        signal: AbortSignal.timeout(6000),
      });

      if (!res.ok) {
        return this.getStaticFallbackModels(key ? 'available' : 'unavailable');
      }

      const data = await res.json();
      const rawList: Array<{
        id: string;
        name?: string;
        description?: string;
        context_length?: number;
        pricing?: { prompt?: string | number; completion?: string | number };
        top_provider?: { max_completion_tokens?: number };
        architecture?: { modality?: string; instruct_type?: string };
        supported_parameters?: string[];
        status?: string;
      }> = data.data || [];

      // Flagship curated IDs to retain alongside all discovered free models
      const popularFlagshipPrefixes = [
        'anthropic/claude-3.5-sonnet',
        'anthropic/claude-3.5-haiku',
        'openai/gpt-4o',
        'openai/gpt-4o-mini',
        'openai/o1',
        'meta-llama/llama-3.3-70b-instruct',
        'deepseek/deepseek-chat',
        'deepseek/deepseek-r1',
        'qwen/qwen-2.5-72b-instruct',
        'mistralai/mistral-large-2407',
        'google/gemini-2.5-flash',
        'google/gemini-2.5-pro',
      ];

      // Exclude sunset / retired models explicitly (e.g. Dots3-Note Preview went away Sept 30, 2026)
      const isRetiredOrUnavailable = (id: string, status?: string) => {
        const idLower = id.toLowerCase();
        if (idLower.includes('dots-3-note-preview') || idLower.includes('dots3-note-preview')) {
          return true;
        }
        if (status === 'deprecated' || status === 'unavailable' || status === 'retired') {
          return true;
        }
        return false;
      };

      const discoveredList: DiscoveredModel[] = [];

      for (const m of rawList) {
        if (!m.id || isRetiredOrUnavailable(m.id, m.status)) {
          continue;
        }

        const promptPrice = parseFloat(String(m.pricing?.prompt ?? '1'));
        const completionPrice = parseFloat(String(m.pricing?.completion ?? '1'));
        const isFreePrice = promptPrice === 0 && completionPrice === 0;
        const isFreeSuffix = m.id.endsWith(':free');
        const isFree = isFreePrice || isFreeSuffix;

        const isPopular = popularFlagshipPrefixes.some((p) => m.id.startsWith(p));

        // Accept all free models OR top flagship models
        if (!isFree && !isPopular) {
          continue;
        }

        const idLower = m.id.toLowerCase();
        const supportedParams = m.supported_parameters || [];
        const modality = m.architecture?.modality || '';

        const isVision =
          modality.includes('image') ||
          modality.includes('multimodal') ||
          idLower.includes('vision') ||
          idLower.includes('4o') ||
          idLower.includes('sonnet') ||
          idLower.includes('gemini') ||
          idLower.includes('inkling');

        const isThinking =
          idLower.includes('r1') ||
          idLower.includes('o1') ||
          idLower.includes('reason') ||
          idLower.includes('thinking') ||
          supportedParams.includes('include_reasoning');

        const supportsTools =
          supportedParams.length > 0
            ? supportedParams.includes('tools') || supportedParams.includes('tool_choice')
            : true;

        const contextLen = m.context_length || 128000;
        const contextStr = contextLen >= 1000000 ? `${(contextLen / 1000000).toFixed(0)}M` : `${Math.round(contextLen / 1000)}k`;

        discoveredList.push({
          id: m.id,
          provider: 'openrouter',
          displayName: m.name || m.id,
          description: m.description || `${contextStr} context tokens • OpenRouter Gateway`,
          capabilities: {
            text: true,
            streaming: true,
            vision: isVision,
            reasoning: isThinking,
            tools: supportsTools,
            nativeToolCalls: supportsTools,
            structuredOutput: true,
          },
          contextWindow: contextLen,
          maxOutputTokens: m.top_provider?.max_completion_tokens || 8192,
          availability: key ? 'available' : 'unavailable',
          availabilityReason: key ? undefined : 'OpenRouter API key required',
          source: 'provider_api',
          badge: isFree ? 'FREE' : isThinking ? 'Deep Reasoning' : idLower.includes('sonnet') ? 'Flagship' : undefined,
          pricing: {
            prompt: String(m.pricing?.prompt ?? (isFree ? '0' : '0.000001')),
            completion: String(m.pricing?.completion ?? (isFree ? '0' : '0.000001')),
          },
        });
      }

      if (discoveredList.length === 0) {
        return this.getStaticFallbackModels(key ? 'available' : 'unavailable');
      }

      return discoveredList;
    } catch (err: any) {
      console.warn('[OPENROUTER_DISCOVERY] Live discovery failed, using verified fallback:', err.message);
      return this.getStaticFallbackModels(key ? 'available' : 'unavailable', err.message);
    }
  }

  getStaticFallbackModels(availability: 'available' | 'unavailable' | 'unknown' = 'available', reason?: string): DiscoveredModel[] {
    return [
      // 1. NVIDIA Nemotron 3 Ultra (free)
      {
        id: 'nvidia/nemotron-3-ultra-550b-a55b:free',
        provider: 'openrouter',
        displayName: 'NVIDIA: Nemotron 3 Ultra (free)',
        description: '1M context tokens • NVIDIA flagship reasoning model with tool calling',
        capabilities: {
          text: true,
          streaming: true,
          vision: false,
          reasoning: true,
          tools: true,
          nativeToolCalls: true,
          structuredOutput: true,
        },
        contextWindow: 1048576,
        maxOutputTokens: 8192,
        availability,
        availabilityReason: reason,
        source: 'static_fallback',
        badge: 'FREE',
        pricing: { prompt: '0', completion: '0' },
      },
      // 2. NVIDIA Nemotron 3.5 Lightning (free)
      {
        id: 'nvidia/nemotron-3.5-lightning:free',
        provider: 'openrouter',
        displayName: 'NVIDIA: Nemotron 3.5 Lightning (free)',
        description: '1M context tokens • High-throughput fast inference with tool calling',
        capabilities: {
          text: true,
          streaming: true,
          vision: false,
          reasoning: true,
          tools: true,
          nativeToolCalls: true,
          structuredOutput: true,
        },
        contextWindow: 1048576,
        maxOutputTokens: 8192,
        availability,
        availabilityReason: reason,
        source: 'static_fallback',
        badge: 'FREE',
        pricing: { prompt: '0', completion: '0' },
      },
      // 3. NVIDIA Nemotron 3 Super (free)
      {
        id: 'nvidia/nemotron-3-super-120b-a12b:free',
        provider: 'openrouter',
        displayName: 'NVIDIA: Nemotron 3 Super (free)',
        description: '120B parameter MoE reasoning model with advanced tool calling',
        capabilities: {
          text: true,
          streaming: true,
          vision: false,
          reasoning: true,
          tools: true,
          nativeToolCalls: true,
          structuredOutput: true,
        },
        contextWindow: 262144,
        maxOutputTokens: 8192,
        availability,
        availabilityReason: reason,
        source: 'static_fallback',
        badge: 'FREE',
        pricing: { prompt: '0', completion: '0' },
      },
      // 4. Poolside Laguna S 2.1 (free)
      {
        id: 'poolside/laguna-s-2.1:free',
        provider: 'openrouter',
        displayName: 'Poolside: Laguna S 2.1 (free)',
        description: '262K context tokens • Agentic reasoning and software engineering',
        capabilities: {
          text: true,
          streaming: true,
          vision: false,
          reasoning: true,
          tools: true,
          nativeToolCalls: true,
          structuredOutput: true,
        },
        contextWindow: 262144,
        maxOutputTokens: 8192,
        availability,
        availabilityReason: reason,
        source: 'static_fallback',
        badge: 'FREE',
        pricing: { prompt: '0', completion: '0' },
      },
      // 5. Poolside Laguna XS 2.1 (free)
      {
        id: 'poolside/laguna-xs-2.1:free',
        provider: 'openrouter',
        displayName: 'Poolside: Laguna XS 2.1 (free)',
        description: '262K context tokens • Lightweight agentic coding & tool execution',
        capabilities: {
          text: true,
          streaming: true,
          vision: false,
          reasoning: true,
          tools: true,
          nativeToolCalls: true,
          structuredOutput: true,
        },
        contextWindow: 262144,
        maxOutputTokens: 8192,
        availability,
        availabilityReason: reason,
        source: 'static_fallback',
        badge: 'FREE',
        pricing: { prompt: '0', completion: '0' },
      },
      // 6. inclusionAI Ling 3.0 Flash Sante (free)
      {
        id: 'inclusionai/ling-3.0-flash-sante:free',
        provider: 'openrouter',
        displayName: 'inclusionAI: Ling 3.0 Flash Sante (free)',
        description: '262K context tokens • Fast reasoning and structured output',
        capabilities: {
          text: true,
          streaming: true,
          vision: false,
          reasoning: true,
          tools: true,
          nativeToolCalls: true,
          structuredOutput: true,
        },
        contextWindow: 262144,
        maxOutputTokens: 8192,
        availability,
        availabilityReason: reason,
        source: 'static_fallback',
        badge: 'FREE',
        pricing: { prompt: '0', completion: '0' },
      },
      // 7. inclusionAI Ling 3.0 Flash (free)
      {
        id: 'inclusionai/ling-3.0-flash:free',
        provider: 'openrouter',
        displayName: 'inclusionAI: Ling 3.0 Flash (free)',
        description: '262K context tokens • High-speed lightweight processing',
        capabilities: {
          text: true,
          streaming: true,
          vision: false,
          reasoning: false,
          tools: true,
          nativeToolCalls: true,
          structuredOutput: true,
        },
        contextWindow: 262144,
        maxOutputTokens: 8192,
        availability,
        availabilityReason: reason,
        source: 'static_fallback',
        badge: 'FREE',
        pricing: { prompt: '0', completion: '0' },
      },
      // 8. inclusionAI Ling 3.1 Flash ($0 pricing)
      {
        id: 'inclusionai/ling-3.1-flash',
        provider: 'openrouter',
        displayName: 'inclusionAI: Ling 3.1 Flash',
        description: '262K context tokens • $0 pricing next-gen reasoning model',
        capabilities: {
          text: true,
          streaming: true,
          vision: false,
          reasoning: true,
          tools: true,
          nativeToolCalls: true,
          structuredOutput: true,
        },
        contextWindow: 262144,
        maxOutputTokens: 8192,
        availability,
        availabilityReason: reason,
        source: 'static_fallback',
        badge: 'FREE',
        pricing: { prompt: '0', completion: '0' },
      },
      // 9. Thinking Machines Inkling (free)
      {
        id: 'thinkingmachines/inkling:free',
        provider: 'openrouter',
        displayName: 'Thinking Machines: Inkling (free)',
        description: '1.05M context tokens • Multimodal research model with reasoning',
        capabilities: {
          text: true,
          streaming: true,
          vision: true,
          reasoning: true,
          tools: true,
          nativeToolCalls: true,
          structuredOutput: true,
        },
        contextWindow: 1048576,
        maxOutputTokens: 8192,
        availability,
        availabilityReason: reason,
        source: 'static_fallback',
        badge: 'FREE',
        pricing: { prompt: '0', completion: '0' },
      },
      // 10. Thinking Machines Inkling Small (free)
      {
        id: 'thinkingmachines/inkling-small:free',
        provider: 'openrouter',
        displayName: 'Thinking Machines: Inkling Small (free)',
        description: '1.05M context tokens • Multimodal lightweight model with tools',
        capabilities: {
          text: true,
          streaming: true,
          vision: true,
          reasoning: false,
          tools: true,
          nativeToolCalls: true,
          structuredOutput: true,
        },
        contextWindow: 1048576,
        maxOutputTokens: 8192,
        availability,
        availabilityReason: reason,
        source: 'static_fallback',
        badge: 'FREE',
        pricing: { prompt: '0', completion: '0' },
      },
      // 11. Apodex 1.1 Mini (free)
      {
        id: 'apodex/apodex-1.1-mini:free',
        provider: 'openrouter',
        displayName: 'Apodex: Apodex 1.1 Mini (free)',
        description: '262K context tokens • Code, file analysis & tool calling',
        capabilities: {
          text: true,
          streaming: true,
          vision: false,
          reasoning: true,
          tools: true,
          nativeToolCalls: true,
          structuredOutput: true,
        },
        contextWindow: 262144,
        maxOutputTokens: 8192,
        availability,
        availabilityReason: reason,
        source: 'static_fallback',
        badge: 'FREE',
        pricing: { prompt: '0', completion: '0' },
      },
      // 12. Cohere North Mini Code (free)
      {
        id: 'cohere/north-mini-code:free',
        provider: 'openrouter',
        displayName: 'Cohere: North Mini Code (free)',
        description: '256K context tokens • Dedicated coding model with 64K output & tools',
        capabilities: {
          text: true,
          streaming: true,
          vision: false,
          reasoning: true,
          tools: true,
          nativeToolCalls: true,
          structuredOutput: true,
        },
        contextWindow: 256000,
        maxOutputTokens: 65536,
        availability,
        availabilityReason: reason,
        source: 'static_fallback',
        badge: 'FREE',
        pricing: { prompt: '0', completion: '0' },
      },
      // 13. Claude 3.5 Sonnet
      {
        id: 'anthropic/claude-3.5-sonnet',
        provider: 'openrouter',
        displayName: 'Claude 3.5 Sonnet (OpenRouter)',
        description: '200,000 context tokens • Premier Coding & Multi-step Reasoning',
        capabilities: {
          text: true,
          streaming: true,
          vision: true,
          reasoning: true,
          tools: true,
          nativeToolCalls: true,
          structuredOutput: true,
        },
        contextWindow: 200000,
        maxOutputTokens: 8192,
        availability,
        availabilityReason: reason,
        source: 'static_fallback',
        badge: 'Premier Coder',
      },
      // 14. GPT-4o
      {
        id: 'openai/gpt-4o',
        provider: 'openrouter',
        displayName: 'GPT-4o (OpenRouter)',
        description: '128,000 context tokens • High-intelligence Flagship',
        capabilities: {
          text: true,
          streaming: true,
          vision: true,
          reasoning: false,
          tools: true,
          nativeToolCalls: true,
          structuredOutput: true,
        },
        contextWindow: 128000,
        maxOutputTokens: 4096,
        availability,
        availabilityReason: reason,
        source: 'static_fallback',
        badge: 'Flagship',
      },
      // 15. Llama 3.3 70B
      {
        id: 'meta-llama/llama-3.3-70b-instruct',
        provider: 'openrouter',
        displayName: 'Llama 3.3 70B (OpenRouter)',
        description: '128,000 context tokens • Open Weights Powerhouse',
        capabilities: {
          text: true,
          streaming: true,
          vision: false,
          reasoning: false,
          tools: true,
          nativeToolCalls: true,
          structuredOutput: true,
        },
        contextWindow: 128000,
        maxOutputTokens: 8192,
        availability,
        availabilityReason: reason,
        source: 'static_fallback',
        badge: 'Open Weights',
      },
      // 16. DeepSeek Chat
      {
        id: 'deepseek/deepseek-chat',
        provider: 'openrouter',
        displayName: 'DeepSeek V3 (OpenRouter)',
        description: '128,000 context tokens • Advanced reasoning and general intelligence',
        capabilities: {
          text: true,
          streaming: true,
          vision: false,
          reasoning: false,
          tools: true,
          nativeToolCalls: true,
          structuredOutput: true,
        },
        contextWindow: 128000,
        maxOutputTokens: 8192,
        availability,
        availabilityReason: reason,
        source: 'static_fallback',
        badge: 'Fast & Smart',
      },
    ];
  }
}
