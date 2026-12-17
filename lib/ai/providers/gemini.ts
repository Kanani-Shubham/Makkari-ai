import {
  MakkariModel,
  ProviderAdapter,
  ProviderHealth,
  ChatRequest,
  ChatChunk,
  AIError,
} from '../types';
import { ImageNormalizer } from './image-normalizer';
import { StreamingReasoningNormalizer } from '../stream/reasoning-normalizer';

export class GeminiAdapter implements ProviderAdapter {
  providerKey = 'gemini' as const;
  name = 'Google Gemini';

  async discoverModels(apiKey?: string): Promise<MakkariModel[]> {
    const key = apiKey || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
    if (!key) {
      return [];
    }

    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${key}`, {
        signal: AbortSignal.timeout(6000),
      });

      if (!res.ok) {
        console.warn(`[GEMINI_DISCOVERY] Discovery failed with status ${res.status}`);
        return [];
      }

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        return [];
      }

      const data = await res.json();
      const rawModels: Array<{
        name: string;
        displayName?: string;
        description?: string;
        inputTokenLimit?: number;
        outputTokenLimit?: number;
        supportedGenerationMethods?: string[];
      }> = data.models || [];

      // Filter models that support generation
      const validModels = rawModels.filter((m) => {
        const methods = m.supportedGenerationMethods || [];
        return (
          methods.includes('generateContent') ||
          methods.includes('bidiGenerateContent') ||
          m.name.includes('gemini')
        );
      });

      return validModels.map((m) => {
        const exactId = m.name.replace(/^models\//, '');
        const isThinkingCapable =
          exactId.includes('thinking') ||
          exactId.includes('2.5') ||
          exactId.includes('pro') ||
          exactId.includes('flash');

        const model: MakkariModel = {
          id: exactId,
          providerId: 'gemini',
          providerKey: 'gemini',
          name: m.displayName || exactId,
          displayName: m.displayName || exactId,
          description: m.description || `${(m.inputTokenLimit || 1048576).toLocaleString()} context tokens`,
          type: 'cloud',
          capabilities: {
            text: true,
            vision: true,
            imageGeneration: exactId.includes('imagen') || exactId.includes('image'),
            audioInput: true,
            audioOutput: false,
            videoInput: true,
            fileInput: true,
            streaming: true,
            tools: true,
            reasoning: {
              supported: isThinkingCapable,
              visible: isThinkingCapable,
              configurable: isThinkingCapable,
              supportedEfforts: ['low', 'medium', 'high'],
              defaultEffort: 'medium',
            },
          },
          contextWindow: m.inputTokenLimit || 1048576,
          maxOutputTokens: m.outputTokenLimit || 8192,
          availability: 'available',
          badge: exactId.includes('2.5')
            ? 'Next Gen'
            : exactId.includes('pro')
              ? 'Deep Reasoning'
              : 'Fast & Smart',
        };

        return model;
      });
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : 'Timeout';
      console.warn(`[GEMINI_DISCOVERY] Error fetching models from Google (${msg}), using defaults.`);
      return [];
    }
  }

  async healthCheck(apiKey?: string): Promise<ProviderHealth> {
    const key = apiKey || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
    if (!key) {
      return { status: 'not_configured', message: 'API key not configured' };
    }

    try {
      const startTime = Date.now();
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${key}&pageSize=1`, {
        signal: AbortSignal.timeout(4000),
      });

      const latencyMs = Date.now() - startTime;
      if (res.ok) {
        return { status: 'connected', latencyMs };
      }

      if (res.status === 401 || res.status === 403 || res.status === 400) {
        return { status: 'invalid_key', message: 'Invalid Google Gemini API key' };
      }

      return { status: 'unavailable', message: `Gemini API returned status ${res.status}` };
    } catch (err) {
      return {
        status: 'unavailable',
        message: err instanceof Error ? err.message : 'Connection failed',
      };
    }
  }

  async *streamChat(request: ChatRequest): AsyncIterable<ChatChunk> {
    const { modelId, messages, apiKey, systemPrompt, temperature = 0.7, reasoningEffort, abortSignal } = request;

    const key = apiKey || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
    if (!key) {
      yield {
        type: 'error',
        error: {
          provider: 'gemini',
          status: 401,
          message: 'Gemini API key is required.',
          userMessage: 'Google Gemini API key is missing. Please add your key in Settings or Model Hub.',
          retryable: false,
        },
      };
      return;
    }

    const contents = messages.map((m) => {
      const parts: Array<Record<string, unknown>> = [];

      // Text part
      if (m.content) {
        parts.push({ text: m.content });
      }

      return {
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: parts.length > 0 ? parts : [{ text: ' ' }],
      };
    });

    const bodyPayload: Record<string, unknown> = {
      contents,
      generationConfig: {
        temperature,
      },
    };

    if (systemPrompt) {
      bodyPayload.systemInstruction = {
        parts: [{ text: systemPrompt }],
      };
    }

    let targetId = (modelId || 'gemini-2.0-flash').replace(/^models\//, '').trim();
    if (!targetId || targetId === 'default' || targetId.includes('gemini-2.5') || targetId.includes('gemini-1.5')) {
      targetId = 'gemini-2.0-flash';
    }

    // Thinking/Reasoning configuration if supported and effort specified
    // Only models with explicit thinking capability (thinking-exp or 3.7) support thinkingConfig in v1beta
    const supportsThinking =
      targetId.includes('thinking') ||
      targetId.includes('3.7');

    if (reasoningEffort && supportsThinking) {
      (bodyPayload.generationConfig as Record<string, unknown>).thinkingConfig = {
        thinkingBudget: reasoningEffort === 'low' ? 1024 : reasoningEffort === 'high' ? 8192 : 4096,
      };
    }

    let url = `https://generativelanguage.googleapis.com/v1beta/models/${targetId}:streamGenerateContent?alt=sse&key=${key}`;

    const contentsList = Array.isArray(bodyPayload.contents) ? (bodyPayload.contents as any[]) : [];
    const lastUserPart = contentsList.filter((c: any) => c.role === 'user').pop();
    const userContentStr = lastUserPart?.parts?.map((p: any) => p.text || '').join('\n') || '';
    const hasInjectedAttachment = userContentStr.includes('=== ATTACHED FILE:') || (systemPrompt || '').includes('<attached_files_context>');
    const totalChars = contentsList.reduce((acc: number, c: any) => {
      return acc + (c.parts || []).reduce((pAcc: number, p: any) => pAcc + (p.text?.length || 0), 0);
    }, 0) + (systemPrompt?.length || 0);
    const estTokens = Math.ceil(totalChars / 3.8);

    console.log(
      `[PROVIDER_INPUT] provider=gemini model=${targetId} messageCount=${contentsList.length} userContentLength=${userContentStr.length} attachmentInjected=${hasInjectedAttachment} totalInputTokens=${estTokens}`
    );

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
        signal: abortSignal,
      });

      // If 400 occurred because of thinking level/budget on a model, auto-retry without thinkingConfig
      if (response.status === 400 && (bodyPayload.generationConfig as any)?.thinkingConfig) {
        delete (bodyPayload.generationConfig as any).thinkingConfig;
        response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(bodyPayload),
          signal: abortSignal,
        });
      }
    } catch (err) {
      if (abortSignal?.aborted) return;
      yield {
        type: 'error',
        error: this.normalizeError(err),
      };
      return;
    }

    if (!response.ok) {
      let errorText = await response.text().catch(() => 'Unknown error');
      console.error(`[GEMINI_STREAM] Error ${response.status}:`, errorText);
      const is404 = response.status === 404 || errorText.includes('no longer available') || errorText.includes('not found');
      const is503 = response.status === 503 || errorText.includes('high demand') || errorText.includes('UNAVAILABLE');

      // Candidate stable fallback models that support generateContent on v1beta
      const fallbackCandidates = ['gemini-2.0-flash', 'gemini-2.0-flash-lite', 'gemini-3.1-flash-lite-preview'].filter((m) => m !== targetId);

      if ((is404 || is503) && fallbackCandidates.length > 0) {
        for (const candidate of fallbackCandidates) {
          console.warn(`[GEMINI_FALLBACK] Model "${targetId}" encountered ${response.status} (${is503 ? 'high demand' : 'not found'}). Auto-falling back to "${candidate}"...`);
          const fallbackUrl = `https://generativelanguage.googleapis.com/v1beta/models/${candidate}:streamGenerateContent?alt=sse&key=${key}`;
          try {
            // Strip thinkingConfig for fallback candidate models to prevent 400
            const fallbackPayload: Record<string, unknown> = JSON.parse(JSON.stringify(bodyPayload));
            if ((fallbackPayload.generationConfig as any)?.thinkingConfig) {
              delete (fallbackPayload.generationConfig as any).thinkingConfig;
            }

            const fallbackRes = await fetch(fallbackUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(fallbackPayload),
              signal: abortSignal,
            });
            if (fallbackRes.ok && fallbackRes.body) {
              response = fallbackRes;
              targetId = candidate;
              break;
            } else {
              errorText = await fallbackRes.text().catch(() => errorText);
            }
          } catch {
            // continue to next candidate
          }
        }
      }

      if (!response.ok) {
        const is404Final = response.status === 404 || errorText.includes('no longer available') || errorText.includes('not found');
        const is401 = response.status === 401 || response.status === 403 || errorText.includes('API_KEY_INVALID');
        const is429 = response.status === 429 || errorText.includes('RESOURCE_EXHAUSTED');
        const is503Final = response.status === 503 || errorText.includes('high demand') || errorText.includes('UNAVAILABLE');

        yield {
          type: 'error',
          error: {
            provider: 'gemini',
            status: response.status,
            code: is404Final ? 'MODEL_NOT_AVAILABLE' : is401 ? 'INVALID_API_KEY' : is429 ? 'RATE_LIMITED' : is503Final ? 'SERVICE_UNAVAILABLE' : 'PROVIDER_ERROR',
            modelUnavailable: is404Final,
            message: `Gemini API Error (${response.status}): ${errorText}`,
            userMessage: is404Final
              ? 'The selected Gemini model is unavailable. Please select another model.'
              : is503Final
                ? 'Google Gemini is experiencing high demand. Please try again or switch model.'
                : is401
                  ? 'Invalid Google Gemini API key. Please check your key in Settings.'
                  : is429
                    ? 'Gemini API quota or rate limit has been reached.'
                    : 'Error communicating with Google Gemini.',
            retryable: is503Final || (!is429 && !is404Final && !is401 && response.status >= 500),
          },
        };
        return;
      }
    }

    if (!response.body) {
      yield {
        type: 'error',
        error: {
          provider: 'gemini',
          message: 'Empty response body from Gemini API.',
          userMessage: 'Gemini returned an empty response stream.',
          retryable: true,
        },
      };
      return;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    const reasoningNormalizer = new StreamingReasoningNormalizer();

    try {
      while (true) {
        if (abortSignal?.aborted) {
          await reader.cancel();
          break;
        }

        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const jsonStr = line.slice(6).trim();
            if (!jsonStr || jsonStr === '[DONE]') continue;

            try {
              const parsed = JSON.parse(jsonStr);
              const candidate = parsed.candidates?.[0];
              const parts = candidate?.content?.parts;

              if (Array.isArray(parts)) {
                // 0. Check for inline image generation parts
                const normImages = ImageNormalizer.fromGeminiParts(
                  parts,
                  messages.filter((m) => m.role === 'user').pop()?.content
                );
                if (normImages.length > 0) {
                  console.log(`[GEMINI_STREAM] Generated image detected count=${normImages.length}`);
                  yield {
                    type: 'image',
                    images: normImages,
                  };
                }

                for (const part of parts) {
                  // 1. Strict Thought Check: Google Gemini API sets thought: true on reasoning parts
                  const isThoughtPart =
                    Boolean(part.thought) ||
                    Boolean(part.thought_summary) ||
                    Boolean(part.thoughtSummary) ||
                    part.role === 'thought' ||
                    part.type === 'thought';

                  if (isThoughtPart) {
                    const hasExplicitSummary = Boolean(part.thought_summary || part.thoughtSummary);
                    const thoughtText = String(part.thought_summary || part.thoughtSummary || part.text || '');
                    if (thoughtText) {
                      yield {
                        type: 'reasoning',
                        event: {
                          visibility: 'internal',
                          content: thoughtText,
                          summary: hasExplicitSummary ? thoughtText : undefined,
                          safeToDisplay: hasExplicitSummary,
                          provider: 'gemini',
                          metadata: part.thoughtSignature ? { signature: part.thoughtSignature } : undefined,
                        },
                      };
                    }
                    // NEVER allow thought parts to fall through to normal text!
                    continue;
                  }

                  // 2. Normal text response (filter inline <think> tags and strip raw base64)
                  if (part.text) {
                    const cleaned = part.text.replace(/!\[.*?\]\(data:image\/.*?\)/g, '');
                    if (cleaned) {
                      const { textDelta, reasoningDelta } = reasoningNormalizer.processChunk(cleaned);
                      if (reasoningDelta) {
                        yield {
                          type: 'reasoning',
                          event: {
                            visibility: 'internal',
                            content: reasoningDelta,
                            safeToDisplay: false,
                            provider: 'gemini',
                          },
                        };
                      }
                      if (textDelta) {
                        yield {
                          type: 'text',
                          content: textDelta,
                        };
                      }
                    }
                  }
                }
              }
            } catch {
              // Ignore partial JSON parse errors in SSE stream
            }
          }
        }
      }

      // Flush reasoning normalizer at stream end
      const flushed = reasoningNormalizer.flush();
      if (flushed.reasoningDelta) {
        yield {
          type: 'reasoning',
          event: {
            visibility: 'internal',
            content: flushed.reasoningDelta,
            safeToDisplay: false,
            provider: 'gemini',
          },
        };
      }
      if (flushed.textDelta) {
        yield {
          type: 'text',
          content: flushed.textDelta,
        };
      }

      yield { type: 'done' };
    } catch (err) {
      if (abortSignal?.aborted) return;
      yield {
        type: 'error',
        error: this.normalizeError(err),
      };
    } finally {
      reader.releaseLock();
    }
  }

  supports(model: MakkariModel): boolean {
    return model.providerKey === 'gemini';
  }

  normalizeError(error: unknown): AIError {
    if (error && typeof error === 'object' && 'name' in error && error.name === 'AbortError') {
      return {
        provider: 'gemini',
        message: 'Request aborted by user.',
        userMessage: 'Generation stopped.',
        retryable: false,
      };
    }

    const message = error instanceof Error ? error.message : 'Unknown Gemini error';
    const is404 = message.includes('404') || message.includes('not found');
    const is429 = message.includes('429') || message.includes('quota') || message.includes('rate');
    const is503 = message.includes('503') || message.includes('high demand') || message.includes('UNAVAILABLE');

    return {
      provider: 'gemini',
      status: is404 ? 404 : is429 ? 429 : is503 ? 503 : 500,
      modelUnavailable: is404,
      message,
      userMessage: is404
        ? 'This Gemini model is no longer available. Makkari will select a valid alternative.'
        : is503
          ? 'Google Gemini is experiencing high demand. Please try again or switch model.'
          : is429
            ? 'Gemini rate limit exceeded. Please wait a moment and retry.'
            : 'Gemini request failed. Please check your connection or API key.',
      retryable: is503 || is429 || !is404,
    };
  }

  // Legacy helper
  async validateKey(apiKey: string): Promise<boolean> {
    const health = await this.healthCheck(apiKey);
    return health.status === 'connected';
  }
}
