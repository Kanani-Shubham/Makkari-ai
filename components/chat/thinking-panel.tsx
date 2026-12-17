'use client';

import React, { useState, useEffect } from 'react';
import { Sparkles, ChevronDown, ChevronUp, Check, Wrench, Loader2, AlertCircle, Layers, Brain } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useSettingsStore } from '@/lib/store/use-settings-store';

export type ThinkingState = 'idle' | 'thinking' | 'streaming' | 'complete' | 'error';

export interface ThinkingEventItem {
  type: 'status' | 'tool' | 'skill' | 'mcp' | 'artifact';
  text: string;
  name?: string;
  status?: 'started' | 'completed' | 'failed';
  timestamp?: number;
}

interface ThinkingPanelProps {
  summary?: string;
  durationMs?: number;
  provider?: string;
  isStreaming?: boolean;
  hasContent?: boolean;
  hasArtifact?: boolean;
  hasToolCall?: boolean;
  error?: boolean;
  cancelled?: boolean;
  events?: ThinkingEventItem[];
  safeToDisplay?: boolean;
  status?: 'none' | 'thinking' | 'completed' | 'unavailable';
  isReasoningModel?: boolean;
  isSimple?: boolean;
}

export function ThinkingPanel({
  summary,
  durationMs,
  provider,
  isStreaming = false,
  hasContent = false,
  hasArtifact = false,
  hasToolCall = false,
  error = false,
  cancelled = false,
  events = [],
  safeToDisplay = true,
  status,
  isReasoningModel = false,
  isSimple = false,
}: ThinkingPanelProps) {
  const reasoningDisplay = useSettingsStore((s) => s.reasoningDisplay);

  // If user disabled reasoning display, hide the panel completely
  if (reasoningDisplay === 'never') {
    return null;
  }

  // Panel remains OPEN during thinking, tool calls, MCP calls, and artifact creation;
  // It collapses automatically on the first meaningful TEXT_DELTA (hasContent).
  const isThinkingOrExecuting = isStreaming && !hasContent;
  const hasStartedTextOutput = isStreaming && hasContent;

  const [isOpen, setIsOpen] = useState(isThinkingOrExecuting);

  useEffect(() => {
    if (isThinkingOrExecuting) {
      setIsOpen(true);
    } else if (hasStartedTextOutput) {
      setIsOpen(false);
    }
  }, [isThinkingOrExecuting, hasStartedTextOutput]);

  const durationSec = durationMs ? Math.max(1, Math.round(durationMs / 1000)) : null;

  // Sanitize summary to ensure no raw markup, XML tags, or internal leakage
  const sanitizeSummary = (text: string): string => {
    return text
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .replace(/<thought>[\s\S]*?<\/thought>/gi, '')
      .replace(/<reasoning>[\s\S]*?<\/reasoning>/gi, '')
      .replace(/<dots_function_call>[\s\S]*?<\/dots_function_call>/gi, '')
      .replace(/<function_call>[\s\S]*?<\/function_call>/gi, '')
      .replace(/<tool_call>[\s\S]*?<\/tool_call>/gi, '')
      .replace(/<invoke[\s\S]*?<\/invoke>/gi, '')
      .trim();
  };

  const cleanSummary = summary && safeToDisplay ? sanitizeSummary(summary) : '';
  const renderedEvents = events.filter((e) => e && e.text && e.text.trim().length > 0);
  const hasExpandableContent = Boolean(cleanSummary || renderedEvents.length > 0);

  // For simple queries in 'auto' mode without tools or summary, suppress the panel
  if (reasoningDisplay === 'auto' && isSimple && !hasToolCall && !cleanSummary && !isStreaming) {
    return null;
  }

  // Dynamic header label matching Claude/GPT UX
  let headerLabel = 'Thinking...';
  if (cancelled) {
    headerLabel = 'Generation stopped';
  } else if (error) {
    headerLabel = 'Generation interrupted';
  } else if (isThinkingOrExecuting) {
    headerLabel = hasToolCall ? 'Executing tools...' : 'Thinking...';
  } else if (durationSec) {
    // If reasoning occurred or explicit summary exists, say "Thought for Xs"
    const wasReasoning = Boolean(cleanSummary || isReasoningModel || (durationMs && durationMs > 1000 && !hasToolCall));
    headerLabel = wasReasoning ? `Thought for ${durationSec}s` : `Analyzed in ${durationSec}s`;
  } else {
    headerLabel = cleanSummary ? 'Thought complete' : 'Analysis complete';
  }

  return (
    <div className="my-2.5 rounded-2xl border border-[#E8E5E0] dark:border-[#2A2A2A] bg-[#FAF9F6] dark:bg-[#1A1A1A] overflow-hidden text-xs transition-all duration-200 shadow-2xs">
      {/* Header Bar */}
      <button
        type="button"
        disabled={!hasExpandableContent && !isThinkingOrExecuting}
        onClick={() => hasExpandableContent && setIsOpen(!isOpen)}
        className={cn(
          'w-full px-3.5 py-2 flex items-center justify-between text-left transition-colors select-none',
          hasExpandableContent ? 'hover:bg-[#F4F1EA] dark:hover:bg-[#222222] cursor-pointer' : 'cursor-default'
        )}
      >
        <div className="flex items-center gap-2 min-w-0">
          {error ? (
            <AlertCircle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          ) : isThinkingOrExecuting ? (
            <Sparkles className="w-3.5 h-3.5 text-[#D97757] animate-pulse shrink-0" />
          ) : (
            <Sparkles className="w-3.5 h-3.5 text-[#D97757] shrink-0" />
          )}

          <span
            className={cn(
              'font-medium truncate',
              isThinkingOrExecuting
                ? 'text-[#1A1A1A] dark:text-[#E5E5E5]'
                : 'text-[#6B6B6B] dark:text-[#9E9E9E]'
            )}
          >
            {headerLabel}
          </span>

          {isThinkingOrExecuting && (
            <Loader2 className="w-3 h-3 text-[#D97757] animate-spin shrink-0 ml-0.5" />
          )}
        </div>

        {hasExpandableContent && (
          <div className="flex items-center gap-1.5 shrink-0 text-[#9E9E9E]">
            {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </div>
        )}
      </button>

      {/* Expanded Safe Reasoning Summary & Tool Activity Body */}
      {isOpen && hasExpandableContent && (
        <div className="px-4 py-3 border-t border-[#E8E5E0] dark:border-[#2A2A2A] bg-white dark:bg-[#161616] space-y-3 text-[#4A4A4A] dark:text-[#B0B0B0] font-sans leading-relaxed animate-in fade-in duration-150">
          {/* 1. Safe Reasoning Summary (No Private Chain-of-Thought) */}
          {cleanSummary && (
            <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-[#FAF9F6] dark:bg-[#1F1F1F] border border-[#E8E5E0] dark:border-[#2A2A2A] text-xs text-[#555] dark:text-[#CCCCCC]">
              <Brain className="w-4 h-4 text-[#D97757] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <span className="font-medium text-[#1A1A1A] dark:text-[#E5E5E5] block text-[11px] uppercase tracking-wider">
                  Reasoning Summary
                </span>
                <p className="italic text-[#4A4A4A] dark:text-[#B5B5B5] leading-normal">
                  {cleanSummary}
                </p>
              </div>
            </div>
          )}

          {/* 2. Structured Tool Activity Steps */}
          {renderedEvents.length > 0 && (
            <div className="space-y-2 pt-1">
              {renderedEvents.map((evt, idx) => (
                <div key={idx} className="flex items-start gap-2 text-xs min-w-0">
                  {evt.status === 'failed' ? (
                    <AlertCircle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                  ) : evt.type === 'artifact' ? (
                    <Layers className="w-3.5 h-3.5 text-[#D97757] shrink-0 mt-0.5" />
                  ) : evt.status === 'completed' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                  ) : evt.type === 'tool' || evt.type === 'mcp' ? (
                    isThinkingOrExecuting && idx === renderedEvents.length - 1 ? (
                      <Loader2 className="w-3.5 h-3.5 text-blue-500 animate-spin shrink-0 mt-0.5" />
                    ) : (
                      <Wrench className="w-3.5 h-3.5 text-blue-500 shrink-0 mt-0.5" />
                    )
                  ) : isThinkingOrExecuting && idx === renderedEvents.length - 1 ? (
                    <Loader2 className="w-3.5 h-3.5 text-[#D97757] animate-spin shrink-0 mt-0.5" />
                  ) : (
                    <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                  )}
                  <span
                    className={cn(
                      'break-words min-w-0 flex-1 leading-relaxed',
                      isThinkingOrExecuting && idx === renderedEvents.length - 1
                        ? 'text-[#1A1A1A] dark:text-[#E5E5E5] font-medium'
                        : 'text-[#4A4A4A] dark:text-[#B0B0B0]'
                    )}
                  >
                    {evt.text}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* 3. Empty active thinking state fallback */}
          {!cleanSummary && renderedEvents.length === 0 && isThinkingOrExecuting && (
            <div className="flex items-center gap-2 text-xs text-[#6B6B6B] dark:text-[#9E9E9E]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#D97757] animate-pulse shrink-0" />
              <span>Thinking...</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
