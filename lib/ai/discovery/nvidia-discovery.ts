import { ProviderModelDiscovery, DiscoveredModel, DiscoveryContext } from './types';

/**
 * Parses model publisher and formatted display name from NVIDIA model IDs
 * (e.g. "openai/gpt-oss-20b" -> publisher: "OpenAI", displayName: "GPT-OSS 20B")
 */
export function parseNvidiaModelMetadata(rawId: string): { publisher: string; displayName: string } {
  let publisher = 'NVIDIA';
  let modelPart = rawId;

  if (rawId.includes('/')) {
    const parts = rawId.split('/');
    const rawPub = parts[0].toLowerCase();
    modelPart = parts.slice(1).join('/');

    switch (rawPub) {
      case 'openai':
        publisher = 'OpenAI';
        break;
      case 'google':
        publisher = 'Google';
        break;
      case 'meta':
        publisher = 'Meta';
        break;
      case 'nvidia':
        publisher = 'NVIDIA';
        break;
      case 'z-ai':
      case 'zai':
        publisher = 'Z.ai';
        break;
      case 'mistralai':
      case 'mistral':
        publisher = 'Mistral AI';
        break;
      case 'deepseek-ai':
      case 'deepseek':
        publisher = 'DeepSeek';
        break;
      case 'qwen':
      case 'alibaba':
        publisher = 'Qwen';
        break;
      case 'microsoft':
        publisher = 'Microsoft';
        break;
      case 'ibm':
      case 'ibm-granite':
        publisher = 'IBM';
        break;
      default:
        publisher = parts[0].charAt(0).toUpperCase() + parts[0].slice(1);
    }
  }

  // Format clean display name
  const formattedName = modelPart
    .replace(/^nemotron-/, 'Nemotron ')
    .replace(/^llama-/, 'Llama ')
    .replace(/^gemma-/, 'Gemma ')
    .replace(/^glm-/, 'GLM ')
    .replace(/^gpt-oss-/, 'GPT-OSS ')
    .replace(/-/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .replace(/Gpt Oss/gi, 'GPT-OSS')
    .replace(/Glm/gi, 'GLM')
    .replace(/\bIt\b/g, 'IT')
    .replace(/\b(\d+)b\b/gi, '$1B')
    .replace(/\b([a-z]\d+[a-z])\b/gi, (s) => s.toUpperCase())
    .trim();

  return {
    publisher,
    displayName: formattedName || rawId,
  };
}

export class NvidiaModelDiscovery implements ProviderModelDiscovery {
  providerId = 'nvidia' as const;

  async discoverModels(context: DiscoveryContext): Promise<DiscoveredModel[]> {
    const key = context.apiKey || process.env.NVIDIA_API_KEY;

    console.log('[NVIDIA_DISCOVERY] started');

    try {
      const headers: Record<string, string> = {
        'Accept': 'application/json',
      };
      if (key) {
        headers['Authorization'] = `Bearer ${key}`;
      }

      const res = await fetch('https://integrate.api.nvidia.com/v1/models', {
        headers,
        signal: AbortSignal.timeout(6000),
      });

      if (!res.ok) {
        console.warn(`[NVIDIA_DISCOVERY] HTTP ${res.status} from NVIDIA models endpoint`);
        return this.getStaticFallbackModels(key ? 'available' : 'unavailable', `NVIDIA returned HTTP ${res.status}`);
      }

      const data = await res.json();
      const rawList: Array<{ id: string; owned_by?: string; object?: string; created?: number; active?: boolean }> =
        data.data || [];

      // Filter out non-chat, non-API, detector, embed, audio, and safety guard models
      const valid = rawList.filter((m) => {
        if (!m.id || m.active === false) return false;
        const idLower = m.id.toLowerCase();
        return (
          !idLower.includes('embed') &&
          !idLower.includes('nvclip') &&
          !idLower.includes('clip') &&
          !idLower.includes('rerank') &&
          !idLower.includes('guard') &&
          !idLower.includes('shield') &&
          !idLower.includes('whisper') &&
          !idLower.includes('parakeet') &&
          !idLower.includes('canary') &&
          !idLower.includes('fastpitch') &&
          !idLower.includes('tts') &&
          !idLower.includes('stt') &&
          !idLower.includes('detector') &&
          !idLower.includes('synthetic') &&
          !idLower.includes('reward') &&
          !idLower.includes('sdxl') &&
          !idLower.includes('flux')
        );
      });

      if (valid.length === 0) {
        console.warn('[NVIDIA_DISCOVERY] No valid chat models found in response, using fallbacks');
        return this.getStaticFallbackModels('available');
      }

      let visionCount = 0;
      let toolCount = 0;

      const discovered: DiscoveredModel[] = valid.map((m) => {
        const idLower = m.id.toLowerCase();
        const { publisher, displayName } = parseNvidiaModelMetadata(m.id);

        const isVision =
          idLower.includes('vision') ||
          idLower.includes('vl') ||
          idLower.includes('pixtral') ||
          idLower.includes('llava') ||
          idLower.includes('neva') ||
          idLower.includes('paligemma') ||
          idLower.includes('multimodal');

        const isReasoning =
          idLower.includes('r1') ||
          idLower.includes('reason') ||
          idLower.includes('thinking') ||
          idLower.includes('gpt-oss') ||
          idLower.includes('qwq');

        const supportsTools =
          idLower.includes('instruct') ||
          idLower.includes('it') ||
          idLower.includes('llama') ||
          idLower.includes('mistral') ||
          idLower.includes('qwen') ||
          idLower.includes('gpt-oss') ||
          idLower.includes('nemotron') ||
          idLower.includes('glm');

        if (isVision) visionCount++;
        if (supportsTools) toolCount++;

        const isLargeContext =
          idLower.includes('gpt-oss') ||
          idLower.includes('glm') ||
          idLower.includes('gemma') ||
          idLower.includes('llama-3.3') ||
          idLower.includes('llama-3.1') ||
          idLower.includes('nemotron') ||
          idLower.includes('qwen2.5');

        return {
          id: m.id,
          provider: 'nvidia',
          displayName,
          description: `${publisher} • NVIDIA NIM Free Endpoint • ${isLargeContext ? '128k' : '32k'} context`,
          capabilities: {
            text: true,
            streaming: true,
            vision: isVision,
            reasoning: isReasoning,
            tools: supportsTools,
            nativeToolCalls: supportsTools,
            structuredOutput: true,
          },
          contextWindow: isLargeContext ? 128000 : 32768,
          maxOutputTokens: 8192,
          availability: 'available',
          source: 'provider_api',
          badge: isReasoning ? 'Fast Reasoning' : isVision ? 'Multimodal' : 'Free Endpoint',
        };
      });

      console.log(`[NVIDIA_DISCOVERY] modelsFound=${rawList.length}`);
      console.log(`[NVIDIA_DISCOVERY] freeEndpoints=${discovered.length}`);
      console.log(`[NVIDIA_DISCOVERY] chatModels=${discovered.length}`);
      console.log(`[NVIDIA_DISCOVERY] visionModels=${visionCount}`);
      console.log(`[NVIDIA_DISCOVERY] toolModels=${toolCount}`);
      console.log('[NVIDIA_DISCOVERY] completed');

      return discovered;
    } catch (err: any) {
      console.warn('[NVIDIA_DISCOVERY] Live discovery failed, using static catalog:', err.message);
      return this.getStaticFallbackModels(key ? 'available' : 'unavailable', err.message);
    }
  }

  getStaticFallbackModels(
    availability: 'available' | 'unavailable' | 'unknown' = 'available',
    reason?: string
  ): DiscoveredModel[] {
    const staticCatalog: Array<{
      id: string;
      displayName: string;
      publisher: string;
      isVision?: boolean;
      isReasoning?: boolean;
      badge?: string;
    }> = [
      {
        id: 'openai/gpt-oss-20b',
        displayName: 'GPT-OSS 20B',
        publisher: 'OpenAI',
        isReasoning: true,
        badge: 'Fast Reasoning',
      },
      {
        id: 'z-ai/glm-5.3',
        displayName: 'GLM 5.3',
        publisher: 'Z.ai',
        badge: 'Free Endpoint',
      },
      {
        id: 'z-ai/glm-5.3-flash',
        displayName: 'GLM 5.3 Flash',
        publisher: 'Z.ai',
        badge: 'Ultra Fast',
      },
      {
        id: 'google/gemma-4-31b-it',
        displayName: 'Gemma 4 31B IT',
        publisher: 'Google',
        badge: 'Free Endpoint',
      },
      {
        id: 'nvidia/nemotron-3.5-lightning-30b-a3b',
        displayName: 'Nemotron 3.5 Lightning 30B A3B',
        publisher: 'NVIDIA',
        badge: 'Flagship',
      },
      {
        id: 'meta/llama-3.3-70b-instruct',
        displayName: 'Llama 3.3 70B Instruct',
        publisher: 'Meta',
        badge: 'Free Endpoint',
      },
      {
        id: 'deepseek-ai/deepseek-r1',
        displayName: 'DeepSeek R1',
        publisher: 'DeepSeek',
        isReasoning: true,
        badge: 'Reasoning Flagship',
      },
    ];

    return staticCatalog.map((m) => ({
      id: m.id,
      provider: 'nvidia',
      displayName: m.displayName,
      description: `${m.publisher} • NVIDIA NIM Free Endpoint • 128k context`,
      capabilities: {
        text: true,
        streaming: true,
        vision: !!m.isVision,
        reasoning: !!m.isReasoning,
        tools: true,
        nativeToolCalls: true,
        structuredOutput: true,
      },
      contextWindow: 128000,
      maxOutputTokens: 8192,
      availability,
      availabilityReason: reason,
      source: 'static_fallback',
      badge: m.badge || 'Free Endpoint',
    }));
  }
}
