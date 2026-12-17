'use client';

import React, { useState } from 'react';
import { ChatAttachment } from '@/lib/ai/types';
import {
  Download,
  ExternalLink,
  Maximize2,
  Copy,
  Check,
  RefreshCw,
  AlertCircle,
  X,
  Image as ImageIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';

export type ImageGenerationStatus = 'generating' | 'uploading' | 'success' | 'error';

export interface ImageGenerationCardProps {
  status?: ImageGenerationStatus;
  prompt?: string;
  images?: ChatAttachment[];
  errorMessage?: string;
  onRetry?: () => void;
  className?: string;
}

export function ImageGenerationCard({
  status = 'generating',
  prompt,
  images = [],
  errorMessage,
  onRetry,
  className,
}: ImageGenerationCardProps) {
  const [selectedLightboxImage, setSelectedLightboxImage] = useState<ChatAttachment | null>(null);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [loadedImages, setLoadedImages] = useState<Record<string, boolean>>({});

  const handleCopy = (url: string, index: number) => {
    if (!url) return;
    navigator.clipboard.writeText(url);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  const handleDownload = async (url: string, filename = 'makkari-generated-image.png') => {
    if (!url) return;
    try {
      if (url.startsWith('data:')) {
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        return;
      }

      // Safe server-proxied download to completely bypass browser CORS restrictions on remote CDN URLs
      const downloadUrl = `/api/images/download?url=${encodeURIComponent(url)}&filename=${encodeURIComponent(filename)}`;
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch {
      window.open(url, '_blank');
    }
  };

  // 1. GENERATING / UPLOADING STATE — ChatGPT-style organic dot-grid card
  if (status === 'generating' || status === 'uploading') {
    // Generate an 11x11 grid of dots with radial distance calculation for smooth wave animation
    const gridSize = 11;
    const center = (gridSize - 1) / 2;

    return (
      <div
        className={cn(
          'w-full max-w-lg aspect-square sm:max-h-[460px] rounded-3xl bg-[#F4F2EE] dark:bg-[#1C1C1C] border border-[#E5E2DC] dark:border-[#2C2C2C] p-6 sm:p-8 flex flex-col justify-between select-none shadow-xs transition-all duration-300',
          className
        )}
      >
        {/* Header */}
        <div className="flex items-center justify-between">
          <span className="text-sm sm:text-base font-medium text-[#4A4A4A] dark:text-[#D1D1D1] tracking-tight">
            {status === 'uploading' ? 'Finishing image...' : 'Creating image'}
          </span>
          <span className="text-xs text-[#8E8E8E] dark:text-[#7A7A7A] animate-pulse">
            {status === 'uploading' ? 'Saving' : 'Rendering'}
          </span>
        </div>

        {/* Center Organic Animated Dot Grid */}
        <div className="flex-1 flex items-center justify-center my-4">
          <div
            className="grid gap-2.5 sm:gap-3"
            style={{
              gridTemplateColumns: `repeat(${gridSize}, minmax(0, 1fr))`,
            }}
          >
            {Array.from({ length: gridSize * gridSize }).map((_, i) => {
              const row = Math.floor(i / gridSize);
              const col = i % gridSize;
              const distFromCenter = Math.sqrt(
                Math.pow(row - center, 2) + Math.pow(col - center, 2)
              );

              // Circular mask to soften outer corners
              if (distFromCenter > center + 0.8) {
                return <div key={i} className="w-1 h-1 sm:w-1.5 sm:h-1.5 opacity-0" />;
              }

              const delay = (distFromCenter * 0.14).toFixed(2);

              return (
                <div
                  key={i}
                  className="w-1 h-1 sm:w-1.5 sm:h-1.5 rounded-full bg-[#8E8E8E] dark:bg-[#A3A3A3]"
                  style={{
                    animation: 'makkariDotPulse 2.2s cubic-bezier(0.4, 0, 0.6, 1) infinite',
                    animationDelay: `${delay}s`,
                  }}
                />
              );
            })}
          </div>
        </div>

        {/* Footer Prompt Preview */}
        {prompt ? (
          <div className="text-[11px] text-[#8E8E8E] dark:text-[#7A7A7A] truncate text-center max-w-sm mx-auto">
            {prompt}
          </div>
        ) : (
          <div className="h-4" />
        )}

        <style jsx>{`
          @keyframes makkariDotPulse {
            0%,
            100% {
              opacity: 0.15;
              transform: scale(0.85);
            }
            50% {
              opacity: 0.85;
              transform: scale(1.25);
            }
          }
        `}</style>
      </div>
    );
  }

  // 2. ERROR STATE
  if (status === 'error') {
    const isPuterAuthError =
      errorMessage?.toLowerCase().includes('puter') &&
      (errorMessage?.toLowerCase().includes('auth') || errorMessage?.toLowerCase().includes('sign'));

    const isPuterQuotaError =
      errorMessage?.toLowerCase().includes('puter') &&
      (errorMessage?.toLowerCase().includes('allowance') ||
        errorMessage?.toLowerCase().includes('usage limit') ||
        errorMessage?.toLowerCase().includes('exhausted'));

    const isCreditError =
      !isPuterQuotaError &&
      (errorMessage?.toLowerCase().includes('credit') ||
        errorMessage?.toLowerCase().includes('balance') ||
        errorMessage?.toLowerCase().includes('afford') ||
        errorMessage?.toLowerCase().includes('insufficient_credits'));

    const isRateLimitError =
      errorMessage?.toLowerCase().includes('quota') ||
      errorMessage?.toLowerCase().includes('rate limit') ||
      errorMessage?.toLowerCase().includes('rate_limited') ||
      errorMessage?.toLowerCase().includes('resource_exhausted') ||
      errorMessage?.toLowerCase().includes('gemini');

    return (
      <div
        className={cn(
          'w-full max-w-lg rounded-3xl bg-amber-500/10 border border-amber-500/25 dark:border-amber-500/30 p-6 flex flex-col space-y-3 text-xs text-amber-900 dark:text-amber-200 shadow-xs transition-all duration-300',
          className
        )}
      >
        <div className="flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <h4 className="font-semibold text-sm">Generation interrupted</h4>
            <p className="mt-1 text-xs font-medium opacity-95 leading-relaxed">
              {isPuterAuthError
                ? 'Connect Puter to continue.'
                : isPuterQuotaError
                  ? 'Puter usage limit reached.'
                  : isCreditError
                    ? 'OpenRouter credits are insufficient for this image generation.'
                    : isRateLimitError
                      ? 'Gemini API quota or rate limit has been reached.'
                      : errorMessage || "We couldn't create this image."}
            </p>
            <p className="mt-0.5 text-[11px] opacity-80 leading-relaxed">
              {isPuterAuthError
                ? 'Puter requires your Puter account to use its AI services.'
                : isPuterQuotaError
                  ? 'Your Puter account has used its available AI allowance. Check your Puter account to continue.'
                  : isCreditError
                    ? 'The OpenRouter account associated with the active API key has no available credits.'
                    : isRateLimitError
                      ? 'Your Gemini API key/project has temporarily reached its allowed image-generation quota.'
                      : 'Please check your provider configuration or switch to another model.'}
            </p>
          </div>
        </div>

        <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-amber-500/20 text-xs">
          <span className="text-[11px] text-amber-800 dark:text-amber-300">
            {isPuterAuthError
              ? 'Connect your Puter account or choose another model'
              : isPuterQuotaError
                ? 'Check Puter allowance or choose another model'
                : isCreditError
                  ? 'Add credits in OpenRouter or choose another model'
                  : isRateLimitError
                    ? 'Wait a moment to retry or choose another model'
                    : 'Switch model or try again'}
          </span>

          <div className="flex items-center gap-2">
            {isPuterAuthError && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    const { PuterAdapter } = await import('@/lib/ai/providers/puter');
                    const signedIn = await PuterAdapter.signIn();
                    if (signedIn && onRetry) onRetry();
                  } catch (e: any) {
                    console.warn('[PUTER_AUTH] Interactive sign-in notice:', e?.msg || e?.message || e);
                  }
                }}
                className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-medium text-xs transition-colors cursor-pointer shadow-xs"
              >
                <span>Connect Puter</span>
                <ExternalLink className="w-3 h-3" />
              </button>
            )}

            {isPuterQuotaError && (
              <a
                href="https://puter.com/app/settings"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-medium text-xs transition-colors cursor-pointer shadow-xs"
              >
                <span>Manage Puter account</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}

            {isCreditError && (
              <a
                href="https://openrouter.ai/settings/credits"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-medium text-xs transition-colors cursor-pointer shadow-xs"
              >
                <span>Manage OpenRouter credits</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}

            {onRetry && !isCreditError && !isPuterAuthError && !isPuterQuotaError && (
              <button
                type="button"
                onClick={onRetry}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-medium text-xs transition-colors cursor-pointer shadow-xs"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
            )}

            <a
              href="/models"
              className="flex items-center gap-1 px-3 py-1.5 rounded-xl border border-amber-600/40 hover:bg-amber-500/20 text-amber-900 dark:text-amber-200 font-medium text-xs transition-colors cursor-pointer"
            >
              <span>Switch model</span>
            </a>
          </div>
        </div>
      </div>
    );
  }

  // 3. SUCCESS STATE — Polished Image Card with Actions & Lightbox
  if (!images || images.length === 0) {
    return null;
  }

  return (
    <>
      <div className={cn('w-full max-w-xl space-y-3 my-3', className)}>
        {images.map((img, idx) => {
          if (!img.url) return null;

          const isLoaded = loadedImages[img.id || idx];

          return (
            <div
              key={img.id || idx}
              className="group/imgcard relative rounded-3xl overflow-hidden border border-[#E5E2DC] dark:border-[#2C2C2C] bg-[#F4F2EE] dark:bg-[#1C1C1C] shadow-xs transition-all duration-300"
            >
              {/* Image Container with smooth 0.98 -> 1 scale & opacity transition */}
              <div className="relative overflow-hidden bg-black/5 dark:bg-white/5 min-h-[260px] flex items-center justify-center">
                {!isLoaded && (
                  <div className="absolute inset-0 flex items-center justify-center text-xs text-[#8E8E8E] animate-pulse">
                    <ImageIcon className="w-6 h-6 mb-1 opacity-40" />
                  </div>
                )}

                <img
                  src={img.url}
                  alt={img.alt || prompt || 'Generated image'}
                  className={cn(
                    'w-full max-h-[560px] object-contain mx-auto cursor-pointer transition-all duration-500 ease-out',
                    isLoaded ? 'opacity-100 scale-100' : 'opacity-0 scale-[0.98]'
                  )}
                  loading="lazy"
                  onLoad={() => setLoadedImages((prev) => ({ ...prev, [img.id || idx]: true }))}
                  onClick={() => setSelectedLightboxImage(img)}
                />
              </div>

              {/* Action Toolbar */}
              <div className="p-3 px-4 flex items-center justify-between border-t border-[#E5E2DC] dark:border-[#2C2C2C] bg-white/70 dark:bg-[#1A1A1A]/70 backdrop-blur-md text-xs">
                <span className="text-[#6B6B6B] dark:text-[#9E9E9E] truncate font-medium max-w-[240px] sm:max-w-xs">
                  {img.alt || prompt || 'Generated Image'}
                </span>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setSelectedLightboxImage(img)}
                    className="p-1.5 rounded-lg text-[#6B6B6B] hover:text-[#1A1A1A] dark:hover:text-[#E5E5E5] hover:bg-[#EFECE6] dark:hover:bg-[#2A2A2A] transition-colors cursor-pointer"
                    title="Fullscreen Preview"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleCopy(img.url!, idx)}
                    className="p-1.5 rounded-lg text-[#6B6B6B] hover:text-[#1A1A1A] dark:hover:text-[#E5E5E5] hover:bg-[#EFECE6] dark:hover:bg-[#2A2A2A] transition-colors cursor-pointer"
                    title="Copy Image Link"
                  >
                    {copiedIndex === idx ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDownload(img.url!, img.name || 'makkari-generated-image.png')}
                    className="p-1.5 rounded-lg text-[#6B6B6B] hover:text-[#1A1A1A] dark:hover:text-[#E5E5E5] hover:bg-[#EFECE6] dark:hover:bg-[#2A2A2A] transition-colors cursor-pointer"
                    title="Download Image"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Lightbox / Fullscreen Modal */}
      {selectedLightboxImage && selectedLightboxImage.url && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 sm:p-8 animate-in fade-in duration-200"
          onClick={() => setSelectedLightboxImage(null)}
        >
          <div
            className="relative max-w-5xl max-h-[90vh] flex flex-col items-center justify-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="absolute top-3 right-3 z-10 flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  handleDownload(
                    selectedLightboxImage.url!,
                    selectedLightboxImage.name || 'makkari-image.png'
                  )
                }
                className="p-2 rounded-full bg-black/60 hover:bg-black/80 text-white transition-colors cursor-pointer shadow-md"
                title="Download"
              >
                <Download className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setSelectedLightboxImage(null)}
                className="p-2 rounded-full bg-black/60 hover:bg-black/80 text-white transition-colors cursor-pointer shadow-md"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <img
              src={selectedLightboxImage.url}
              alt={selectedLightboxImage.alt || 'Full preview'}
              className="max-h-[85vh] max-w-full rounded-2xl object-contain shadow-2xl"
            />
          </div>
        </div>
      )}
    </>
  );
}
