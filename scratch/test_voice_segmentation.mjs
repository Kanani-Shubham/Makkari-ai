import { mergeTranscriptSegments } from '../lib/ai/voice/stt-engine.js';

const tests = [
  {
    name: 'Clean sequential append',
    base: 'Hey good morning',
    incoming: 'can you hear me',
    expected: 'Hey good morning can you hear me'
  },
  {
    name: '1-word boundary overlap across Chrome restart',
    base: 'Hey good morning',
    incoming: 'morning can you hear me',
    expected: 'Hey good morning can you hear me'
  },
  {
    name: '2-word boundary overlap across Chrome restart',
    base: 'I want to become an',
    incoming: 'become an AI engineer',
    expected: 'I want to become an AI engineer'
  },
  {
    name: 'Incoming superset replacement',
    base: 'Hey Chat',
    incoming: 'Hey Chat, I want to discuss AI engineering',
    expected: 'Hey Chat, I want to discuss AI engineering'
  },
  {
    name: 'Base already has incoming',
    base: 'Hey Chat, I want to discuss AI engineering',
    incoming: 'AI engineering',
    expected: 'Hey Chat, I want to discuss AI engineering'
  },
  {
    name: 'Multi-sentence flow',
    base: 'What I learn from scratch to become an AI engineer',
    incoming: 'what technology I should learn first',
    expected: 'What I learn from scratch to become an AI engineer what technology I should learn first'
  }
];

let failed = 0;
for (const t of tests) {
  const result = mergeTranscriptSegments(t.base, t.incoming);
  const pass = result.toLowerCase() === t.expected.toLowerCase();
  console.log(`${pass ? '✓ PASS' : '✗ FAIL'}: ${t.name}`);
  if (!pass) {
    console.log(`  Expected: "${t.expected}"`);
    console.log(`  Got:      "${result}"`);
    failed++;
  }
}

if (failed === 0) {
  console.log('\nAll 6 segmentation merge tests passed successfully!');
} else {
  process.exit(1);
}
