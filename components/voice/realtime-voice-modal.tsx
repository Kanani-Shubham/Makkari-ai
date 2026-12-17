'use client';

/**
 * RealtimeVoiceModal (Legacy shim)
 * 
 * Delegated to the single authoritative VoiceOverlay via useVoiceSessionStore.
 * Prevents any duplicate session or dual-UI instances from being mounted.
 */
import React, { useEffect } from 'react';
import { useVoiceSessionStore } from '@/lib/store/use-voice-session-store';

interface RealtimeVoiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  conversationId: string;
  initialMessages?: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>;
}

export function RealtimeVoiceModal({
  isOpen,
  onClose,
  conversationId,
  initialMessages,
}: RealtimeVoiceModalProps) {
  const { openVoice } = useVoiceSessionStore();

  useEffect(() => {
    if (isOpen && conversationId) {
      openVoice(conversationId, initialMessages);
    }
  }, [isOpen, conversationId, initialMessages, openVoice]);

  // The actual single VoiceOverlay is mounted once at the dashboard root
  return null;
}
