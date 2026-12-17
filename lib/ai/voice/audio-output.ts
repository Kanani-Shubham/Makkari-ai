/**
 * Audio Output Player with Non-Destructive Instant Barge-In
 *
 * CRITICAL ARCHITECTURAL CONTRACT:
 * - Local audio playback stops immediately (<50ms perceived latency).
 * - Never calls audioContext.suspend() so microphone and VAD remain active and listening.
 * - Queue is flushed instantly upon barge-in or turn cancellation.
 */

export class AudioOutputPlayer {
  private audioContext: AudioContext | null = null;
  private currentSourceNode: AudioBufferSourceNode | null = null;
  private queue: ArrayBuffer[] = [];
  private isPlaying = false;

  private getAudioContext(): AudioContext {
    if (!this.audioContext || this.audioContext.state === 'closed') {
      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      this.audioContext = new AudioContextClass();
    }
    if (this.audioContext.state === 'suspended') {
      this.audioContext.resume();
    }
    return this.audioContext;
  }

  /**
   * Enqueues an audio buffer for playback.
   */
  public enqueue(audioBufferData: ArrayBuffer): void {
    this.queue.push(audioBufferData);
    if (!this.isPlaying) {
      this.playNext();
    }
  }

  private async playNext(): Promise<void> {
    if (this.queue.length === 0) {
      this.isPlaying = false;
      return;
    }

    this.isPlaying = true;
    const data = this.queue.shift()!;
    const ctx = this.getAudioContext();

    try {
      const audioBuffer = await ctx.decodeAudioData(data.slice(0));
      this.currentSourceNode = ctx.createBufferSource();
      this.currentSourceNode.buffer = audioBuffer;
      this.currentSourceNode.connect(ctx.destination);

      this.currentSourceNode.onended = () => {
        this.currentSourceNode = null;
        this.playNext();
      };

      this.currentSourceNode.start(0);
    } catch (err) {
      console.warn('[AUDIO_OUTPUT] Error decoding or playing audio chunk:', err);
      this.playNext();
    }
  }

  /**
   * Immediate Non-Destructive Barge-In stop:
   * Clears the playback queue and stops the active buffer source without suspending AudioContext.
   */
  public stopImmediately(): void {
    console.log('[AUDIO_OUTPUT] stopImmediately() triggered — flushing audio queue and stopping active node');
    this.queue = [];
    this.isPlaying = false;

    if (this.currentSourceNode) {
      try {
        this.currentSourceNode.onended = null;
        this.currentSourceNode.stop();
        this.currentSourceNode.disconnect();
      } catch (err) {
        // Node may already have stopped
      }
      this.currentSourceNode = null;
    }
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }
}
