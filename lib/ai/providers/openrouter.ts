import {
  MakkariModel,
  ProviderAdapter,
  ProviderHealth,
  ChatRequest,
  ChatChunk,
  AIError,
} from '../types';
import { ImageNormalizer } from './image-normalizer';
import { resolveExecutionMode, getModelMaxTokens } from '../runtime/execution-mode';
import { StreamingReasoningNormalizer } from '../stream/reasoning-normalizer';

export class OpenRouterAdapter implements ProviderAdapter {
  providerKey = 'openrouter' as const;
  name = 'OpenRouter';

  async discoverModels(apiKey?: string): Promise<MakkariModel[]> {
    const key = apiKey || process.env.OPENROUTER_API_KEY;

    try {
      const headers: Record<string, string> = {
        'HTTP-Referer': 'https://makkari.ai',
        'X-Title': 'Makkari AI Workspace',
      };
      if (key) headers.Authorization = `Bearer ${key}`;

      const res = await fetch('https://openrouter.ai/api/v1/models', {
        headers,
        signal: AbortSignal.timeout(6000),
      });

      if (!res.ok) return [];
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) return [];
      const data = await res.json();
      const rawList: Array<{
        id: string;
        name: string;
        description?: string;
        context_length?: number;
        pricing?: { prompt?: string | number; completion?: string | number };
        architecture?: {
          modality?: string;
          instruct_type?: string;
        };
        supported_parameters?: string[];
        status?: string;
      }> = data.data || [];

      // Exclude retired / sunset models (e.g. Dots3-Note Preview retired Sept 30, 2026)
      const validModels = rawList.filter((m) => {
        if (!m.id) return false;
        const idLower = m.id.toLowerCase();
        if (idLower.includes('dots-3-note-preview') || idLower.includes('dots3-note-preview')) return false;
        if (m.status === 'deprecated' || m.status === 'unavailable' || m.status === 'retired') return false;
        return true;
      });

      // Filter top accessible models (limit to top 60 for responsive UI)
      const filtered = validModels.slice(0, 60);

      return filtered.map((m) => {
        const promptPrice = parseFloat(String(m.pricing?.prompt ?? '1'));
        const completionPrice = parseFloat(String(m.pricing?.completion ?? '1'));
        const isFreePrice = promptPrice === 0 && completionPrice === 0;
        const isFreeSuffix = m.id.endsWith(':free');
        const isFree = isFreePrice || isFreeSuffix;

        const isReasoning =
          m.id.includes('r1') ||
          m.id.includes('thinking') ||
          m.id.includes('reason') ||
          m.id.includes('o1') ||
          m.id.includes('o3') ||
          (m.supported_parameters || []).includes('include_reasoning');

        const isVision =
          (m.architecture?.modality || '').includes('image') ||
          (m.architecture?.modality || '').includes('multimodal') ||
          m.id.includes('vision') ||
          m.id.includes('claude') ||
          m.id.includes('gpt-4') ||
          m.id.includes('inkling');

        const isImageGen =
          resolveExecutionMode({ providerId: 'openrouter', modelId: m.id }) === 'image' ||
          (m.architecture?.modality || '').includes('text->image') ||
          (m.architecture?.modality || '').includes('image-out');

        const contextLen = m.context_length || 128000;
        const contextStr = contextLen >= 1000000 ? `${(contextLen / 1000000).toFixed(0)}M` : `${Math.round(contextLen / 1000)}k`;

        return {
          id: m.id,
          providerId: 'openrouter',
          providerKey: 'openrouter',
          name: m.name || m.id,
          displayName: m.name || m.id,
          description: m.description || `${contextStr} context tokens`,
          type: 'cloud',
          capabilities: {
            text: true,
            vision: isVision,
            imageGeneration: isImageGen,
            audioInput: false,
            audioOutput: false,
            videoInput: false,
            fileInput: true,
            streaming: !isImageGen || !m.id.includes('flux'),
            tools: !isImageGen,
            reasoning: {
              supported: isReasoning,
              visible: isReasoning,
              configurable: isReasoning,
              supportedEfforts: isReasoning ? ['low', 'medium', 'high'] : undefined,
              defaultEffort: isReasoning ? 'medium' : undefined,
            },
          },
          contextWindow: contextLen,
          maxOutputTokens: 8192,
          availability: 'available',
          badge: isFree ? 'FREE' : isImageGen ? 'Image AI' : isReasoning ? 'Reasoning' : isVision ? 'Multimodal' : 'Cloud AI',
          metadata: {
            isFree,
            pricing: m.pricing,
          },
        };
      });
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : 'Timeout';
      console.warn(`[OPENROUTER_DISCOVERY] Error discovering models (${msg}), using defaults.`);
      return [];
    }
  }

  async healthCheck(apiKey?: string): Promise<ProviderHealth> {
    const key = apiKey || process.env.OPENROUTER_API_KEY;
    if (!key) {
      return { status: 'not_configured', message: 'OpenRouter API key not configured' };
    }

    try {
      const startTime = Date.now();
      const res = await fetch('https://openrouter.ai/api/v1/auth/key', {
        headers: { Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(4000),
      });

      const latencyMs = Date.now() - startTime;
      if (res.ok) {
        return { status: 'connected', latencyMs };
      }

      if (res.status === 401 || res.status === 403) {
        return { status: 'invalid_key', message: 'Invalid OpenRouter API Key' };
      }

      return { status: 'unavailable', message: `OpenRouter returned status ${res.status}` };
    } catch (err) {
      return {
        status: 'unavailable',
        message: err instanceof Error ? err.message : 'Connection failed',
      };
    }
  }

  async *streamChat(request: ChatRequest): AsyncIterable<ChatChunk> {
    const { modelId, messages, apiKey, systemPrompt, temperature = 0.7, abortSignal } = request;

    const key = apiKey || process.env.OPENROUTER_API_KEY;
    if (!key) {
      yield {
        type: 'error',
        error: {
          provider: 'openrouter',
          status: 401,
          message: 'OpenRouter API Key is required.',
          userMessage: 'OpenRouter API Key is missing. Please configure your key in Settings or Model Hub.',
          retryable: false,
        },
      };
      return;
    }

    const isImageModel = resolveExecutionMode({ providerId: 'openrouter', modelId }) === 'image';
    const executionMode = isImageModel ? 'image' : 'text';
    const maxTokens = getModelMaxTokens(modelId, executionMode);

    console.log(`[MODEL_ROUTE] provider=openrouter model=${modelId} executionMode=${executionMode}`);
    if (executionMode === 'image') {
      console.log(`[IMAGE_GEN] provider=openrouter model=${modelId} max_tokens=${maxTokens} status=started`);
    } else {
      console.log(`[TEXT_GEN] provider=openrouter model=${modelId} max_tokens=${maxTokens} status=started`);
    }

    const formattedMessages = messages.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    if (systemPrompt) {
      formattedMessages.unshift({ role: 'system', content: systemPrompt });
    }

    // Build payload with model-specific max_tokens and modalities support
    const payload: Record<string, any> = {
      model: modelId,
      messages: formattedMessages,
      temperature,
      max_tokens: maxTokens,
      stream: !isImageModel || !modelId.includes('flux'),
    };

    if (isImageModel) {
      payload.modalities = ['image', 'text'];
    }

    const lastUser = formattedMessages.filter((m) => m.role === 'user').pop();
    const userContentStr = typeof lastUser?.content === 'string' ? lastUser.content : JSON.stringify(lastUser?.content || '');
    const hasInjectedAttachment = userContentStr.includes('=== ATTACHED FILE:') || (systemPrompt || '').includes('<attached_files_context>');
    const totalChars = formattedMessages.reduce((acc, m) => acc + (typeof m.content === 'string' ? m.content.length : 0), 0) + (systemPrompt ? systemPrompt.length : 0);
    const estTokens = Math.ceil(totalChars / 3.8);

    console.log(
      `[PROVIDER_INPUT] provider=openrouter model=${modelId} messageCount=${formattedMessages.length} userContentLength=${userContentStr.length} attachmentInjected=${hasInjectedAttachment} totalInputTokens=${estTokens}`
    );

    let response: Response;
    try {
      response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${key}`,
          'HTTP-Referer': 'https://makkari.ai',
          'X-Title': 'Makkari AI Workspace',
        },
        body: JSON.stringify(payload),
        signal: abortSignal,
      });
    } catch (err) {
      if (abortSignal?.aborted) return;
      yield {
        type: 'error',
        error: this.normalizeError(err),
      };
      return;
    }

    if (!response.ok) {
      const errText = await response.text().catch(() => 'Unknown error');
      let errJson: any = null;
      try {
        errJson = JSON.parse(errText);
      } catch { }

      const providerMsg = errJson?.error?.message || errText;

      // Explicit OpenRouter HTTP 402 handling (Insufficient Credits)
      if (response.status === 402 || (typeof providerMsg === 'string' && providerMsg.includes('requires more credits'))) {
        const creditMsg = 'OpenRouter credits are insufficient for this image generation.';
        if (executionMode === 'image') {
          console.error(`[IMAGE_GEN] provider=openrouter model=${modelId} status=error code=INSUFFICIENT_CREDITS`);
        } else {
          console.error(`[TEXT_GEN] provider=openrouter model=${modelId} status=error code=INSUFFICIENT_CREDITS`);
        }
        console.error(`[IMAGE_GEN] error status=402 msg="${providerMsg}"`);

        yield {
          type: 'error',
          error: {
            provider: 'openrouter',
            status: 402,
            code: 'INSUFFICIENT_CREDITS',
            message: `OpenRouter Insufficient Credits (402): ${providerMsg}`,
            userMessage: creditMsg,
            retryable: false,
          },
        };
        return;
      }

      let userFriendlyMsg = 'Error connecting to OpenRouter.';

      if (response.status === 401) {
        userFriendlyMsg = 'OpenRouter API key is invalid. Please verify your API key in Settings.';
      } else if (response.status === 403) {
        userFriendlyMsg = 'OpenRouter access forbidden. Check your API key and permissions.';
      } else if (response.status === 404) {
        userFriendlyMsg = `Selected OpenRouter model "${modelId}" is unavailable.`;
      } else if (response.status === 413) {
        userFriendlyMsg = "Request exceeds the selected model's context limit.";
      } else if (response.status === 429) {
        userFriendlyMsg = 'OpenRouter free-model rate limit reached. Try again or select another model.';
      } else if (response.status === 503) {
        userFriendlyMsg = 'OpenRouter provider is temporarily unavailable.';
      } else if (errJson?.error?.message) {
        userFriendlyMsg = errJson.error.message;
      }

      if (executionMode === 'image') {
        console.error(`[IMAGE_GEN] error status=${response.status} msg="${providerMsg}"`);
      } else {
        console.error(`[TEXT_GEN] error status=${response.status} msg="${providerMsg}"`);
      }

      yield {
        type: 'error',
        error: {
          provider: 'openrouter',
          status: response.status,
          modelUnavailable: response.status === 404,
          message: `OpenRouter API Error (${response.status}): ${providerMsg}`,
          userMessage: userFriendlyMsg,
          retryable: response.status >= 500 || response.status === 429,
        },
      };
      return;
    }

    // Non-streaming response handling (e.g. for image models that return full JSON)
    const contentType = response.headers.get('content-type') || '';
    if (!payload.stream || contentType.includes('application/json')) {
      try {
        const data = await response.json();
        console.log(`[IMAGE_GEN] response type=json`);

        const choice = data.choices?.[0];
        const msg = choice?.message;
        const userPrompt = messages.filter((m) => m.role === 'user').pop()?.content;

        // 1. Check for dedicated Image API array (e.g. data.data: [{ b64_json, url }])
        if (Array.isArray(data?.data) && data.data.length > 0) {
          const normImages = ImageNormalizer.fromOpenRouter(data.data, userPrompt);
          if (normImages.length > 0) {
            console.log(`[OPENROUTER_STREAM] Dedicated Image API output detected count=${normImages.length}`);
            yield {
              type: 'image',
              images: normImages,
            };
          }
        }

        // 2. Check for structured images array in chat message (e.g. msg.images)
        if (Array.isArray(msg?.images) && msg.images.length > 0) {
          const normImages = ImageNormalizer.fromOpenRouter(msg.images, userPrompt);
          if (normImages.length > 0) {
            console.log(`[OPENROUTER_STREAM] Structured images detected count=${normImages.length}`);
            yield {
              type: 'image',
              images: normImages,
            };
          }
        }

        // 2. Check for content (string or multimodal parts array)
        if (typeof msg?.content === 'string') {
          const cleaned = msg.content.replace(/!\[.*?\]\(data:image\/.*?\)/g, '').trim();
          if (cleaned) {
            yield {
              type: 'text',
              content: msg.content,
            };
          }
        } else if (Array.isArray(msg?.content)) {
          for (const part of msg.content) {
            if (part.type === 'text' && part.text) {
              yield { type: 'text', content: part.text };
            } else if (part.type === 'image_url' && part.image_url?.url) {
              const norm = ImageNormalizer.normalizeUrlOrData(part.image_url.url, 0, userPrompt);
              yield {
                type: 'image',
                images: [norm],
              };
            }
          }
        }

        yield { type: 'done' };
        return;
      } catch (jsonErr) {
        yield {
          type: 'error',
          error: {
            provider: 'openrouter',
            message: 'Failed to parse OpenRouter response JSON.',
            userMessage: 'OpenRouter returned an unparseable response.',
            retryable: true,
          },
        };
        return;
      }
    }

    if (!response.body) {
      yield {
        type: 'error',
        error: {
          provider: 'openrouter',
          message: 'Empty response stream from OpenRouter.',
          userMessage: 'OpenRouter returned an empty response.',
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
          const trimmed = line.trim();
          if (trimmed.startsWith('data: ')) {
            const dataStr = trimmed.slice(6);
            if (dataStr === '[DONE]') {
              break;
            }

            try {
              const parsed = JSON.parse(dataStr);
              const delta = parsed.choices?.[0]?.delta;

              // 1. Normalized reasoning from OpenRouter (e.g. reasoning, reasoning_content, thought)
              if (delta?.reasoning || delta?.reasoning_content || delta?.thought) {
                const reasoningText = delta.reasoning || delta.reasoning_content || delta.thought;
                yield {
                  type: 'reasoning',
                  event: {
                    visibility: 'internal',
                    content: reasoningText,
                    safeToDisplay: false,
                    provider: 'openrouter',
                  },
                };
              }

              // 2. Native tool calls delta handling
              if (Array.isArray(delta?.tool_calls) && delta.tool_calls.length > 0) {
                for (const tc of delta.tool_calls) {
                  yield {
                    type: 'tool_call',
                    metadata: {
                      id: tc.id,
                      name: tc.function?.name,
                      arguments: tc.function?.arguments,
                      provider: 'openrouter',
                    },
                  };
                }
              }

              // 2. Multimodal images in delta
              if (Array.isArray(delta?.images) && delta.images.length > 0) {
                console.log(`[IMAGE_GEN] image detected=true count=${delta.images.length}`);
                const normImages = ImageNormalizer.fromOpenRouter(
                  delta.images,
                  messages.filter((m) => m.role === 'user').pop()?.content
                );
                if (normImages.length > 0) {
                  yield {
                    type: 'image',
                    images: normImages,
                  };
                }
              }

              // 3. Text content (filter inline <think> tags and strip raw base64)
              if (typeof delta?.content === 'string') {
                const textChunk = delta.content;
                if (textChunk.includes('data:image/') || (textChunk.includes('![') && textChunk.includes('data:'))) {
                  const extracted = ImageNormalizer.fromMarkdown(
                    textChunk,
                    messages.filter((m) => m.role === 'user').pop()?.content
                  );
                  if (extracted.length > 0) {
                    yield {
                      type: 'image',
                      images: extracted,
                    };
                    const cleaned = textChunk.replace(/!\[.*?\]\(data:image\/[^)]+\)/g, '').trim();
                    if (cleaned) {
                      const { textDelta, reasoningDelta } = reasoningNormalizer.processChunk(cleaned);
                      if (reasoningDelta) {
                        yield {
                          type: 'reasoning',
                          event: { visibility: 'internal', content: reasoningDelta, safeToDisplay: false, provider: 'openrouter' },
                        };
                      }
                      if (textDelta) {
                        yield { type: 'text', content: textDelta };
                      }
                    }
                  } else {
                    const { textDelta, reasoningDelta } = reasoningNormalizer.processChunk(textChunk);
                    if (reasoningDelta) {
                      yield {
                        type: 'reasoning',
                        event: { visibility: 'internal', content: reasoningDelta, safeToDisplay: false, provider: 'openrouter' },
                      };
                    }
                    if (textDelta) {
                      yield { type: 'text', content: textDelta };
                    }
                  }
                } else {
                  const { textDelta, reasoningDelta } = reasoningNormalizer.processChunk(textChunk);
                  if (reasoningDelta) {
                    yield {
                      type: 'reasoning',
                      event: { visibility: 'internal', content: reasoningDelta, safeToDisplay: false, provider: 'openrouter' },
                    };
                  }
                  if (textDelta) {
                    yield { type: 'text', content: textDelta };
                  }
                }
              } else if (Array.isArray(delta?.content)) {
                for (const part of delta.content) {
                  if (part.type === 'text' && part.text) {
                    const { textDelta, reasoningDelta } = reasoningNormalizer.processChunk(part.text);
                    if (reasoningDelta) {
                      yield {
                        type: 'reasoning',
                        event: { visibility: 'internal', content: reasoningDelta, safeToDisplay: false, provider: 'openrouter' },
                      };
                    }
                    if (textDelta) {
                      yield { type: 'text', content: textDelta };
                    }
                  } else if (part.type === 'image_url' && part.image_url?.url) {
                    const norm = ImageNormalizer.normalizeUrlOrData(
                      part.image_url.url,
                      0,
                      messages.filter((m) => m.role === 'user').pop()?.content
                    );
                    yield {
                      type: 'image',
                      images: [norm],
                    };
                  }
                }
              }
            } catch {
              // Ignore partial JSON chunks
            }
          }
        }
      }

      const flushed = reasoningNormalizer.flush();
      if (flushed.reasoningDelta) {
        yield {
          type: 'reasoning',
          event: { visibility: 'internal', content: flushed.reasoningDelta, safeToDisplay: false, provider: 'openrouter' },
        };
      }
      if (flushed.textDelta) {
        yield { type: 'text', content: flushed.textDelta };
      }

      yield { type: 'done' };

      if (executionMode === 'text') {
        console.log(`[TEXT_GEN] provider=openrouter model=${modelId} status=success`);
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
    return model.providerKey === 'openrouter';
  }

  normalizeError(error: unknown): AIError {
    if (error && typeof error === 'object' && 'name' in error && error.name === 'AbortError') {
      return {
        provider: 'openrouter',
        message: 'Request aborted by user.',
        userMessage: 'Generation stopped.',
        retryable: false,
      };
    }

    const message = error instanceof Error ? error.message : 'Unknown OpenRouter error';
    const is503 = message.includes('503') || message.includes('temporarily unavailable') || message.includes('Service Unavailable');
    const is429 = message.includes('429') || message.includes('rate limit') || message.includes('quota');
    const is413 = message.includes('413') || message.includes('context limit') || message.includes('too large');
    const is401 = message.includes('401') || message.includes('unauthorized') || message.includes('API key is invalid') || message.includes('invalid key');
    const is403 = message.includes('403') || message.includes('forbidden');
    const is404 = message.includes('404') || message.includes('not found') || (message.includes('model') && message.includes('unavailable'));

    const status = is503 ? 503 : is429 ? 429 : is413 ? 413 : is401 ? 401 : is403 ? 403 : is404 ? 404 : 500;

    let userMessage = 'OpenRouter connection error.';
    if (is503) userMessage = 'OpenRouter provider is temporarily unavailable.';
    else if (is429) userMessage = 'OpenRouter free-model rate limit reached. Try again or select another model.';
    else if (is413) userMessage = "Request exceeds the selected model's context limit.";
    else if (is401) userMessage = 'OpenRouter API key is invalid.';
    else if (is403) userMessage = 'OpenRouter access forbidden. Check your API key and permissions.';
    else if (is404) userMessage = 'Selected OpenRouter model is unavailable.';

    return {
      provider: 'openrouter',
      status,
      modelUnavailable: is404,
      message,
      userMessage,
      retryable: is429 || is503,
    };
  }

  async validateKey(apiKey: string): Promise<boolean> {
    const health = await this.healthCheck(apiKey);
    return health.status === 'connected';
  }
}
