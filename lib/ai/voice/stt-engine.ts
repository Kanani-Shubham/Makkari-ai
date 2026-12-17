/**
 * Production-Grade Speech-To-Text (STT) Engine with Continuous Utterance Accumulation,
 * Overlap-Safe Segment Merging & Adaptive Conversational Silence Detection.
 *
 * Solves premature speech finalization:
 * - Browser STT "isFinal" does NOT end the human turn.
 * - Continuous microphone capture accumulates multi-sentence utterances into ONE turn.
 * - Dynamic adaptive silence window (2000ms - 2800ms) respects natural mid-sentence pauses.
 * - Microphone VAD integration prevents cutoff while vocal energy is active.
 * - Overlap-safe segment merging prevents word/phrase duplication across browser restarts.
 */

export interface STTCallbacks {
  onSpeechStart?: () => void;
  onInterim?: (text: string) => void;
  onFinalTurn?: (text: string) => void;
  onError?: (error: string) => void;
}

export interface RealtimeSTTProvider {
  start(callbacks: STTCallbacks): void;
  stop(finalizePending?: boolean): void;
  pauseListening?(): void;
  resumeListening?(): void;
  isAvailable(): boolean;
  notifyVocalActivity?(level: number): void;
}

/**
 * Merges two transcript segments safely without duplicate words at the boundary.
 */
export function mergeTranscriptSegments(base: string, incoming: string): string {
  const cleanBase = (base || '').trim();
  const cleanIncoming = (incoming || '').trim();
  if (!cleanBase) return cleanIncoming;
  if (!cleanIncoming) return cleanBase;

  // 1. If incoming already contains base at start, incoming is the superset
  if (cleanIncoming.toLowerCase().startsWith(cleanBase.toLowerCase())) {
    return cleanIncoming;
  }
  // 2. If base already contains incoming at end, base already has it
  if (cleanBase.toLowerCase().endsWith(cleanIncoming.toLowerCase())) {
    return cleanBase;
  }

  const baseWords = cleanBase.split(/\s+/);
  const incomingWords = cleanIncoming.split(/\s+/);

  // 3. Scan for overlapping boundary words (1 to 5 words)
  const maxOverlap = Math.min(baseWords.length, incomingWords.length, 5);
  for (let overlap = maxOverlap; overlap >= 1; overlap--) {
    const baseTail = baseWords.slice(baseWords.length - overlap).join(' ').toLowerCase();
    const incomingHead = incomingWords.slice(0, overlap).join(' ').toLowerCase();

    if (baseTail === incomingHead) {
      const remainder = incomingWords.slice(overlap).join(' ');
      return remainder ? `${cleanBase} ${remainder}` : cleanBase;
    }
  }

  // 4. Clean sequential append
  return `${cleanBase} ${cleanIncoming}`;
}

export class BrowserWebSpeechSTT implements RealtimeSTTProvider {
  private recognition: any = null;
  private isRunning = false;
  private isPaused = false;
  private userStopped = false;
  private isRecognitionRestarting = false;
  private isFinalizingTurn = false;
  private callbacks: STTCallbacks = {};

  // Utterance Buffers across restarts
  private committedTranscript = '';
  private sessionFinalTranscript = '';
  private sessionInterimTranscript = '';

  // Timing & Activity
  private silenceTimer: NodeJS.Timeout | null = null;
  private currentTurnId = '';
  private speechStartedAt = 0;
  private lastRealSpeechAt = 0;
  private lastVocalActivityTimestamp = 0;
  private lastObservedTranscript = '';
  private isSpeaking = false;
  private lastProcessedHash = '';
  private lastProcessedTime = 0;

  // Layered Conversational Endpointing Thresholds (ChatGPT-style)
  private readonly SHORT_UTTERANCE_TIMEOUT_MS = 1000;   // 1.0s for short phrases (<= 3 words like "Hello", "Good morning")
  private readonly NORMAL_UTTERANCE_TIMEOUT_MS = 1200;  // 1.2s standard conversational pause
  private readonly TRAILING_CLAUSE_TIMEOUT_MS = 1500;   // 1.5s soft extension for trailing conjunctions
  private readonly HARD_MAX_SILENCE_MS = 1800;          // 1.8s absolute safety ceiling: turn MUST finalize

  public isAvailable(): boolean {
    if (typeof window === 'undefined') return false;
    return !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
  }

  public start(callbacks: STTCallbacks): void {
    if (typeof window === 'undefined') return;

    this.callbacks = callbacks;
    this.isRunning = true;
    this.isPaused = false;
    this.userStopped = false;
    this.isFinalizingTurn = false;
    this.isRecognitionRestarting = false;
    this.committedTranscript = '';
    this.sessionFinalTranscript = '';
    this.sessionInterimTranscript = '';
    this.isSpeaking = false;
    this.speechStartedAt = 0;
    this.lastRealSpeechAt = 0;
    this.lastVocalActivityTimestamp = 0;
    this.lastObservedTranscript = '';
    this.currentTurnId = `vturn_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    this.initRecognition();
    try {
      this.recognition?.start();
    } catch (err: any) {
      console.warn('[VOICE_ERROR] phase=stt_start error:', err);
    }
  }

  private initRecognition(): void {
    if (typeof window === 'undefined') return;

    const SpeechRecognitionClass =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognitionClass) {
      console.error('[VOICE_ERROR] phase=stt name=Unsupported message="Web Speech Recognition is not supported in this browser."');
      this.callbacks.onError?.('Web Speech Recognition is not supported in this browser.');
      return;
    }

    this.recognition = new SpeechRecognitionClass();
    this.recognition.continuous = true;
    this.recognition.interimResults = true;

    // Adapt to user/browser language with Indian English accent robustness
    const browserLang = typeof navigator !== 'undefined' ? (navigator.language || 'en-IN') : 'en-IN';
    const preferredLang = (browserLang === 'en' || browserLang === 'en-US' || browserLang === 'en-IN') ? 'en-IN' : browserLang;
    this.recognition.lang = preferredLang;
    this.recognition.maxAlternatives = 1;

    this.recognition.onstart = () => {
      this.isRecognitionRestarting = false;
      console.log('[VOICE_STT] session started');
    };

    this.recognition.onresult = (event: any) => {
      if (this.isPaused || !this.isRunning || this.userStopped) return;

      const now = Date.now();

      let activeFinal = '';
      let interim = '';

      // Standard W3C Web Speech API result accumulator across all chunks in this recognition session
      for (let i = 0; i < event.results.length; i++) {
        const item = event.results[i];
        const text = (item[0]?.transcript || '').trim();
        if (!text) continue;

        if (item.isFinal) {
          activeFinal = activeFinal ? `${activeFinal} ${text}` : text;
        } else {
          interim = interim ? `${interim} ${text}` : text;
        }
      }

      this.sessionFinalTranscript = activeFinal;
      this.sessionInterimTranscript = interim;

      // Combine committed prior sessions + active session final + active session interim
      const currentFinal = mergeTranscriptSegments(
        this.committedTranscript,
        this.sessionFinalTranscript
      );

      const displayTranscript = mergeTranscriptSegments(
        currentFinal,
        this.sessionInterimTranscript
      ).trim();

      if (displayTranscript.length > 0) {
        // Track whether transcript actually changed/expanded
        const transcriptChanged = displayTranscript !== this.lastObservedTranscript;
        this.lastObservedTranscript = displayTranscript;

        if (transcriptChanged) {
          this.lastRealSpeechAt = now;
        }
        this.lastVocalActivityTimestamp = now;

        const words = displayTranscript.split(/\s+/).filter(Boolean);

        if (!this.isSpeaking) {
          this.isSpeaking = true;
          this.speechStartedAt = now;
          if (!this.currentTurnId) {
            this.currentTurnId = `vturn_${now}_${Math.random().toString(36).slice(2, 7)}`;
          }
          console.log(`[VOICE_TIMING] turn=${this.currentTurnId} event=speech_started timestamp=${now}`);
          this.callbacks.onSpeechStart?.();
        }

        console.log(`[VOICE_TIMING] turn=${this.currentTurnId} event=stt_interim words=${words.length} len=${displayTranscript.length} elapsed=${now - this.speechStartedAt}ms text="${displayTranscript}"`);
        this.callbacks.onInterim?.(displayTranscript);

        // Schedule adaptive silence check
        this.scheduleSilenceCheck(displayTranscript);
      }
    };

    this.recognition.onerror = (event: any) => {
      if (event.error !== 'no-speech' && event.error !== 'aborted') {
        console.warn(`[VOICE_ERROR] phase=stt name=${event.error} message="Speech recognition error"`);
        this.callbacks.onError?.(event.error);
      }
    };

    this.recognition.onend = () => {
      if (this.isRunning && !this.isPaused && !this.userStopped) {
        console.log('[VOICE_STT] recognition chunk ended, preserving utterance buffer and restarting');
        // Commit active session final text into accumulated buffer
        if (this.sessionFinalTranscript) {
          this.committedTranscript = mergeTranscriptSegments(
            this.committedTranscript,
            this.sessionFinalTranscript
          );
          this.sessionFinalTranscript = '';
          this.sessionInterimTranscript = '';
        }
        this.restartRecognition();
      }
    };
  }

  private restartRecognition(): void {
    if (!this.isRunning || this.isPaused || this.userStopped) return;

    this.isRecognitionRestarting = true;
    try {
      if (this.recognition) {
        this.recognition.onstart = null;
        this.recognition.onresult = null;
        this.recognition.onerror = null;
        this.recognition.onend = null;
        try {
          this.recognition.abort();
        } catch {}
        this.recognition = null;
      }
      this.initRecognition();
      this.recognition?.start();
    } catch {
      setTimeout(() => {
        if (this.isRunning && !this.isPaused && !this.userStopped) {
          try {
            this.initRecognition();
            this.recognition?.start();
          } catch {}
        }
      }, 80);
    }
  }

  /**
   * Called by AudioInputManager when vocal energy exceeds adaptive speech threshold.
   */
  public notifyVocalActivity(level: number): void {
    if (level > 0.045) {
      this.lastVocalActivityTimestamp = Date.now();
    }
  }

  private scheduleSilenceCheck(currentText: string): void {
    if (this.silenceTimer) {
      clearTimeout(this.silenceTimer);
      this.silenceTimer = null;
    }

    const timeoutMs = this.calculateAdaptiveSilenceTimeout(currentText);
    console.log(`[VOICE_TIMING] turn=${this.currentTurnId} event=silence_timer_started timeoutMs=${timeoutMs}`);

    this.silenceTimer = setTimeout(() => {
      this.evaluateTurnCompletion(timeoutMs);
    }, timeoutMs);
  }

  private calculateAdaptiveSilenceTimeout(text: string): number {
    const trimmed = text.trim();
    if (!trimmed) return this.NORMAL_UTTERANCE_TIMEOUT_MS;

    const words = trimmed.split(/\s+/).filter(Boolean);

    // 1. Soft extension for trailing conjunctions/questions (e.g. "and", "so", "because", "what")
    const isTrailingClause = /\b(and|or|but|so|because|if|that|what|how|why|which|where|when|who|to|for|with|about|like|is|are|was|were|the|a|an|i|i'm|we|you)\s*$/i.test(trimmed);
    if (isTrailingClause) {
      return this.TRAILING_CLAUSE_TIMEOUT_MS; // 1500ms
    }

    // 2. Fast Path for short utterances (<= 3 words like "Hello", "Good morning", "Can you hear me", "Okay", "Hi")
    if (words.length <= 3) {
      return this.SHORT_UTTERANCE_TIMEOUT_MS; // 1000ms
    }

    // 3. Normal conversational sentence (4+ words)
    return this.NORMAL_UTTERANCE_TIMEOUT_MS; // 1200ms
  }

  private evaluateTurnCompletion(scheduledTimeoutMs: number): void {
    if (!this.isRunning || this.isPaused || this.isFinalizingTurn || this.userStopped) return;

    const now = Date.now();
    const timeSinceSpeech = this.lastRealSpeechAt > 0 ? now - this.lastRealSpeechAt : scheduledTimeoutMs;
    const timeSinceVocal = now - this.lastVocalActivityTimestamp;

    console.log(`[VOICE_TIMING] turn=${this.currentTurnId} event=silence_timer_expired timeSinceSpeech=${timeSinceSpeech}ms timeSinceVocal=${timeSinceVocal}ms`);

    // HARD CEILING: If speech activity stopped >= 1800ms ago, finalize IMMEDIATELY.
    // Never allow background noise or restarts to delay past this threshold.
    if (timeSinceSpeech >= this.HARD_MAX_SILENCE_MS) {
      console.log(`[VOICE_TIMING] turn=${this.currentTurnId} event=hard_ceiling_reached timeSinceSpeech=${timeSinceSpeech}ms`);
      this.finalizeTurn();
      return;
    }

    // If microphone VAD detects very recent active vocal presence (< 350ms) AND we have not reached hard ceiling
    if (this.lastVocalActivityTimestamp > 0 && timeSinceVocal < 350 && timeSinceSpeech < this.HARD_MAX_SILENCE_MS) {
      const waitRemaining = Math.min(250, this.HARD_MAX_SILENCE_MS - timeSinceSpeech);
      console.log(`[VOICE_TIMING] turn=${this.currentTurnId} event=vad_deferral waitRemaining=${waitRemaining}ms`);
      this.silenceTimer = setTimeout(() => this.evaluateTurnCompletion(scheduledTimeoutMs), waitRemaining);
      return;
    }

    // Natural endpoint reached! Finalize utterance
    this.finalizeTurn();
  }

  private finalizeTurn(): void {
    if (this.isFinalizingTurn || this.userStopped) return;

    if (this.silenceTimer) {
      clearTimeout(this.silenceTimer);
      this.silenceTimer = null;
    }

    const currentFinal = mergeTranscriptSegments(
      this.committedTranscript,
      this.sessionFinalTranscript
    );

    const fullUtterance = mergeTranscriptSegments(
      currentFinal,
      this.sessionInterimTranscript
    ).trim();

    // Reset utterance buffers for the next turn
    this.committedTranscript = '';
    this.sessionFinalTranscript = '';
    this.sessionInterimTranscript = '';
    this.isSpeaking = false;
    this.lastObservedTranscript = '';

    if (!fullUtterance || fullUtterance.length < 2) return;

    // Deduplicate against immediate identical repeats within a 2-second turn window
    const normalized = fullUtterance.toLowerCase().replace(/[^a-z0-9\s]/gi, '').replace(/\s+/g, ' ').trim();
    const now = Date.now();
    if (normalized === this.lastProcessedHash && now - this.lastProcessedTime < 1800) {
      console.log(`[VOICE_STT] duplicate speech turn ignored: "${fullUtterance}"`);
      return;
    }
    this.lastProcessedHash = normalized;
    this.lastProcessedTime = now;
    this.isFinalizingTurn = true;

    const words = fullUtterance.split(/\s+/).filter(Boolean);
    const turnId = this.currentTurnId || `vturn_${now}`;
    console.log(`[VOICE_TIMING] turn=${turnId} event=turn_finalize_completed text="${fullUtterance}" words=${words.length} elapsedSinceSpeech=${now - this.lastRealSpeechAt}ms`);

    // Generate fresh turnId for subsequent speech
    this.currentTurnId = `vturn_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    this.speechStartedAt = 0;
    this.lastRealSpeechAt = 0;

    try {
      this.callbacks.onFinalTurn?.(fullUtterance);
    } finally {
      setTimeout(() => {
        this.isFinalizingTurn = false;
      }, 200);
    }

    // Restart fresh recognition session so Chrome starts clean from index 0 for next turn
    this.restartRecognition();
  }

  public pauseListening(): void {
    this.isPaused = true;
    this.committedTranscript = '';
    this.sessionFinalTranscript = '';
    this.sessionInterimTranscript = '';
    this.isSpeaking = false;
    if (this.silenceTimer) {
      clearTimeout(this.silenceTimer);
      this.silenceTimer = null;
    }
    console.log('[VOICE_STT] paused listening');
  }

  public resumeListening(): void {
    this.isPaused = false;
    this.userStopped = false;
    this.committedTranscript = '';
    this.sessionFinalTranscript = '';
    this.sessionInterimTranscript = '';
    this.isSpeaking = false;
    this.isFinalizingTurn = false;
    if (this.silenceTimer) {
      clearTimeout(this.silenceTimer);
      this.silenceTimer = null;
    }
    if (this.isRunning) {
      this.restartRecognition();
    }
    console.log('[VOICE_STT] resumed listening');
  }

  public stop(finalizePending = true): void {
    this.userStopped = true;
    this.isRunning = false;
    this.isPaused = false;
    this.isRecognitionRestarting = false;

    if (this.silenceTimer) {
      clearTimeout(this.silenceTimer);
      this.silenceTimer = null;
    }

    if (this.recognition) {
      try {
        this.recognition.onstart = null;
        this.recognition.onresult = null;
        this.recognition.onerror = null;
        this.recognition.onend = null;
        this.recognition.abort();
      } catch {}
      this.recognition = null;
    }

    if (finalizePending && !this.isFinalizingTurn) {
      const currentFinal = mergeTranscriptSegments(
        this.committedTranscript,
        this.sessionFinalTranscript
      );
      const fullUtterance = mergeTranscriptSegments(
        currentFinal,
        this.sessionInterimTranscript
      ).trim();

      if (fullUtterance && fullUtterance.length >= 2) {
        console.log(`[VOICE_STT] manual stop finalizing pending speech: "${fullUtterance}"`);
        this.callbacks.onFinalTurn?.(fullUtterance);
      }
    }

    this.committedTranscript = '';
    this.sessionFinalTranscript = '';
    this.sessionInterimTranscript = '';
    this.isSpeaking = false;
    this.isFinalizingTurn = false;
    console.log('[VOICE_STT] stopped');
  }
}

export function createSTTProvider(): RealtimeSTTProvider {
  return new BrowserWebSpeechSTT();
}
