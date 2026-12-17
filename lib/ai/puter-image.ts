export interface PuterImageOptions {
  provider?: string;
  model?: string;
  quality?: string;
  ratio?: {
    w: number;
    h: number;
  };
  inputImages?: string[];
  inputImage?: string;
  puterOutputPath?: string;
  testMode?: boolean;
  signal?: AbortSignal;
}

/**
 * Model resolution map for Puter txt2img provider and model parameters
 */
export function resolvePuterModelSpec(modelId?: string): { provider?: string; model?: string } {
  if (!modelId) {
    return { provider: 'gemini', model: 'gemini-2.5-flash-image' };
  }

  const clean = modelId.toLowerCase().trim();

  // Gemini models
  if (clean.includes('gemini-2.5') || clean.includes('banana')) {
    return { provider: 'gemini', model: 'gemini-2.5-flash-image' };
  }
  if (clean.includes('gemini-3.1')) {
    return { provider: 'gemini', model: 'gemini-3.1-flash-image-preview' };
  }
  if (clean.includes('gemini-3-pro')) {
    return { provider: 'gemini', model: 'gemini-3-pro-image-preview' };
  }
  if (clean.includes('imagen-4.0-fast') || clean.includes('imagen-4-fast')) {
    return { provider: 'gemini', model: 'imagen-4.0-fast' };
  }
  if (clean.includes('imagen-4.0-ultra') || clean.includes('imagen-4-ultra')) {
    return { provider: 'gemini', model: 'imagen-4.0-ultra' };
  }
  if (clean.includes('imagen-4.0') || clean.includes('imagen-4')) {
    return { provider: 'gemini', model: 'imagen-4.0' };
  }

  // OpenAI models
  if (clean.includes('gpt-image-2')) {
    return { provider: 'openai-image-generation', model: 'gpt-image-2' };
  }
  if (clean.includes('gpt-image-1.5')) {
    return { provider: 'openai-image-generation', model: 'gpt-image-1.5' };
  }
  if (clean.includes('gpt-image-1-mini') || clean.includes('gpt-image-mini')) {
    return { provider: 'openai-image-generation', model: 'gpt-image-1-mini' };
  }

  // xAI Grok models
  if (clean.includes('grok-imagine-image-quality')) {
    return { provider: 'xai', model: 'grok-imagine-image-quality' };
  }
  if (clean.includes('grok')) {
    return { provider: 'xai', model: 'grok-imagine-image' };
  }

  // Qwen models
  if (clean.includes('qwen-image-2.0-pro')) {
    return { provider: 'together', model: 'qwen/qwen-image-2.0-pro' };
  }
  if (clean.includes('qwen')) {
    return { provider: 'together', model: 'qwen/qwen-image-2.0' };
  }

  // FLUX and Seedream
  if (clean.includes('flux')) {
    return { provider: 'replicate-image-generation', model: 'black-forest-labs/flux-2-pro' };
  }
  if (clean.includes('seedream')) {
    return { provider: 'together', model: 'bytedance-seed/seedream-4.0' };
  }

  return { model: modelId };
}

/**
 * Asynchronously waits for window.puter to become available from the loaded script tag.
 */
export function waitForPuter(timeoutMs = 15000): Promise<any> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined') {
      reject(new Error('Puter can only run in the browser.'));
      return;
    }

    if ((window as any).puter?.ai?.txt2img) {
      (window as any).puter.quiet = true;
      resolve((window as any).puter);
      return;
    }

    // Suppress promotional ASCII banner and messages
    (window as any).puter = (window as any).puter || {};
    (window as any).puter.quiet = true;

    // Inject Puter script dynamically only when image generation is requested
    let script = document.querySelector('script[src*="puter.com"]') as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement('script');
      script.src = 'https://js.puter.com/v2/';
      script.async = true;
      document.head.appendChild(script);
    }

    const started = Date.now();
    const check = () => {
      if ((window as any).puter?.ai?.txt2img) {
        (window as any).puter.quiet = true;
        resolve((window as any).puter);
        return;
      }
      if (Date.now() - started > timeoutMs) {
        reject(
          new Error(
            'Puter.js failed to load. Check your internet connection and script configuration.'
          )
        );
        return;
      }
      setTimeout(check, 100);
    };
    check();
  });
}

/**
 * Executes Puter txt2img image generation in the browser.
 */
export async function generateImage(
  prompt: string,
  options: PuterImageOptions = {}
): Promise<HTMLImageElement> {
  if (options.signal?.aborted) {
    throw new Error('Image generation was cancelled before starting.');
  }

  const puter = await waitForPuter();

  if (!puter?.ai?.txt2img) {
    throw new Error('Puter AI image generation is unavailable in current browser session.');
  }

  const {
    testMode = false,
    provider: explicitProvider,
    model: rawModel,
    quality,
    ratio,
    inputImages,
    inputImage,
    puterOutputPath,
  } = options;

  console.log(`[PUTER_IMAGE] prompt="${prompt.slice(0, 40)}..." model=${rawModel} testMode=${testMode} status=started`);

  // Test mode quick verification
  if (testMode) {
    return await puter.ai.txt2img(prompt, true);
  }

  const resolved = resolvePuterModelSpec(rawModel);
  const finalProvider = explicitProvider || resolved.provider;
  const finalModel = resolved.model || rawModel;

  const txt2imgPayload: Record<string, any> = {
    model: finalModel,
  };

  if (finalProvider) {
    txt2imgPayload.provider = finalProvider;
  }

  if (quality) {
    txt2imgPayload.quality = quality;
  }

  if (ratio) {
    txt2imgPayload.ratio = ratio;
  }

  if (inputImages && inputImages.length > 0) {
    txt2imgPayload.input_images = inputImages;
  } else if (inputImage) {
    txt2imgPayload.input_image = inputImage;
  }

  if (puterOutputPath) {
    txt2imgPayload.puter_output_path = puterOutputPath;
  }

  try {
    const result: HTMLImageElement = await puter.ai.txt2img(prompt, txt2imgPayload);

    if (options.signal?.aborted) {
      throw new Error('Image generation was cancelled by user.');
    }

    if (!result || !result.src) {
      throw new Error('Puter returned an invalid image response.');
    }

    console.log(`[PUTER_IMAGE] model=${finalModel} status=success`);
    return result;
  } catch (err: any) {
    if (options.signal?.aborted) {
      throw new Error('Image generation was cancelled by user.');
    }
    console.error('[PUTER_IMAGE] Generation error:', err);
    throw err;
  }
}
