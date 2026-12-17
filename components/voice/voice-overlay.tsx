'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Mic, MicOff, X, AlertCircle, RefreshCw } from 'lucide-react';
import { useVoiceSessionStore } from '@/lib/store/use-voice-session-store';
import { useModelStore } from '@/lib/store/use-model-store';
import { RealtimeVoiceOrb } from './realtime-voice-orb';
import { cn } from '@/lib/utils';

// Global counter for dev assertions
let activeVoiceUIMountCount = 0;

export function VoiceOverlay() {
  const {
    isOpen,
    state,
    sessionId,
    inputLevel,
    outputLevel,
    isMuted,
    transcript,
    errorMessage,
    isOtherTabActive,
    closeVoice,
    toggleMute,
    interrupt,
    claimTabOwnership,
  } = useVoiceSessionStore();

  const { selectedModel } = useModelStore();
  const [mounted, setMounted] = useState(false);
  const transcriptScrollRef = useRef<HTMLDivElement>(null);

  // SSR hydration safety for createPortal
  useEffect(() => {
    setMounted(true);
  }, []);

  // UI mount lifecycle tracking & duplicate assertion
  useEffect(() => {
    if (!isOpen) return;

    activeVoiceUIMountCount++;
    console.log(`[VOICE][UI] mounted (active UI instances: ${activeVoiceUIMountCount})`);
    if (activeVoiceUIMountCount > 1) {
      console.error('[VOICE][ERROR] DUPLICATE VOICE UI DETECTED: multiple VoiceOverlay instances mounted!');
    }

    return () => {
      activeVoiceUIMountCount = Math.max(0, activeVoiceUIMountCount - 1);
      console.log(`[VOICE][UI] unmounted (remaining UI instances: ${activeVoiceUIMountCount})`);
    };
  }, [isOpen]);

  // Auto-scroll transcript
  useEffect(() => {
    if (transcriptScrollRef.current) {
      transcriptScrollRef.current.scrollTop = transcriptScrollRef.current.scrollHeight;
    }
  }, [transcript]);

  // Global keyboard shortcuts (Escape to exit, Space to toggle mute)
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeVoice();
      } else if (e.code === 'Space' && e.target === document.body) {
        e.preventDefault();
        toggleMute();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, closeVoice, toggleMute]);

  if (!mounted || !isOpen) {
    return null;
  }

  const isAssistantActive = state === 'THINKING' || state === 'AI_SPEAKING';

  // Human-readable status label
  const getStatusLabel = () => {
    if (errorMessage) return errorMessage;
    if (isMuted) return 'Microphone is muted';
    switch (state) {
      case 'CONNECTING':
      case 'RECONNECTING':
        return 'Connecting to Makkari Voice...';
      case 'LISTENING':
        return 'Listening...';
      case 'USER_SPEAKING':
        return 'Listening to you...';
      case 'THINKING':
        return 'Makkari is thinking...';
      case 'AI_SPEAKING':
        return 'Makkari is speaking...';
      case 'INTERRUPTED':
        return 'Interrupted';
      case 'CLOSING':
        return 'Closing session...';
      case 'CLOSED':
      case 'IDLE':
        return 'Ready';
      default:
        return 'Ready';
    }
  };

  // Filter and display recent non-empty transcript items or current active thinking item
  const validTranscript = transcript.filter((item, idx) => {
    if (item.text && item.text.trim().length > 0) return true;
    // Show empty assistant placeholder if and only if it's the latest assistant item AND state is THINKING
    if (item.role === 'assistant' && idx === transcript.length - 1 && state === 'THINKING') {
      return true;
    }
    return false;
  });

  // Cross-tab conflict banner (rendered as a floating top notification, not a full screen takeover)
  if (isOtherTabActive) {
    const bannerContent = (
      <div className="fixed top-4 inset-x-0 z-[99999] max-w-md mx-auto px-4 animate-in fade-in slide-in-from-top-2 duration-200 pointer-events-auto">
        <div className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-400 text-xs shadow-lg backdrop-blur-md bg-white/90 dark:bg-[#1E1E1E]/90">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span className="truncate">Voice Mode active in another tab</span>
          </div>
          <button
            type="button"
            onClick={claimTabOwnership}
            className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-medium text-[11px] shadow-xs transition-colors cursor-pointer shrink-0"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Use Here</span>
          </button>
        </div>
      </div>
    );

    return createPortal(bannerContent, document.body);
  }

  return null;
}
