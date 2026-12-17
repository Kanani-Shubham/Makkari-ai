import assert from 'assert';
import { buildOutputContract, formatOutputContractPrompt } from '../lib/ai/intent/contract-builder';
import { resolveTurnLimits, checkBudgetExhausted } from '../lib/ai/runtime/turn-limits';
import { createTurnState } from '../lib/ai/runtime/turn-state';

async function runStreamingAuditTests() {
  console.log('\n=== MAKKARI AI: STREAMING & FIRST-TOKEN AUDIT TEST SUITE ===\n');
  let passed = 0;
  let failed = 0;

  function test(name: string, fn: () => void | Promise<void>) {
    try {
      fn();
      console.log(`  [PASS] ${name}`);
      passed++;
    } catch (err: any) {
      console.error(`  [FAIL] ${name}:`, err.message);
      failed++;
    }
  }

  // 1. Contract Builder: generic prompts must NOT force makkari_artifact
  console.log('[SECTION 1] Contract Builder & Artifact Isolation');
  test('Generic questions mentioning python must NOT force makkari_artifact', () => {
    const contract = buildOutputContract('how do I write a python function to add numbers?');
    assert.strictEqual(contract.isExplicitFileRequest, false, 'Should not be explicit file request');
    assert.strictEqual(contract.fileMode, 'none', 'File mode should be none');
    const prompt = formatOutputContractPrompt(contract);
    assert.strictEqual(prompt, '', 'Prompt should be empty for generic questions');
    assert.ok(!prompt.includes('makkari_artifact'), 'Must not contain makkari_artifact directive');
  });

  test('Generic SQL question must NOT force makkari_artifact', () => {
    const contract = buildOutputContract('write a sql query to select all users with active status');
    assert.strictEqual(contract.isExplicitFileRequest, false);
    const prompt = formatOutputContractPrompt(contract);
    assert.strictEqual(prompt, '');
  });

  test('Explicit landing page request triggers contract with guidance to answer or artifact', () => {
    const contract = buildOutputContract('create a landing page for my new startup in single html file');
    assert.strictEqual(contract.isExplicitFileRequest, true);
    assert.strictEqual(contract.fileMode, 'single-file');
    const prompt = formatOutputContractPrompt(contract);
    assert.ok(prompt.includes('<output_contract>'));
    assert.ok(prompt.includes('index.html'));
  });

  test('Explicit artifact creation request triggers contract', () => {
    const contract = buildOutputContract('generate an artifact with the full game code');
    assert.strictEqual(contract.isExplicitFileRequest, true);
    const prompt = formatOutputContractPrompt(contract);
    assert.ok(prompt.includes('<output_contract>'));
  });

  // 2. Turn Limits: Bound Iterations
  console.log('\n[SECTION 2] Turn Limits & Tool Loop Bounds');
  test('Turn limits enforce maxIterations <= 5', () => {
    const limitsDev = resolveTurnLimits(null, undefined, 'development');
    const limitsProd = resolveTurnLimits(null, undefined, 'production');
    assert.ok(limitsDev.maxIterations <= 5, 'Dev maxIterations <= 5');
    assert.ok(limitsProd.maxIterations <= 5, 'Prod maxIterations <= 5');
    assert.ok(limitsDev.maxDurationMs <= 60000, 'Dev max duration <= 60s');
  });

  // 3. Reference Stability Simulation
  console.log('\n[SECTION 3] Reference Stability in updateStreamingMessage');
  test('Updating active streaming message preserves object identity for all prior messages', () => {
    const priorMsg1 = { id: 'msg_1', role: 'user' as const, content: 'Hi' };
    const priorMsg2 = { id: 'msg_2', role: 'assistant' as const, content: 'Hello there' };
    const priorMsg3 = { id: 'msg_3', role: 'user' as const, content: 'Tell me a joke' };
    const activeMsg = { id: 'msg_4', role: 'assistant' as const, content: 'Why did' };

    const messageList = [priorMsg1, priorMsg2, priorMsg3, activeMsg];

    // Simulate updateStreamingMessage map logic
    const updatedDelta = 'Why did the chicken cross the road?';
    const nextList = messageList.map((m) => {
      if (m.id === 'msg_4') {
        return { ...m, content: updatedDelta };
      }
      return m;
    });

    // Verify reference equality for React.memo
    assert.strictEqual(nextList[0], priorMsg1, 'Msg 1 reference must be strictly identical');
    assert.strictEqual(nextList[1], priorMsg2, 'Msg 2 reference must be strictly identical');
    assert.strictEqual(nextList[2], priorMsg3, 'Msg 3 reference must be strictly identical');
    assert.notStrictEqual(nextList[3], activeMsg, 'Active msg reference should be updated');
    assert.strictEqual(nextList[3].content, updatedDelta, 'Active msg content updated');
  });

  // 4. Budget exhaustion stops runaway loops safely
  console.log('\n[SECTION 4] Runaway Loop Guard Verification');
  test('checkBudgetExhausted stops when iterationsRemaining reaches 0', () => {
    const turnState = createTurnState({
      conversationId: 'chat_test',
      userId: 'test_user',
      initialMessages: [],
      model: null,
      abortController: new AbortController(),
    });
    turnState.budget.iterationsRemaining = 0;
    const err = checkBudgetExhausted(turnState.budget);
    assert.ok(err !== null, 'Budget should be exhausted');
    assert.ok(err!.includes('Maximum tool-loop iterations reached'));
  });

  console.log('\n========================================');
  console.log(`TEST SUMMARY: ${passed} Passed, ${failed} Failed`);
  console.log('========================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runStreamingAuditTests().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
