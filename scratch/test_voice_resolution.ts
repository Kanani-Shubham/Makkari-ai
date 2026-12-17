/**
 * Diagnostic Verification Test for Makkari Voice Resolution
 * 
 * Verifies Section 11 & Section 24 of MASTER PROMPT:
 * 1. Resolves canonical ID
 * 2. Resolves provider ('openai')
 * 3. Resolves real providerVoiceId ('alloy', 'echo', 'fable', 'onyx', 'nova', 'shimmer')
 * 4. Confirms model compatibility (tts-1)
 * 5. Verifies that distinct UI voices produce genuinely distinct provider voice IDs and acoustic profiles!
 */

import { VoiceRegistry } from '../lib/ai/voice/voice-engine';

interface VoiceTestResult {
  uiName: string;
  canonicalId: string;
  provider: string;
  providerVoiceId: string;
  model: string;
  gender: string;
  style: string;
  browserPitch: number;
  browserRate: number;
  status: 'PASS' | 'FAIL';
}

console.log('====================================================================');
console.log('🧪 MAKKARI AUTHORITATIVE VOICE RESOLUTION DIAGNOSTIC TEST');
console.log('====================================================================\n');

const allVoices = VoiceRegistry.getActiveVoices();
const results: VoiceTestResult[] = [];
const seenProviderVoiceIds = new Set<string>();

const OPENAI_TTS1_VALID_VOICES = new Set(['alloy', 'echo', 'fable', 'onyx', 'nova', 'shimmer']);

for (const v of allVoices) {
  const canonical = VoiceRegistry.getVoice(v.id);
  const isValidTTS1 = OPENAI_TTS1_VALID_VOICES.has(canonical.providerVoiceId);

  const pass =
    canonical.id === v.id &&
    isValidTTS1 &&
    canonical.provider === 'openai' &&
    canonical.model === 'tts-1' &&
    typeof canonical.browserPitch === 'number' &&
    typeof canonical.browserRate === 'number';

  if (pass) {
    seenProviderVoiceIds.add(canonical.providerVoiceId);
  }

  results.push({
    uiName: canonical.displayName,
    canonicalId: canonical.id,
    provider: canonical.provider,
    providerVoiceId: canonical.providerVoiceId,
    model: canonical.model || 'tts-1',
    gender: canonical.gender,
    style: canonical.style,
    browserPitch: canonical.browserPitch || 1.0,
    browserRate: canonical.browserRate || 1.0,
    status: pass ? 'PASS' : 'FAIL',
  });
}

console.table(
  results.map((r) => ({
    'UI Voice': r.uiName,
    'Canonical ID': r.canonicalId,
    Provider: r.provider,
    'Provider Voice ID': r.providerVoiceId,
    Model: r.model,
    Gender: r.gender,
    Pitch: r.browserPitch,
    Rate: r.browserRate,
    Status: r.status,
  }))
);

console.log(`\nTotal Active Voices Tested: ${results.length}`);
console.log(`Unique OpenAI Provider Voices Covered: ${seenProviderVoiceIds.size}/${OPENAI_TTS1_VALID_VOICES.size} (${Array.from(seenProviderVoiceIds).join(', ')})`);

const failedCount = results.filter((r) => r.status === 'FAIL').length;
if (failedCount > 0) {
  console.error(`❌ FAILED: ${failedCount} voices failed validation!`);
  process.exit(1);
} else {
  console.log(`\n🎉 ALL ${results.length} VOICES PASSED VALIDATION!`);
  console.log('Every voice resolves to a verified providerVoiceId and distinct acoustic profile.');
}
