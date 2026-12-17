'use client';

/**
 * Re-exporting RealtimeVoiceOrb as VoiceOrb to ensure a SINGLE authoritative orb.
 * Eliminates duplicate secondary orb visualizations while maintaining API compatibility.
 */
import React from 'react';
import { RealtimeVoiceOrb } from './realtime-voice-orb';
import { AuthoritativeVoiceState } from '@/lib/ai/voice/session-manager';

export type VoiceOrbState =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'user_speaking'
  | 'thinking'
  | 'speaking'
  | 'explaining'
  | 'interrupted'
  | 'muted'
  | 'error'
  | 'ended';

export type VoiceOrbSizePreset = 'compact' | 'comfortable' | 'immersive';

export interface VoiceOrbProps {
  state: VoiceOrbState;
  audioLevel?: number;
  outputLevel?: number;
  className?: string;
  size?: number | VoiceOrbSizePreset;
}

function mapLegacyStateToAuthoritative(s: VoiceOrbState): AuthoritativeVoiceState {
  switch (s) {
    case 'listening':
      return 'LISTENING';
    case 'user_speaking':
      return 'USER_SPEAKING';
    case 'thinking':
      return 'THINKING';
    case 'speaking':
    case 'explaining':
      return 'AI_SPEAKING';
    case 'muted':
      return 'MUTED';
    case 'interrupted':
      return 'INTERRUPTED';
    case 'connecting':
      return 'CONNECTING';
    case 'error':
      return 'ERROR';
    case 'ended':
      return 'CLOSED';
    default:
      return 'IDLE';
  }
}

export function VoiceOrb({
  state,
  audioLevel = 0,
  outputLevel = 0,
  className,
  size,
}: VoiceOrbProps) {
  const authoritativeState = mapLegacyStateToAuthoritative(state);
  const numericSize =
    typeof size === 'number'
      ? size
      : size === 'compact'
      ? 160
      : size === 'immersive'
      ? 300
      : 220;

  return (
    <RealtimeVoiceOrb
      state={authoritativeState}
      inputLevel={audioLevel}
      outputLevel={outputLevel}
      className={className}
      size={numericSize}
    />
  );
}
