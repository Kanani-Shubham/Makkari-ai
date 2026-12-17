'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useSettingsStore } from '@/lib/store/use-settings-store';
import { useModelStore } from '@/lib/store/use-model-store';
import { VoiceRegistry, VoiceDefinition } from '@/lib/ai/voice/voice-engine';
import { BrowserVoiceAdapter } from '@/lib/ai/voice/browser-voice-adapter';
import { Mic, Volume2, Play, Square, Check, Search, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';

type FilterCategory = 'all' | 'recommended' | 'natural' | 'expressive' | 'calm' | 'professional';

export function VoiceSettingsTab() {
  const {
    voiceId,
    voiceSpeed,
    autoPlayVoice,
    allowInterruption,
    selectedMicId,
    setVoiceId,
    setVoiceSpeed,
    setAutoPlayVoice,
    setAllowInterruption,
    setSelectedMicId,
  } = useSettingsStore();

  const [activeVoices, setActiveVoices] = useState<VoiceDefinition[]>([]);
  const [playingVoiceId, setPlayingVoiceId] = useState<string | null>(null);
  const [filterCategory, setFilterCategory] = useState<FilterCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [isTestingMic, setIsTestingMic] = useState(false);
  const [micLevel, setMicLevel] = useState(0);

  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const animFrameRef = useRef<number | null>(null);

  useEffect(() => {
    const voices = VoiceRegistry.getActiveVoices();
    setActiveVoices(voices);

    // Ensure selected voice is valid; if not, fallback to default
    if (!VoiceRegistry.isValidVoice(voiceId)) {
      setVoiceId(VoiceRegistry.DEFAULT_VOICE_ID);
    }

    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.enumerateDevices) {
      navigator.mediaDevices.enumerateDevices().then((devices) => {
        const audioInputs = devices.filter((d) => d.kind === 'audioinput');
        setAudioDevices(audioInputs);
      });
    }

    return () => {
      stopPreview();
      stopMicTest();
    };
  }, []);

  const stopPreview = () => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current.src = '';
      previewAudioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setPlayingVoiceId(null);
  };

  const handlePlayPreview = async (vId: string) => {
    if (playingVoiceId === vId) {
      stopPreview();
      return;
    }

    stopPreview();
    setPlayingVoiceId(vId);

    const voiceDef = VoiceRegistry.getVoice(vId);
    const previewText = `Hello! I'm Makkari. This is a preview of the ${voiceDef.displayName} voice.`;

    console.log(`[VOICE PREVIEW] voice=${vId} providerVoiceId=${voiceDef.providerVoiceId}`);

    try {
      const { customKeys } = useModelStore.getState();
      const customApiKey = customKeys['openai'];

      const res = await fetch('/api/voice/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: previewText,
          voice: vId,
          speed: voiceSpeed,
          customApiKey,
        }),
      });

      if (res.ok && res.headers.get('content-type')?.includes('audio')) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        previewAudioRef.current = audio;

        audio.onended = () => {
          URL.revokeObjectURL(url);
          setPlayingVoiceId(null);
        };
        audio.onerror = () => {
          URL.revokeObjectURL(url);
          setPlayingVoiceId(null);
        };

        await audio.play();
      } else {
        // Fallback browser speech configured with exact voice profile
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          const utterance = new SpeechSynthesisUtterance(previewText);
          BrowserVoiceAdapter.configureUtterance(utterance, vId, voiceSpeed);
          utterance.onend = () => setPlayingVoiceId(null);
          utterance.onerror = () => setPlayingVoiceId(null);
          window.speechSynthesis.speak(utterance);
        } else {
          setPlayingVoiceId(null);
        }
      }
    } catch {
      setPlayingVoiceId(null);
    }
  };

  const startMicTest = async () => {
    if (isTestingMic) {
      stopMicTest();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: selectedMicId !== 'default' ? { deviceId: { exact: selectedMicId } } : true,
      });
      micStreamRef.current = stream;
      setIsTestingMic(true);

      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const audioCtx = new AudioCtx();
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      const source = audioCtx.createMediaStreamSource(stream);
      source.connect(analyser);

      const bufferLength = analyser.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLength);

      const updateLevel = () => {
        analyser.getByteFrequencyData(dataArray);
        let sum = 0;
        for (let i = 0; i < bufferLength; i++) {
          sum += dataArray[i];
        }
        const avg = sum / bufferLength;
        setMicLevel(Math.min(100, Math.round((avg / 128) * 100)));
        animFrameRef.current = requestAnimationFrame(updateLevel);
      };

      updateLevel();
    } catch (err) {
      console.warn('[VOICE_SETTINGS] Mic test error:', err);
      setIsTestingMic(false);
    }
  };

  const stopMicTest = () => {
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    setIsTestingMic(false);
    setMicLevel(0);
  };

  const filteredVoices = activeVoices.filter((v) => {
    if (filterCategory === 'recommended' && !v.isRecommended) return false;
    if (filterCategory !== 'all' && filterCategory !== 'recommended' && v.style !== filterCategory) return false;
    if (searchQuery.trim().length > 0) {
      const q = searchQuery.toLowerCase().trim();
      return (
        v.displayName.toLowerCase().includes(q) ||
        v.description.toLowerCase().includes(q) ||
        v.providerVoiceId.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <Card className="p-6 bg-white dark:bg-[#1E1E1E] border border-[#E8E5E0] dark:border-[#2E2E2E] rounded-3xl shadow-sm">
        <div className="flex items-center gap-3 mb-2">
          <div className="w-10 h-10 rounded-2xl bg-[#D97757]/10 flex items-center justify-center text-[#D97757]">
            <Volume2 className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-[#1A1A1A] dark:text-[#E5E5E5]">
              Voice &amp; Speech Settings
            </h2>
            <p className="text-xs text-[#6B6B6B] dark:text-[#9E9E9E]">
              Select and preview verified AI voices, adjust speech rate, and configure barge-in handling.
            </p>
          </div>
        </div>
      </Card>

      {/* Voice Selection & Search */}
      <Card className="p-6 bg-white dark:bg-[#1E1E1E] border border-[#E8E5E0] dark:border-[#2E2E2E] rounded-3xl shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#1A1A1A] dark:text-[#E5E5E5]">AI Voice Tone</h3>
            <p className="text-xs text-[#6B6B6B] dark:text-[#9E9E9E]">
              All displayed voices are verified and powered by real provider mappings.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handlePlayPreview(voiceId)}
              className="rounded-xl text-xs flex items-center gap-1.5 cursor-pointer border-[#D97757]/30 text-[#D97757] hover:bg-[#D97757]/10"
            >
              {playingVoiceId === voiceId ? <Square className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5" />}
              <span>{playingVoiceId === voiceId ? 'Stop Preview' : 'Preview Selected Voice'}</span>
            </Button>
          </div>
        </div>

        {/* Filter Pills & Search */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
          {/* Category Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 text-xs">
            {(['all', 'recommended', 'natural', 'expressive', 'calm', 'professional'] as FilterCategory[]).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setFilterCategory(cat)}
                className={cn(
                  'px-3 py-1.5 rounded-full capitalize font-medium transition-colors cursor-pointer text-xs whitespace-nowrap',
                  filterCategory === cat
                    ? 'bg-[#D97757] text-white shadow-2xs'
                    : 'bg-[#F3F0EA] dark:bg-[#2A2A2A] text-[#6B6B6B] dark:text-[#9E9E9E] hover:text-[#1A1A1A] dark:hover:text-white'
                )}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Search Box */}
          <div className="relative min-w-[180px] max-w-xs">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#9E9E9E]" />
            <input
              type="text"
              placeholder="Search voices..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[#F7F6F3] dark:bg-[#252525] border border-[#E8E5E0] dark:border-[#333] text-xs text-[#1A1A1A] dark:text-[#E5E5E5] focus:outline-none"
            />
          </div>
        </div>

        {/* Voice Cards Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
          {filteredVoices.map((voice) => {
            const isSelected = voice.id.toLowerCase() === voiceId.toLowerCase();
            const isPlayingThis = playingVoiceId === voice.id;

            return (
              <div
                key={voice.id}
                onClick={() => setVoiceId(voice.id)}
                className={cn(
                  'p-4 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between space-y-3 group',
                  isSelected
                    ? 'border-[#D97757] bg-[#D97757]/5 ring-2 ring-[#D97757]/20'
                    : 'border-[#E8E5E0] dark:border-[#2E2E2E] hover:border-[#D97757]/40 bg-white dark:bg-[#242424]'
                )}
              >
                <div>
                  <div className="flex items-start justify-between mb-1.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-semibold text-sm text-[#1A1A1A] dark:text-[#E5E5E5]">
                        {voice.displayName}
                      </span>
                      {voice.isRecommended && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#D97757]/10 text-[#D97757]">
                          Recommended
                        </span>
                      )}
                    </div>
                    {isSelected && <Check className="w-4 h-4 text-[#D97757] shrink-0" />}
                  </div>

                  <p className="text-xs text-[#6B6B6B] dark:text-[#9E9E9E] leading-relaxed">
                    {voice.description}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-[#E8E5E0]/50 dark:border-[#2E2E2E]/50">
                  <span className="text-[10px] font-mono text-[#9E9E9E]">
                    provider: {voice.providerVoiceId}
                  </span>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handlePlayPreview(voice.id);
                    }}
                    className={cn(
                      'px-2.5 py-1 rounded-lg text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer',
                      isPlayingThis
                        ? 'bg-[#D97757] text-white'
                        : 'bg-[#F3F0EA] dark:bg-[#2A2A2A] text-[#1A1A1A] dark:text-[#E5E5E5] hover:bg-[#D97757]/10 hover:text-[#D97757]'
                    )}
                  >
                    {isPlayingThis ? (
                      <>
                        <Square className="w-3 h-3 fill-current" />
                        <span>Playing...</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3 h-3" />
                        <span>Preview</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Voice Speed Slider & Interruption Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Speaking Speed */}
        <Card className="p-6 bg-white dark:bg-[#1E1E1E] border border-[#E8E5E0] dark:border-[#2E2E2E] rounded-3xl shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-[#1A1A1A] dark:text-[#E5E5E5]">Speaking Speed</h3>
              <p className="text-xs text-[#6B6B6B] dark:text-[#9E9E9E]">
                Adjust assistant narration rate.
              </p>
            </div>
            <span className="text-xs font-mono font-bold text-[#D97757] bg-[#D97757]/10 px-2 py-1 rounded-lg">
              {voiceSpeed.toFixed(2)}x
            </span>
          </div>

          <div className="space-y-2 pt-2">
            <input
              type="range"
              min="0.8"
              max="1.25"
              step="0.05"
              value={voiceSpeed}
              onChange={(e) => setVoiceSpeed(parseFloat(e.target.value))}
              className="w-full accent-[#D97757] cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-[#9E9E9E] font-mono">
              <span>0.80x (Calm)</span>
              <span>1.05x (Natural)</span>
              <span>1.25x (Fast)</span>
            </div>
          </div>
        </Card>

        {/* Barge-In & Auto-Play */}
        <Card className="p-6 bg-white dark:bg-[#1E1E1E] border border-[#E8E5E0] dark:border-[#2E2E2E] rounded-3xl shadow-sm space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-[#1A1A1A] dark:text-[#E5E5E5]">Speech Behaviors</h3>
            <p className="text-xs text-[#6B6B6B] dark:text-[#9E9E9E]">
              Configure interactive conversational handling.
            </p>
          </div>

          <div className="space-y-3 pt-1">
            <label className="flex items-center justify-between cursor-pointer">
              <div className="pr-4">
                <div className="text-xs font-medium text-[#1A1A1A] dark:text-[#E5E5E5]">
                  Instant Barge-In Interruption
                </div>
                <div className="text-[11px] text-[#6B6B6B] dark:text-[#9E9E9E]">
                  Instantly stops assistant speech when you begin speaking.
                </div>
              </div>
              <input
                type="checkbox"
                checked={allowInterruption}
                onChange={(e) => setAllowInterruption(e.target.checked)}
                className="w-4 h-4 accent-[#D97757] rounded cursor-pointer"
              />
            </label>

            <label className="flex items-center justify-between cursor-pointer pt-2 border-t border-[#E8E5E0]/60 dark:border-[#2E2E2E]">
              <div className="pr-4">
                <div className="text-xs font-medium text-[#1A1A1A] dark:text-[#E5E5E5]">
                  Auto-Play Spoken Audio
                </div>
                <div className="text-[11px] text-[#6B6B6B] dark:text-[#9E9E9E]">
                  Automatically speak new assistant responses in chat.
                </div>
              </div>
              <input
                type="checkbox"
                checked={autoPlayVoice}
                onChange={(e) => setAutoPlayVoice(e.target.checked)}
                className="w-4 h-4 accent-[#D97757] rounded cursor-pointer"
              />
            </label>
          </div>
        </Card>
      </div>

      {/* Microphone Selector & Live Test Meter */}
      <Card className="p-6 bg-white dark:bg-[#1E1E1E] border border-[#E8E5E0] dark:border-[#2E2E2E] rounded-3xl shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-[#1A1A1A] dark:text-[#E5E5E5]">Microphone Source</h3>
            <p className="text-xs text-[#6B6B6B] dark:text-[#9E9E9E]">
              Select and test your input device for voice mode.
            </p>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={startMicTest}
            className="rounded-xl text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Mic className="w-3.5 h-3.5" />
            <span>{isTestingMic ? 'Stop Test' : 'Test Microphone'}</span>
          </Button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
          <div>
            <select
              value={selectedMicId}
              onChange={(e) => setSelectedMicId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#F7F6F3] dark:bg-[#252525] border border-[#E8E5E0] dark:border-[#333] text-xs text-[#1A1A1A] dark:text-[#E5E5E5] focus:outline-none"
            >
              <option value="default">Default System Microphone</option>
              {audioDevices.map((d, idx) => (
                <option key={d.deviceId || idx} value={d.deviceId}>
                  {d.label || `Microphone ${idx + 1}`}
                </option>
              ))}
            </select>
          </div>

          {/* Live Level Meter */}
          <div className="flex items-center gap-3">
            <span className="text-xs font-mono text-[#6B6B6B] dark:text-[#9E9E9E]">Level:</span>
            <div className="flex-1 h-3 bg-[#EFECE6] dark:bg-[#2A2A2A] rounded-full overflow-hidden p-0.5">
              <div
                className="h-full bg-gradient-to-r from-emerald-500 to-[#D97757] rounded-full transition-all duration-75"
                style={{ width: `${isTestingMic ? micLevel : 0}%` }}
              />
            </div>
            <span className="text-xs font-mono font-semibold w-8 text-right">
              {isTestingMic ? `${micLevel}%` : '0%'}
            </span>
          </div>
        </div>
      </Card>
    </div>
  );
}

