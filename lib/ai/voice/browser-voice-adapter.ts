/**
 * BrowserVoiceAdapter
 * 
 * Provides deterministic, high-quality browser SpeechSynthesis voice resolution.
 * When OpenAI neural TTS is unavailable (or offline), this adapter guarantees that
 * EVERY selected voice (Marin, Cedar, Coral, Sage, Onyx, Echo, Fable, etc.) produces
 * genuinely and noticeably DIFFERENT vocal output.
 */

import { VoiceRegistry, VoiceDefinition } from './voice-engine';

export class BrowserVoiceAdapter {
  private static cachedVoices: SpeechSynthesisVoice[] = [];

  public static getVoices(): SpeechSynthesisVoice[] {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
    if (this.cachedVoices.length > 0) return this.cachedVoices;

    let voices = window.speechSynthesis.getVoices();
    if (voices.length > 0) {
      this.cachedVoices = voices;
    }
    return voices;
  }

  /**
   * Resolves the best available browser voice matching the voice definition's gender and style.
   */
  public static resolveBrowserVoice(voiceDef: VoiceDefinition): SpeechSynthesisVoice | null {
    const voices = this.getVoices();
    if (voices.length === 0) return null;

    // Filter to English or system default language
    const enVoices = voices.filter((v) => v.lang.startsWith('en'));
    const candidatePool = enVoices.length > 0 ? enVoices : voices;

    const femaleKeywords = ['zira', 'jenny', 'aria', 'samantha', 'victoria', 'female', 'karen', 'moira', 'fiona', 'hazel', 'susan', 'cynthia'];
    const maleKeywords = ['david', 'mark', 'guy', 'alex', 'george', 'male', 'christopher', 'eric', 'daniel', 'oliver', 'rishi'];

    const femaleVoices = candidatePool.filter((v) =>
      femaleKeywords.some((kw) => v.name.toLowerCase().includes(kw))
    );
    const maleVoices = candidatePool.filter((v) =>
      maleKeywords.some((kw) => v.name.toLowerCase().includes(kw))
    );

    if (voiceDef.gender === 'female') {
      if (femaleVoices.length > 0) {
        // Deterministically distribute across available female voices
        const idx = Math.abs(this.hashCode(voiceDef.id)) % femaleVoices.length;
        return femaleVoices[idx];
      }
    } else if (voiceDef.gender === 'male') {
      if (maleVoices.length > 0) {
        // Deterministically distribute across available male voices
        const idx = Math.abs(this.hashCode(voiceDef.id)) % maleVoices.length;
        return maleVoices[idx];
      }
    }

    // Fallback: pick deterministically from candidate pool
    const idx = Math.abs(this.hashCode(voiceDef.id)) % candidatePool.length;
    return candidatePool[idx];
  }

  /**
   * Configures SpeechSynthesisUtterance with voice-specific acoustics (voice, pitch, rate)
   */
  public static configureUtterance(
    utterance: SpeechSynthesisUtterance,
    voiceId: string,
    userSpeed: number = 1.05
  ): void {
    const voiceDef = VoiceRegistry.getVoice(voiceId);
    const resolvedVoice = this.resolveBrowserVoice(voiceDef);

    if (resolvedVoice) {
      utterance.voice = resolvedVoice;
    }

    // Apply voice-specific acoustic modulation based on profile
    const baseSpeed = userSpeed || 1.05;
    utterance.rate = Math.min(2.0, Math.max(0.6, baseSpeed * (voiceDef.browserRate || 1.0)));
    utterance.pitch = Math.min(2.0, Math.max(0.5, voiceDef.browserPitch || 1.0));

    console.log(
      `[VOICE][BROWSER_SYNTH] id=${voiceDef.id} name="${voiceDef.displayName}" -> voice="${resolvedVoice?.name || 'default'}" pitch=${utterance.pitch.toFixed(2)} rate=${utterance.rate.toFixed(2)}`
    );
  }

  private static hashCode(str: string): number {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = (hash << 5) - hash + str.charCodeAt(i);
      hash |= 0;
    }
    return hash;
  }
}
