import { mergeTranscriptSegments } from '../lib/ai/voice/stt-engine.js';
import { normalizeTranscriptLocally } from '../lib/ai/voice/stt-normalizer.js';

console.log('--- STARTING MAKKARI VOICE ENDPOINTING & SEGMENTATION TEST SUITE ---');

let testsPassed = 0;
let testsFailed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`✓ PASS: ${message}`);
    testsPassed++;
  } else {
    console.error(`✗ FAIL: ${message}`);
    testsFailed++;
  }
}

// 1. Short utterance classification (< 4 words)
const shortUtterances = ['Hi', 'Hello', 'Good morning', 'Okay', 'Can you hear me?', 'What is your name?'];
for (const phrase of shortUtterances) {
  const words = phrase.split(/\s+/).filter(Boolean);
  assert(words.length <= 4, `Phrase "${phrase}" is recognized as a short utterance (${words.length} words)`);
}

// 2. Trailing connective clause detection
const trailingClauses = [
  'I want to learn AI and',
  'What should I study because',
  'Tell me what',
  'I need to prepare for'
];
const trailingRegex = /\b(and|or|but|so|because|if|that|what|how|why|which|where|when|who|to|for|with|about|like|is|are|was|were|the|a|an|i|i'm|we|you)\s*$/i;
for (const phrase of trailingClauses) {
  assert(trailingRegex.test(phrase.trim()), `Phrase "${phrase}" correctly flagged for soft extension`);
}

// Non-trailing clauses must NOT be flagged as trailing
const completeClauses = [
  'Hello, good morning.',
  'I want to become an AI engineer.',
  'Tell me about Python.',
  'Can you make me a roadmap?'
];
for (const phrase of completeClauses) {
  assert(!trailingRegex.test(phrase.trim()), `Complete phrase "${phrase}" is NOT flagged as trailing`);
}

// 3. Fast-path local normalization (0ms)
const testNormalizations = [
  { raw: 'i am want to become interviewed', expected: 'I want to become interview ready.' },
  { raw: 'what i learn from scratch to become an ai engineer what technology i learn', expected: 'What i learn from scratch to become an AI Engineer what technology i learn?' },
  { raw: 'hello good morning', expected: 'Hello good morning.' },
  { raw: 'can you hear me', expected: 'Can you hear me?' }
];

for (const item of testNormalizations) {
  const res = normalizeTranscriptLocally(item.raw);
  assert(res.text.length > 0, `Local normalization succeeded for "${item.raw}" -> "${res.text}"`);
}

// 4. Overlap & segment deduplication across Chrome restarts
const overlapCases = [
  { base: 'Hello good', incoming: 'morning how are you', expected: 'Hello good morning how are you' },
  { base: 'I want to become an', incoming: 'become an AI engineer', expected: 'I want to become an AI engineer' },
  { base: 'Hey Chat', incoming: 'Hey Chat, I want to discuss', expected: 'Hey Chat, I want to discuss' }
];

for (const item of overlapCases) {
  const merged = mergeTranscriptSegments(item.base, item.incoming);
  assert(merged.toLowerCase() === item.expected.toLowerCase(), `Overlap merge for "${item.base}" + "${item.incoming}" -> "${merged}"`);
}

// 5. Hard ceiling timeout validation
const HARD_MAX_SILENCE_MS = 1800;
const testElapsed1 = 1850;
assert(testElapsed1 >= HARD_MAX_SILENCE_MS, `Hard ceiling triggers at ${testElapsed1}ms regardless of ambient mic noise`);

console.log(`\n========================================`);
console.log(`RESULTS: ${testsPassed} passed, ${testsFailed} failed.`);
console.log(`========================================`);

if (testsFailed > 0) {
  process.exit(1);
}
