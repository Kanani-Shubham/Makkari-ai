'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { ChatMessage, ChatAttachment } from '@/lib/ai/types';
import { CodeBlock } from './code-block';
import { MakkariLogo } from '@/components/brand/makkari-logo';
import { ThinkingPanel } from './thinking-panel';
import { ArtifactCard } from '@/components/artifacts/artifact-card';
import { ImageGenerationCard } from './image-generation-card';
import {
  MarkdownTable,
  MarkdownThead,
  MarkdownTbody,
  MarkdownTr,
  MarkdownTh,
  MarkdownTd,
} from '@/components/markdown/markdown-table';
import {
  Copy,
  Check,
  RefreshCw,
  Trash2,
  FileText,
  FileSpreadsheet,
  Image as ImageIcon,
  Mic,
  Edit2,
  ChevronLeft,
  ChevronRight,
  Play,
  Pause,
  Share2,
} from 'lucide-react';
import { formatDate } from '@/lib/utils';
import { formatFileSize } from '@/lib/files/file-type';
import { ConversationController } from '@/lib/ai/runtime/conversation-controller';
import { AttachmentCard } from './attachment-card';
import { useFileViewerStore } from '@/lib/store/use-file-viewer-store';
import { ResponseSanitizer } from '@/lib/ai/stream/response-sanitizer';

interface MessageItemProps {
  message: ChatMessage;
  chatId?: string;
  allChatAttachments?: ChatAttachment[];
  onEdit?: (newContent: string) => void;
  onRegenerate?: () => void;
  onDelete?: () => void;
  onShare?: () => void;
  onNavigateBranch?: (direction: 'prev' | 'next') => void;
  branchInfo?: {
    current: number;
    total: number;
  };
  isStreaming?: boolean;
}

function MessageItemComponent({
  message,
  chatId,
  allChatAttachments,
  onEdit,
  onRegenerate,
  onDelete,
  onShare,
  onNavigateBranch,
  branchInfo,
  isStreaming = false,
}: MessageItemProps) {
  const [copied, setCopied] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editContent, setEditContent] = useState(message.content);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const editTextareaRef = useRef<HTMLTextAreaElement>(null);

  const openFileViewer = useFileViewerStore((s) => s.openFile);

  const isUser = message.role === 'user';

  // Automatically convert citation formats like "Source: results.csv → Row 1" and "[Page 7]" into clickable links
  const formattedContent = useMemo(() => {
    let content = message.content || '';
    if (!isUser) {
      content = ResponseSanitizer.sanitizeVisibleContent(content);
    }

    // CSV Row citations
    content = content.replace(
      /(?:Source:\s*)?([a-zA-Z0-9_\-.]+\.(?:csv|xlsx|json))\s*(?:→|:|-)\s*Row(?:s)?\s*(\d+)/gi,
      '[$1 → Row $2](file://$1#row=$2)'
    );
    content = content.replace(
      /\[([a-zA-Z0-9_\-.]+\.(?:csv|xlsx|json))\s*:\s*Row\s*(\d+)\]/gi,
      '[$1 → Row $2](file://$1#row=$2)'
    );

    // PDF Page citations: [Page 7], [Page 7-9], [Resume.pdf: Page 3]
    content = content.replace(
      /\[(?:(?:Page|Pages)\s*(\d+)(?:-(\d+))?|([a-zA-Z0-9_\-.]+\.pdf)(?:,\s*|\s*:\s*)Page\s*(\d+))\]/gi,
      (match, p1, p2, file, p3) => {
        const pageNum = p1 || p3;
        const targetFile = file || '';
        return `[📄 Page ${pageNum}](citation://${targetFile}?page=${pageNum})`;
      }
    );

    return content;
  }, [message.content, isUser]);

  // Listen to audio playback state changes
  useEffect(() => {
    if (!message.id) return;
    const unsub = ConversationController.getInstance().onAudioPlaybackChange(message.id, (playing) => {
      setIsPlayingAudio(playing);
    });
    return () => unsub();
  }, [message.id]);

  useEffect(() => {
    if (isEditing && editTextareaRef.current) {
      editTextareaRef.current.focus();
      editTextareaRef.current.style.height = 'auto';
      editTextareaRef.current.style.height = `${editTextareaRef.current.scrollHeight}px`;
    }
  }, [isEditing]);

  const handleCopy = () => {
    navigator.clipboard.writeText(message.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSaveEdit = () => {
    if (!editContent.trim()) return;
    setIsEditing(false);
    onEdit?.(editContent.trim());
  };

  const handleCancelEdit = () => {
    setEditContent(message.content);
    setIsEditing(false);
  };

  const handlePlayAudio = () => {
    if (!message.id) return;
    ConversationController.getInstance().playMessageAudio(message.id, message.content);
  };

  const reasoningData = message.metadata?.reasoning as any;
  const messageArtifacts: any[] = useMemo(() => {
    const rawList = (message.metadata?.artifacts as any[]) || [];
    const seen = new Set<string>();
    const deduplicated: any[] = [];
    for (const art of rawList) {
      if (art && art.id && !seen.has(art.id)) {
        seen.add(art.id);
        deduplicated.push(art);
      }
    }
    return deduplicated;
  }, [message.metadata?.artifacts]);
  const isVoiceInput = message.metadata?.inputMode === 'voice';

  // Identify sources associated with this answer
  const referencedSources = useMemo(() => {
    if (isUser) return [];
    const pool = allChatAttachments || [];
    if (pool.length === 0) return [];

    // Filter files that are mentioned in the content or message metadata
    const contentLower = (message.content || '').toLowerCase();
    const sources = pool.filter((att) => {
      const nameWithoutExt = att.name.replace(/\.[^/.]+$/, '').toLowerCase();
      return (
        contentLower.includes(att.name.toLowerCase()) ||
        contentLower.includes(nameWithoutExt) ||
        contentLower.includes('page') ||
        pool.length === 1
      );
    });

    return sources.length > 0 ? sources : pool.slice(0, 2);
  }, [message.content, allChatAttachments, isUser]);

  // User Message — In-place edit support & Version navigation
  if (isUser) {
    return (
      <div className="group w-full flex flex-col items-end my-3 select-text space-y-1.5">
        {/* User Attachments Strip (ChatGPT-style thumbnail preview card) */}
        {message.attachments && message.attachments.length > 0 && (
          <div className="flex flex-wrap gap-2.5 justify-end max-w-[85%]">
            {message.attachments.map((att) => (
              <AttachmentCard
                key={att.id}
                attachment={att}
                variant="message"
                onPreview={() =>
                  openFileViewer(att, {
                    allFiles: allChatAttachments || message.attachments,
                  })
                }
              />
            ))}
          </div>
        )}

        {/* Message Bubble or Inline Editor */}
        {isEditing ? (
          <div className="w-full max-w-2xl bg-white dark:bg-[#1E1E1E] border border-[#D97757]/40 rounded-2xl p-3 shadow-md space-y-2">
            <textarea
              ref={editTextareaRef}
              value={editContent}
              onChange={(e) => setEditContent(e.target.value)}
              className="w-full bg-transparent text-sm text-[#1A1A1A] dark:text-[#E5E5E5] focus:outline-none resize-none font-sans"
              rows={2}
            />
            <div className="flex justify-end gap-2 pt-1 border-t border-[#E8E5E0] dark:border-[#2C2C2C]">
              <button
                type="button"
                onClick={handleCancelEdit}
                className="px-3 py-1 text-xs text-[#6B6B6B] hover:text-[#1A1A1A] dark:text-[#9E9E9E] dark:hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveEdit}
                className="px-3 py-1 bg-[#D97757] hover:bg-[#C66345] text-white rounded-xl text-xs font-medium cursor-pointer shadow-xs"
              >
                Save & Submit
              </button>
            </div>
          </div>
        ) : (
          <div className="max-w-[85%] sm:max-w-[80%] bg-[#EFECE6] dark:bg-[#2A2A2A] border border-[#E8E5E0] dark:border-[#333333] text-[#1A1A1A] dark:text-[#E5E5E5] rounded-2xl rounded-tr-xs px-4 py-2.5 text-sm sm:text-base leading-relaxed shadow-2xs">
            {isVoiceInput ? (
              <div className="flex items-start gap-2.5">
                <div
                  className="w-6 h-6 rounded-full bg-[#D97757]/15 dark:bg-[#D97757]/25 text-[#D97757] flex items-center justify-center shrink-0 mt-0.5 cursor-help"
                  title={
                    message.metadata?.rawTranscript && message.metadata?.rawTranscript !== message.content
                      ? `Spoken via voice (Raw: "${message.metadata.rawTranscript}")`
                      : 'Spoken via voice'
                  }
                >
                  <Mic className="w-3.5 h-3.5" />
                </div>
                <p className="whitespace-pre-wrap break-words font-sans flex-1">{message.content}</p>
              </div>
            ) : (
              <p className="whitespace-pre-wrap break-words font-sans">{message.content}</p>
            )}
          </div>
        )}

        {/* User Action Strip (Copy, Edit, Sibling Branch Navigation) */}
        {!isEditing && (
          <div className="flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity text-xs text-[#6B6B6B] dark:text-[#9E9E9E] pr-1">
            {branchInfo && branchInfo.total > 1 && (
              <div className="flex items-center gap-1 bg-[#EFECE6] dark:bg-[#2A2A2A] px-2 py-0.5 rounded-full text-[10px] font-mono mr-1">
                <button
                  type="button"
                  onClick={() => onNavigateBranch?.('prev')}
                  className="hover:text-[#1A1A1A] dark:hover:text-white"
                  title="Previous version"
                >
                  <ChevronLeft className="w-3 h-3" />
                </button>
                <span>
                  {branchInfo.current}/{branchInfo.total}
                </span>
                <button
                  type="button"
                  onClick={() => onNavigateBranch?.('next')}
                  className="hover:text-[#1A1A1A] dark:hover:text-white"
                  title="Next version"
                >
                  <ChevronRight className="w-3 h-3" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handleCopy}
              className="p-1 rounded-md hover:bg-[#EFECE6] dark:hover:bg-[#2A2A2A] transition-colors"
              title="Copy prompt"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            </button>

            {onEdit && (
              <button
                type="button"
                onClick={() => setIsEditing(true)}
                className="p-1 rounded-md hover:bg-[#EFECE6] dark:hover:bg-[#2A2A2A] transition-colors"
                title="Edit message"
              >
                <Edit2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  // Assistant Message — Document Reading Experience with Reasoning, Actions & Read Aloud
  return (
    <div className="group w-full my-6 select-text transition-all">
      <div className="flex items-start gap-3">
        {/* Animated Makkari Brand Emblem */}
        <div className="w-7 h-7 rounded-xl bg-[#D97757]/10 dark:bg-[#D97757]/20 flex items-center justify-center shrink-0 mt-1">
          <MakkariLogo variant="icon" size="sm" />
        </div>

        <div className="flex-1 min-w-0 space-y-2">
          {/* Header */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-[#1A1A1A] dark:text-[#E5E5E5]">Makkari AI</span>
              {message.model_id && (
                <span className="text-[10px] text-[#6B6B6B] dark:text-[#9E9E9E] bg-[#EFECE6] dark:bg-[#2A2A2A] px-2 py-0.5 rounded-full font-mono">
                  {message.model_id}
                </span>
              )}
            </div>
            {message.created_at && (
              <span className="text-[10px] text-[#9E9E9E]">{formatDate(message.created_at)}</span>
            )}
          </div>

          {/* Dynamic Provider-Driven Thinking Panel */}
          {((reasoningData?.available && (!!reasoningData?.summary?.trim() || (reasoningData?.events && reasoningData.events.length > 0) || (reasoningData?.durationMs && reasoningData.durationMs > 500))) ||
            (isStreaming && !message.content && reasoningData?.available)) && (
            <ThinkingPanel
              summary={reasoningData?.summary}
              durationMs={reasoningData?.durationMs}
              provider={reasoningData?.provider}
              isStreaming={isStreaming}
              hasContent={!!message.content && message.content.length > 0}
              hasArtifact={messageArtifacts.length > 0}
              hasToolCall={reasoningData?.events?.some((e: any) => e.type === 'tool')}
              events={reasoningData?.events}
              safeToDisplay={reasoningData?.safeToDisplay ?? true}
              status={reasoningData?.status}
              isReasoningModel={Boolean(
                message.model_id &&
                  (message.model_id.includes('r1') ||
                    message.model_id.includes('o1') ||
                    message.model_id.includes('o3') ||
                    message.model_id.includes('gpt-oss') ||
                    message.model_id.includes('reason'))
              )}
              isSimple={reasoningData?.isSimple}
            />
          )}

          {/* Associated Artifact Cards (First-Class Generated Outputs) */}
          {messageArtifacts.map((art) => (
            <ArtifactCard key={art.id} artifact={art} />
          ))}

          {/* Image Generation Card */}
          {(() => {
            const imgGenMeta = (message.metadata as any)?.imageGeneration;
            const imageAttachments = (message.attachments || []).filter((a) => a.kind === 'image');

            if (imgGenMeta?.status === 'generating' || imgGenMeta?.status === 'uploading') {
              return (
                <ImageGenerationCard
                  status={imgGenMeta.status}
                  prompt={imgGenMeta.prompt}
                />
              );
            }

            if (imgGenMeta?.status === 'error') {
              return (
                <ImageGenerationCard
                  status="error"
                  errorMessage={imgGenMeta.error}
                  onRetry={onRegenerate}
                />
              );
            }

            if (imageAttachments.length > 0) {
              return (
                <ImageGenerationCard
                  status="success"
                  images={imageAttachments}
                  prompt={imgGenMeta?.prompt}
                />
              );
            }

            return null;
          })()}

          {/* Active Streaming First-Token Waiting / Thinking Indicator */}
          {isStreaming && !message.content && !((message.metadata as any)?.imageGeneration) && !reasoningData?.available && (
            <div className="flex items-center gap-2 py-2 text-[#6B6B6B] dark:text-[#9E9E9E] text-xs font-sans">
              <span className="w-2 h-2 rounded-full bg-[#D97757] animate-pulse" />
              <span>Thinking…</span>
            </div>
          )}

          {/* Markdown Body */}
          {message.content &&
            message.content.trim() !== 'Generated image' &&
            !(message.attachments && message.attachments.some((a) => a.kind === 'image') && message.content.trim() === 'Generated image') && (
              <div className="prose dark:prose-invert max-w-none text-sm sm:text-base text-[#1A1A1A] dark:text-[#E5E5E5] leading-relaxed font-sans">
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  components={{
                    table: ({ children }: any) => <MarkdownTable>{children}</MarkdownTable>,
                    thead: ({ children }: any) => <MarkdownThead>{children}</MarkdownThead>,
                    tbody: ({ children }: any) => <MarkdownTbody>{children}</MarkdownTbody>,
                    tr: ({ children }: any) => <MarkdownTr>{children}</MarkdownTr>,
                    th: ({ children }: any) => <MarkdownTh>{children}</MarkdownTh>,
                    td: ({ children }: any) => <MarkdownTd>{children}</MarkdownTd>,
                    img({ src, alt }: any) {
                      if (!src) return null;
                      return (
                        <img
                          src={src}
                          alt={alt || 'Image'}
                          className="my-3 rounded-2xl max-h-[500px] object-contain border border-[#E8E5E0] dark:border-[#2E2E2E]"
                          loading="lazy"
                        />
                      );
                    },
                    a({ href, children, ...props }: any) {
                      // 1. Citation links: citation://... or file://... with page or row targets
                      if (href && (href.startsWith('citation:') || href.startsWith('file:') || href.includes('#row='))) {
                        return (
                          <button
                            type="button"
                            onClick={() => {
                              const pool = allChatAttachments || message.attachments || [];
                              let targetAtt: ChatAttachment | undefined;
                              let targetPageNum = 1;
                              let targetRowNum: number | null = null;

                              if (href.startsWith('citation:')) {
                                const pageMatch = href.match(/page=(\d+)/);
                                if (pageMatch) targetPageNum = parseInt(pageMatch[1], 10);
                                const fileMatch = href.replace('citation://', '').split('?')[0];
                                targetAtt = pool.find(
                                  (a) => a.name.toLowerCase() === fileMatch.toLowerCase()
                                ) || pool.find((a) => a.mimeType === 'application/pdf' || a.name.endsWith('.pdf')) || pool[0];
                              } else if (href.includes('#row=')) {
                                const rowMatch = href.match(/#row=(\d+)/);
                                if (rowMatch) targetRowNum = parseInt(rowMatch[1], 10);
                                const filename = href.replace('file://', '').split('#')[0];
                                targetAtt = pool.find(
                                  (a) => a.name.toLowerCase() === filename.toLowerCase()
                                ) || pool[0];
                              }

                              if (targetAtt) {
                                openFileViewer(targetAtt, {
                                  page: targetPageNum,
                                  row: targetRowNum || undefined,
                                  allFiles: pool,
                                });
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 my-0.5 rounded-lg text-xs font-mono font-medium bg-[#D97757]/10 text-[#D97757] hover:bg-[#D97757]/20 border border-[#D97757]/30 transition-colors cursor-pointer select-none"
                          >
                            <span>{children}</span>
                          </button>
                        );
                      }

                      return (
                        <a
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[#D97757] hover:underline underline-offset-2"
                          {...props}
                        >
                          {children}
                        </a>
                      );
                    },
                    code({ className, children, ...props }: any) {
                      const match = /language-(\w+)/.exec(className || '');
                      const isInline = !match && !String(children).includes('\n');

                      if (isInline) {
                        return (
                          <code
                            className="font-mono text-[12px] px-1.5 py-0.5 rounded-md bg-[#ECE9E2] dark:bg-[#2A2A2A] text-[#1A1A1A] dark:text-[#E5E5E5] border border-[#DDD9D0] dark:border-[#383838]"
                            {...props}
                          >
                            {children}
                          </code>
                        );
                      }

                      return (
                        <CodeBlock
                          language={match ? match[1] : 'plaintext'}
                          value={String(children).replace(/\n$/, '')}
                        />
                      );
                    },
                  }}
                >
                  {formattedContent}
                </ReactMarkdown>
              </div>
            )}

          {/* Sources Section (Polished ChatGPT-class sources section from Master Prompt Section 29) */}
          {referencedSources.length > 0 && !isStreaming && (
            <div className="pt-2">
              <div className="text-[11px] font-medium text-[#777] dark:text-[#999] mb-1.5 flex items-center gap-1.5">
                <span>Sources</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {referencedSources.map((src) => {
                  const isPdf = src.mimeType === 'application/pdf' || src.name.endsWith('.pdf');
                  const pages = src.intelligence?.metadata?.pages || src.intelligence?.pdfStructure?.pageCount;
                  return (
                    <button
                      key={src.id}
                      type="button"
                      onClick={() =>
                        openFileViewer(src, {
                          allFiles: allChatAttachments || [src],
                        })
                      }
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-[#202020] border border-[#E8E5E0] dark:border-[#2E2E2E] hover:border-[#D97757]/60 text-xs text-[#1A1A1A] dark:text-[#E0E0E0] shadow-2xs hover:shadow-xs transition-all cursor-pointer"
                      title={`Open ${src.name}`}
                    >
                      {isPdf ? (
                        <FileText className="w-3.5 h-3.5 text-red-500 shrink-0" />
                      ) : (
                        <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      )}
                      <span className="font-medium truncate max-w-[180px]">{src.name}</span>
                      {pages ? (
                        <span className="text-[10px] font-mono text-[#888]">
                          {pages} {pages === 1 ? 'page' : 'pages'}
                        </span>
                      ) : (
                        <span className="text-[10px] font-mono text-[#888]">
                          {formatFileSize(src.size)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Action Toolbar (Copy, Read Aloud / Play, Regenerate, Share, Branch Navigation) */}
          <div className="flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity pt-1 text-[#6B6B6B] dark:text-[#9E9E9E]">
            {branchInfo && branchInfo.total > 1 && (
              <div className="flex items-center gap-1 bg-[#EFECE6] dark:bg-[#2A2A2A] px-2 py-0.5 rounded-full text-[10px] font-mono mr-1">
                <button
                  type="button"
                  onClick={() => onNavigateBranch?.('prev')}
                  className="hover:text-[#1A1A1A] dark:hover:text-white"
                  title="Previous variant"
                >
                  <ChevronLeft className="w-3 h-3" />
                </button>
                <span>
                  {branchInfo.current}/{branchInfo.total}
                </span>
                <button
                  type="button"
                  onClick={() => onNavigateBranch?.('next')}
                  className="hover:text-[#1A1A1A] dark:hover:text-white"
                  title="Next variant"
                >
                  <ChevronRight className="w-3 h-3" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handleCopy}
              className="p-1.5 rounded-lg hover:text-[#1A1A1A] dark:hover:text-[#E5E5E5] hover:bg-[#EFECE6] dark:hover:bg-[#2A2A2A] transition-colors"
              title="Copy response"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            </button>

            {/* Read Aloud / Play audio button */}
            <button
              type="button"
              onClick={handlePlayAudio}
              className="p-1.5 rounded-lg hover:text-[#1A1A1A] dark:hover:text-[#E5E5E5] hover:bg-[#EFECE6] dark:hover:bg-[#2A2A2A] transition-colors"
              title={isPlayingAudio ? 'Pause playback' : 'Read aloud'}
            >
              {isPlayingAudio ? (
                <Pause className="w-3.5 h-3.5 text-[#D97757]" />
              ) : (
                <Play className="w-3.5 h-3.5" />
              )}
            </button>

            {onRegenerate && (
              <button
                type="button"
                onClick={onRegenerate}
                className="p-1.5 rounded-lg hover:text-[#1A1A1A] dark:hover:text-[#E5E5E5] hover:bg-[#EFECE6] dark:hover:bg-[#2A2A2A] transition-colors"
                title="Regenerate response"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            )}

            {onShare && (
              <button
                type="button"
                onClick={onShare}
                className="p-1.5 rounded-lg hover:text-[#1A1A1A] dark:hover:text-[#E5E5E5] hover:bg-[#EFECE6] dark:hover:bg-[#2A2A2A] transition-colors"
                title="Share message"
              >
                <Share2 className="w-3.5 h-3.5" />
              </button>
            )}

            {onDelete && (
              <button
                type="button"
                onClick={onDelete}
                className="p-1.5 rounded-lg hover:text-red-600 hover:bg-[#EFECE6] dark:hover:bg-[#2A2A2A] transition-colors"
                title="Delete message"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export const MessageItem = React.memo(MessageItemComponent);
