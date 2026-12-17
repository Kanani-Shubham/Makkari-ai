import { CancellationManager } from '../lib/ai/runtime/cancellation-manager';
import { TurnStateMachine } from '../lib/ai/runtime/turn-state-machine';
import { EventBus } from '../lib/ai/runtime/event-bus';

async function runCancellationTestSuite() {
  console.log('===============================================================');
  console.log('SUITE 1: SYSTEM CANCELLATION & TURN STATE MACHINE');
  console.log('===============================================================\n');

  // Test 1.1: Single Active Turn Ownership
  console.log('Test 1.1: Single Active Turn Ownership Preemption');
  const session1 = 'session-test-01';
  const turnA = CancellationManager.startTurn({
    sessionId: session1,
    conversationId: 'chat-01',
    turnId: 'turn-A',
  });

  if (!CancellationManager.isTurnActive('turn-A')) {
    throw new Error('Test 1.1 Failed: turn-A should be active');
  }

  // Start turn-B in the same session -> should automatically preempt and abort turn-A
  const turnB = CancellationManager.startTurn({
    sessionId: session1,
    conversationId: 'chat-01',
    turnId: 'turn-B',
  });

  if (CancellationManager.isTurnActive('turn-A')) {
    throw new Error('Test 1.1 Failed: turn-A should have been preempted and invalidated');
  }
  if (!turnA.abortController.signal.aborted) {
    throw new Error('Test 1.1 Failed: turn-A abortController was not aborted');
  }
  if (!CancellationManager.isTurnActive('turn-B')) {
    throw new Error('Test 1.1 Failed: turn-B should be active');
  }
  console.log('✓ Test 1.1 Passed: Turn ownership and preemption verified.');

  // Test 1.2: Stale Turn Invalidation
  console.log('\nTest 1.2: Late-Arriving Stale Async Responses Discarded');
  CancellationManager.cancelTurn('turn-B', 'USER_INTERRUPTED');

  if (CancellationManager.isTurnActive('turn-B')) {
    throw new Error('Test 1.2 Failed: turn-B should not be active after cancellation');
  }
  console.log('✓ Test 1.2 Passed: Stale turn invalidation verified.');

  // Test 1.3: Turn State Machine Transitions & Event Bus
  console.log('\nTest 1.3: State Machine Lifecycle and Event Bus');
  let turnCancelledEmitted = false;
  let turnCompletedEmitted = false;

  const unbind1 = EventBus.on('TURN_CANCELLED', () => {
    turnCancelledEmitted = true;
  });
  const unbind2 = EventBus.on('TURN_COMPLETED', () => {
    turnCompletedEmitted = true;
  });

  const fsm = new TurnStateMachine('session-fsm-1', 'chat-fsm-1');
  fsm.transitionSession('ACTIVE');
  fsm.startTurn('turn-fsm-A');
  fsm.transitionTurn('GENERATING');
  fsm.transitionTurn('SPEAKING');
  fsm.transitionTurn('CANCELLED', { reason: 'TEST_CANCEL' });

  if (!turnCancelledEmitted) {
    throw new Error('Test 1.3 Failed: TURN_CANCELLED was not emitted to EventBus');
  }

  fsm.startTurn('turn-fsm-B');
  fsm.transitionTurn('GENERATING');
  fsm.transitionTurn('COMPLETED', { durationMs: 500 });

  if (!turnCompletedEmitted) {
    throw new Error('Test 1.3 Failed: TURN_COMPLETED was not emitted to EventBus');
  }

  unbind1();
  unbind2();
  console.log('✓ Test 1.3 Passed: State machine transitions and EventBus verified.');

  console.log('\n===============================================================');
  console.log('SUITE 1 PASSED SUCCESSFULLY ✅');
  console.log('===============================================================');
}

runCancellationTestSuite().catch((err) => {
  console.error('Suite 1 Failed:', err);
  process.exit(1);
});
