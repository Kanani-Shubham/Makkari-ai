/**
 * System-Wide Cancellation Manager
 *
 * Enforces:
 * 1. Single active turn ownership: at most one active response turn owns voice/LLM output.
 * 2. CancellationToken & AbortController registration across network, LLM, tools, and research.
 * 3. Invalidation of stale async responses when cancelled mid-flight.
 */

export interface TurnOwnership {
  sessionId: string;
  conversationId: string;
  turnId: string;
  parentTurnId?: string;
  timestamp: number;
  abortController: AbortController;
  isCancelled: boolean;
  cancelReason?: string;
}

export class CancellationManager {
  private static activeTurnBySession: Map<string, TurnOwnership> = new Map();
  private static turnRegistry: Map<string, TurnOwnership> = new Map();

  /**
   * Registers a new turn and establishes active ownership for the session.
   * If a previous turn is currently active in the session, it is immediately cancelled.
   */
  public static startTurn(params: {
    sessionId: string;
    conversationId: string;
    turnId: string;
    parentTurnId?: string;
  }): TurnOwnership {
    const { sessionId, conversationId, turnId, parentTurnId } = params;

    // Invalidate & cancel any previously active turn in this session
    const existingTurn = this.activeTurnBySession.get(sessionId);
    if (existingTurn && !existingTurn.isCancelled && existingTurn.turnId !== turnId) {
      console.log(`[CANCELLATION_MANAGER] Preempting previous turn "${existingTurn.turnId}" for new turn "${turnId}"`);
      this.cancelTurn(existingTurn.turnId, 'PREEMPTED_BY_NEW_TURN');
    }

    const ownership: TurnOwnership = {
      sessionId,
      conversationId,
      turnId,
      parentTurnId,
      timestamp: Date.now(),
      abortController: new AbortController(),
      isCancelled: false,
    };

    this.activeTurnBySession.set(sessionId, ownership);
    this.turnRegistry.set(turnId, ownership);

    console.log(`[CANCELLATION_MANAGER] Started turn "${turnId}" (session: ${sessionId})`);
    return ownership;
  }

  /**
   * Checks if a turn is still active and valid.
   * Returns false if the turn has been cancelled or preempted.
   */
  public static isTurnActive(turnId: string): boolean {
    const turn = this.turnRegistry.get(turnId);
    if (!turn) return false;
    if (turn.isCancelled) return false;

    // Ensure it is still the active turn of the session
    const sessionActiveTurn = this.activeTurnBySession.get(turn.sessionId);
    return sessionActiveTurn?.turnId === turnId;
  }

  /**
   * Gets the AbortSignal for an active turn.
   */
  public static getSignal(turnId: string): AbortSignal | undefined {
    return this.turnRegistry.get(turnId)?.abortController.signal;
  }

  /**
   * Cancels an active turn, triggers abort on its AbortController, and invalidates ownership.
   */
  public static cancelTurn(turnId: string, reason = 'USER_INTERRUPTED'): boolean {
    const turn = this.turnRegistry.get(turnId);
    if (!turn) {
      console.warn(`[CANCELLATION_MANAGER] Attempted to cancel non-existent turn "${turnId}"`);
      return false;
    }

    if (turn.isCancelled) {
      return false; // Already cancelled
    }

    turn.isCancelled = true;
    turn.cancelReason = reason;

    try {
      turn.abortController.abort(new Error(`Turn ${turnId} cancelled: ${reason}`));
    } catch (err) {
      console.warn(`[CANCELLATION_MANAGER] Error aborting controller for turn ${turnId}:`, err);
    }

    // If it was the active turn in the session, clear session active ownership
    const sessionActive = this.activeTurnBySession.get(turn.sessionId);
    if (sessionActive?.turnId === turnId) {
      this.activeTurnBySession.delete(turn.sessionId);
    }

    console.log(`[CANCELLATION_MANAGER] Successfully cancelled turn "${turnId}" (reason: ${reason})`);
    return true;
  }

  /**
   * Cancels any active turn for a session.
   */
  public static cancelSession(sessionId: string, reason = 'SESSION_CANCELLED'): boolean {
    const active = this.activeTurnBySession.get(sessionId);
    if (active) {
      return this.cancelTurn(active.turnId, reason);
    }
    return false;
  }

  /**
   * Cleans up completed or cancelled turn metadata to prevent memory leaks.
   */
  public static completeTurn(turnId: string): void {
    const turn = this.turnRegistry.get(turnId);
    if (turn) {
      const sessionActive = this.activeTurnBySession.get(turn.sessionId);
      if (sessionActive?.turnId === turnId) {
        this.activeTurnBySession.delete(turn.sessionId);
      }
      this.turnRegistry.delete(turnId);
    }
  }
}
