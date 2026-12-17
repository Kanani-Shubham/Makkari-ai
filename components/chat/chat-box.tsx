'use client';

import React, { useState, useRef, useEffect } from 'react';
import {
  ArrowUp,
  Mic,
  MicOff,
  Square,
  X,
  FileText,
  Image as ImageIcon,
  AlertCircle,
  Sparkles,
  Check,
  Loader2,
  Upload,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useChatStore } from '@/lib/store/use-chat-store';
import { useModelStore } from '@/lib/store/use-model-store';
import { ComposerModelPicker } from './composer-model-picker';
import { ComposerPlusMenu } from './composer-plus-menu';
import { useVoiceSessionStore } from '@/lib/store/use-voice-session-store';
import { RealtimeVoiceOrb } from '@/components/voice/realtime-voice-orb';
import { PromptEnhancer, EnhancedPromptResult } from '@/lib/ai/enhancer/prompt-enhancer';
import { ChatAttachment } from '@/lib/ai/types';
import { formatFileSize, detectFileInfo } from '@/lib/files/file-type';
import { processUploadedFile } from '@/lib/files/file-router';
import { uploadAttachmentsToServer } from '@/lib/files/attachment-upload-client';
import { AttachmentCard } from './attachment-card';
import { FileViewerModal } from './file-viewer-modal';
import { useFileViewerStore } from '@/lib/store/use-file-viewer-store';
import { cn } from '@/lib/utils';

export const MAX_FILES_PER_MESSAGE = 20;

interface ChatBoxProps {
  onSendMessage: (message: string, attachments?: ChatAttachment[], metadata?: Record<string, any>) => void;
  isStreaming?: boolean;
  onStopStreaming?: () => void;
  placeholder?: string;
  initialValue?: string;
  chatId?: string;
  messagesHistory?: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>;
}

export function ChatBox({
  onSendMessage,
  isStreaming = false,
  onStopStreaming,
  placeholder = 'Write a message to Makkari...',
  initialValue = '',
  chatId,
  messagesHistory,
}: ChatBoxProps) {
  const router = useRouter();
  const { createNewChat } = useChatStore();
  const { selectedProvider, selectedModel } = useModelStore();

  const {
    isOpen: isVoiceOpen,
    state: voiceState,
    inputLevel,
    outputLevel,
    isMuted: isVoiceMuted,
    errorMessage: voiceErrorMessage,
    liveTranscript,
    openVoice,
    closeVoice,
    toggleMute,
    interrupt,
  } = useVoiceSessionStore();

  const getVoiceStatusLabel = () => {
    if (voiceErrorMessage) return voiceErrorMessage;
    if (isVoiceMuted) return 'Microphone muted';
    switch (voiceState) {
      case 'CONNECTING':
      case 'RECONNECTING':
        return 'Connecting...';
      case 'LISTENING':
        return 'Listening to you...';
      case 'USER_SPEAKING':
        return 'Listening to you...';
      case 'THINKING':
        return 'Thinking...';
      case 'AI_SPEAKING':
        return 'Speaking...';
      case 'INTERRUPTED':
        return 'Interrupted';
      default:
        return 'Listening to you...';
    }
  };

  const handleStartVoice = async () => {
    let targetId = chatId;
    if (!targetId) {
      const { createNewChatOptimistic } = useChatStore.getState();
      targetId = createNewChatOptimistic(selectedProvider, selectedModel);
      router.push(`/chat/${targetId}`);
    }
    openVoice(targetId, messagesHistory);
  };

  const [input, setInput] = useState(initialValue);
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [previewAttachment, setPreviewAttachment] = useState<ChatAttachment | null>(null);
  // Feature Toggles & Enhancer Modal
  const [enhancerResult, setEnhancerResult] = useState<EnhancedPromptResult | null>(null);
  const [isEnhancerModalOpen, setIsEnhancerModalOpen] = useState(false);
  const [isDeepResearchActive, setIsDeepResearchActive] = useState(false);
  const [isWebSearchActive, setIsWebSearchActive] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isSubmittingRef = useRef(false);
  const activeUploadPromiseRef = useRef<Promise<ChatAttachment[]> | null>(null);

  // Auto resize textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 220)}px`;
    }
  }, [input]);

  const handleFileUpload = async (files: FileList | File[]) => {
    const fileList = Array.from(files);
    if (fileList.length === 0) return;

    if (attachments.length + fileList.length > MAX_FILES_PER_MESSAGE) {
      setUploadError(`Maximum ${MAX_FILES_PER_MESSAGE} files per message allowed.`);
      return;
    }

    setIsUploading(true);
    setUploadError(null);

    try {
      if (!chatId) {
        // When on Home page (new chat not yet created), process file locally for instant feedback
        // and retain rawFile instance so handleStartChat can persist it upon submission.
        const newAtts: ChatAttachment[] = await Promise.all(
          fileList.map(async (file) => {
            const info = detectFileInfo(file.name, file.type);
            const objectUrl = URL.createObjectURL(file);
            let textContent: string | undefined = undefined;
            let arrayBuffer: ArrayBuffer | undefined = undefined;

            if (
              info.isCode ||
              info.mimeType.startsWith('text/') ||
              file.name.endsWith('.csv') ||
              file.name.endsWith('.json') ||
              file.name.endsWith('.md')
            ) {
              try {
                textContent = await file.text();
              } catch {
                // Ignore text read error
              }
            } else if (
              file.name.endsWith('.xlsx') ||
              file.name.endsWith('.xls') ||
              file.name.endsWith('.pdf') ||
              info.mimeType === 'application/pdf'
            ) {
              try {
                arrayBuffer = await file.arrayBuffer();
              } catch {
                // Ignore array buffer read error
              }
            }

            let intel = undefined;
            try {
              intel = await processUploadedFile({
                id: `temp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                name: file.name,
                mimeType: info.mimeType,
                size: file.size,
                content: textContent,
                buffer: arrayBuffer,
              });
            } catch (err) {
              console.warn('[CLIENT_FILE_PROCESS]', err);
            }

            const isPdf = info.mimeType === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
            const kind = isPdf
              ? 'file'
              : intel?.category === 'csv' ||
                intel?.category === 'xlsx' ||
                file.name.endsWith('.csv') ||
                file.name.endsWith('.xlsx')
              ? 'spreadsheet'
              : info.isImage
              ? 'image'
              : info.isCode
              ? 'code'
              : 'file';

            return {
              id: intel?.id || `temp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              name: file.name,
              mimeType: info.mimeType,
              size: file.size,
              url: objectUrl,
              storagePath: `temp/${file.name}`,
              kind,
              status: 'ready' as const,
              content: textContent,
              intelligence: intel,
              rawFile: file,
              processing: {
                status: 'ready' as const,
                extracted: Boolean(textContent || intel),
                summary: intel?.summary,
              },
            } as ChatAttachment;
          })
        );
        setAttachments((prev) => [...prev, ...newAtts]);
        return;
      }

      // Existing chat: Show uploading placeholders immediately
      const placeholderIds: string[] = [];
      const placeholders: ChatAttachment[] = fileList.map((file, idx) => {
        const tempId = `uploading-${Date.now()}-${idx}`;
        placeholderIds.push(tempId);
        const info = detectFileInfo(file.name, file.type);
        const isPdf = info.mimeType === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
        const kind = isPdf
          ? 'file'
          : file.name.endsWith('.csv') || file.name.endsWith('.xlsx')
          ? 'spreadsheet'
          : info.isImage
          ? 'image'
          : info.isCode
          ? 'code'
          : 'file';

        return {
          id: tempId,
          name: file.name,
          mimeType: info.mimeType,
          size: file.size,
          storagePath: '',
          kind,
          status: 'uploading' as const,
          processing: {
            status: 'processing' as const,
            extracted: false,
          },
          rawFile: file,
        };
      });

      setAttachments((prev) => [...prev, ...placeholders]);

      const uploadPromise = uploadAttachmentsToServer({
        files: fileList,
        chatId,
      });
      activeUploadPromiseRef.current = uploadPromise;

      const uploaded = await uploadPromise;

      // Swap placeholder with ready attachments
      setAttachments((prev) => {
        const withoutPlaceholders = prev.filter((a) => !placeholderIds.includes(a.id));
        return [...withoutPlaceholders, ...uploaded];
      });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed');
      // Remove failed uploading placeholders
      setAttachments((prev) => prev.filter((a) => !a.id.startsWith('uploading-')));
    } finally {
      setIsUploading(false);
      activeUploadPromiseRef.current = null;
    }
  };

  const handleTakeScreenshot = async () => {
    try {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) {
        setUploadError('Screen capture is not supported in this browser.');
        return;
      }

      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { displaySurface: 'monitor' } as any,
      });

      const track = stream.getVideoTracks()[0];
      const imageCapture = (window as any).ImageCapture ? new (window as any).ImageCapture(track) : null;

      let blob: Blob;
      if (imageCapture) {
        const bitmap = await imageCapture.grabFrame();
        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(bitmap, 0, 0);
        blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b || new Blob()), 'image/png'));
      } else {
        const video = document.createElement('video');
        video.srcObject = stream;
        await video.play();
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(video, 0, 0);
        blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b || new Blob()), 'image/png'));
      }

      track.stop();

      const file = new File([blob], `screenshot-${Date.now()}.png`, { type: 'image/png' });
      await handleFileUpload([file]);
    } catch (err: any) {
      if (err.name !== 'NotAllowedError') {
        setUploadError('Screenshot capture failed.');
      }
    }
  };

  const handleEnhanceClick = () => {
    const trimmed = input.trim();
    if (!trimmed) {
      setUploadError('Type a prompt in the box first to enhance it.');
      setTimeout(() => setUploadError(null), 2500);
      return;
    }

    const res = PromptEnhancer.enhance(trimmed);
    setEnhancerResult(res);
    setIsEnhancerModalOpen(true);
  };

  const handleApplyEnhancedPrompt = () => {
    if (enhancerResult) {
      setInput(enhancerResult.enhancedPrompt);
    }
    setIsEnhancerModalOpen(false);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (e.clipboardData.files && e.clipboardData.files.length > 0) {
      e.preventDefault();
      handleFileUpload(e.clipboardData.files);
      return;
    }

    const text = e.clipboardData.getData('text');
    if (text && (text.length > 8000 || text.split('\n').length > 100)) {
      e.preventDefault();
      const pastedAtt: ChatAttachment = {
        id: `pasted-${Date.now()}`,
        name: 'Pasted content',
        mimeType: 'text/plain',
        size: text.length,
        storagePath: `temp/pasted_${Date.now()}.txt`,
        kind: 'file',
        status: 'ready',
        content: text,
        processing: {
          status: 'ready',
          extracted: true,
        },
      };

      if (attachments.length < MAX_FILES_PER_MESSAGE) {
        setAttachments((prev) => [...prev, pastedAtt]);
      } else {
        setUploadError(`Maximum ${MAX_FILES_PER_MESSAGE} files per message reached.`);
      }
    }
  };

  const handleRemoveAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== id));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Guard against IME composition events
    if ((e.nativeEvent as any).isComposing) return;

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleSubmit = async () => {
    if (isStreaming) {
      onStopStreaming?.();
      return;
    }

    if (isSubmittingRef.current) return;

    // 1. If an upload is actively in progress, await its completion
    if (isUploading && activeUploadPromiseRef.current) {
      try {
        await activeUploadPromiseRef.current;
      } catch (err: any) {
        setUploadError(err.message || 'File upload failed. Please try again.');
        return;
      }
    }

    // 2. Ensure all attachments are strictly ready before submitting
    if (attachments.some((a) => a.status === 'uploading' || a.processing?.status === 'processing')) {
      setUploadError('Please wait for file upload & analysis to complete.');
      return;
    }

    const trimmed = input.trim();
    if (!trimmed && attachments.length === 0) return;

    isSubmittingRef.current = true;

    try {
      const metadata: Record<string, any> = {
        isWebSearchActive,
        isDeepResearchActive,
      };

      onSendMessage(trimmed, attachments.length > 0 ? attachments : undefined, metadata);
      setInput('');
      setAttachments([]);
      setUploadError(null);
    } finally {
      setTimeout(() => {
        isSubmittingRef.current = false;
      }, 300);
    }
  };

  return (
    <>
      <div className="w-full flex flex-col items-center">
        {/* Small Animated Voice Orb (renders directly ABOVE composer when voice is active) */}
        {isVoiceOpen && (
          <div
            role="region"
            aria-label="Active voice session"
            className="flex flex-col items-center justify-center mb-3 animate-in fade-in slide-in-from-bottom-2 duration-200 select-none"
          >
            <div
              onClick={() => {
                if (voiceState === 'AI_SPEAKING') {
                  interrupt();
                }
              }}
              className={cn(
                'relative flex items-center justify-center transition-transform hover:scale-105 active:scale-95',
                voiceState === 'AI_SPEAKING' && 'cursor-pointer'
              )}
              title={voiceState === 'AI_SPEAKING' ? 'Tap orb to interrupt speech' : undefined}
            >
              <RealtimeVoiceOrb
                state={voiceState}
                inputLevel={inputLevel}
                outputLevel={outputLevel}
                size={76}
                className="w-[64px] h-[64px] sm:w-[76px] sm:h-[76px] drop-shadow-md"
              />
            </div>
            {liveTranscript ? (
              <div className="mt-2 max-w-lg text-center px-4 py-1.5 rounded-full bg-white/80 dark:bg-[#1E1E1E]/80 border border-[#E8E5E0] dark:border-[#2E2E2E] shadow-xs backdrop-blur-md animate-in fade-in zoom-in-95 duration-100">
                <span className="text-[#D97757] font-semibold text-xs sm:text-sm mr-1.5">You:</span>
                <span className="text-xs sm:text-sm text-[#1A1A1A] dark:text-[#F0ECE1] font-medium tracking-tight">
                  &ldquo;{liveTranscript}&rdquo;
                </span>
              </div>
            ) : (
              <p className="mt-1 text-xs text-[#6B6B6B] dark:text-[#9E9E9E] font-medium tracking-tight">
                {getVoiceStatusLabel()}
              </p>
            )}
          </div>
        )}

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            if (e.dataTransfer.files) {
              handleFileUpload(e.dataTransfer.files);
            }
          }}
          className={cn(
            'relative bg-white dark:bg-[#1E1E1E] rounded-3xl border border-[#E8E5E0] dark:border-[#2E2E2E] shadow-lg transition-all p-2.5 sm:p-3 w-full box-border',
            isDragging && 'border-[#D97757] ring-2 ring-[#D97757]/20 bg-[#D97757]/5'
          )}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            onChange={(e) => {
              if (e.target.files) handleFileUpload(e.target.files);
            }}
            className="hidden"
          />

          {/* Drag & Drop Visual Drop Zone Overlay */}
          {isDragging && (
            <div className="absolute inset-0 z-30 rounded-3xl bg-[#FBF9F5]/95 dark:bg-[#1A1A1A]/95 backdrop-blur-xs border-2 border-dashed border-[#D97757] flex flex-col items-center justify-center gap-1.5 text-xs text-[#D97757] font-medium pointer-events-none animate-in fade-in duration-100">
              <Upload className="w-5 h-5 animate-bounce" />
              <span>Drop files here (PDF, DOCX, CSV, XLSX, images...)</span>
            </div>
          )}

          {/* Attachment Preview Strip */}
          {attachments.length > 0 && (
            <div className="flex flex-wrap gap-2.5 mb-2.5 p-2 bg-[#F7F6F3]/70 dark:bg-[#181818]/70 rounded-2xl border border-[#E8E5E0] dark:border-[#2C2C2C] overflow-x-auto">
              {attachments.map((att) => (
                <AttachmentCard
                  key={att.id}
                  attachment={att}
                  variant="composer"
                  onRemove={() => handleRemoveAttachment(att.id)}
                  onPreview={() =>
                    useFileViewerStore.getState().openFile(att, { allFiles: attachments })
                  }
                  onAskMakkari={(prompt) => setInput(prompt)}
                />
              ))}
              <div className="text-[10px] text-[#6B6B6B] dark:text-[#9E9E9E] self-center px-1 font-mono">
                {attachments.length}/{MAX_FILES_PER_MESSAGE} files
              </div>
            </div>
          )}

          {/* Upload / Error Banner */}
          {uploadError && (
            <div className="flex items-center gap-2 px-3 py-1.5 mb-2 bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 rounded-xl text-xs">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span className="flex-1">{uploadError}</span>
              <button type="button" onClick={() => setUploadError(null)}>
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          {/* Textarea (Always accessible and editable, even while voice mode is running) */}
          <textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            placeholder={placeholder}
            rows={1}
            className="w-full bg-transparent text-[#1A1A1A] dark:text-[#E5E5E5] placeholder-[#9E9E9E] text-sm focus:outline-none resize-none px-2 py-1 leading-relaxed max-h-48 overflow-y-auto"
          />

          {/* Bottom Clean Action Controls (Clean ChatGPT Style) */}
          <div className="flex items-center justify-between gap-1 sm:gap-2 mt-2 pt-1 border-t border-[#E8E5E0]/60 dark:border-[#2E2E2E]/60 min-w-0 w-full">
            {/* Left Controls: Plus Menu */}
            <div className="flex items-center gap-1 shrink-0">
              <ComposerPlusMenu
                onAttachFiles={() => fileInputRef.current?.click()}
                onTakeScreenshot={handleTakeScreenshot}
                onToggleDeepResearch={() => setIsDeepResearchActive(!isDeepResearchActive)}
                isDeepResearchActive={isDeepResearchActive}
                onToggleWebSearch={() => setIsWebSearchActive(!isWebSearchActive)}
                onOpenVoiceMode={handleStartVoice}
              />
            </div>

            {/* Right Controls: Model Picker + Prompt Enhancer + Voice + Send */}
            <div className="flex items-center gap-1 sm:gap-1.5 min-w-0 shrink justify-end">
              <ComposerModelPicker chatId={chatId} />

              {/* ✨ Prompt Enhancer Button */}
              <button
                type="button"
                onClick={handleEnhanceClick}
                aria-label="Enhance Prompt"
                title="Enhance Prompt with Structured Directives"
                className="flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-xl text-xs transition-all cursor-pointer font-medium text-[#D97757] hover:bg-[#D97757]/10 bg-[#D97757]/5 border border-[#D97757]/20 shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden md:inline">Enhance</span>
              </button>

              {/* Realtime Voice Controls */}
              {isVoiceOpen ? (
                <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                  {/* Active Mic Button (Tap to mute/unmute, shows active orange state) */}
                  <button
                    type="button"
                    onClick={toggleMute}
                    aria-label={isVoiceMuted ? 'Unmute microphone' : 'Mute microphone'}
                    title={isVoiceMuted ? 'Microphone muted (click to unmute)' : 'Listening (click to mute)'}
                    className={cn(
                      'w-8 h-8 rounded-full flex items-center justify-center transition-all cursor-pointer shrink-0 shadow-xs',
                      isVoiceMuted
                        ? 'bg-amber-500/20 text-amber-600 dark:text-amber-400 ring-1 ring-amber-500/30'
                        : 'bg-[#D97757] hover:bg-[#C66345] text-white ring-2 ring-[#D97757]/30'
                    )}
                  >
                    {isVoiceMuted ? <MicOff className="w-4 h-4 shrink-0" /> : <Mic className="w-4 h-4 shrink-0" />}
                  </button>

                  {/* Stop Voice Button (X icon, exits voice mode immediately) */}
                  <button
                    type="button"
                    onClick={() => closeVoice()}
                    aria-label="Stop Voice Mode"
                    title="Stop Voice Mode"
                    className="w-8 h-8 rounded-full bg-[#1A1A1A] hover:bg-black dark:bg-[#2E2E2E] dark:hover:bg-[#3E3E3E] text-white flex items-center justify-center transition-all cursor-pointer shrink-0 shadow-xs"
                  >
                    <X className="w-4 h-4 stroke-[2.5] shrink-0" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleStartVoice}
                  aria-label="Start Realtime Voice Mode"
                  title="Realtime Voice Mode"
                  className="p-1.5 sm:p-2 rounded-xl text-[#6B6B6B] dark:text-[#9E9E9E] hover:text-[#1A1A1A] dark:hover:text-[#E5E5E5] hover:bg-[#F7F6F3] dark:hover:bg-[#2A2A2A] transition-colors cursor-pointer shrink-0"
                >
                  <Mic className="w-4 h-4 shrink-0" />
                </button>
              )}

              {/* Send / Stop Generation Button */}
              {(!isVoiceOpen || input.trim() || attachments.length > 0 || isStreaming || isUploading) && (
                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={
                    !isStreaming &&
                    ((!input.trim() && attachments.length === 0) ||
                      isUploading ||
                      attachments.some((a) => a.status === 'uploading'))
                  }
                  className={cn(
                    'p-2 rounded-2xl transition-all cursor-pointer shadow-xs shrink-0 flex items-center justify-center min-w-[36px] min-h-[36px]',
                    isStreaming
                      ? 'bg-amber-600 hover:bg-amber-700 text-white'
                      : isUploading
                      ? 'bg-[#D97757]/70 text-white cursor-wait'
                      : input.trim() || attachments.length > 0
                      ? 'bg-[#D97757] hover:bg-[#C66345] text-white'
                      : 'bg-[#EFECE6] dark:bg-[#2A2A2A] text-[#9E9E9E] cursor-not-allowed'
                  )}
                  title={isStreaming ? 'Stop Streaming' : isUploading ? 'Uploading file...' : 'Send Message'}
                >
                  {isStreaming ? (
                    <Square className="w-4 h-4 fill-current shrink-0" />
                  ) : isUploading ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  ) : (
                    <ArrowUp className="w-4 h-4 stroke-[2.5] shrink-0" />
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ✨ Prompt Enhancer Comparison Modal */}
      {isEnhancerModalOpen && enhancerResult && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="w-full max-w-xl bg-white dark:bg-[#1E1E1E] border border-[#E8E5E0] dark:border-[#2E2E2E] rounded-3xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-[#D97757]/10 flex items-center justify-center text-[#D97757]">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[#1A1A1A] dark:text-[#E5E5E5]">
                    Prompt Enhancer
                  </h3>
                  <p className="text-[11px] text-[#6B6B6B] dark:text-[#9E9E9E]">
                    Task detected: <span className="font-semibold text-[#D97757] uppercase">{enhancerResult.taskType}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsEnhancerModalOpen(false)}
                className="p-1.5 rounded-xl text-[#9E9E9E] hover:text-[#1A1A1A] dark:hover:text-[#E5E5E5] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="text-[11px] font-medium text-[#6B6B6B] dark:text-[#9E9E9E] mb-1 block">
                  Original Prompt
                </label>
                <div className="p-3 rounded-xl bg-[#F7F6F3] dark:bg-[#252525] border border-[#E8E5E0]/60 dark:border-[#333] text-[#1A1A1A] dark:text-[#E5E5E5]">
                  {enhancerResult.originalPrompt}
                </div>
              </div>

              <div>
                <label className="text-[11px] font-medium text-[#D97757] mb-1 block flex items-center gap-1">
                  <Sparkles className="w-3 h-3" /> Improved Prompt with Structured Directives
                </label>
                <div className="p-3 rounded-xl bg-[#D97757]/5 border border-[#D97757]/20 text-[#1A1A1A] dark:text-[#E5E5E5] max-h-48 overflow-y-auto whitespace-pre-wrap leading-relaxed font-mono text-[11px]">
                  {enhancerResult.enhancedPrompt}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#E8E5E0]/60 dark:border-[#2E2E2E]/60">
              <button
                type="button"
                onClick={() => setIsEnhancerModalOpen(false)}
                className="px-3.5 py-2 rounded-xl text-xs font-medium text-[#6B6B6B] hover:text-[#1A1A1A] dark:text-[#9E9E9E] dark:hover:text-white transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleApplyEnhancedPrompt}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium bg-[#D97757] hover:bg-[#C66345] text-white shadow-xs transition-colors cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Use Improved</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <FileViewerModal
        isOpen={!!previewAttachment}
        onClose={() => setPreviewAttachment(null)}
        attachment={previewAttachment}
        onAskMakkari={(prompt) => {
          setInput(prompt);
          setPreviewAttachment(null);
        }}
      />
    </>
  );
}
