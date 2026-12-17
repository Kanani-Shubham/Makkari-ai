/**
 * Makkari Runtime Canonical Event Bus
 *
 * Provides a strongly-typed, decoupled event stream across Voice Mode, Chat UI,
 * Voice Orb, Multi-Agent Orchestrator, Deep Research, and Telemetry.
 */

export type MakkariEventType =
  | 'SESSION_STARTED'
  | 'SESSION_RECONNECTING'
  | 'SESSION_ENDED'
  | 'USER_SPEECH_STARTED'
  | 'USER_SPEECH_STOPPED'
  | 'USER_TRANSCRIPT_PARTIAL'
  | 'USER_TRANSCRIPT_FINAL'
  | 'TURN_STARTED'
  | 'TURN_PAUSED'
  | 'TURN_CANCELLED'
  | 'TURN_COMPLETED'
  | 'TURN_FAILED'
  | 'CONTROL_INTENT_TRIGGERED'
  | 'AGENT_SELECTED'
  | 'AGENT_HANDOFF'
  | 'TOOL_STARTED'
  | 'TOOL_PROGRESS'
  | 'TOOL_COMPLETED'
  | 'TOOL_CANCELLED'
  | 'LLM_STARTED'
  | 'LLM_TOKEN'
  | 'LLM_COMPLETED'
  | 'LLM_CANCELLED'
  | 'TTS_CHUNK_READY'
  | 'TTS_PLAYBACK_STARTED'
  | 'TTS_PLAYBACK_CANCELLED'
  | 'BARGE_IN_DETECTED';

export interface MakkariEventPayloadMap {
  SESSION_STARTED: { sessionId: string; mode: 'voice' | 'text' };
  SESSION_RECONNECTING: { sessionId: string; attempt: number };
  SESSION_ENDED: { sessionId: string; reason?: string };
  USER_SPEECH_STARTED: { timestamp: number };
  USER_SPEECH_STOPPED: { timestamp: number; durationMs: number };
  USER_TRANSCRIPT_PARTIAL: { text: string; confidence?: number };
  USER_TRANSCRIPT_FINAL: { text: string; confidence?: number };
  TURN_STARTED: { turnId: string; sessionId: string; userMessage?: string };
  TURN_PAUSED: { turnId: string; reason: string };
  TURN_CANCELLED: { turnId: string; reason: string };
  TURN_COMPLETED: { turnId: string; durationMs: number };
  TURN_FAILED: { turnId: string; error: string };
  CONTROL_INTENT_TRIGGERED: { intent: string; rawText: string; action: string };
  AGENT_SELECTED: { agentName: string; reason: string };
  AGENT_HANDOFF: { fromAgent: string; toAgent: string; reason: string };
  TOOL_STARTED: { toolName: string; input?: any };
  TOOL_PROGRESS: { toolName: string; progress: number; message?: string };
  TOOL_COMPLETED: { toolName: string; summary?: string };
  TOOL_CANCELLED: { toolName: string; reason: string };
  LLM_STARTED: { model: string; provider: string };
  LLM_TOKEN: { token: string; accumulatedLength: number };
  LLM_COMPLETED: { totalTokens?: number; durationMs: number };
  LLM_CANCELLED: { reason: string };
  TTS_CHUNK_READY: { chunkIndex: number; text: string; audioData?: ArrayBuffer };
  TTS_PLAYBACK_STARTED: { chunkIndex: number };
  TTS_PLAYBACK_CANCELLED: { reason: string };
  BARGE_IN_DETECTED: { turnId?: string; timestamp: number };
}

export type EventCallback<T extends MakkariEventType> = (payload: MakkariEventPayloadMap[T]) => void;

class EventBusInstance {
  private listeners: Map<MakkariEventType, Set<EventCallback<any>>> = new Map();

  public on<T extends MakkariEventType>(event: T, callback: EventCallback<T>): () => void {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    const set = this.listeners.get(event)!;
    set.add(callback);

    // Return unbind function
    return () => {
      set.delete(callback);
      if (set.size === 0) {
        this.listeners.delete(event);
      }
    };
  }

  public emit<T extends MakkariEventType>(event: T, payload: MakkariEventPayloadMap[T]): void {
    const set = this.listeners.get(event);
    if (set && set.size > 0) {
      set.forEach((cb) => {
        try {
          cb(payload);
        } catch (err) {
          console.error(`[EVENT_BUS] Listener error on event "${event}":`, err);
        }
      });
    }
  }

  public clearAll(): void {
    this.listeners.clear();
  }
}

export const EventBus = new EventBusInstance();
