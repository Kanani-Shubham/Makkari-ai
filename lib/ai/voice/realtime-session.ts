import { AudioInputManager } from './audio-input';
import { AudioOutputPlayer } from './audio-output';
import { createSTTProvider, RealtimeSTTProvider } from './stt-engine';
import { StreamingTTSManager } from './tts-stream';
import { ControlIntentDetector } from './control-intent';
import { TurnExecutionState } from '../runtime/turn-state-machine';
import { ConversationController } from '../runtime/conversation-controller';
import { ProviderId } from '../types';
import { generateUUID } from '../runtime/conversation-tree';
import { useSettingsStore } from '@/lib/store/use-settings-store';
import { normalizeSpeechTranscript } from './stt-normalizer';

export interface VoiceTranscriptItem {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  timestamp: number;
}

export class PipelineVoiceSession {
  private sessionId: string;
  private conversationId: string;
  private providerId: ProviderId;
  private modelId: string;
  private customApiKey?: string;
  private audioInput: AudioInputManager;
  private audioOutput: AudioOutputPlayer;
  private stt: RealtimeSTTProvider;
  private tts: StreamingTTSManager;
  private transcript: VoiceTranscriptItem[] = [];
  private isMuted = false;
  private isGenerating = false;
  private isConnected = false;
  private activeGenerationId: string | null = null;
  private voiceSessionId: string;
  private currentInterimUserMsgId: string | null = null;
  private isSubmittingTurn = false;
  // Grace period: minimal 50ms startup buffer to allow buffer initialization
  private bargeInAllowedAt = 0;
  private readonly BARGE_IN_GRACE_MS = 50;

  private static activeSession: PipelineVoiceSession | null = null;

  public static getActiveSession(): PipelineVoiceSession | null {
    return PipelineVoiceSession.activeSession;
  }

  private onTranscriptUpdate?: (items: VoiceTranscriptItem[]) => void;
  private onLiveTranscript?: (text: string) => void;
  private onAudioLevel?: (level: number) => void;
  private onOutputAudioLevel?: (level: number) => void;
  private onStateChange?: (state: TurnExecutionState) => void;

  constructor(params: {
    sessionId: string;
    conversationId: string;
    providerId?: ProviderId;
    modelId?: string;
    customApiKey?: string;
    initialMessages?: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>;
    onTranscriptUpdate?: (items: VoiceTranscriptItem[]) => void;
    onLiveTranscript?: (text: string) => void;
    onAudioLevel?: (level: number) => void;
    onOutputAudioLevel?: (level: number) => void;
    onStateChange?: (state: TurnExecutionState) => void;
  }) {
    this.sessionId = params.sessionId;
    this.voiceSessionId = `vsession_${Date.now()}_${generateUUID().slice(0, 8)}`;
    this.conversationId = params.conversationId;
    this.providerId = params.providerId || 'gemini';
    this.modelId = params.modelId || 'gemini-2.5-flash';
    this.customApiKey = params.customApiKey;
    this.onTranscriptUpdate = params.onTranscriptUpdate;
    this.onLiveTranscript = params.onLiveTranscript;
    this.onAudioLevel = params.onAudioLevel;
    this.onOutputAudioLevel = params.onOutputAudioLevel;
    this.onStateChange = params.onStateChange;

    console.log(`[VOICE_SESSION] created voiceSessionId=${this.voiceSessionId} for chatId=${this.conversationId}`);

    if (params.initialMessages && params.initialMessages.length > 0) {
      this.transcript = params.initialMessages.map((m, idx) => ({
        id: `init_${idx}_${Date.now()}`,
        role: m.role,
        text: m.content,
        timestamp: Date.now(),
      }));
    }

    this.audioInput = new AudioInputManager();
    this.audioOutput = new AudioOutputPlayer();
    this.stt = createSTTProvider();
    this.tts = new StreamingTTSManager();
  }

  public getVoiceSessionId(): string {
    return this.voiceSessionId;
  }

  public async connect(): Promise<void> {
    try {
      // Enforce singleton session: terminate any previous active session
      if (PipelineVoiceSession.activeSession && PipelineVoiceSession.activeSession !== this) {
        console.log(`[VOICE_SESSION] disconnecting previous active voice session`);
        PipelineVoiceSession.activeSession.disconnect('superseded');
      }
      PipelineVoiceSession.activeSession = this;

      console.log(`[VOICE_SESSION] connecting voiceSessionId=${this.voiceSessionId} chatId=${this.conversationId}`);
      const { voiceId, voiceSpeed, allowInterruption } = useSettingsStore.getState();
      this.tts.setVoice(voiceId || 'marin', voiceSpeed || 1.05);

      // 1. Start audio input with level monitoring & echo gating
      await this.audioInput.startListening({
        onSpeechStart: () => {
          if (this.isMuted) return;
          if (!this.tts.getIsSpeaking() && !this.isGenerating) {
            this.setState('USER_SPEAKING');
          }
        },
        onAudioLevel: (level) => {
          this.onAudioLevel?.(level);
        },
        onVocalActivity: (level) => {
          this.stt.notifyVocalActivity?.(level);
        },
      });

      // 2. Start STT with silence turn detection & live interim streaming
      this.stt.start({
        onSpeechStart: () => {
          if (this.isMuted) return;
          // Immediate barge-in when TTS is actively speaking OR model is generating
          if (allowInterruption && (this.tts.getIsSpeaking() || this.isGenerating) && Date.now() >= this.bargeInAllowedAt) {
            console.log(`[VOICE_INTERRUPT] STT speech start -> Immediate Barge-In`);
            this.interrupt();
          } else if (!this.tts.getIsSpeaking()) {
            this.setState('USER_SPEAKING');
          }
        },
        onInterim: (text) => {
          if (this.isMuted) return;

          // Barge-in check on actual recognized words while assistant is speaking or generating
          if (allowInterruption && (this.tts.getIsSpeaking() || this.isGenerating) && Date.now() >= this.bargeInAllowedAt) {
            console.log(`[VOICE_INTERRUPT] speech recognized during speaking/generation -> Immediate Barge-In`);
            this.interrupt();
          }

          this.setState('USER_SPEAKING');
          this.onLiveTranscript?.(text);
        },
        onFinalTurn: (text) => {
          this.onLiveTranscript?.('');
          this.handleUserTurn(text);
        },
        onError: (err) => {
          console.warn('[VOICE_ERROR] phase=stt notice:', err);
        },
      });

      this.isConnected = true;
      this.setState('LISTENING');
      console.log(`[VOICE_SESSION] connected voiceSessionId=${this.voiceSessionId}`);
    } catch (err: any) {
      console.error(`[VOICE_ERROR] phase=connection_failed message="${err.message || 'Unknown'}"`);
      this.setState('CANCELLED');
      throw err;
    }
  }

  private setState(state: TurnExecutionState): void {
    this.onStateChange?.(state);
  }

  /**
   * Barge-In Interrupt: stops TTS, clears audio queues, aborts model generation immediately.
   */
  public interrupt(): void {
    console.log(`[VOICE_INTERRUPT] requested for voiceSessionId=${this.voiceSessionId}`);
    this.tts.cancel();
    console.log('[VOICE_INTERRUPT] tts aborted');
    console.log('[VOICE_INTERRUPT] audio stopped');
    console.log('[VOICE_INTERRUPT] queue cleared');
    this.audioInput.setAssistantSpeaking(false);
    this.onOutputAudioLevel?.(0);
    this.isGenerating = false;

    if (this.activeGenerationId) {
      console.log(`[VOICE_INTERRUPT] model aborted generationId=${this.activeGenerationId}`);
      ConversationController.getInstance().cancelGeneration(this.conversationId);
      this.activeGenerationId = null;
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('makkari:abort_stream'));
    }

    console.log('[VOICE_INTERRUPT] turn invalidated');
    this.stt.resumeListening?.();
    this.setState('LISTENING');
  }

  /**
   * Full Turn Cancel: stops TTS AND aborts the active AI generation.
   * Called when user explicitly says "stop", "cancel", or changes their request.
   */
  public cancelTurn(): void {
    console.log(`[VOICE_CANCEL] manual turn cancel for voiceSessionId=${this.voiceSessionId}`);
    this.tts.cancel();
    this.audioInput.setAssistantSpeaking(false);
    this.onOutputAudioLevel?.(0);
    this.isGenerating = false;
    this.onLiveTranscript?.('');

    if (this.activeGenerationId) {
      console.log(`[VOICE_CANCEL] cancelling generationId=${this.activeGenerationId}`);
      ConversationController.getInstance().cancelGeneration(this.conversationId);
      this.activeGenerationId = null;
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('makkari:abort_stream'));
    }

    this.stt.resumeListening?.();
    this.setState('LISTENING');
  }

  public mute(): void {
    this.isMuted = true;
    this.audioInput.mute();
    this.stt.pauseListening?.();
  }

  public unmute(): void {
    this.isMuted = false;
    this.audioInput.unmute();
    if (!this.isGenerating && !this.tts.getIsSpeaking()) {
      this.stt.resumeListening?.();
    }
  }

  public updateVoice(voiceId: string, speed?: number): void {
    console.log(`[VOICE_SESSION] updating voice to "${voiceId}" speed=${speed || 1.05}`);
    this.tts.setVoice(voiceId, speed || 1.05);
  }

  /**
   * Supports streaming deltas from external text inputs while voice session is open.
   */
  public startExternalTurn(turnId?: string): void {
    if (this.isMuted) return;
    const genId = turnId || `ext_${Date.now()}`;
    this.activeGenerationId = genId;
    this.isGenerating = true;
    this.setState('GENERATING');
    this.bargeInAllowedAt = Date.now() + this.BARGE_IN_GRACE_MS;

    this.tts.startTurn(genId);
    this.tts.setCallbacks({
      onSentenceStart: (sentence) => {
        if (this.activeGenerationId === genId) {
          this.audioInput.setAssistantSpeaking(true);
          this.setState('SPEAKING');
        }
      },
      onAudioLevel: (level) => {
        if (this.activeGenerationId === genId) {
          this.onOutputAudioLevel?.(level);
        }
      },
      onAllFinished: () => {
        if (this.activeGenerationId === genId) {
          this.audioInput.setAssistantSpeaking(false);
          this.onOutputAudioLevel?.(0);
          this.setState('LISTENING');
          this.stt.resumeListening?.();
        }
      },
    });
  }

  public pushExternalDelta(delta: string): void {
    if (this.isMuted) return;
    this.tts.pushToken(delta);
  }

  public flushExternalTurn(): void {
    if (this.isMuted) return;
    this.isGenerating = false;
    this.tts.flush();
  }

  /**
   * Enforces the Realtime Persistence Contract:
   * 1. Final user transcript creates exactly one user turn with clientMessageId.
   * 2. The generation receives generationId.
   * 3. Assistant streaming deltas update exactly one assistant node in chat store.
   * 4. Progressive speech synthesis via StreamingTTSManager.
   */
  private lastTurnSubmissionTime = 0;

  private async handleUserTurn(text: string): Promise<void> {
    if (!text || text.trim().length === 0 || this.isMuted) {
      this.currentInterimUserMsgId = null;
      this.onLiveTranscript?.('');
      return;
    }

    const now = Date.now();
    // Auto-release lock if held for > 8000ms
    if (this.isSubmittingTurn) {
      if (now - this.lastTurnSubmissionTime > 8000) {
        console.warn(`[VOICE_TURN_LOCK] force-released after timeout duration=${now - this.lastTurnSubmissionTime}ms`);
        this.isSubmittingTurn = false;
      } else {
        console.log(`[VOICE_TURN] Ignored duplicate/concurrent turn submission for text="${text}"`);
        return;
      }
    }
    this.isSubmittingTurn = true;
    this.lastTurnSubmissionTime = now;

    // If previous generation or speech was running, cancel it cleanly for this new turn
    if (this.isGenerating || this.tts.getIsSpeaking()) {
      console.log('[VOICE_TURN] Interrupting prior turn for new user speech turn');
      this.interrupt();
    }

    const turnStartTime = Date.now();
    const rawTranscript = text.trim();
    this.onLiveTranscript?.('');

    const turnId = `${Date.now()}_${generateUUID().slice(0, 6)}`;
    const clientMessageId = `vturn_${turnId}`;

    console.log(`[VOICE_TIMING] turn=${turnId} event=turn_submitted text="${rawTranscript}"`);

    // Check control intent (e.g. "stop", "cancel")
    const control = ControlIntentDetector.detect(rawTranscript);
    if (control.isControl) {
      if (control.action === 'CANCEL' || control.action === 'PAUSE') {
        // Explicit user cancel → full turn cancel (stops TTS + aborts generation)
        this.cancelTurn();
        this.currentInterimUserMsgId = null;
        this.isSubmittingTurn = false;
        return;
      }
    }

    // Stage 2: Context-Aware Speech Correction
    const recentMessages = this.transcript
      .slice(-4)
      .map((t) => ({ role: t.role, content: t.text }));

    console.log(`[VOICE_TIMING] turn=${turnId} event=normalize_started`);
    const normResult = await normalizeSpeechTranscript(rawTranscript, {
      recentMessages,
    });
    const normalizedTranscript = normResult.normalizedTranscript || rawTranscript;
    console.log(`[VOICE_TIMING] turn=${turnId} event=normalize_completed elapsed=${Date.now() - turnStartTime}ms provider=${normResult.provider} text="${normalizedTranscript}"`);

    console.log(`[VOICE_TURN] turnId=${turnId} clientMessageId=${clientMessageId} text="${normalizedTranscript}"`);

    // 1. Finalize User Turn in local transcript with normalized text immediately
    if (this.currentInterimUserMsgId) {
      const existing = this.transcript.find((t) => t.id === this.currentInterimUserMsgId);
      if (existing) {
        existing.text = normalizedTranscript;
      }
      this.currentInterimUserMsgId = null;
    } else {
      this.transcript.push({
        id: `voice_u_${turnId}`,
        role: 'user',
        text: normalizedTranscript,
        timestamp: Date.now(),
      });
    }

    // 2. Prepare assistant voice turn
    const astMsgId = `voice_a_${turnId}`;
    const astItem: VoiceTranscriptItem = {
      id: astMsgId,
      role: 'assistant',
      text: '',
      timestamp: Date.now(),
    };
    this.transcript.push(astItem);
    this.onTranscriptUpdate?.([...this.transcript]);

    this.isGenerating = true;
    this.setState('GENERATING');
    // Set barge-in grace period: disallow for BARGE_IN_GRACE_MS after generation starts
    this.bargeInAllowedAt = Date.now() + this.BARGE_IN_GRACE_MS;

    const generationId = `gen_${generateUUID()}`;
    this.activeGenerationId = generationId;
    console.log(`[VOICE_GENERATION] generationId=${generationId} started for voice turn`);

    this.tts.startTurn(generationId);
    this.tts.setCallbacks({
      onSentenceStart: (sentence) => {
        if (this.activeGenerationId === generationId) {
          console.log(`[VOICE_TIMING] turn=${turnId} event=tts_started elapsed=${Date.now() - turnStartTime}ms sentence="${sentence.slice(0, 30)}..."`);
          this.audioInput.setAssistantSpeaking(true);
          this.setState('SPEAKING');
        }
      },
      onAudioLevel: (level) => {
        if (this.activeGenerationId === generationId) {
          this.onOutputAudioLevel?.(level);
        }
      },
      onAllFinished: () => {
        if (this.activeGenerationId === generationId) {
          console.log('[VOICE_AUDIO] playback ended -> [VOICE_SESSION] returning to listening');
          console.log('[VOICE_TURN] completed');
          this.audioInput.setAssistantSpeaking(false);
          this.onOutputAudioLevel?.(0);
          this.setState('LISTENING');
          // Resume STT listening after speech completes
          this.stt.resumeListening?.();
        }
      },
    });

    let firstTokenLogged = false;

    try {
      console.log(`[VOICE_TIMING] turn=${turnId} event=chat_stream_started elapsed=${Date.now() - turnStartTime}ms`);
      // 3. Single authoritative stream execution through ConversationController
      const userNodeId = await ConversationController.getInstance().sendVoiceTurn(
        this.conversationId,
        normalizedTranscript,
        clientMessageId,
        this.voiceSessionId,
        (delta) => {
          if (this.activeGenerationId === generationId) {
            if (!firstTokenLogged && delta.trim().length > 0) {
              firstTokenLogged = true;
              console.log(`[VOICE_TIMING] turn=${turnId} event=first_model_token elapsed=${Date.now() - turnStartTime}ms token="${delta.slice(0, 15)}"`);
            }
            astItem.text += delta;
            this.onTranscriptUpdate?.([...this.transcript]);
            this.tts.pushToken(delta);
          } else {
            console.log(`[VOICE_INTERRUPT] stale delta discarded generationId=${generationId}`);
          }
        },
        () => {
          if (this.activeGenerationId === generationId) {
            console.log(`[VOICE_GENERATION] completed generationId=${generationId}`);
            this.isGenerating = false;
            if (astItem.text.trim().length > 0) {
              this.tts.flush();
            } else {
              astItem.text = "I'm sorry, I didn't get a response. Please try again.";
              this.onTranscriptUpdate?.([...this.transcript]);
              this.tts.pushToken(astItem.text);
              this.tts.flush();
            }
          }
        },
        {
          rawTranscript,
          normalizedTranscript,
          sttConfidence: normResult.confidence,
          sttProvider: normResult.provider,
        }
      );
      console.log(`[VOICE_TURN] persisted userNodeId=${userNodeId}`);
    } catch (err: any) {
      console.error('[VOICE_ERROR] phase=generation_stream error:', err);
      this.isGenerating = false;
      this.audioInput.setAssistantSpeaking(false);
      this.onOutputAudioLevel?.(0);
      this.stt.resumeListening?.();
      if (this.activeGenerationId === generationId) {
        astItem.text = "I had trouble reaching the AI model. Please try again.";
        this.onTranscriptUpdate?.([...this.transcript]);
        this.tts.pushToken(astItem.text);
        this.tts.flush();
      }
    } finally {
      this.isSubmittingTurn = false;
    }
  }

  public disconnect(reason = 'user'): void {
    console.log(`[VOICE_SESSION] stopping reason=${reason} voiceSessionId=${this.voiceSessionId}`);
    if (PipelineVoiceSession.activeSession === this) {
      PipelineVoiceSession.activeSession = null;
    }
    this.tts.cancel();
    this.audioInput.setAssistantSpeaking(false);
    this.audioInput.stopListening();
    this.stt.stop();
    this.onOutputAudioLevel?.(0);
    this.isGenerating = false;
    this.isConnected = false;

    if (this.activeGenerationId) {
      ConversationController.getInstance().cancelGeneration(this.conversationId);
      this.activeGenerationId = null;
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('makkari:abort_stream'));
    }

    this.transcript = [];
    this.currentInterimUserMsgId = null;
    this.onLiveTranscript?.('');
    console.log(`[VOICE_SESSION] disconnected cleanly (id: ${this.voiceSessionId})`);
  }

  public getTranscript(): VoiceTranscriptItem[] {
    return this.transcript;
  }
}
