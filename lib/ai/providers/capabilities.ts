import { ProviderId } from '../types';

export interface ModelCapabilityMetadata {
  provider: ProviderId;
  modelId: string;
  streaming: boolean;
  cancellation: boolean;
  vision: boolean;
  tools: boolean;
  realtimeAudio: boolean;
  stt: boolean;
  tts: boolean;
  contextWindow: number;
}

export class ModelCapabilitiesRegistry {
  private static capabilitiesMap: Map<string, ModelCapabilityMetadata> = new Map();

  /**
   * Resolves capabilities dynamically based on provider and model ID.
   */
  public static getCapabilities(provider: ProviderId, modelId: string): ModelCapabilityMetadata {
    const key = `${provider}:${modelId}`;
    if (this.capabilitiesMap.has(key)) {
      return this.capabilitiesMap.get(key)!;
    }

    const cleanModel = modelId.toLowerCase();

    // Default heuristics
    let streaming = true;
    let cancellation = true;
    let vision = false;
    let tools = false;
    let realtimeAudio = false;
    let stt = false;
    let tts = false;
    let contextWindow = 8192;

    if (provider === 'gemini') {
      vision = true;
      tools = true;
      cancellation = true;
      if (cleanModel.includes('flash') || cleanModel.includes('pro')) {
        contextWindow = 1000000;
        realtimeAudio = true; // Gemini Live/Realtime capable
      }
    } else if (provider === 'openrouter') {
      if (cleanModel.includes('gpt-4') || cleanModel.includes('claude-3') || cleanModel.includes('gemini')) {
        vision = true;
        tools = true;
        contextWindow = 128000;
      }
    } else if (provider === 'anthropic') {
      vision = true;
      tools = true;
      contextWindow = 200000;
    } else if (provider === 'groq') {
      tools = true;
      contextWindow = 32768;
    } else if (provider === 'puter') {
      streaming = false; // image txt2img
      vision = true;
      tools = false;
    } else if (provider === 'ollama') {
      if (cleanModel.includes('llava') || cleanModel.includes('vision')) {
        vision = true;
      }
      if (cleanModel.includes('llama3.1') || cleanModel.includes('llama3.2') || cleanModel.includes('qwen2.5')) {
        tools = true;
        contextWindow = 32768;
      }
    } else if (provider === 'nvidia') {
      if (
        cleanModel.includes('vision') ||
        cleanModel.includes('vl') ||
        cleanModel.includes('pixtral') ||
        cleanModel.includes('llava') ||
        cleanModel.includes('paligemma') ||
        cleanModel.includes('multimodal')
      ) {
        vision = true;
      }
      if (
        cleanModel.includes('instruct') ||
        cleanModel.includes('it') ||
        cleanModel.includes('llama') ||
        cleanModel.includes('mistral') ||
        cleanModel.includes('qwen') ||
        cleanModel.includes('gpt-oss') ||
        cleanModel.includes('nemotron') ||
        cleanModel.includes('glm')
      ) {
        tools = true;
      }
      contextWindow = 128000;
    }

    const meta: ModelCapabilityMetadata = {
      provider,
      modelId,
      streaming,
      cancellation,
      vision,
      tools,
      realtimeAudio,
      stt,
      tts,
      contextWindow,
    };

    this.capabilitiesMap.set(key, meta);
    return meta;
  }
}
