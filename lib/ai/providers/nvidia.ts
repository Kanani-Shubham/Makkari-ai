import {
  MakkariModel,
  ProviderAdapter,
  ProviderHealth,
  ChatRequest,
  ChatChunk,
  AIError,
} from '../types';
import { StreamingReasoningNormalizer } from '../stream/reasoning-normalizer';
import { parseNvidiaModelMetadata } from '../discovery/nvidia-discovery';

export class NvidiaProviderAdapter implements ProviderAdapter {
  providerKey = 'nvidia' as const;
  name = 'NVIDIA';

  supports(model: MakkariModel): boolean {
    return model.providerId === 'nvidia';
  }

  async discoverModels(apiKey?: string): Promise<MakkariModel[]> {
    const key = apiKey || process.env.NVIDIA_API_KEY;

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
        return this.getStaticFallbackModels('unavailable', `NVIDIA returned HTTP ${res.status}`);
      }

      const data = await res.json();
      const rawList: Array<{ id: string; owned_by?: string; active?: boolean }> = data.data || [];

      // Filter active chat/multimodal models and exclude embedding/guard/detector models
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
        return this.getStaticFallbackModels('available');
      }

      return valid.map((m) => {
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

        const isLargeContext =
          idLower.includes('gpt-oss') ||
          idLower.includes('glm') ||
          idLower.includes('gemma') ||
          idLower.includes('llama-3.3') ||
          idLower.includes('llama-3.1') ||
          idLower.includes('nemotron') ||
          idLower.includes('qwen2.5');

        const contextWin = isLargeContext ? 128000 : 32768;

        return {
          id: m.id,
          providerId: 'nvidia',
          providerKey: 'nvidia',
          name: m.id,
          displayName,
          description: `${publisher} • NVIDIA NIM Free Endpoint • ${isLargeContext ? '128k' : '32k'} context`,
          type: 'cloud',
          capabilities: {
            text: true,
            vision: isVision,
            imageGeneration: false,
            audioInput: false,
            audioOutput: false,
            videoInput: false,
            fileInput: true,
            streaming: true,
            tools: supportsTools,
            nativeTools: supportsTools,
            reasoning: {
              supported: isReasoning,
              visible: isReasoning,
              configurable: isReasoning,
              supportedEfforts: isReasoning ? ['low', 'medium', 'high'] : undefined,
              defaultEffort: isReasoning ? 'medium' : undefined,
            },
          },
          contextWindow: contextWin,
          maxOutputTokens: 8192,
          availability: 'available',
          badge: isReasoning ? 'Fast Reasoning' : isVision ? 'Multimodal' : 'Free Endpoint',
          metadata: {
            publisher,
            accessType: 'free_endpoint',
          },
        };
      });
    } catch (err: any) {
      console.warn(`[NVIDIA_DISCOVERY] Live model discovery error: ${err.message}, using fallback.`);
      return this.getStaticFallbackModels('unavailable', err.message);
    }
  }

  async healthCheck(apiKey?: string): Promise<ProviderHealth> {
    const key = apiKey || process.env.NVIDIA_API_KEY;
    if (!key) {
      return { status: 'not_configured', message: 'NVIDIA API key not configured' };
    }

    try {
      const startTime = Date.now();
      const res = await fetch('https://integrate.api.nvidia.com/v1/models', {
        headers: {
          'Authorization': `Bearer ${key}`,
          'Accept': 'application/json',
        },
        signal: AbortSignal.timeout(4000),
      });

      const latencyMs = Date.now() - startTime;
      if (res.ok) {
        return { status: 'connected', latencyMs };
      }

      if (res.status === 401) {
        return { status: 'invalid_key', message: 'Invalid NVIDIA API key' };
      }

      if (res.status === 403) {
        return { status: 'invalid_key', message: 'NVIDIA API key does not have access or permissions' };
      }

      return { status: 'unavailable', message: `NVIDIA returned status ${res.status}` };
    } catch (err) {
      return {
        status: 'unavailable',
        message: err instanceof Error ? err.message : 'NVIDIA API connection failed',
      };
    }
  }

  async *streamChat(request: ChatRequest): AsyncIterable<ChatChunk> {
    const {
      modelId,
      messages,
      apiKey,
      systemPrompt,
      temperature = 0.7,
      abortSignal,
    } = request;

    const reqAny = request as unknown as { tools?: unknown[]; toolChoice?: unknown; maxTokens?: number };
    const tools = reqAny.tools;
    const toolChoice = reqAny.toolChoice;

    const key = apiKey || process.env.NVIDIA_API_KEY;
    if (!key) {
      yield {
        type: 'error',
        error: {
          provider: 'nvidia',
          status: 401,
          message: 'NVIDIA API Key is required.',
          userMessage: 'NVIDIA API Key is missing. Please add your key in Settings or Model Hub.',
          retryable: false,
        },
      };
      return;
    }

    const { displayName } = parseNvidiaModelMetadata(modelId);
    const requestId = request.chatId || `req_${Date.now()}`;
    console.log(`[NVIDIA] provider=nvidia model=${modelId} displayName="${displayName}" requestId=${requestId}`);

    const isVisionModel =
      modelId.toLowerCase().includes('vision') ||
      modelId.toLowerCase().includes('vl') ||
      modelId.toLowerCase().includes('pixtral') ||
      modelId.toLowerCase().includes('llava') ||
      modelId.toLowerCase().includes('paligemma') ||
      modelId.toLowerCase().includes('multimodal');

    // Format messages for OpenAI-compatible endpoint
    const formattedMessages: Array<{ role: string; content: string | Array<{ type: string; text?: string; image_url?: { url: string } }> }> = [];

    if (systemPrompt) {
      formattedMessages.push({ role: 'system', content: systemPrompt });
    }

    for (const msg of messages) {
      const hasImageAttachments =
        isVisionModel &&
        Array.isArray(msg.attachments) &&
        msg.attachments.some(
          (att) =>
            att.kind === 'image' ||
            att.mimeType?.startsWith('image/') ||
            att.url?.startsWith('data:image/')
        );

      if (hasImageAttachments && isVisionModel) {
        const contentParts: Array<{ type: string; text?: string; image_url?: { url: string } }> = [];
        if (msg.content) {
          contentParts.push({ type: 'text', text: msg.content });
        }
        for (const att of msg.attachments || []) {
          if (
            att.url &&
            (att.kind === 'image' ||
              att.mimeType?.startsWith('image/') ||
              att.url.startsWith('data:image/'))
          ) {
            contentParts.push({
              type: 'image_url',
              image_url: { url: att.url },
            });
          }
        }
        formattedMessages.push({ role: msg.role, content: contentParts });
      } else {
        formattedMessages.push({ role: msg.role, content: msg.content });
      }
    }

    const payload: Record<string, unknown> = {
      model: modelId,
      messages: formattedMessages,
      temperature,
      stream: true,
    };

    if (reqAny.maxTokens) {
      payload.max_tokens = reqAny.maxTokens;
    }

    if (Array.isArray(tools) && tools.length > 0) {
      payload.tools = tools;
      if (toolChoice) {
        payload.tool_choice = toolChoice;
      }
    }

    const lastUser = formattedMessages.filter((m) => m.role === 'user').pop();
    const userContentStr = typeof lastUser?.content === 'string' ? lastUser.content : JSON.stringify(lastUser?.content || '');
    const hasInjectedAttachment = userContentStr.includes('=== ATTACHED FILE:') || (systemPrompt || '').includes('<attached_files_context>');
    const totalChars = formattedMessages.reduce((acc, m) => acc + (typeof m.content === 'string' ? m.content.length : JSON.stringify(m.content).length), 0) + (systemPrompt ? systemPrompt.length : 0);
    const estTokens = Math.ceil(totalChars / 3.8);

    console.log(
      `[PROVIDER_INPUT] provider=nvidia model=${modelId} messageCount=${formattedMessages.length} userContentLength=${userContentStr.length} attachmentInjected=${hasInjectedAttachment} totalInputTokens=${estTokens}`
    );

    let response: Response;
    try {
      response = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${key}`,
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
      } catch {}

      const providerMsg = errJson?.error?.message || errText;

      let userFriendlyMsg = `NVIDIA error (${response.status}): ${providerMsg.slice(0, 150)}`;
      if (response.status === 401) {
        userFriendlyMsg = 'Invalid NVIDIA API key. Please verify your key in Settings.';
      } else if (response.status === 403) {
        userFriendlyMsg = 'NVIDIA key does not have access or permissions to this model.';
      } else if (response.status === 404) {
        userFriendlyMsg = `Selected NVIDIA model "${modelId}" is unavailable or removed from catalog.`;
      } else if (response.status === 429) {
        userFriendlyMsg = 'NVIDIA rate/usage limit reached. Please wait a moment or check your account quota.';
      } else if (response.status >= 500) {
        userFriendlyMsg = 'NVIDIA NIM service temporary error. Please retry.';
      }

      console.error(`[NVIDIA] error status=${response.status} msg="${providerMsg}"`);

      yield {
        type: 'error',
        error: {
          provider: 'nvidia',
          status: response.status,
          modelUnavailable: response.status === 404,
          message: `NVIDIA API Error (${response.status}): ${providerMsg}`,
          userMessage: userFriendlyMsg,
          retryable: response.status >= 500 || response.status === 429,
        },
      };
      return;
    }

    if (!response.body) {
      yield {
        type: 'error',
        error: {
          provider: 'nvidia',
          message: 'Empty response stream from NVIDIA NIM.',
          userMessage: 'NVIDIA returned an empty response.',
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

              // 1. Provider-native reasoning separation (e.g. deepseek-r1, gpt-oss, nemotron thinking)
              if (delta?.reasoning_content || delta?.reasoning || delta?.thought) {
                const reasoningText = delta.reasoning_content || delta.reasoning || delta.thought;
                yield {
                  type: 'reasoning',
                  event: {
                    visibility: 'internal',
                    content: reasoningText,
                    safeToDisplay: false,
                    provider: 'nvidia',
                  },
                };
              }

              // 2. Native tool calling delta
              if (Array.isArray(delta?.tool_calls) && delta.tool_calls.length > 0) {
                for (const tc of delta.tool_calls) {
                  yield {
                    type: 'tool_call',
                    metadata: {
                      id: tc.id,
                      name: tc.function?.name,
                      arguments: tc.function?.arguments,
                      provider: 'nvidia',
                    },
                  };
                }
              }

              // 3. Normalized text content (filtered for inline <think> tags)
              if (typeof delta?.content === 'string') {
                const { textDelta, reasoningDelta } = reasoningNormalizer.processChunk(delta.content);
                if (reasoningDelta) {
                  yield {
                    type: 'reasoning',
                    event: {
                      visibility: 'internal',
                      content: reasoningDelta,
                      safeToDisplay: false,
                      provider: 'nvidia',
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
            } catch {
              // Ignore partial chunk JSON parse errors
            }
          }
        }
      }

      const flushed = reasoningNormalizer.flush();
      if (flushed.reasoningDelta) {
        yield {
          type: 'reasoning',
          event: {
            visibility: 'internal',
            content: flushed.reasoningDelta,
            safeToDisplay: false,
            provider: 'nvidia',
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

  public normalizeError(err: unknown): AIError {
    if (err instanceof Error && err.name === 'AbortError') {
      return {
        provider: 'nvidia',
        message: 'Request was cancelled',
        userMessage: 'Request cancelled.',
        retryable: false,
      };
    }

    const message = err instanceof Error ? err.message : 'Unknown NVIDIA communication error';
    return {
      provider: 'nvidia',
      message,
      userMessage: `NVIDIA connection error: ${message}`,
      retryable: true,
    };
  }

  private getStaticFallbackModels(
    availability: 'available' | 'unavailable' = 'available',
    reason?: string
  ): MakkariModel[] {
    const catalog: Array<{
      id: string;
      displayName: string;
      publisher: string;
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

    return catalog.map((m) => ({
      id: m.id,
      providerId: 'nvidia',
      providerKey: 'nvidia',
      name: m.id,
      displayName: m.displayName,
      description: `${m.publisher} • NVIDIA NIM Free Endpoint • 128k context`,
      type: 'cloud',
      capabilities: {
        text: true,
        vision: false,
        imageGeneration: false,
        audioInput: false,
        audioOutput: false,
        videoInput: false,
        fileInput: true,
        streaming: true,
        tools: true,
        nativeTools: true,
        reasoning: {
          supported: !!m.isReasoning,
          visible: !!m.isReasoning,
          configurable: !!m.isReasoning,
          supportedEfforts: m.isReasoning ? ['low', 'medium', 'high'] : undefined,
          defaultEffort: m.isReasoning ? 'medium' : undefined,
        },
      },
      contextWindow: 128000,
      maxOutputTokens: 8192,
      availability,
      unavailabilityReason: reason,
      badge: m.badge || 'Free Endpoint',
      metadata: {
        publisher: m.publisher,
        accessType: 'free_endpoint',
      },
    }));
  }
}
