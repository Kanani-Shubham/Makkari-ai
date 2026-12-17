import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface SettingsState {
  theme: 'light' | 'dark' | 'system';
  fontSize: 'small' | 'medium' | 'large';
  reducedMotion: boolean;
  developerMode: boolean;
  autoSave: boolean;

  // Voice Settings
  voiceId: string;
  voiceSpeed: number;
  autoPlayVoice: boolean;
  allowInterruption: boolean;
  selectedMicId: string;

  // Reasoning Display
  reasoningDisplay: 'auto' | 'always' | 'never';

  // Actions
  setTheme: (theme: 'light' | 'dark' | 'system') => void;
  setFontSize: (fontSize: 'small' | 'medium' | 'large') => void;
  setReducedMotion: (reduced: boolean) => void;
  setDeveloperMode: (dev: boolean) => void;
  setAutoSave: (autoSave: boolean) => void;
  setReasoningDisplay: (display: 'auto' | 'always' | 'never') => void;
  setVoiceId: (voiceId: string) => void;
  setVoiceSpeed: (speed: number) => void;
  setAutoPlayVoice: (autoPlay: boolean) => void;
  setAllowInterruption: (allow: boolean) => void;
  setSelectedMicId: (micId: string) => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set, get) => ({
      theme: 'light',
      fontSize: 'medium',
      reducedMotion: false,
      developerMode: false,
      autoSave: true,
      reasoningDisplay: 'auto',

      // Default Voice Preferences
      voiceId: 'marin',
      voiceSpeed: 1.05,
      autoPlayVoice: false,
      allowInterruption: true,
      selectedMicId: 'default',

      setTheme: (theme) => set({ theme }),
      setFontSize: (fontSize) => set({ fontSize }),
      setReducedMotion: (reducedMotion) => set({ reducedMotion }),
      setDeveloperMode: (developerMode) => set({ developerMode }),
      setAutoSave: (autoSave) => set({ autoSave }),
      setReasoningDisplay: (reasoningDisplay) => set({ reasoningDisplay }),
      setVoiceId: (voiceId) => {
        set({ voiceId });
        try {
          const { RealtimeVoiceSessionManager } = require('@/lib/ai/voice/session-manager');
          RealtimeVoiceSessionManager.getInstance().updateVoice(voiceId);
        } catch {}
      },
      setVoiceSpeed: (voiceSpeed) => {
        set({ voiceSpeed });
        try {
          const { RealtimeVoiceSessionManager } = require('@/lib/ai/voice/session-manager');
          RealtimeVoiceSessionManager.getInstance().updateVoice(get().voiceId || 'marin', voiceSpeed);
        } catch {}
      },
      setAutoPlayVoice: (autoPlayVoice) => set({ autoPlayVoice }),
      setAllowInterruption: (allowInterruption) => set({ allowInterruption }),
      setSelectedMicId: (selectedMicId) => set({ selectedMicId }),
    }),
    {
      name: 'makkari-user-settings',
    }
  )
);
