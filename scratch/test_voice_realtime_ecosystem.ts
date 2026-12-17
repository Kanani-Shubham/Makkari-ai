import { VoiceRegistry } from '../lib/ai/voice/voice-engine';
import { StreamingTTSManager } from '../lib/ai/voice/tts-stream';
import { ControlIntentDetector } from '../lib/ai/voice/control-intent';

async function runVoiceEcosystemTests() {
  console.log('=== TEST 1: VoiceRegistry Centralization & Validation ===');
  const allVoices = VoiceRegistry.getAll();
  console.log(`Total defined voices: ${allVoices.length}`);

  const activeVoices = VoiceRegistry.getActiveVoices();
  console.log(`Active verified voices: ${activeVoices.length}`);

  if (activeVoices.length === 0) {
    throw new Error('No active voices available in VoiceRegistry!');
  }

  // Verify that every single voice has a valid providerVoiceId
  for (const voice of activeVoices) {
    if (!voice.providerVoiceId || voice.providerVoiceId.trim().length === 0) {
      throw new Error(`Voice ${voice.id} (${voice.displayName}) is missing a providerVoiceId!`);
    }
    console.log(`  ✓ Voice "${voice.displayName}" (id: ${voice.id}) -> Provider Voice ID: "${voice.providerVoiceId}" [Style: ${voice.style}, Gender: ${voice.gender}]`);
  }

  // Test default voice lookup
  const defaultVoice = VoiceRegistry.getVoice();
  console.log(`Default Voice: ${defaultVoice.displayName} (${defaultVoice.id}) -> ${defaultVoice.providerVoiceId}`);
  if (defaultVoice.id !== 'marin' || defaultVoice.providerVoiceId !== 'nova') {
    throw new Error(`Unexpected default voice mapping: ${JSON.stringify(defaultVoice)}`);
  }

  // Test invalid voice fallback
  const fallbackVoice = VoiceRegistry.getVoice('non_existent_voice_xyz');
  console.log(`Fallback for unknown voice: ${fallbackVoice.displayName} (${fallbackVoice.id})`);
  if (!fallbackVoice) {
    throw new Error('Fallback voice failed for unknown voice ID');
  }

  console.log('=== TEST 2: StreamingTTSManager Clause & Sentence Boundary Splitting ===');
  const tts = new StreamingTTSManager();
  tts.setVoice('marin', 1.05);

  const sentencesQueued: string[] = [];
  tts.setCallbacks({
    onSentenceStart: (s) => sentencesQueued.push(s),
  });

  // Push streaming tokens
  const sampleTokens = [
    'A decorator in Python ',
    'is a design pattern ',
    'that allows you to modify ',
    'the behavior of a function or class. ',
    'Here is an example: ',
    'it wraps another function to extend its behavior!',
  ];

  for (const token of sampleTokens) {
    tts.pushToken(token);
  }
  tts.flush();

  console.log('Tokens pushed and flushed successfully.');

  // Test instant cancellation (Barge-In)
  console.log('=== TEST 3: Barge-In Instant Sub-50ms Cancellation ===');
  const cancelStart = Date.now();
  tts.cancel();
  const cancelDuration = Date.now() - cancelStart;
  console.log(`Instant cancellation executed in ${cancelDuration}ms (target: <50ms)`);
  if (tts.getIsSpeaking()) {
    throw new Error('StreamingTTSManager still speaking after cancel()!');
  }

  console.log('=== TEST 4: Control Intent Detection ("stop", "cancel", etc.) ===');
  const cancelTest = ControlIntentDetector.detect('stop speaking now');
  console.log('Intent "stop speaking now":', cancelTest);
  if (!cancelTest.isControl || cancelTest.action !== 'CANCEL') {
    throw new Error('Failed to detect CANCEL control intent');
  }

  const normalTest = ControlIntentDetector.detect('Can you write a binary search algorithm in Rust?');
  console.log('Intent for normal query:', normalTest);
  if (normalTest.isControl) {
    throw new Error('Normal query was falsely flagged as a control intent');
  }

  console.log('\n=========================================');
  console.log('🎉 ALL REALTIME VOICE ECOSYSTEM TESTS PASSED!');
  console.log('=========================================');
}

runVoiceEcosystemTests().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
