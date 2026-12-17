import { EventBus } from './event-bus';
import { CancellationManager } from './cancellation-manager';

export type VoiceSessionLifecycleState =
  | 'IDLE'
  | 'CONNECTING'
  | 'CONNECTED'
  | 'ACTIVE'
  | 'RECONNECTING'
  | 'ENDED'
  | 'FAILED';

export type TurnExecutionState =
  | 'IDLE'
  | 'LISTENING'
  | 'USER_SPEAKING'
  | 'USER_TURN_FINALIZING'
  | 'CONTROL_INTENT_CHECK'
  | 'ROUTING'
  | 'AGENT_DELEGATING'
  | 'PLANNING'
  | 'TOOL_RUNNING'
  | 'GENERATING'
  | 'SPEAKING'
  | 'PAUSED'
  | 'INTERRUPTED'
  | 'COMPLETED'
  | 'CANCELLED';

export class TurnStateMachine {
  private sessionId: string;
  private conversationId: string;
  private sessionState: VoiceSessionLifecycleState = 'IDLE';
  private turnState: TurnExecutionState = 'IDLE';
  private activeTurnId: string | null = null;

  constructor(sessionId: string, conversationId: string) {
    this.sessionId = sessionId;
    this.conversationId = conversationId;
  }

  public getSessionState(): VoiceSessionLifecycleState {
    return this.sessionState;
  }

  public getTurnState(): TurnExecutionState {
    return this.turnState;
  }

  public getActiveTurnId(): string | null {
    return this.activeTurnId;
  }

  /**
   * Transitions the voice session lifecycle state.
   */
  public transitionSession(newState: VoiceSessionLifecycleState, reason?: string): void {
    const prev = this.sessionState;
    if (prev === newState) return;

    this.sessionState = newState;
    console.log(`[SESSION_FSM] sessionId="${this.sessionId}" ${prev} -> ${newState} (reason: ${reason || 'none'})`);

    if (newState === 'CONNECTING') {
      EventBus.emit('SESSION_STARTED', { sessionId: this.sessionId, mode: 'voice' });
    } else if (newState === 'RECONNECTING') {
      EventBus.emit('SESSION_RECONNECTING', { sessionId: this.sessionId, attempt: 1 });
    } else if (newState === 'ENDED' || newState === 'FAILED') {
      EventBus.emit('SESSION_ENDED', { sessionId: this.sessionId, reason });
    }
  }

  /**
   * Begins a new turn and establishes turn ownership in CancellationManager.
   */
  public startTurn(turnId: string, parentTurnId?: string, userMessage?: string): void {
    // Single active turn ownership
    this.activeTurnId = turnId;
    CancellationManager.startTurn({
      sessionId: this.sessionId,
      conversationId: this.conversationId,
      turnId,
      parentTurnId,
    });

    this.transitionTurn('LISTENING');
    EventBus.emit('TURN_STARTED', { turnId, sessionId: this.sessionId, userMessage });
  }

  /**
   * Transitions the turn execution state.
   */
  public transitionTurn(newState: TurnExecutionState, payload?: any): void {
    const prev = this.turnState;
    this.turnState = newState;
    console.log(`[TURN_FSM] turnId="${this.activeTurnId}" ${prev} -> ${newState}`);

    if (newState === 'INTERRUPTED' && this.activeTurnId) {
      CancellationManager.cancelTurn(this.activeTurnId, payload?.reason || 'BARGE_IN');
      EventBus.emit('TURN_CANCELLED', { turnId: this.activeTurnId, reason: payload?.reason || 'BARGE_IN' });
    } else if (newState === 'PAUSED' && this.activeTurnId) {
      EventBus.emit('TURN_PAUSED', { turnId: this.activeTurnId, reason: payload?.reason || 'PAUSED' });
    } else if (newState === 'COMPLETED' && this.activeTurnId) {
      EventBus.emit('TURN_COMPLETED', { turnId: this.activeTurnId, durationMs: payload?.durationMs || 0 });
      CancellationManager.completeTurn(this.activeTurnId);
    } else if (newState === 'CANCELLED' && this.activeTurnId) {
      CancellationManager.cancelTurn(this.activeTurnId, payload?.reason || 'CANCELLED');
      EventBus.emit('TURN_CANCELLED', { turnId: this.activeTurnId, reason: payload?.reason || 'CANCELLED' });
    }
  }

  /**
   * Immediate Barge-in execution: Stops audio immediately, invalidates active turn, and transitions to LISTENING.
   */
  public handleBargeIn(): void {
    console.log(`[BARGE_IN] Instant barge-in triggered on turn "${this.activeTurnId}"`);
    if (this.activeTurnId) {
      EventBus.emit('BARGE_IN_DETECTED', { turnId: this.activeTurnId, timestamp: Date.now() });
      this.transitionTurn('INTERRUPTED', { reason: 'USER_BARGE_IN' });
    }
    this.transitionTurn('LISTENING');
  }
}
