/**
 * Audio Input Manager with Energy-Threshold Voice Activity Detection (VAD)
 * and Speaker Echo / Feedback Gating
 */

export interface VADCallbacks {
  onSpeechStart?: () => void;
  onSpeechEnd?: (durationMs: number) => void;
  onAudioLevel?: (level: number) => void;
  onVocalActivity?: (level: number) => void;
}

export class AudioInputManager {
  private mediaStream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private animFrameId: number | null = null;
  private isListening = false;
  private speechStartTime: number | null = null;
  private isSpeakingDetected = false;
  private isAssistantSpeaking = false;

  private baseEnergyThreshold = 0.04; // Responsive vocal presence threshold
  private speakingEnergyThreshold = 0.11; // Gate while assistant is speaking (hardware echo cancellation active)
  private baseMinDurationMs = 180; // 180ms sustained vocal presence
  private speakingMinDurationMs = 220; // 220ms fast barge-in detection when interrupting

  public setAssistantSpeaking(isSpeaking: boolean): void {
    this.isAssistantSpeaking = isSpeaking;
    if (isSpeaking) {
      this.speechStartTime = null;
      this.isSpeakingDetected = false;
    }
  }

  public async startListening(callbacks: VADCallbacks = {}): Promise<void> {
    if (typeof window === 'undefined') return;

    try {
      console.log('[VOICE_MIC] requesting microphone permission');
      this.mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      const trackCount = this.mediaStream.getAudioTracks().length;
      console.log(`[VOICE_MIC] permission granted, stream acquired tracks=${trackCount}`);

      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      this.audioContext = new AudioContextClass();
      if (this.audioContext.state === 'suspended') {
        await this.audioContext.resume();
      }

      console.log('[VOICE_MIC] AudioContext started');

      const source = this.audioContext.createMediaStreamSource(this.mediaStream);
      this.analyser = this.audioContext.createAnalyser();
      this.analyser.fftSize = 512;
      this.analyser.smoothingTimeConstant = 0.3;
      source.connect(this.analyser);

      this.isListening = true;
      this.monitorAudioLevels(callbacks);
      console.log('[VOICE_MIC] permission granted & audio pipeline active');
      console.log('[VOICE_MIC] VAD initialized');
    } catch (err: any) {
      console.error(`[VOICE_ERROR] phase=microphone name=${err.name || 'Error'} message=${err.message || 'Access denied'}`);
      throw new Error(`Microphone access denied: ${err.message || 'Check browser permissions'}`);
    }
  }

  private noiseFloor = 0.02; // Dynamically calibrated ambient noise floor
  private speechStartThreshold = 0.055;
  private speechContinueThreshold = 0.038;
  private lastVadState = 'silence';

  private monitorAudioLevels(callbacks: VADCallbacks): void {
    if (!this.analyser || !this.isListening) return;

    const dataArray = new Uint8Array(this.analyser.frequencyBinCount);

    const check = () => {
      if (!this.isListening || !this.analyser) return;

      this.analyser.getByteFrequencyData(dataArray);

      // Compute RMS volume
      let sum = 0;
      for (let i = 0; i < dataArray.length; i++) {
        const normalized = dataArray[i] / 255;
        sum += normalized * normalized;
      }
      const rms = Math.sqrt(sum / dataArray.length);

      // Broadcast audio level for fluid orb animation (0.0 to 1.0)
      callbacks.onAudioLevel?.(Math.min(1.0, rms * 4));

      // Dynamic ambient noise floor calibration (EMA when no speech detected)
      if (!this.isSpeakingDetected && !this.isAssistantSpeaking) {
        this.noiseFloor = this.noiseFloor * 0.98 + rms * 0.02;
        this.speechStartThreshold = Math.max(0.055, this.noiseFloor * 2.2);
        this.speechContinueThreshold = Math.max(0.038, this.noiseFloor * 1.5);
      }

      const now = Date.now();
      const currentStartThreshold = this.isAssistantSpeaking ? this.speakingEnergyThreshold : this.speechStartThreshold;
      const currentContinueThreshold = this.isAssistantSpeaking ? this.speakingEnergyThreshold : this.speechContinueThreshold;
      const currentMinDuration = this.isAssistantSpeaking ? this.speakingMinDurationMs : this.baseMinDurationMs;

      // Hysteresis speech detection
      const isAboveThreshold = this.isSpeakingDetected
        ? rms > currentContinueThreshold
        : rms > currentStartThreshold;

      if (isAboveThreshold) {
        if (!this.speechStartTime) {
          this.speechStartTime = now;
        } else if (now - this.speechStartTime >= currentMinDuration && !this.isSpeakingDetected) {
          this.isSpeakingDetected = true;
          if (this.lastVadState !== 'speech') {
            this.lastVadState = 'speech';
            console.log(`[VAD] state=speech rms=${rms.toFixed(3)} noiseFloor=${this.noiseFloor.toFixed(3)}`);
          }
          callbacks.onSpeechStart?.();
        }

        if (this.isSpeakingDetected && !this.isAssistantSpeaking) {
          callbacks.onVocalActivity?.(rms);
        }
      } else {
        if (this.speechStartTime) {
          const duration = now - this.speechStartTime;
          if (this.isSpeakingDetected) {
            callbacks.onSpeechEnd?.(duration);
            if (this.lastVadState !== 'silence') {
              this.lastVadState = 'silence';
              console.log(`[VAD] state=silence rms=${rms.toFixed(3)} duration=${duration}ms`);
            }
          }
          this.speechStartTime = null;
          this.isSpeakingDetected = false;
        }
      }

      this.animFrameId = requestAnimationFrame(check);
    };

    check();
  }

  public mute(): void {
    if (this.mediaStream) {
      this.mediaStream.getAudioTracks().forEach((track) => {
        track.enabled = false;
      });
      console.log('[AUDIO_INPUT] Microphone muted');
    }
  }

  public unmute(): void {
    if (this.mediaStream) {
      this.mediaStream.getAudioTracks().forEach((track) => {
        track.enabled = true;
      });
      console.log('[AUDIO_INPUT] Microphone unmuted');
    }
  }

  public stopListening(): void {
    this.isListening = false;

    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }

    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((track) => track.stop());
      this.mediaStream = null;
    }

    if (this.audioContext) {
      try {
        this.audioContext.close();
      } catch {}
      this.audioContext = null;
    }

    this.analyser = null;
    this.speechStartTime = null;
    this.isSpeakingDetected = false;
    this.isAssistantSpeaking = false;
    console.log('[AUDIO_INPUT] Microphone & VAD stopped');
  }
}
