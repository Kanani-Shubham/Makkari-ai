/**
 * Makkari Real-Time Streaming TTS Engine
 *
 * Architecture:
 * MODEL TOKEN STREAM
 *        ↓
 * Text Stream Normalizer (strips markdown, converts lists/code to spoken phrases)
 *        ↓
 * Sentence / Phrase Streaming Buffer (natural boundaries + 120-160 char latency threshold)
 *        ↓
 * Asynchronous Concurrent TTS Prefetch Queue (generates chunk N+1 while chunk N plays)
 *        ↓
 * Gapless Web Audio Playback Queue (sequential AudioBuffer / Blob playback)
 *        ↓
 * Continuous Voice Playback with zero inter-sentence latency
 */

import { BrowserVoiceAdapter } from './browser-voice-adapter';
import { useModelStore } from '@/lib/store/use-model-store';

export interface TTSStreamCallbacks {
  onSentenceStart?: (sentence: string) => void;
  onSentenceEnd?: (sentence: string) => void;
  onAllFinished?: () => void;
  onAudioLevel?: (level: number) => void;
}

interface QueuedTTSChunk {
  chunkId: string;
  turnId: string;
  index: number;
  text: string;
  audioPromise: Promise<AudioBuffer | Blob | null>;
  audioBuffer?: AudioBuffer | null;
  audioBlob?: Blob | null;
}

/**
 * Normalizes rich model responses into natural spoken English.
 * Strips technical markdown, code syntax, citations, and converts lists into smooth phrasing.
 */
export function normalizeTextForSpeech(text: string): string {
  if (!text) return '';

  return text
    // 1. Strip hidden reasoning or think blocks
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    // 2. Large code fences: say "I've included the code in the chat."
    .replace(/```[\w-]*\n[\s\S]*?```/g, " I've included the code in the chat. ")
    .replace(/```[\s\S]*?```/g, " I've included the code in the chat. ")
    // 3. Inline code: extract code text
    .replace(/`([^`]+)`/g, '$1')
    // 4. Images: remove
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '')
    // 5. Raw URLs: remove
    .replace(/https?:\/\/\S+/g, '')
    // 6. Markdown links: retain only link label
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    // 7. Citations: remove [1], [Page 2], etc.
    .replace(/\[\d+\]/g, '')
    .replace(/\[(?:Page|Row)\s*\d+[^\]]*\]/gi, '')
    // 8. Markdown headings (#, ##, ###)
    .replace(/^#+\s+/gm, '')
    // 9. Numbered lists: "1. " -> "First, ", "2. " -> "Second, ", "3. " -> "Third, "
    .replace(/^\s*1\.\s+/gm, 'First, ')
    .replace(/^\s*2\.\s+/gm, 'Second, ')
    .replace(/^\s*3\.\s+/gm, 'Third, ')
    .replace(/^\s*\d+\.\s+/gm, '')
    // 10. Bullet lists: "- ", "* ", "• "
    .replace(/^\s*[-*•]\s+/gm, '')
    // 11. Formatting: bold, italics, strikethrough, underscores
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/_([^_]+)_/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    // 12. Tables: replace pipes with commas or spaces
    .replace(/\|/g, ', ')
    // 13. HTML tags
    .replace(/<[^>]+>/g, '')
    // 14. Dangling formatting symbols
    .replace(/[\*_~#]/g, '')
    // 15. Whitespace collapse
    .replace(/\s+/g, ' ')
    .trim();
}

export class StreamingTTSManager {
  private activeTurnId: string = `turn_${Date.now()}`;
  private turnAbortController: AbortController | null = null;
  private rawBuffer: string = '';
  private chunks: QueuedTTSChunk[] = [];
  private currentPlayIndex: number = 0;
  private isPlayingAudio: boolean = false;
  private isSpeaking: boolean = false;
  private isStreamCompleted: boolean = false;
  private isCancelled: boolean = false;
  private sentenceIndex: number = 0;
  private tTurnStart: number = Date.now();
  private tFirstToken: number | null = null;
  private callbacks: TTSStreamCallbacks = {};
  private selectedVoiceId: string = 'marin';
  private selectedSpeed: number = 1.05;

  // Maximum buffer character threshold for latency-oriented flush
  private readonly MAX_TTS_BUFFER_CHARS = 140;

  // Web Audio Pipeline
  private audioContext: AudioContext | null = null;
  private currentSourceNode: AudioBufferSourceNode | null = null;
  private analyserNode: AnalyserNode | null = null;
  private levelInterval: any = null;

  // Fallback Players
  private currentUtterance: SpeechSynthesisUtterance | null = null;
  private currentAudio: HTMLAudioElement | null = null;

  public setVoice(voiceId: string, speed: number = 1.05): void {
    this.selectedVoiceId = voiceId;
    this.selectedSpeed = speed;
  }

  public setCallbacks(callbacks: TTSStreamCallbacks): void {
    this.callbacks = callbacks;
  }

  private getAudioContext(): AudioContext {
    if (!this.audioContext || this.audioContext.state === 'closed') {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      this.audioContext = new AudioCtx();
    }
    return this.audioContext;
  }

  /**
   * Initializes a new realtime voice turn.
   * Cancels prior generation audio and resets queue tracking.
   */
  public startTurn(turnId?: string): void {
    this.cancel();
    this.activeTurnId = turnId || `turn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    this.turnAbortController = new AbortController();
    this.rawBuffer = '';
    this.chunks = [];
    this.currentPlayIndex = 0;
    this.sentenceIndex = 0;
    this.isPlayingAudio = false;
    this.isSpeaking = false;
    this.isStreamCompleted = false;
    this.isCancelled = false;
    this.tTurnStart = Date.now();
    this.tFirstToken = null;
    console.log(`[VOICE_PIPELINE] turn started turnId=${this.activeTurnId}`);
  }

  /**
   * Consumes incoming model token stream.
   * Extracts sentences / natural phrases progressively and dispatches them to parallel TTS.
   */
  public pushToken(token: string): void {
    if (this.isCancelled || !token) return;

    if (this.tFirstToken === null) {
      this.tFirstToken = Date.now();
      const firstTokenMs = this.tFirstToken - this.tTurnStart;
      console.log(`[VOICE_PIPELINE] model first token (${firstTokenMs}ms)`);
      console.log(`[VOICE_MODEL] first token`);
    }

    this.rawBuffer += token;
    this.extractSentences(false);
  }

  /**
   * Scans buffer for natural sentence, clause, and paragraph boundaries.
   */
  private extractSentences(isFlushing: boolean): void {
    if (this.isCancelled) return;

    // Guard against splitting inside an unclosed code block unless stream is flushing
    const codeFenceMatches = (this.rawBuffer.match(/```/g) || []).length;
    if (codeFenceMatches % 2 !== 0 && !isFlushing) {
      return;
    }

    while (this.rawBuffer.length > 0) {
      // 1. Check for standard sentence boundaries: [.!?] followed by whitespace/end, or colons/semicolons, or paragraph breaks
      const sentenceRegex = /([.!?]+(?:\s+|$))|([;:]\s+)|(\n{2,})|(\n(?=[-*\d•]))/;
      const match = sentenceRegex.exec(this.rawBuffer);

      if (match && match.index !== undefined) {
        // If matched on ; or : verify candidate is sufficiently long (> 20 chars) to avoid URLs or timestamps
        const isColonOrSemi = match[0].includes(';') || match[0].includes(':');
        if (isColonOrSemi && match.index < 20) {
          // Do not break early on very short colon prefixes
        } else {
          const boundaryEnd = match.index + match[0].length;
          const candidate = this.rawBuffer.slice(0, boundaryEnd).trim();
          this.rawBuffer = this.rawBuffer.slice(boundaryEnd);

          if (candidate.length > 0) {
            this.enqueueSentence(candidate);
          }
          continue;
        }
      }

      // 2. Latency Optimization: If buffer exceeds MAX_TTS_BUFFER_CHARS, split at clause boundary
      if (this.rawBuffer.length >= this.MAX_TTS_BUFFER_CHARS) {
        // Look for clause breaks: [,;:] or dash
        const clauseRegex = /([,;:—]+(?:\s+|$))|(\s+-\s+)/;
        const clauseMatch = clauseRegex.exec(this.rawBuffer);

        if (clauseMatch && clauseMatch.index > 30) {
          const boundaryEnd = clauseMatch.index + clauseMatch[0].length;
          const candidate = this.rawBuffer.slice(0, boundaryEnd).trim();
          this.rawBuffer = this.rawBuffer.slice(boundaryEnd);

          if (candidate.length > 0) {
            this.enqueueSentence(candidate);
          }
          continue;
        }

        // If no clause boundary found, split at last space before MAX_TTS_BUFFER_CHARS
        const spaceIdx = this.rawBuffer.lastIndexOf(' ', this.MAX_TTS_BUFFER_CHARS);
        if (spaceIdx > 35) {
          const candidate = this.rawBuffer.slice(0, spaceIdx).trim();
          this.rawBuffer = this.rawBuffer.slice(spaceIdx + 1);

          if (candidate.length > 0) {
            this.enqueueSentence(candidate);
          }
          continue;
        }
      }

      // 3. Flush remaining buffer if model has finished
      if (isFlushing) {
        const remaining = this.rawBuffer.trim();
        this.rawBuffer = '';
        if (remaining.length > 0) {
          this.enqueueSentence(remaining);
        }
      }

      break;
    }
  }

  /**
   * Normalizes and enqueues a sentence for asynchronous TTS synthesis.
   */
  private enqueueSentence(rawSentence: string): void {
    const clean = normalizeTextForSpeech(rawSentence);
    if (!clean || clean.length < 2) return;

    const index = this.sentenceIndex++;
    const chunkId = `chunk_${this.activeTurnId}_${index}`;
    const turnId = this.activeTurnId;

    console.log(
      `[VOICE_PIPELINE] sentence ready index=${index} length=${clean.length} text="${clean.slice(0, 45)}${clean.length > 45 ? '...' : ''}"`
    );

    // Asynchronously prefetch TTS audio immediately in parallel
    const audioPromise = this.fetchTTSAudio(clean, chunkId, turnId);

    const chunk: QueuedTTSChunk = {
      chunkId,
      turnId,
      index,
      text: clean,
      audioPromise,
    };

    this.chunks.push(chunk);
    const queueDepth = this.chunks.length - this.currentPlayIndex;
    console.log(`[VOICE_PIPELINE] sentence queued queue_depth=${queueDepth}`);
    console.log(`[VOICE_TTS] sentence queued`);

    // If audio playback is idle, trigger audio drain immediately
    if (!this.isPlayingAudio) {
      this.drainAudioQueue();
    }
  }

  /**
   * Fetches TTS audio asynchronously from /api/voice/tts.
   * Decodes AudioBuffer in the background so it's ready for instant gapless playback.
   */
  private async fetchTTSAudio(
    sentence: string,
    chunkId: string,
    turnId: string
  ): Promise<AudioBuffer | Blob | null> {
    if (this.isCancelled || turnId !== this.activeTurnId) return null;

    const tStart = Date.now();
    console.log(`[VOICE_PIPELINE] tts started chunkId=${chunkId}`);
    console.log(`[VOICE_TTS] request started`);

    try {
      const { customKeys } = useModelStore.getState();
      const customApiKey = customKeys['openai'];

      const res = await fetch('/api/voice/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: this.turnAbortController?.signal,
        body: JSON.stringify({
          text: sentence,
          voice: this.selectedVoiceId,
          speed: this.selectedSpeed,
          customApiKey,
          chunkId,
          turnId,
        }),
      });

      if (this.isCancelled || turnId !== this.activeTurnId) return null;

      if (res.ok && res.headers.get('content-type')?.includes('audio')) {
        const blob = await res.blob();
        const fetchMs = Date.now() - tStart;
        console.log(`[VOICE_PIPELINE] tts ready chunkId=${chunkId} duration=${fetchMs}ms`);

        if (this.isCancelled || turnId !== this.activeTurnId) return null;

        // Attempt pre-decoding via Web Audio API for zero-delay playback
        try {
          const ctx = this.getAudioContext();
          const arrayBuffer = await blob.arrayBuffer();
          if (this.isCancelled || turnId !== this.activeTurnId) return null;
          const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
          return audioBuffer;
        } catch {
          // If decoding failed, return blob for HTMLAudio fallback
          return blob;
        }
      }
    } catch (err: any) {
      if (err.name === 'AbortError' || this.isCancelled) return null;
      console.warn(`[VOICE_PIPELINE] tts synthesis request notice for chunkId=${chunkId}:`, err.message);
    }

    return null;
  }

  /**
   * Sequential Audio Playback Queue Consumer.
   * Drains chunks in strict sequential order with gapless transitions.
   */
  private async drainAudioQueue(): Promise<void> {
    if (this.isCancelled || this.isPlayingAudio) return;

    if (this.currentPlayIndex >= this.chunks.length) {
      if (this.isStreamCompleted && !this.isCancelled) {
        console.log(`[VOICE_PIPELINE] speech completed total_chunks=${this.chunks.length}`);
        this.isSpeaking = false;
        this.stopLevelMonitoring();
        this.callbacks.onAllFinished?.();
      }
      return;
    }

    this.isPlayingAudio = true;
    this.isSpeaking = true;
    const chunk = this.chunks[this.currentPlayIndex];
    this.currentPlayIndex++;

    if (this.currentPlayIndex === 1) {
      const tFirstAudio = Date.now();
      console.log(`[VOICE_PIPELINE] first audio playback (${tFirstAudio - this.tTurnStart}ms)`);
    }

    console.log(`[VOICE_PIPELINE] audio playback started chunkId=${chunk.chunkId}`);
    console.log(`[VOICE_TTS] playback started`);
    this.callbacks.onSentenceStart?.(chunk.text);

    try {
      // Await pre-fetched audio data
      const audioData = await chunk.audioPromise;
      if (this.isCancelled || chunk.turnId !== this.activeTurnId) {
        this.isPlayingAudio = false;
        return;
      }

      if (audioData instanceof AudioBuffer) {
        await this.playWebAudioBuffer(audioData, chunk);
      } else if (audioData instanceof Blob) {
        await this.playAudioBlob(audioData, chunk);
      } else {
        // Fallback: browser speech synthesis
        await this.playBrowserUtterance(chunk.text);
      }
    } catch (err) {
      console.warn(`[VOICE_PIPELINE] playback error on chunkId=${chunk.chunkId}, continuing:`, err);
    }

    if (this.isCancelled || chunk.turnId !== this.activeTurnId) {
      this.isPlayingAudio = false;
      return;
    }

    console.log(`[VOICE_PIPELINE] audio playback ended chunkId=${chunk.chunkId}`);
    this.callbacks.onSentenceEnd?.(chunk.text);
    this.isPlayingAudio = false;

    // Immediately drain next sentence without delay!
    this.drainAudioQueue();
  }

  /**
   * Plays pre-decoded Web Audio buffer with AnalyserNode for real-time visual orb wave reactivity.
   */
  private playWebAudioBuffer(audioBuffer: AudioBuffer, chunk: QueuedTTSChunk): Promise<void> {
    return new Promise<void>((resolve) => {
      try {
        const ctx = this.getAudioContext();
        if (ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }

        const source = ctx.createBufferSource();
        source.buffer = audioBuffer;

        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.3;

        source.connect(analyser);
        analyser.connect(ctx.destination);

        this.currentSourceNode = source;
        this.analyserNode = analyser;

        this.startLevelMonitoring(analyser);

        source.onended = () => {
          this.stopLevelMonitoring();
          this.currentSourceNode = null;
          this.analyserNode = null;
          resolve();
        };

        source.start(0);
      } catch (err) {
        console.warn('[VOICE_PIPELINE] Web Audio playback failure, resolving:', err);
        this.stopLevelMonitoring();
        resolve();
      }
    });
  }

  /**
   * Fallback: HTMLAudio playback from audio Blob.
   */
  private playAudioBlob(blob: Blob, chunk: QueuedTTSChunk): Promise<void> {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      this.currentAudio = audio;

      // Synthesize audio level during HTMLAudio
      let step = 0;
      const synthTimer = setInterval(() => {
        if (!this.currentAudio || !this.isSpeaking || this.isCancelled) {
          clearInterval(synthTimer);
          this.callbacks.onAudioLevel?.(0);
          return;
        }
        step++;
        const simulated = 0.32 + Math.sin(step * 0.45) * 0.22;
        this.callbacks.onAudioLevel?.(simulated);
      }, 40);

      audio.onended = () => {
        clearInterval(synthTimer);
        this.callbacks.onAudioLevel?.(0);
        URL.revokeObjectURL(url);
        this.currentAudio = null;
        resolve();
      };

      audio.onerror = () => {
        clearInterval(synthTimer);
        this.callbacks.onAudioLevel?.(0);
        URL.revokeObjectURL(url);
        this.currentAudio = null;
        resolve();
      };

      audio.play().catch(() => {
        clearInterval(synthTimer);
        this.callbacks.onAudioLevel?.(0);
        URL.revokeObjectURL(url);
        this.currentAudio = null;
        resolve();
      });
    });
  }

  /**
   * Fallback: Browser Web Speech API Utterance.
   */
  private playBrowserUtterance(sentence: string): Promise<void> {
    return new Promise((resolve) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setTimeout(resolve, Math.max(700, sentence.length * 50));
        return;
      }

      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
      }

      const utterance = new SpeechSynthesisUtterance(sentence);
      this.currentUtterance = utterance;

      BrowserVoiceAdapter.configureUtterance(utterance, this.selectedVoiceId, this.selectedSpeed);

      let step = 0;
      const synthTimer = setInterval(() => {
        if (!this.currentUtterance || !this.isSpeaking || this.isCancelled) {
          clearInterval(synthTimer);
          this.callbacks.onAudioLevel?.(0);
          return;
        }
        step++;
        const simulated = 0.35 + Math.sin(step * 0.4) * 0.25;
        this.callbacks.onAudioLevel?.(simulated);
      }, 40);

      utterance.onend = () => {
        clearInterval(synthTimer);
        this.callbacks.onAudioLevel?.(0);
        this.currentUtterance = null;
        resolve();
      };

      utterance.onerror = () => {
        clearInterval(synthTimer);
        this.callbacks.onAudioLevel?.(0);
        this.currentUtterance = null;
        resolve();
      };

      try {
        window.speechSynthesis.speak(utterance);
      } catch {
        clearInterval(synthTimer);
        this.callbacks.onAudioLevel?.(0);
        resolve();
      }
    });
  }

  /**
   * Real-time audio waveform energy analyzer for liquid orb animation.
   */
  private startLevelMonitoring(analyser: AnalyserNode): void {
    this.stopLevelMonitoring();
    const dataArray = new Uint8Array(analyser.frequencyBinCount);

    this.levelInterval = setInterval(() => {
      if (!this.analyserNode || !this.isSpeaking || this.isCancelled) {
        this.stopLevelMonitoring();
        return;
      }

      analyser.getByteFrequencyData(dataArray);
      let sum = 0;
      for (let i = 0; i < dataArray.length; i++) {
        sum += dataArray[i];
      }
      const avg = sum / dataArray.length;
      const level = Math.min(1.0, (avg / 128) * 1.35);
      this.callbacks.onAudioLevel?.(level);
    }, 30);
  }

  private stopLevelMonitoring(): void {
    if (this.levelInterval) {
      clearInterval(this.levelInterval);
      this.levelInterval = null;
    }
    this.callbacks.onAudioLevel?.(0);
  }

  /**
   * Called when the model stream completes.
   * Flushes remaining text and marks completion.
   */
  public flush(): void {
    if (this.isCancelled) return;

    this.isStreamCompleted = true;
    console.log(`[VOICE_PIPELINE] final_buffer_flushed remainingLength=${this.rawBuffer.trim().length}`);
    this.extractSentences(true);

    if (!this.isPlayingAudio && this.currentPlayIndex >= this.chunks.length) {
      this.isSpeaking = false;
      this.stopLevelMonitoring();
      this.callbacks.onAllFinished?.();
    }
  }

  /**
   * Immediate Barge-in cancellation.
   * Aborts all pending HTTP fetches, stops audio playback, and clears queues in <20ms.
   */
  public cancel(): void {
    this.isCancelled = true;
    this.turnAbortController?.abort();
    this.turnAbortController = null;
    this.rawBuffer = '';
    this.chunks = [];
    this.currentPlayIndex = 0;
    this.isPlayingAudio = false;
    this.isSpeaking = false;
    this.isStreamCompleted = false;

    this.stopLevelMonitoring();

    if (this.currentSourceNode) {
      try {
        this.currentSourceNode.stop();
        this.currentSourceNode.disconnect();
      } catch {}
      this.currentSourceNode = null;
    }

    if (this.analyserNode) {
      try {
        this.analyserNode.disconnect();
      } catch {}
      this.analyserNode = null;
    }

    if (this.currentAudio) {
      try {
        this.currentAudio.pause();
        this.currentAudio.src = '';
      } catch {}
      this.currentAudio = null;
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }
    this.currentUtterance = null;
  }

  public reset(): void {
    this.cancel();
    this.isCancelled = false;
    this.isStreamCompleted = false;
    this.sentenceIndex = 0;
  }

  public getIsSpeaking(): boolean {
    return this.isSpeaking;
  }
}
