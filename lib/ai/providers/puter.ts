import {
  MakkariModel,
  ProviderAdapter,
  ProviderHealth,
  ChatRequest,
  ChatChunk,
  AIError,
} from '../types';
import { ImageNormalizer, NormalizedImage } from './image-normalizer';

/**
 * Model Capability Metadata for Puter Image Models
 */
export interface PuterImageModelCapability {
  id: string;
  name: string;
  displayName: string;
  description: string;
  provider: 'puter';
  supportsImageInput: boolean;
  supportsMultipleImages: boolean;
  supportsRatio: boolean;
  supportsQuality: boolean;
  qualityValues?: string[];
  supportsEditing: boolean;
  badge?: string;
}

export const PUTER_IMAGE_MODELS: PuterImageModelCapability[] = [
  {
    id: 'google/gemini-2.5-flash-image',
    name: 'Nano Banana (Gemini 2.5 Flash Image)',
    displayName: 'Nano Banana',
    description: 'Fast, high-fidelity multimodal image generation & image editing',
    provider: 'puter',
    supportsImageInput: true,
    supportsMultipleImages: true,
    supportsRatio: true,
    supportsQuality: true,
    qualityValues: ['1K', '2K'],
    supportsEditing: true,
    badge: 'Fast & Versatile',
  },
  {
    id: 'google/gemini-3.1-flash-image-preview',
    name: 'Gemini 3.1 Flash Image Preview',
    displayName: 'Gemini 3.1 Flash Image',
    description: 'Next-gen Google multimodal image generator with enhanced fidelity',
    provider: 'puter',
    supportsImageInput: true,
    supportsMultipleImages: true,
    supportsRatio: true,
    supportsQuality: true,
    qualityValues: ['1K', '2K', '4K'],
    supportsEditing: true,
    badge: 'Next Gen',
  },
  {
    id: 'google/gemini-3-pro-image-preview',
    name: 'Gemini 3 Pro Image Preview',
    displayName: 'Gemini 3 Pro Image',
    description: 'Flagship Google Pro vision model with 4K rendering & deep coherence',
    provider: 'puter',
    supportsImageInput: true,
    supportsMultipleImages: true,
    supportsRatio: true,
    supportsQuality: true,
    qualityValues: ['1K', '2K', '4K'],
    supportsEditing: true,
    badge: 'Ultra High Res',
  },
  {
    id: 'openai/gpt-image-2',
    name: 'GPT Image 2',
    displayName: 'GPT Image 2',
    description: 'Advanced OpenAI image generation model with high composition fidelity',
    provider: 'puter',
    supportsImageInput: true,
    supportsMultipleImages: true,
    supportsRatio: true,
    supportsQuality: true,
    qualityValues: ['low', 'medium', 'high', 'auto'],
    supportsEditing: true,
    badge: 'OpenAI Image',
  },
  {
    id: 'google/imagen-4.0-fast',
    name: 'Imagen 4.0 Fast',
    displayName: 'Imagen 4 Fast',
    description: 'Photorealistic Google Imagen 4 architecture with rapid turnaround',
    provider: 'puter',
    supportsImageInput: false,
    supportsMultipleImages: false,
    supportsRatio: true,
    supportsQuality: true,
    qualityValues: ['1K', '2K'],
    supportsEditing: false,
    badge: 'Photoreal',
  },
  {
    id: 'google/imagen-4.0',
    name: 'Imagen 4.0',
    displayName: 'Imagen 4',
    description: 'Google’s state-of-the-art text-to-image generator with superior detail',
    provider: 'puter',
    supportsImageInput: false,
    supportsMultipleImages: false,
    supportsRatio: true,
    supportsQuality: true,
    qualityValues: ['1K', '2K', '4K'],
    supportsEditing: false,
    badge: 'Studio Quality',
  },
  {
    id: 'x-ai/grok-imagine-image',
    name: 'Grok Imagine Image',
    displayName: 'Grok Imagine',
    description: 'xAI creative image generation model supporting multi-image fusion',
    provider: 'puter',
    supportsImageInput: true,
    supportsMultipleImages: true,
    supportsRatio: false,
    supportsQuality: false,
    supportsEditing: true,
    badge: 'Creative AI',
  },
  {
    id: 'openai/gpt-image-1.5',
    name: 'GPT Image 1.5',
    displayName: 'GPT Image 1.5',
    description: 'Fast, high-quality OpenAI creative image synthesis model',
    provider: 'puter',
    supportsImageInput: true,
    supportsMultipleImages: true,
    supportsRatio: true,
    supportsQuality: true,
    qualityValues: ['low', 'medium', 'high', 'auto'],
    supportsEditing: true,
    badge: 'OpenAI Image',
  },
  {
    id: 'openai/gpt-image-1-mini',
    name: 'GPT Image 1 Mini',
    displayName: 'GPT Image Mini',
    description: 'Ultra-fast lightweight OpenAI image synthesis model',
    provider: 'puter',
    supportsImageInput: true,
    supportsMultipleImages: true,
    supportsRatio: true,
    supportsQuality: true,
    qualityValues: ['low', 'medium', 'high', 'auto'],
    supportsEditing: true,
    badge: 'Lightweight',
  },
  {
    id: 'x-ai/grok-imagine-image-quality',
    name: 'Grok Imagine Image (High Quality)',
    displayName: 'Grok Imagine HQ',
    description: 'xAI high-quality creative image generation with enhanced detail and composition',
    provider: 'puter',
    supportsImageInput: true,
    supportsMultipleImages: true,
    supportsRatio: false,
    supportsQuality: false,
    supportsEditing: true,
    badge: 'Creative HQ',
  },
  {
    id: 'qwen/qwen-image-2.0',
    name: 'Qwen Image 2.0',
    displayName: 'Qwen Image 2.0',
    description: 'Alibaba Qwen high-resolution multimodal diffusion model',
    provider: 'puter',
    supportsImageInput: true,
    supportsMultipleImages: true,
    supportsRatio: true,
    supportsQuality: true,
    qualityValues: ['1K', '2K'],
    supportsEditing: true,
    badge: 'Multimodal',
  },
  {
    id: 'qwen/qwen-image-2.0-pro',
    name: 'Qwen Image 2.0 Pro',
    displayName: 'Qwen Image 2.0 Pro',
    description: 'Flagship Alibaba Qwen image generation with professional typography & composition',
    provider: 'puter',
    supportsImageInput: true,
    supportsMultipleImages: true,
    supportsRatio: true,
    supportsQuality: true,
    qualityValues: ['1K', '2K', '4K'],
    supportsEditing: true,
    badge: 'Pro Quality',
  },
  {
    id: 'google/imagen-4.0-ultra',
    name: 'Imagen 4.0 Ultra',
    displayName: 'Imagen 4 Ultra',
    description: 'Google’s ultra high-definition photorealistic text-to-image generator',
    provider: 'puter',
    supportsImageInput: false,
    supportsMultipleImages: false,
    supportsRatio: true,
    supportsQuality: true,
    qualityValues: ['1K', '2K', '4K'],
    supportsEditing: false,
    badge: 'Ultra HD',
  },
  {
    id: 'black-forest-labs/flux-2-pro',
    name: 'FLUX.2 Pro',
    displayName: 'FLUX 2 Pro',
    description: 'Black Forest Labs state-of-the-art diffusion model for cinematic art',
    provider: 'puter',
    supportsImageInput: false,
    supportsMultipleImages: false,
    supportsRatio: true,
    supportsQuality: false,
    supportsEditing: false,
    badge: 'Cinematic Art',
  },
  {
    id: 'bytedance-seed/seedream-4.0',
    name: 'Seedream 4.0',
    displayName: 'Seedream 4.0',
    description: 'ByteDance high-speed creative diffusion model',
    provider: 'puter',
    supportsImageInput: false,
    supportsMultipleImages: false,
    supportsRatio: true,
    supportsQuality: false,
    supportsEditing: false,
    badge: 'Artistic Style',
  },
];

/**
 * Options for client-side Puter image generation
 */
export interface PuterGenerateImageOptions {
  prompt: string;
  modelId?: string;
  quality?: string;
  ratio?: { w: number; h: number };
  inputImages?: string[];
  signal?: AbortSignal;
  testMode?: boolean;
}

import { waitForPuter, generateImage, PuterImageOptions } from '../puter-image';

/**
 * Puter.js Adapter for Makkari AI
 *
 * ARCHITECTURAL CONTRACT:
 * - Implements User-Pays model via official browser script https://js.puter.com/v2/.
 * - Browser-safe execution: Puter.js runs on client under the user's Puter session (window.puter).
 * - No developer API keys or server-side Puter credentials required.
 * - Normalized output integrates directly with ImageStorageService and Supabase.
 */
export class PuterAdapter implements ProviderAdapter {
  providerKey = 'puter' as const;
  name = 'Puter';

  /**
   * Helper to get the Puter SDK instance from the browser window.
   */
  public static async getPuterClient(): Promise<any> {
    return waitForPuter();
  }

  /**
   * Checks whether the user is currently signed in to Puter in the browser.
   */
  public static async checkAuth(): Promise<boolean> {
    if (typeof window === 'undefined') return false;
    try {
      const puter = await waitForPuter(3000);
      if (puter?.auth && typeof puter.auth.isSignedIn === 'function') {
        return await puter.auth.isSignedIn();
      }
      return false;
    } catch {
      return false;
    }
  }

  /**
   * Initiates the Puter sign-in flow (popup/modal).
   */
  public static async signIn(): Promise<boolean> {
    if (typeof window === 'undefined') return false;
    try {
      const puter = await waitForPuter();
      if (puter?.auth && typeof puter.auth.signIn === 'function') {
        await puter.auth.signIn();
        return await this.checkAuth();
      }
      return false;
    } catch (err: any) {
      if (err?.error === 'auth_window_closed') {
        console.warn('[PUTER_AUTH] Sign-in window closed by user.');
      } else {
        console.warn('[PUTER_AUTH] Sign-in cancelled or interrupted:', err?.msg || err?.message || err);
      }
      return false;
    }
  }

  /**
   * Client-side image generation execution using official puter.ai.txt2img()
   */
  public static async generateImageClient(options: PuterGenerateImageOptions): Promise<NormalizedImage[]> {
    const { prompt, modelId = 'google/gemini-2.5-flash-image', quality, ratio, inputImages, signal, testMode = false } = options;

    if (signal?.aborted) {
      throw new Error('Request cancelled before generation started.');
    }

    console.log(`[PUTER_IMAGE] provider=puter model=${modelId} status=started testMode=${testMode}`);

    // Check Puter authentication status if not test mode
    if (!testMode) {
      try {
        const isAuthed = await this.checkAuth();
        if (!isAuthed) {
          console.log('[PUTER_AUTH] User not authenticated with Puter, requesting sign-in...');
          const signedIn = await this.signIn();
          if (!signedIn) {
            const authErr = new Error('Puter authentication is required to generate images with your Puter account.');
            (authErr as any).code = 'AUTH_REQUIRED';
            throw authErr;
          }
        }
      } catch (authCheckErr: any) {
        if (authCheckErr.code === 'AUTH_REQUIRED') throw authCheckErr;
        console.warn('[PUTER_AUTH] Auth pre-check warning (continuing):', authCheckErr);
      }
    }

    try {
      const imageResult: HTMLImageElement = await generateImage(prompt, {
        model: modelId,
        quality,
        ratio,
        inputImages,
        testMode,
        signal,
      });

      if (signal?.aborted) {
        console.log(`[PUTER_IMAGE] Generation succeeded but turn was cancelled, discarding result.`);
        throw new Error('Generation cancelled by user.');
      }

      if (!imageResult || !imageResult.src) {
        throw new Error('Puter returned an empty image result.');
      }

      const dataUrl = imageResult.src;
      console.log(`[PUTER_IMAGE] provider=puter model=${modelId} status=success`);

      // Normalize into Makkari Image structure
      const normalized = ImageNormalizer.normalizeUrlOrData(dataUrl, 0, prompt);
      return [normalized];
    } catch (err: any) {
      if (signal?.aborted) {
        throw new Error('Generation cancelled by user.');
      }
      console.error(`[PUTER_IMAGE] provider=puter model=${modelId} status=error:`, err);
      throw err;
    }
  }

  async discoverModels(): Promise<MakkariModel[]> {
    return PUTER_IMAGE_MODELS.map((m) => ({
      id: m.id,
      providerId: 'puter',
      providerKey: 'puter',
      name: m.name,
      displayName: m.displayName,
      description: m.description,
      type: 'cloud',
      capabilities: {
        text: false,
        vision: m.supportsImageInput,
        imageGeneration: true,
        audioInput: false,
        audioOutput: false,
        videoInput: false,
        fileInput: true,
        streaming: false,
        tools: false,
        reasoning: { supported: false, visible: false, configurable: false },
      },
      contextWindow: 128000,
      maxOutputTokens: 2048,
      availability: 'available',
      badge: m.badge || 'Puter AI',
    }));
  }

  async healthCheck(): Promise<ProviderHealth> {
    if (typeof window !== 'undefined') {
      const isAuthed = await PuterAdapter.checkAuth();
      return {
        status: 'connected',
        message: isAuthed ? 'Connected to Puter Session' : 'Ready (Connect Puter when needed)',
        latencyMs: 15,
      };
    }

    return {
      status: 'connected',
      message: 'Puter.js (User-Pays Browser Provider)',
      latencyMs: 0,
    };
  }

  /**
   * Server-side streamChat placeholder (Puter executes client-side)
   */
  async *streamChat(request: ChatRequest): AsyncIterable<ChatChunk> {
    yield {
      type: 'error',
      error: {
        provider: 'puter',
        message: 'Puter.js image generation executes client-side under the user Puter session.',
        userMessage: 'Puter.js image generation executes client-side under your Puter account.',
        retryable: false,
      },
    };
  }

  supports(model: MakkariModel): boolean {
    return model.providerId === 'puter' || PUTER_IMAGE_MODELS.some((m) => m.id === model.id);
  }

  normalizeError(error: unknown): AIError {
    if (!error) {
      return {
        provider: 'puter',
        message: 'Unknown error occurred during Puter generation.',
        userMessage: 'We couldn’t create this image. Please try again or choose another model.',
        retryable: false,
      };
    }

    const err = error as any;
    const msg = String(err.message || err.error || err || '');
    const lower = msg.toLowerCase();

    // 1. Auth required
    if (err.code === 'AUTH_REQUIRED' || lower.includes('auth') || lower.includes('sign in') || lower.includes('unauthorized') || lower.includes('login')) {
      return {
        provider: 'puter',
        code: 'AUTH_REQUIRED',
        status: 401,
        message: `Puter Authentication Required: ${msg}`,
        userMessage: 'Puter authentication required. Connect your Puter account to generate images.',
        retryable: false,
      };
    }

    // 2. Allowance / User quota exhausted
    if (err.code === 'USER_QUOTA_EXHAUSTED' || lower.includes('quota') || lower.includes('allowance') || lower.includes('credit') || lower.includes('balance') || lower.includes('insufficient')) {
      return {
        provider: 'puter',
        code: 'USER_QUOTA_EXHAUSTED',
        status: 402,
        message: `Puter Usage Limit Reached: ${msg}`,
        userMessage: 'Puter usage limit reached. Your Puter account has exhausted its available AI allowance.',
        retryable: false,
      };
    }

    // 3. Rate limited
    if (err.code === 'RATE_LIMITED' || lower.includes('rate limit') || lower.includes('too many') || lower.includes('429')) {
      return {
        provider: 'puter',
        code: 'RATE_LIMITED',
        status: 429,
        message: `Puter Rate Limited: ${msg}`,
        userMessage: 'Puter is temporarily rate limited. Please wait a moment and try again.',
        retryable: false,
      };
    }

    // 4. Model unavailable
    if (err.code === 'MODEL_UNAVAILABLE' || lower.includes('not found') || lower.includes('unavailable') || lower.includes('404')) {
      return {
        provider: 'puter',
        code: 'MODEL_UNAVAILABLE',
        status: 404,
        message: `Puter Model Unavailable: ${msg}`,
        userMessage: 'This Puter image model is temporarily unavailable. Please choose another model.',
        retryable: false,
      };
    }

    // 5. Safety rejected
    if (err.code === 'SAFETY_REJECTED' || lower.includes('safety') || lower.includes('nsfw') || lower.includes('policy') || lower.includes('moderation')) {
      return {
        provider: 'puter',
        code: 'SAFETY_REJECTED',
        status: 400,
        message: `Puter Content Safety Rejection: ${msg}`,
        userMessage: 'This image generation request was blocked by Puter safety filters. Please modify your prompt.',
        retryable: false,
      };
    }

    // 6. Network error
    if (lower.includes('network') || lower.includes('fetch') || lower.includes('connection') || lower.includes('offline')) {
      return {
        provider: 'puter',
        code: 'NETWORK_ERROR',
        status: 0,
        message: `Puter Connection Error: ${msg}`,
        userMessage: 'Unable to connect to Puter. Please check your internet connection.',
        retryable: true,
      };
    }

    return {
      provider: 'puter',
      code: err.code || 'PUTER_ERROR',
      status: err.status || 500,
      message: `Puter Error: ${msg}`,
      userMessage: msg || 'We couldn’t create this image. Please try again or switch to another model.',
      retryable: false,
    };
  }
}
