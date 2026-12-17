import { ComplexityClassifier } from '../lib/ai/runtime/complexity-classifier';
import { StatefulToolProtocolParser } from '../lib/ai/stream/tool-protocol-parser';
import { StreamingReasoningNormalizer } from '../lib/ai/stream/reasoning-normalizer';
import { CanonicalEventBus } from '../lib/ai/events/canonical-events';

async function runReasoningTests() {
  console.log('===============================================================');
  console.log('MAKKARI AI: PRODUCTION REASONING PIPELINE & SAFETY TEST SUITE');
  console.log('===============================================================');

  let passed = 0;
  let total = 0;

  function assert(condition: boolean, label: string) {
    total++;
    if (condition) {
      console.log(`✅ ${label}`);
      passed++;
    } else {
      console.error(`❌ FAILED: ${label}`);
      process.exitCode = 1;
    }
  }

  // --- TEST 1: Complexity Classification ---
  console.log('\n--- TEST 1: Complexity Classification ---');
  const greeting = ComplexityClassifier.classify('hi');
  assert(greeting.isSimple === true, '"hi" is classified as simple');
  assert(greeting.complexity === 'low', '"hi" complexity is low');

  const math = ComplexityClassifier.classify('what is 2 + 2?');
  assert(math.isSimple === true, '"2 + 2" is classified as simple');

  const pdfTask = ComplexityClassifier.classify('Analyze this PDF and explain the architecture in detail.');
  assert(pdfTask.isSimple === false, 'PDF architecture task is not simple');
  assert(pdfTask.complexity === 'high', 'PDF architecture task complexity is high');
  assert(pdfTask.category === 'file_analysis', 'PDF architecture task categorized as file_analysis');
  assert(Boolean(pdfTask.safeSummary && pdfTask.safeSummary.length > 10), 'Safe task summary generated');

  const codeTask = ComplexityClassifier.classify('Fix the bug in the auth route handler');
  assert(codeTask.isSimple === false, 'Coding task is not simple');
  assert(codeTask.complexity === 'high', 'Coding task complexity is high');
  assert(codeTask.category === 'coding', 'Coding task categorized as coding');

  // --- TEST 2: Multi-chunk <think> Splitting & Anti-Leakage ---
  console.log('\n--- TEST 2: Multi-chunk <think> Splitting & Anti-Leakage ---');
  const normalizer = new StreamingReasoningNormalizer();

  // Chunk 1: partial opening tag
  const c1 = normalizer.processChunk('Hello <thi');
  assert(c1.textDelta === 'Hello ', 'Emitted text before partial think tag');
  assert(c1.reasoningDelta === '', 'No reasoning emitted yet');

  // Chunk 2: complete opening tag + private reasoning
  const c2 = normalizer.processChunk('nk>This is private chain-of-thought that must never leak');
  assert(c2.textDelta === '', 'Zero private reasoning in textDelta');
  assert(c2.reasoningDelta.includes('private chain-of-thought'), 'Reasoning captured in reasoningDelta');

  // Chunk 3: partial closing tag
  const c3 = normalizer.processChunk(' more thoughts</th');
  assert(c3.textDelta === '', 'Zero text during partial close');
  assert(c3.reasoningDelta.includes('more thoughts'), 'Reasoning captured in reasoningDelta');

  // Chunk 4: completed closing tag + visible answer
  const c4 = normalizer.processChunk('ink>World!');
  assert(c4.textDelta === 'World!', 'Visible text emitted after closing think tag');

  // Flush
  const flushed = normalizer.flush();
  assert(!flushed.textDelta.includes('chain-of-thought'), 'Flush contains zero private thoughts');

  // --- TEST 3: StatefulToolProtocolParser with Embedded Reasoning ---
  console.log('\n--- TEST 3: StatefulToolProtocolParser Reasoning Interception ---');
  const parser = new StatefulToolProtocolParser();
  const chunkWithThink = parser.processChunk('<think>Internal model planning</think>Here is the visible answer.');
  assert(chunkWithThink.textDelta === 'Here is the visible answer.', 'Visible answer cleanly separated from <think>');
  assert(!chunkWithThink.textDelta.includes('Internal model planning'), 'Zero reasoning leak in parsed textDelta');

  // --- TEST 4: Canonical REASONING_SUMMARY Event ---
  console.log('\n--- TEST 4: Canonical REASONING_SUMMARY Event ---');
  const events: any[] = [];
  const bus = new CanonicalEventBus('test_chat', (envelope) => {
    events.push(envelope.event);
  });

  bus.emit({
    type: 'REASONING_SUMMARY',
    summary: 'Reviewed the uploaded PDF and identified key architecture layers.',
    durationMs: 3450,
    safeToDisplay: true,
    source: 'task_summary',
  });

  assert(events.length === 1, 'Event emitted to bus');
  assert(events[0].type === 'REASONING_SUMMARY', 'Event type is REASONING_SUMMARY');
  assert(events[0].durationMs === 3450, 'durationMs preserved');
  assert(events[0].safeToDisplay === true, 'safeToDisplay preserved');
  assert(events[0].summary.includes('Reviewed the uploaded PDF'), 'Safe summary preserved');

  console.log('\n===============================================================');
  console.log(`REASONING PIPELINE TEST COMPLETE: ${passed}/${total} TESTS PASSED`);
  console.log('===============================================================');
}

runReasoningTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
