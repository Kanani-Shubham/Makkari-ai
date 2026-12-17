import { create } from 'zustand';
import {
  RealtimeVoiceSessionManager,
  AuthoritativeVoiceState,
  VoiceSessionSnapshot,
} from '@/lib/ai/voice/session-manager';
import { VoiceTranscriptItem } from '@/lib/ai/voice/realtime-session';

interface VoiceSessionState {
  isOpen: boolean;
  state: AuthoritativeVoiceState;
  sessionId: string | null;
  chatId: string | null;
  transcript: VoiceTranscriptItem[];
  liveTranscript: string;
  inputLevel: number;
  outputLevel: number;
  isMuted: boolean;
  errorMessage: string | null;
  isOtherTabActive: boolean;

  // Actions
  openVoice: (
    chatId: string,
    initialMessages?: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>
  ) => Promise<void>;
  closeVoice: () => Promise<void>;
  toggleMute: () => void;
  interrupt: () => void;
  claimTabOwnership: () => void;
}

export const useVoiceSessionStore = create<VoiceSessionState>((set, get) => {
  const manager = RealtimeVoiceSessionManager.getInstance();

  // Subscribe store directly to authoritative session manager snapshot updates
  manager.subscribe((snap: VoiceSessionSnapshot) => {
    set({
      state: snap.state,
      sessionId: snap.sessionId,
      chatId: snap.chatId,
      isMuted: snap.isMuted,
      inputLevel: snap.inputLevel,
      outputLevel: snap.outputLevel,
      transcript: snap.transcript,
      liveTranscript: snap.liveTranscript,
      errorMessage: snap.errorMessage,
      isOtherTabActive: snap.isOtherTabActive,
    });
  });

  return {
    isOpen: false,
    state: 'IDLE',
    sessionId: null,
    chatId: null,
    transcript: [],
    liveTranscript: '',
    inputLevel: 0,
    outputLevel: 0,
    isMuted: false,
    errorMessage: null,
    isOtherTabActive: false,

    openVoice: async (chatId, initialMessages) => {
      // Idempotency: if voice is already open with the same chat, don't re-trigger
      if (get().isOpen && get().chatId === chatId && manager.getSnapshot().state !== 'ERROR') {
        console.log('[VOICE][STORE] openVoice called while already open, keeping existing UI');
        return;
      }

      set({ isOpen: true, errorMessage: null });
      try {
        await manager.startSession(chatId, initialMessages);
      } catch (err: any) {
        console.error('[VOICE][STORE] failed to open voice session:', err);
      }
    },

    closeVoice: async () => {
      set({ isOpen: false });
      await manager.stopSession('user_closed_ui');
    },

    toggleMute: () => {
      manager.toggleMute();
    },

    interrupt: () => {
      manager.interrupt();
    },

    claimTabOwnership: () => {
      manager.claimTabOwnership();
    },
  };
});
