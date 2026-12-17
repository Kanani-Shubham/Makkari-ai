'use client';

/**
 * Re-exporting RealtimeVoiceOrb as FluidVoiceOrb for complete backwards compatibility.
 * Guarantees zero duplicate orb implementations across Makkari.
 */
export { RealtimeVoiceOrb as FluidVoiceOrb } from './realtime-voice-orb';
export type { RealtimeVoiceOrbProps as FluidVoiceOrbProps } from './realtime-voice-orb';
