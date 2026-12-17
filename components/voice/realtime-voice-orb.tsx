'use client';

import React, { useRef, useEffect } from 'react';
import { AuthoritativeVoiceState } from '@/lib/ai/voice/session-manager';

export interface RealtimeVoiceOrbProps {
  state: AuthoritativeVoiceState | 'IDLE' | 'LISTENING' | 'USER_SPEAKING' | 'GENERATING' | 'SPEAKING' | 'INTERRUPTED';
  inputLevel?: number; // 0.0 to 1.0 (microphone level)
  outputLevel?: number; // 0.0 to 1.0 (TTS assistant audio level)
  className?: string;
  size?: number; // optional fixed size, defaults to responsive
}

/**
 * RealtimeVoiceOrb
 * 
 * Preserves the beloved original Makkari liquid animation with:
 * - Makkari Terracotta (#D97757), Soft Peach (#FED7AA), Sky Cyan (#38BDF8), and Radiant Blue (#1D4ED8)
 * - 72-point fluid harmonic wave rings with sin/cos wave interference
 * - Multi-layer ambient glow aura
 * - Multi-stop core sphere gradient with fluid specular lighting
 * - Zero React re-render audio reactivity via requestAnimationFrame & mutable level refs
 */
export function RealtimeVoiceOrb({
  state,
  inputLevel = 0,
  outputLevel = 0,
  className,
  size,
}: RealtimeVoiceOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animRef = useRef<number | null>(null);
  const timeRef = useRef<number>(0);
  const currentEnergyRef = useRef<number>(0.15);

  // Store levels in refs to animate smoothly without tearing down effect
  const inputLevelRef = useRef<number>(inputLevel);
  inputLevelRef.current = inputLevel;

  const outputLevelRef = useRef<number>(outputLevel);
  outputLevelRef.current = outputLevel;

  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Support High-DPI screens (Retina, 4K)
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const baseDimension = size || 320;
    canvas.width = baseDimension * dpr;
    canvas.height = baseDimension * dpr;

    const render = () => {
      timeRef.current += 0.02;
      const t = timeRef.current;
      const currentState = stateRef.current;
      const currentInput = inputLevelRef.current;
      const currentOutput = outputLevelRef.current;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, baseDimension, baseDimension);

      const centerX = baseDimension / 2;
      const centerY = baseDimension / 2;

      // 1. Target Energy mapping based on authoritative voice state
      let targetEnergy = 0.15;
      if (currentState === 'CONNECTING' || currentState === 'RECONNECTING') {
        targetEnergy = 0.22 + Math.sin(t * 3.0) * 0.08;
      } else if (currentState === 'LISTENING') {
        targetEnergy = 0.16 + Math.sin(t * 1.6) * 0.05; // Gentle breathing pulse
      } else if (currentState === 'USER_SPEAKING') {
        // High reactivity to microphone audio input
        targetEnergy = 0.32 + Math.min(1.0, currentInput * 1.5) * 0.68;
      } else if (currentState === 'THINKING' || (currentState as string) === 'GENERATING') {
        // Smooth flowing harmonic intelligence
        targetEnergy = 0.36 + Math.sin(t * 3.2) * 0.14;
      } else if (currentState === 'AI_SPEAKING' || (currentState as string) === 'SPEAKING') {
        // Responsive cadence to assistant TTS audio output
        const outputBoost = Math.min(1.0, currentOutput * 1.4);
        targetEnergy = 0.42 + outputBoost * 0.5 + Math.sin(t * 4.2) * 0.12;
      } else if (currentState === 'MUTED') {
        targetEnergy = 0.09; // Calm, minimal energy
      } else if (currentState === 'INTERRUPTED') {
        targetEnergy = 0.08;
      } else if (currentState === 'ERROR') {
        targetEnergy = 0.18 + Math.sin(t * 2.0) * 0.06;
      } else {
        // IDLE / CLOSED
        targetEnergy = 0.12;
      }

      currentEnergyRef.current += (targetEnergy - currentEnergyRef.current) * 0.14;
      const energy = currentEnergyRef.current;

      const baseRadius = (baseDimension / 2.7) * (0.95 + energy * 0.35);

      // 2. Ambient Glow Aura
      const aura = ctx.createRadialGradient(
        centerX,
        centerY,
        baseRadius * 0.15,
        centerX,
        centerY,
        baseRadius * 1.75
      );

      const isSpeakingState =
        currentState === 'AI_SPEAKING' ||
        (currentState as string) === 'SPEAKING' ||
        currentState === 'THINKING' ||
        (currentState as string) === 'GENERATING';

      if (isSpeakingState) {
        aura.addColorStop(0, 'rgba(217, 119, 87, 0.40)'); // Makkari Terracotta Warmth
        aura.addColorStop(0.45, 'rgba(254, 215, 170, 0.25)'); // Peach
        aura.addColorStop(0.75, 'rgba(56, 189, 248, 0.12)'); // Sky
        aura.addColorStop(1, 'rgba(11, 15, 23, 0)');
      } else if (currentState === 'MUTED') {
        aura.addColorStop(0, 'rgba(148, 163, 184, 0.25)'); // Muted Slate
        aura.addColorStop(0.6, 'rgba(100, 116, 139, 0.10)');
        aura.addColorStop(1, 'rgba(11, 15, 23, 0)');
      } else if (currentState === 'ERROR') {
        aura.addColorStop(0, 'rgba(239, 68, 68, 0.35)'); // Error Red
        aura.addColorStop(0.6, 'rgba(220, 38, 38, 0.15)');
        aura.addColorStop(1, 'rgba(11, 15, 23, 0)');
      } else {
        aura.addColorStop(0, 'rgba(56, 189, 248, 0.35)'); // Radiant Cyan
        aura.addColorStop(0.55, 'rgba(37, 99, 235, 0.18)'); // Blue
        aura.addColorStop(1, 'rgba(11, 15, 23, 0)');
      }

      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(centerX, centerY, baseRadius * 1.75, 0, Math.PI * 2);
      ctx.fill();

      // 3. Fluid Wave Rings (Original Makkari 72 harmonic points)
      const numPoints = 72;
      const scaleFactor = Math.max(0.2, baseDimension / 320);
      ctx.save();
      ctx.beginPath();

      for (let i = 0; i <= numPoints; i++) {
        const angle = (i / numPoints) * Math.PI * 2;
        const wave1 = Math.sin(angle * 3 + t * 2.2) * (14 * energy * scaleFactor);
        const wave2 = Math.cos(angle * 5 - t * 1.6) * (9 * energy * scaleFactor);
        const wave3 = Math.sin(angle * 2 + t * 3.4) * (5 * energy * scaleFactor);
        const r = baseRadius + wave1 + wave2 + wave3;

        const x = centerX + Math.cos(angle) * r;
        const y = centerY + Math.sin(angle) * r;

        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();

      // 4. Multi-stop Core Sphere Gradient with Moving Light Focus
      const coreLightOffsetX = baseRadius * 0.28 * Math.cos(t * 0.7);
      const coreLightOffsetY = baseRadius * 0.28 * Math.sin(t * 0.7);

      const coreGradient = ctx.createRadialGradient(
        centerX - coreLightOffsetX,
        centerY - coreLightOffsetY,
        baseRadius * 0.08,
        centerX,
        centerY,
        baseRadius
      );

      if (currentState === 'AI_SPEAKING' || (currentState as string) === 'SPEAKING') {
        coreGradient.addColorStop(0, '#FFFFFF');
        coreGradient.addColorStop(0.18, '#FED7AA'); // Soft Peach
        coreGradient.addColorStop(0.58, '#D97757'); // Makkari Terracotta
        coreGradient.addColorStop(1, '#9A3412');
      } else if (currentState === 'THINKING' || (currentState as string) === 'GENERATING') {
        coreGradient.addColorStop(0, '#FFFFFF');
        coreGradient.addColorStop(0.25, '#BAE6FD');
        coreGradient.addColorStop(0.65, '#38BDF8');
        coreGradient.addColorStop(1, '#2563EB');
      } else if (currentState === 'MUTED') {
        coreGradient.addColorStop(0, '#FFFFFF');
        coreGradient.addColorStop(0.3, '#E2E8F0');
        coreGradient.addColorStop(0.7, '#94A3B8');
        coreGradient.addColorStop(1, '#475569');
      } else if (currentState === 'ERROR') {
        coreGradient.addColorStop(0, '#FFFFFF');
        coreGradient.addColorStop(0.3, '#FECACA');
        coreGradient.addColorStop(0.7, '#EF4444');
        coreGradient.addColorStop(1, '#B91C1C');
      } else {
        // LISTENING / USER_SPEAKING / CONNECTING
        coreGradient.addColorStop(0, '#FFFFFF');
        coreGradient.addColorStop(0.28, '#E0F2FE');
        coreGradient.addColorStop(0.68, '#38BDF8');
        coreGradient.addColorStop(1, '#1D4ED8');
      }

      ctx.fillStyle = coreGradient;
      ctx.shadowColor =
        currentState === 'AI_SPEAKING' || (currentState as string) === 'SPEAKING'
          ? 'rgba(217, 119, 87, 0.55)'
          : currentState === 'MUTED'
          ? 'rgba(148, 163, 184, 0.35)'
          : 'rgba(56, 189, 248, 0.55)';
      ctx.shadowBlur = Math.round(24 * scaleFactor);
      ctx.fill();
      ctx.restore();

      ctx.restore(); // restore dpr transform

      animRef.current = requestAnimationFrame(render);
    };

    render();

    return () => {
      if (animRef.current) {
        cancelAnimationFrame(animRef.current);
        animRef.current = null;
      }
    };
  }, [size]); // Note: state and levels are read via refs inside the rAF loop for max 60fps smoothness

  return (
    <div
      className={`relative flex items-center justify-center transition-transform duration-300 ease-out ${
        className || ''
      }`}
    >
      <canvas
        ref={canvasRef}
        style={{
          width: size ? `${size}px` : undefined,
          height: size ? `${size}px` : undefined,
        }}
        className={
          size
            ? 'pointer-events-none drop-shadow-2xl'
            : 'w-[clamp(140px,42vw,220px)] h-[clamp(140px,42vw,220px)] sm:w-[clamp(160px,20vw,300px)] sm:h-[clamp(160px,20vw,300px)] pointer-events-none drop-shadow-2xl'
        }
      />
    </div>
  );
}
