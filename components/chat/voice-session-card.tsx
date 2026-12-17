'use client';

import React, { useState } from 'react';
import { ThumbsUp, ThumbsDown, X, Mic } from 'lucide-react';
import { cn } from '@/lib/utils';

interface VoiceSessionCardProps {
  durationMs?: number;
  messageCount?: number;
  onDismiss?: () => void;
  className?: string;
}

export function VoiceSessionCard({
  durationMs = 0,
  messageCount,
  onDismiss,
  className,
}: VoiceSessionCardProps) {
  const [feedback, setFeedback] = useState<'up' | 'down' | null>(null);
  const [isDismissed, setIsDismissed] = useState(false);

  if (isDismissed) return null;

  // Format duration (e.g. "1m 49s" or "32s")
  const totalSeconds = Math.max(1, Math.round(durationMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const durationString = minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`;

  return (
    <div
      className={cn(
        'flex items-center justify-between gap-4 px-4 py-2.5 my-2 mx-auto max-w-sm rounded-2xl bg-[#F7F6F3] dark:bg-[#1C1C1C] border border-[#E8E5E0] dark:border-[#2E2E2E] text-xs text-[#1A1A1A] dark:text-[#E5E5E5] shadow-xs select-none transition-all',
        className
      )}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-6 h-6 rounded-lg bg-[#D97757]/10 flex items-center justify-center text-[#D97757] shrink-0">
          <Mic className="w-3.5 h-3.5" />
        </div>
        <div className="min-w-0">
          <div className="font-medium text-xs truncate">Voice chat ended</div>
          <div className="text-[10px] text-[#6B6B6B] dark:text-[#9E9E9E] font-mono">
            {durationString} {messageCount ? `• ${messageCount} turns` : ''}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0 text-[#6B6B6B] dark:text-[#9E9E9E]">
        <button
          type="button"
          onClick={() => setFeedback(feedback === 'up' ? null : 'up')}
          className={cn(
            'p-1.5 rounded-lg hover:bg-white dark:hover:bg-[#2A2A2A] hover:text-[#1A1A1A] dark:hover:text-white transition-colors cursor-pointer',
            feedback === 'up' && 'text-[#D97757] bg-white dark:bg-[#2A2A2A]'
          )}
          title="Good response"
        >
          <ThumbsUp className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setFeedback(feedback === 'down' ? null : 'down')}
          className={cn(
            'p-1.5 rounded-lg hover:bg-white dark:hover:bg-[#2A2A2A] hover:text-[#1A1A1A] dark:hover:text-white transition-colors cursor-pointer',
            feedback === 'down' && 'text-red-500 bg-white dark:bg-[#2A2A2A]'
          )}
          title="Bad response"
        >
          <ThumbsDown className="w-3.5 h-3.5" />
        </button>
        {onDismiss && (
          <button
            type="button"
            onClick={() => {
              setIsDismissed(true);
              onDismiss();
            }}
            className="p-1.5 rounded-lg hover:bg-white dark:hover:bg-[#2A2A2A] hover:text-[#1A1A1A] dark:hover:text-white transition-colors ml-1 cursor-pointer"
            title="Dismiss"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
