/**
 * RealtimeVoiceSessionManager
 * 
 * Central authoritative singleton service for Makkari Realtime Voice.
 * Enforces the core invariant:
 *   ONE USER -> ONE ACTIVE REALTIME VOICE SESSION -> ONE MICROPHONE STREAM -> ONE AUDIO OUTPUT -> ONE VOICE UI -> ONE ORB
 * 
 * Manages:
 * - Session lifecycle & authoritative UUID
 * - Single active PipelineVoiceSession
 * - Single microphone MediaStream & Web Audio context lifecycle
 * - State machine transitions & audio reactivity levels
 * - Cross-tab coordination via BroadcastChannel
 * - Development assertions and debugging logs
 */

import { PipelineVoiceSession, VoiceTranscriptItem } from './realtime-session';
import { useModelStore } from '@/lib/store/use-model-store';
import { useSettingsStore } from '@/lib/store/use-settings-store';
import { generateUUID } from '../runtime/conversation-tree';

export type AuthoritativeVoiceState =
  | 'IDLE'
  | 'CONNECTING'
  | 'CONNECTED'
  | 'LISTENING'
  | 'USER_SPEAKING'
  | 'THINKING'
  | 'AI_SPEAKING'
  | 'INTERRUPTED'
  | 'MUTED'
  | 'RECONNECTING'
  | 'ERROR'
  | 'CLOSING'
  | 'CLOSED';

export interface VoiceSessionSnapshot {
  sessionId: string | null;
  chatId: string | null;
  state: AuthoritativeVoiceState;
  isMuted: boolean;
  inputLevel: number;
  outputLevel: number;
  transcript: VoiceTranscriptItem[];
  liveTranscript: string;
  errorMessage: string | null;
  isOtherTabActive: boolean;
}

type StateListener = (snapshot: VoiceSessionSnapshot) => void;

interface CrossTabMessage {
  type: 'ACQUIRE_VOICE' | 'RELEASE_VOICE' | 'PING_VOICE' | 'PONG_VOICE';
  tabId: string;
  sessionId?: string;
  chatId?: string;
}

export class RealtimeVoiceSessionManager {
  private static instance: RealtimeVoiceSessionManager | null = null;

  // Single tab identifier
  private readonly tabId = `tab_${generateUUID().slice(0, 8)}`;
  private broadcastChannel: BroadcastChannel | null = null;

  // Authoritative session variables
  private activeSessionId: string | null = null;
  private activeChatId: string | null = null;
  private state: AuthoritativeVoiceState = 'IDLE';
  private activePipelineSession: PipelineVoiceSession | null = null;
  private isMuted = false;
  private inputLevel = 0;
  private outputLevel = 0;
  private transcript: VoiceTranscriptItem[] = [];
  private liveTranscript = '';
  private errorMessage: string | null = null;
  private isOtherTabActive = false;

  // Listeners
  private listeners = new Set<StateListener>();

  // Dev counters for assertions
  private static devActiveSessionsCount = 0;
  private static devActiveMicrophonesCount = 0;

  private constructor() {
    this.initCrossTabCoordinator();
  }

  public static getInstance(): RealtimeVoiceSessionManager {
    if (!RealtimeVoiceSessionManager.instance) {
      RealtimeVoiceSessionManager.instance = new RealtimeVoiceSessionManager();
    }
    return RealtimeVoiceSessionManager.instance;
  }

  /**
   * Cross-tab coordination via BroadcastChannel
   */
  private initCrossTabCoordinator(): void {
    if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return;

    try {
      this.broadcastChannel = new BroadcastChannel('makkari_voice_session_coordinator');
      this.broadcastChannel.onmessage = (event: MessageEvent<CrossTabMessage>) => {
        const msg = event.data;
        if (!msg || msg.tabId === this.tabId) return;

        switch (msg.type) {
          case 'ACQUIRE_VOICE':
            // Another tab acquired voice
            if (this.activePipelineSession) {
              console.warn(
                `[VOICE][COORDINATION] Another tab (${msg.tabId}) acquired voice. Yielding current session cleanly.`
              );
              this.stopSession('yielded_to_other_tab');
            }
            this.isOtherTabActive = true;
            this.notify();
            break;

          case 'RELEASE_VOICE':
            // Other tab released voice
            this.isOtherTabActive = false;
            this.notify();
            break;

          case 'PING_VOICE':
            // Other tab inquiring if a session is currently active here
            if (this.activePipelineSession) {
              this.broadcastChannel?.postMessage({
                type: 'PONG_VOICE',
                tabId: this.tabId,
                sessionId: this.activeSessionId || undefined,
                chatId: this.activeChatId || undefined,
              });
            }
            break;

          case 'PONG_VOICE':
            // Received confirmation of active session in other tab
            if (!this.activePipelineSession) {
              this.isOtherTabActive = true;
              this.notify();
            }
            break;
        }
      };

      // Inquire existing sessions on boot
      this.broadcastChannel.postMessage({
        type: 'PING_VOICE',
        tabId: this.tabId,
      });
    } catch (err) {
      console.warn('[VOICE][COORDINATION] BroadcastChannel not supported or failed to initialize:', err);
    }
  }

  /**
   * Start or Reuse Voice Session
   */
  public async startSession(
    chatId: string,
    initialMessages?: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>
  ): Promise<string> {
    // 1. If an active session already exists for this chat and is live, reuse it
    if (this.activePipelineSession && this.activeChatId === chatId && this.state !== 'ERROR' && this.state !== 'CLOSED') {
      console.log(`[VOICE][SESSION] reuse ${this.activeSessionId} for chatId=${chatId}`);
      return this.activeSessionId!;
    }

    // 2. If a session is running on another chat or stale, cleanly close it first
    if (this.activePipelineSession) {
      console.log(`[VOICE][SESSION] cleanly closing existing session ${this.activeSessionId} before starting new one`);
      await this.stopSession('superseded');
    }

    // 3. Generate authoritative session ID
    const sessionId = `vsession_${Date.now()}_${generateUUID().slice(0, 8)}`;
    this.activeSessionId = sessionId;
    this.activeChatId = chatId;
    this.errorMessage = null;
    this.isMuted = false;
    this.inputLevel = 0;
    this.outputLevel = 0;
    this.transcript = initialMessages
      ? initialMessages
          .filter((m) => m && m.content && m.content.trim().length > 0)
          .map((m, idx) => ({
            id: `init_${idx}_${Date.now()}`,
            role: m.role,
            text: m.content.trim(),
            timestamp: Date.now(),
          }))
      : [];

    this.transitionState('CONNECTING');
    console.log(`[VOICE][SESSION] create ${sessionId} for chatId=${chatId}`);

    // Notify other tabs
    this.broadcastChannel?.postMessage({
      type: 'ACQUIRE_VOICE',
      tabId: this.tabId,
      sessionId,
      chatId,
    });

    // Development Assertions
    RealtimeVoiceSessionManager.devActiveSessionsCount++;
    if (RealtimeVoiceSessionManager.devActiveSessionsCount > 1) {
      console.error('[VOICE][ERROR] DUPLICATE SESSION DETECTED: multiple active voice sessions in runtime!');
    }

    const { selectedProvider, selectedModel, customKeys } = useModelStore.getState();
    const customKey = customKeys[selectedProvider];

    // Instantiate authoritative PipelineVoiceSession
    const pipeline = new PipelineVoiceSession({
      sessionId,
      conversationId: chatId,
      providerId: selectedProvider,
      modelId: selectedModel,
      customApiKey: customKey,
      initialMessages,
      onLiveTranscript: (text) => {
        if (this.activeSessionId !== sessionId) return;
        this.liveTranscript = text;
        this.notify();
      },
      onTranscriptUpdate: (items) => {
        if (this.activeSessionId !== sessionId) return; // Stale session protection
        this.transcript = items;
        this.notify();
      },
      onAudioLevel: (level) => {
        if (this.activeSessionId !== sessionId) return; // Stale session protection
        this.inputLevel = level;
        this.notify();
      },
      onOutputAudioLevel: (level) => {
        if (this.activeSessionId !== sessionId) return; // Stale session protection
        this.outputLevel = level;
        this.notify();
      },
      onStateChange: (turnState) => {
        if (this.activeSessionId !== sessionId) return; // Stale session protection
        this.mapTurnStateToAuthoritativeState(turnState);
      },
    });

    this.activePipelineSession = pipeline;
    RealtimeVoiceSessionManager.devActiveMicrophonesCount++;
    console.log('[VOICE][MIC] acquired');

    try {
      await pipeline.connect();
      if (this.activeSessionId === sessionId) {
        this.transitionState('LISTENING');
        console.log(`[VOICE][SESSION] connected ${sessionId}`);
      }
      return sessionId;
    } catch (err: any) {
      console.error(`[VOICE][ERROR] Failed to start voice session ${sessionId}:`, err);
      if (this.activeSessionId === sessionId) {
        this.errorMessage = err.message?.includes('denied')
          ? 'Microphone access is blocked. Please allow microphone access in your browser settings and try again.'
          : err.message || 'Failed to initialize voice session.';
        this.transitionState('ERROR');
      }
      await this.cleanupResources();
      throw err;
    }
  }

  /**
   * Stop Authoritative Voice Session
   */
  public async stopSession(reason = 'user_exit'): Promise<void> {
    const sid = this.activeSessionId;
    if (!sid && !this.activePipelineSession) {
      return;
    }

    console.log(`[VOICE][SESSION] close ${sid || 'unknown'} reason=${reason}`);
    this.transitionState('CLOSING');

    await this.cleanupResources();

    this.transitionState('CLOSED');
    this.state = 'IDLE';
    this.activeSessionId = null;
    this.activeChatId = null;
    this.inputLevel = 0;
    this.outputLevel = 0;
    this.liveTranscript = '';
    this.notify();

    // Broadcast release to other tabs
    this.broadcastChannel?.postMessage({
      type: 'RELEASE_VOICE',
      tabId: this.tabId,
      sessionId: sid || undefined,
    });
  }

  /**
   * Internal Resource Cleanup
   */
  private async cleanupResources(): Promise<void> {
    this.liveTranscript = '';
    if (this.activePipelineSession) {
      this.activePipelineSession.disconnect('session_manager_cleanup');
      this.activePipelineSession = null;
    }

    if (RealtimeVoiceSessionManager.devActiveSessionsCount > 0) {
      RealtimeVoiceSessionManager.devActiveSessionsCount = Math.max(0, RealtimeVoiceSessionManager.devActiveSessionsCount - 1);
    }
    if (RealtimeVoiceSessionManager.devActiveMicrophonesCount > 0) {
      RealtimeVoiceSessionManager.devActiveMicrophonesCount = Math.max(0, RealtimeVoiceSessionManager.devActiveMicrophonesCount - 1);
    }

    console.log('[VOICE][MIC] released');
    console.log('[VOICE][AUDIO] stopped');
  }

  /**
   * Toggle Mute State
   */
  public toggleMute(): void {
    if (!this.activePipelineSession) return;

    this.isMuted = !this.isMuted;
    if (this.isMuted) {
      this.activePipelineSession.mute();
      this.transitionState('MUTED');
      console.log('[VOICE][MIC] muted');
    } else {
      this.activePipelineSession.unmute();
      this.transitionState('LISTENING');
      console.log('[VOICE][MIC] unmuted');
    }
  }

  /**
   * Barge-in Interruption
   */
  public interrupt(): void {
    if (!this.activePipelineSession) return;
    console.log('[VOICE][INTERRUPT] user triggered barge-in');
    this.activePipelineSession.interrupt();
    this.transitionState('INTERRUPTED');
  }

  /**
   * Update voice on active session without restart
   */
  public updateVoice(voiceId: string, speed?: number): void {
    if (this.activePipelineSession) {
      console.log(`[VOICE][SESSION] updating active voice to "${voiceId}"`);
      this.activePipelineSession.updateVoice(voiceId, speed);
    }
  }

  /**
   * Map turn execution states to authoritative voice states
   */
  private mapTurnStateToAuthoritativeState(turnState: string): void {
    if (this.isMuted) {
      this.transitionState('MUTED');
      return;
    }

    switch (turnState) {
      case 'LISTENING':
        this.transitionState('LISTENING');
        break;
      case 'USER_SPEAKING':
        this.transitionState('USER_SPEAKING');
        break;
      case 'GENERATING':
      case 'PLANNING':
      case 'ROUTING':
      case 'TOOL_RUNNING':
        this.transitionState('THINKING');
        break;
      case 'SPEAKING':
        this.transitionState('AI_SPEAKING');
        break;
      case 'INTERRUPTED':
        this.transitionState('INTERRUPTED');
        break;
      case 'IDLE':
      case 'COMPLETED':
        this.transitionState('LISTENING');
        break;
      case 'CANCELLED':
        this.transitionState('IDLE');
        break;
    }
  }

  private transitionState(newState: AuthoritativeVoiceState): void {
    if (this.state === newState) return;
    this.state = newState;
    console.log(`[VOICE][STATE] ${newState}`);
    this.notify();
  }

  public getSnapshot(): VoiceSessionSnapshot {
    return {
      sessionId: this.activeSessionId,
      chatId: this.activeChatId,
      state: this.state,
      isMuted: this.isMuted,
      inputLevel: this.inputLevel,
      outputLevel: this.outputLevel,
      transcript: this.transcript,
      liveTranscript: this.liveTranscript,
      errorMessage: this.errorMessage,
      isOtherTabActive: this.isOtherTabActive,
    };
  }

  public subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      try {
        listener(snap);
      } catch (err) {
        console.error('[VOICE][LISTENER] Error in state listener:', err);
      }
    }
  }

  /**
   * Tab ownership transfer
   */
  public claimTabOwnership(): void {
    this.isOtherTabActive = false;
    this.broadcastChannel?.postMessage({
      type: 'ACQUIRE_VOICE',
      tabId: this.tabId,
      sessionId: this.activeSessionId || undefined,
      chatId: this.activeChatId || undefined,
    });
    this.notify();
  }
}
