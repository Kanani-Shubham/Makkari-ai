'use client';

import React, { useState, useRef, useEffect } from 'react';
import {
  Plus,
  Paperclip,
  Camera,
  FolderPlus,
  Brain,
  Search,
  Sparkles,
  Mic,
  Globe,
  Check,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useModelStore } from '@/lib/store/use-model-store';

interface ComposerPlusMenuProps {
  onAttachFiles: () => void;
  onTakeScreenshot: () => void;
  onToggleDeepResearch?: () => void;
  isDeepResearchActive?: boolean;
  onToggleWebSearch?: () => void;
  isWebSearchActive?: boolean;
  onOpenVoiceMode?: () => void;
}

export function ComposerPlusMenu({
  onAttachFiles,
  onTakeScreenshot,
  onToggleDeepResearch,
  isDeepResearchActive = false,
  onToggleWebSearch,
  isWebSearchActive = false,
  onOpenVoiceMode,
}: ComposerPlusMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const { setSelectedProvider, setSelectedModel } = useModelStore();

  // Close when clicking outside or pressing Escape
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleSelectImageGen = () => {
    setSelectedProvider('puter');
    setSelectedModel('google/gemini-2.5-flash-image');
    setIsOpen(false);
  };

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-label="Open tools and actions menu"
        aria-expanded={isOpen}
        className={cn(
          'p-2 rounded-xl text-[#6B6B6B] dark:text-[#9E9E9E] hover:text-[#1A1A1A] dark:hover:text-[#E5E5E5] hover:bg-[#F7F6F3] dark:hover:bg-[#2A2A2A] transition-all cursor-pointer flex items-center justify-center',
          isOpen && 'bg-[#F7F6F3] dark:bg-[#2A2A2A] text-[#1A1A1A] dark:text-[#E5E5E5] rotate-45'
        )}
      >
        <Plus className="w-4 h-4 transition-transform duration-200" />
      </button>

      {/* Popover Menu */}
      {isOpen && (
        <div
          role="menu"
          className="absolute bottom-full left-0 mb-2 w-64 bg-white dark:bg-[#1E1E1E] border border-[#E8E5E0] dark:border-[#2E2E2E] rounded-2xl shadow-xl py-1.5 z-50 animate-in fade-in slide-in-from-bottom-2 duration-150 backdrop-blur-md"
        >
          {/* Group 1: Files & Media */}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onAttachFiles();
              setIsOpen(false);
            }}
            className="w-full flex items-center justify-between px-3 py-2 text-xs text-[#1A1A1A] dark:text-[#E5E5E5] hover:bg-[#F7F6F3] dark:hover:bg-[#282828] transition-colors text-left"
          >
            <div className="flex items-center gap-2.5">
              <Paperclip className="w-4 h-4 text-[#6B6B6B]" />
              <span>Add files or photos</span>
            </div>
            <span className="text-[10px] text-[#9E9E9E] font-mono">Ctrl+U</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onTakeScreenshot();
              setIsOpen(false);
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-[#1A1A1A] dark:text-[#E5E5E5] hover:bg-[#F7F6F3] dark:hover:bg-[#282828] transition-colors text-left"
          >
            <Camera className="w-4 h-4 text-[#6B6B6B]" />
            <span>Take a screenshot</span>
          </button>

          <div className="h-px bg-[#E8E5E0] dark:bg-[#2E2E2E] my-1" />

          {/* Group 2: Context & Intelligence */}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onToggleDeepResearch?.();
              setIsOpen(false);
            }}
            className={cn(
              'w-full flex items-center justify-between px-3 py-2 text-xs transition-colors text-left',
              isDeepResearchActive
                ? 'bg-[#D97757]/10 text-[#D97757]'
                : 'text-[#1A1A1A] dark:text-[#E5E5E5] hover:bg-[#F7F6F3] dark:hover:bg-[#282828]'
            )}
          >
            <div className="flex items-center gap-2.5">
              <Search className="w-4 h-4 text-[#D97757]" />
              <span className="font-medium">Deep Research</span>
            </div>
            {isDeepResearchActive && <Check className="w-3.5 h-3.5 text-[#D97757]" />}
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={handleSelectImageGen}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-[#1A1A1A] dark:text-[#E5E5E5] hover:bg-[#F7F6F3] dark:hover:bg-[#282828] transition-colors text-left"
          >
            <Sparkles className="w-4 h-4 text-[#6B6B6B]" />
            <span>Create Image (Puter)</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onOpenVoiceMode?.();
              setIsOpen(false);
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-[#1A1A1A] dark:text-[#E5E5E5] hover:bg-[#F7F6F3] dark:hover:bg-[#282828] transition-colors text-left"
          >
            <Mic className="w-4 h-4 text-[#6B6B6B]" />
            <span>Realtime Voice Mode</span>
          </button>

          <div className="h-px bg-[#E8E5E0] dark:bg-[#2E2E2E] my-1" />

          {/* Group 3: Web Search Toggle */}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onToggleWebSearch?.();
            }}
            className={cn(
              'w-full flex items-center justify-between px-3 py-2 text-xs transition-colors text-left',
              isWebSearchActive
                ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400'
                : 'text-[#1A1A1A] dark:text-[#E5E5E5] hover:bg-[#F7F6F3] dark:hover:bg-[#282828]'
            )}
          >
            <div className="flex items-center gap-2.5">
              <Globe className="w-4 h-4 text-[#6B6B6B]" />
              <span>Web Search</span>
            </div>
            {isWebSearchActive && <Check className="w-3.5 h-3.5 text-blue-500" />}
          </button>
        </div>
      )}
    </div>
  );
}
