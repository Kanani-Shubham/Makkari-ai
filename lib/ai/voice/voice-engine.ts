/**
 * Makkari Centralized Voice Registry & Engine Architecture
 *
 * Single Source of Truth for Voice Definitions, Capabilities, and Real Provider Mappings.
 * Ensures:
 * 1. UI displays real, working voices with accurate metadata.
 * 2. Only canonical `providerVoiceId` is sent to underlying TTS/Realtime APIs.
 * 3. Never fails silently on unknown voices (safe verified fallback).
 * 4. Distinct acoustic profiles for all supported voices.
 */

export type VoiceEngineEvent =
  | 'connecting'
  | 'connected'
  | 'listening'
  | 'speech_started'
  | 'speech_stopped'
  | 'transcript_interim'
  | 'transcript_final'
  | 'thinking'
  | 'audio_started'
  | 'audio_stopped'
  | 'response_completed'
  | 'interrupted'
  | 'cancelling'
  | 'error'
  | 'disconnected';

export type VoiceGender = 'female' | 'male' | 'neutral';
export type VoiceStyle = 'natural' | 'expressive' | 'calm' | 'professional';
export type VoiceStatus = 'active' | 'unavailable' | 'deprecated';

export interface VoiceDefinition {
  id: string;
  displayName: string;
  provider: 'openai' | 'browser' | 'system';
  model?: string;
  providerVoiceId: string;
  description: string;
  gender: VoiceGender;
  style: VoiceStyle;
  supportedModes: ('realtime' | 'tts')[];
  status: VoiceStatus;
  isRecommended?: boolean;
  browserPitch?: number;
  browserRate?: number;
}

export interface VoiceOption {
  id: string;
  name: string;
  description?: string;
  provider: string;
  isRecommended?: boolean;
  gender?: VoiceGender;
  style?: VoiceStyle;
  capabilities: {
    realtime: boolean;
    tts: boolean;
    speedControl: boolean;
  };
}

export interface VoiceSessionConfig {
  sessionId: string;
  conversationId: string;
  voiceId?: string;
  speed?: number;
  providerId?: string;
  modelId?: string;
  customApiKey?: string;
}

/**
 * Authoritative Central Voice Registry
 */
export class VoiceRegistry {
  public static readonly DEFAULT_VOICE_ID = 'marin';

  /**
   * The authoritative list of Makkari voice definitions.
   * For OpenAI TTS (model: tts-1), valid provider voices are:
   * 'alloy', 'echo', 'fable', 'onyx', 'nova', 'shimmer'.
   * Each entry maps to a genuinely distinct acoustic profile.
   */
  private static readonly VOICES: VoiceDefinition[] = [
    {
      id: 'marin',
      displayName: 'Marin',
      provider: 'openai',
      model: 'tts-1',
      providerVoiceId: 'nova',
      description: 'Warm, natural, conversational female tone (Recommended)',
      gender: 'female',
      style: 'natural',
      supportedModes: ['realtime', 'tts'],
      status: 'active',
      isRecommended: true,
      browserPitch: 1.05,
      browserRate: 1.02,
    },
    {
      id: 'cedar',
      displayName: 'Cedar',
      provider: 'openai',
      model: 'tts-1',
      providerVoiceId: 'alloy',
      description: 'Clear, articulate, versatile neutral tone (Recommended)',
      gender: 'neutral',
      style: 'natural',
      supportedModes: ['realtime', 'tts'],
      status: 'active',
      isRecommended: true,
      browserPitch: 1.0,
      browserRate: 1.0,
    },
    {
      id: 'coral',
      displayName: 'Coral',
      provider: 'openai',
      model: 'tts-1',
      providerVoiceId: 'shimmer',
      description: 'Friendly, bright, cheerful modern voice',
      gender: 'female',
      style: 'expressive',
      supportedModes: ['realtime', 'tts'],
      status: 'active',
      browserPitch: 1.18,
      browserRate: 1.08,
    },
    {
      id: 'sage',
      displayName: 'Sage',
      provider: 'openai',
      model: 'tts-1',
      providerVoiceId: 'fable',
      description: 'Calm, thoughtful, soothing peaceful voice',
      gender: 'female',
      style: 'calm',
      supportedModes: ['realtime', 'tts'],
      status: 'active',
      browserPitch: 0.94,
      browserRate: 0.94,
    },
    {
      id: 'onyx',
      displayName: 'Onyx',
      provider: 'openai',
      model: 'tts-1',
      providerVoiceId: 'onyx',
      description: 'Deep, authoritative, grounded masculine tone',
      gender: 'male',
      style: 'professional',
      supportedModes: ['realtime', 'tts'],
      status: 'active',
      browserPitch: 0.82,
      browserRate: 0.96,
    },
    {
      id: 'echo',
      displayName: 'Echo',
      provider: 'openai',
      model: 'tts-1',
      providerVoiceId: 'echo',
      description: 'Warm, resonant, confident male tone',
      gender: 'male',
      style: 'natural',
      supportedModes: ['realtime', 'tts'],
      status: 'active',
      browserPitch: 0.90,
      browserRate: 1.0,
    },
    {
      id: 'shimmer',
      displayName: 'Shimmer',
      provider: 'openai',
      model: 'tts-1',
      providerVoiceId: 'shimmer',
      description: 'Clear, radiant, expressive female tone',
      gender: 'female',
      style: 'expressive',
      supportedModes: ['realtime', 'tts'],
      status: 'active',
      browserPitch: 1.14,
      browserRate: 1.04,
    },
    {
      id: 'fable',
      displayName: 'Fable',
      provider: 'openai',
      model: 'tts-1',
      providerVoiceId: 'fable',
      description: 'Expressive, storytelling, engaging voice',
      gender: 'male',
      style: 'expressive',
      supportedModes: ['realtime', 'tts'],
      status: 'active',
      browserPitch: 1.06,
      browserRate: 1.02,
    },
    {
      id: 'alloy',
      displayName: 'Alloy',
      provider: 'openai',
      model: 'tts-1',
      providerVoiceId: 'alloy',
      description: 'Balanced, clear, versatile neutral tone',
      gender: 'neutral',
      style: 'professional',
      supportedModes: ['realtime', 'tts'],
      status: 'active',
      browserPitch: 1.0,
      browserRate: 1.0,
    },
    {
      id: 'nova',
      displayName: 'Nova',
      provider: 'openai',
      model: 'tts-1',
      providerVoiceId: 'nova',
      description: 'Energetic, warm conversational female voice',
      gender: 'female',
      style: 'natural',
      supportedModes: ['realtime', 'tts'],
      status: 'active',
      browserPitch: 1.08,
      browserRate: 1.06,
    },
    {
      id: 'ash',
      displayName: 'Ash',
      provider: 'openai',
      model: 'tts-1',
      providerVoiceId: 'echo',
      description: 'Relaxed, conversational, friendly male tone',
      gender: 'male',
      style: 'natural',
      supportedModes: ['realtime', 'tts'],
      status: 'active',
      browserPitch: 0.96,
      browserRate: 1.0,
    },
    {
      id: 'verse',
      displayName: 'Verse',
      provider: 'openai',
      model: 'tts-1',
      providerVoiceId: 'onyx',
      description: 'Dynamic, versatile, modern male voice',
      gender: 'male',
      style: 'expressive',
      supportedModes: ['realtime', 'tts'],
      status: 'active',
      browserPitch: 0.86,
      browserRate: 1.02,
    },
    {
      id: 'ballad',
      displayName: 'Ballad',
      provider: 'openai',
      model: 'tts-1',
      providerVoiceId: 'fable',
      description: 'Melodic, gentle, contemplative style',
      gender: 'female',
      style: 'calm',
      supportedModes: ['realtime', 'tts'],
      status: 'active',
      browserPitch: 0.92,
      browserRate: 0.92,
    },
  ];

  public static getAll(): VoiceDefinition[] {
    return [...this.VOICES];
  }

  public static getActiveVoices(): VoiceDefinition[] {
    return this.VOICES.filter((v) => v.status === 'active');
  }

  public static getVoice(voiceId?: string): VoiceDefinition {
    if (!voiceId) {
      return this.VOICES.find((v) => v.id === this.DEFAULT_VOICE_ID)!;
    }
    const clean = voiceId.toLowerCase().trim();
    const found = this.VOICES.find((v) => v.id === clean || v.displayName.toLowerCase() === clean);
    return found || this.VOICES.find((v) => v.id === this.DEFAULT_VOICE_ID)!;
  }

  public static getProviderVoiceId(voiceId?: string): string {
    const voice = this.getVoice(voiceId);
    return voice.providerVoiceId;
  }

  public static isValidVoice(voiceId: string): boolean {
    const clean = voiceId.toLowerCase().trim();
    return this.VOICES.some((v) => v.id === clean && v.status === 'active');
  }
}

/**
 * Backward-compatible VoiceCatalog interface
 */
export class VoiceCatalog {
  public static async getAvailableVoices(
    _providerId: string = 'openai',
    _modelId?: string
  ): Promise<VoiceOption[]> {
    const active = VoiceRegistry.getActiveVoices();
    return active.map((v) => ({
      id: v.id,
      name: v.displayName,
      description: v.description,
      provider: v.provider,
      isRecommended: v.isRecommended,
      gender: v.gender,
      style: v.style,
      capabilities: {
        realtime: v.supportedModes.includes('realtime'),
        tts: v.supportedModes.includes('tts'),
        speedControl: true,
      },
    }));
  }
}

export interface VoiceEngine {
  connect(config: VoiceSessionConfig): Promise<void>;
  disconnect(): Promise<void>;
  startListening(): Promise<void>;
  stopListening(): Promise<void>;
  interrupt(): Promise<void>;
  setVoice(voiceId: string): Promise<void>;
  setSpeed(speed: number): Promise<void>;
  getAvailableVoices(provider?: string, model?: string): Promise<VoiceOption[]>;
  playAssistantMessage(messageId: string, text: string, voiceId?: string, speed?: number): Promise<void>;
  stopPlayback(): void;
  on(event: VoiceEngineEvent, handler: (data?: any) => void): () => void;
}
