import React from 'react';
import { Sparkles } from 'lucide-react';

interface ReasoningAccordionProps {
  summary?: string;
  durationMs?: number;
  isStreaming?: boolean;
  provider?: string;
}

export function ReasoningAccordion({
  summary,
  durationMs,
  isStreaming = false,
  provider,
}: ReasoningAccordionProps) {
  // If no reasoning text exists and not actively streaming reasoning, render nothing
  if (!summary && !isStreaming) {
    return null;
  }

  // Compute duration label
  const durationLabel = durationMs
    ? durationMs >= 1000
      ? `Thought for ${Math.round(durationMs / 1000)}s`
      : `Thought for ${durationMs}s`
    : 'Reasoning';

  return (
    <div className="my-2 select-text">
      <div className="rounded-xl border border-[#E8E5E0] dark:border-[#2E2E2E] bg-[#F7F6F3]/70 dark:bg-[#1A1A1A]/70 overflow-hidden transition-all">
        {/* Accordion Header */}
        <div className="w-full flex items-center justify-between px-3 py-2 text-xs text-[#6B6B6B] dark:text-[#9E9E9E] transition-colors select-none">
          <div className="flex items-center gap-2">
            {isStreaming ? (
              <>
                <Sparkles className="w-3.5 h-3.5 text-[#D97757] animate-pulse" />
                <span className="font-medium text-[#D97757]">Thinking...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5 text-[#6B6B6B] dark:text-[#9E9E9E]" />
                <span className="font-medium">{durationLabel}</span>
              </>
            )}
            {provider && (
              <span className="text-[10px] text-[#9E9E9E] dark:text-[#6B6B6B] uppercase font-mono">
                • {provider}
              </span>
            )}
          </div>

          {/* Metadata pill indicator */}
        </div>
      </div>
    </div>
  );
}
