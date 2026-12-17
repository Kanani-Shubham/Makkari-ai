'use client';

import React, { useEffect, useRef, useState, use, useMemo } from 'react';
import { useChatStore, ChatThread } from '@/lib/store/use-chat-store';
import { useModelStore } from '@/lib/store/use-model-store';
import { useArtifactStore } from '@/lib/store/use-artifact-store';
import { MessageItem } from '@/components/chat/message-item';
import { ChatBox } from '@/components/chat/chat-box';
import { ArtifactWorkspace } from '@/components/artifacts/artifact-workspace';
import { ArtifactCard } from '@/components/artifacts/artifact-card';
import { ConversationArtifact, ArtifactFile } from '@/lib/artifacts/types';
import { ChatAttachment, ChatMessage, ProviderId } from '@/lib/ai/types';
import { ArrowLeft, Layers, Zap, AlertCircle, RefreshCw, Loader2, ArrowDown, FolderOpen, FileText, FileSpreadsheet } from 'lucide-react';
import Link from 'next/link';
import { ThinkingEventItem } from '@/components/chat/thinking-panel';
import { ArtifactEventPayload } from '@/lib/ai/events/canonical-events';
import { ConversationController } from '@/lib/ai/runtime/conversation-controller';
import { getBranchSiblings } from '@/lib/ai/runtime/conversation-tree';
import { resolveExecutionMode } from '@/lib/ai/runtime/execution-mode';
import { Share2, Check, Copy } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ResponseSanitizer } from '@/lib/ai/stream/response-sanitizer';
import { DocumentViewerPanel } from '@/components/chat/document-viewer-panel';
import { useFileViewerStore } from '@/lib/store/use-file-viewer-store';
import { formatFileSize } from '@/lib/files/file-type';
import { PipelineVoiceSession } from '@/lib/ai/voice/realtime-session';
import { useVoiceSessionStore } from '@/lib/store/use-voice-session-store';



interface PageProps {
  params: Promise<{ id: string }>;
}

function safeUUID(): string {
  if (typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// Guard against duplicate auto-stream in React StrictMode development
const triggeredInitialChats = new Set<string>();

export default function ChatDetailPage({ params }: PageProps) {
  const resolvedParams = use(params);
  const chatId = resolvedParams.id;

  const {
    chats,
    trees,
    messages,
    loadMessagesFromSupabase,
    addMessage,
    addMessageOptimistic,
    upsertMessage,
    updateStreamingMessage,
    saveAssistantMessage,
    deleteMessage,
    removeLocalMessage,
    isStreaming,
    setIsStreaming,
    updateChatModel,
  } = useChatStore();

  const { providers, selectedProvider, selectedModel, setSelectedProvider, setSelectedModel } = useModelStore();

  const { artifacts, isWorkspaceOpen, openArtifact, addOrUpdateArtifact } = useArtifactStore();

  const [currentStreamingMsgId, setCurrentStreamingMsgId] = useState<string | null>(null);
  const [streamError, setStreamError] = useState<{ message: string; code?: string; retryable?: boolean } | null>(null);

  const [isLoadingMessages, setIsLoadingMessages] = useState(true);
  const [showNewResponseButton, setShowNewResponseButton] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const bottomSentinelRef = useRef<HTMLDivElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const autoStreamTriggeredRef = useRef(false);
  const isTurnExecutingRef = useRef(false);
  const isNearBottomRef = useRef(true);

  const currentChat = chats.find((c: ChatThread) => c.id === chatId);
  // Authoritative chat configuration: prioritize chat thread's persisted provider & model
  const activeProvider = currentChat?.providerId || selectedProvider || 'gemini';
  const rawModel = currentChat?.modelId || selectedModel || 'gemini-2.0-flash';
  const isLegacyGemini = rawModel.includes('gemini-2.5') || rawModel.includes('gemini-1.5') || rawModel === 'models/gemini-2.5-flash';
  const isLegacyGroq = rawModel === 'llama-3.3-70b-versatile' || rawModel.includes('llama-3.3-70b');
  const activeModel = isLegacyGemini ? 'gemini-2.0-flash' : isLegacyGroq ? 'openai/gpt-oss-120b' : rawModel;

  // Sync model store when opening an existing chat with custom model
  useEffect(() => {
    if (currentChat?.providerId && currentChat?.modelId) {
      const isLegacy = currentChat.modelId.includes('gemini-2.5') || currentChat.modelId.includes('gemini-1.5');
      const isLegacyGroqModel = currentChat.modelId === 'llama-3.3-70b-versatile' || currentChat.modelId.includes('llama-3.3-70b');
      const targetModel = isLegacy ? 'gemini-2.0-flash' : isLegacyGroqModel ? 'openai/gpt-oss-120b' : currentChat.modelId;
      if (currentChat.providerId !== selectedProvider || targetModel !== selectedModel) {
        setSelectedProvider(currentChat.providerId);
        setSelectedModel(targetModel);
      }
      if (isLegacyGroqModel) {
        updateChatModel(currentChat.id, currentChat.providerId, 'openai/gpt-oss-120b');
      }
    }
  }, [currentChat?.id]);


  const chatMessages: ChatMessage[] = messages[chatId] || [];
  const chatArtifacts: ConversationArtifact[] = artifacts[chatId] || [];

  // Track all artifact IDs rendered directly inside message items to prevent duplicate cards
  const messageRenderedArtifactIds = useMemo(() => {
    const ids = new Set<string>();
    chatMessages.forEach((m: ChatMessage) => {
      const list = (m.metadata?.artifacts as any[]) || [];
      list.forEach((a) => {
        if (a && a.id) ids.add(a.id);
      });
    });
    return ids;
  }, [chatMessages]);

  // Standalone conversation artifacts not already rendered inside a message
  const unattachedArtifacts = useMemo(() => {
    const seen = new Set<string>();
    return chatArtifacts.filter((art) => {
      if (!art || !art.id) return false;
      if (messageRenderedArtifactIds.has(art.id)) return false;
      if (seen.has(art.id)) return false;
      seen.add(art.id);
      return true;
    });
  }, [chatArtifacts, messageRenderedArtifactIds]);

  const isFileViewerOpen = useFileViewerStore((s) => s.isOpen);
  const openFileViewer = useFileViewerStore((s) => s.openFile);
  const [showSourcesDropdown, setShowSourcesDropdown] = useState(false);
  const sourcesDropdownRef = useRef<HTMLDivElement>(null);

  const allConversationAttachments = useMemo(() => {
    const map = new Map<string, ChatAttachment>();
    chatMessages.forEach((m: ChatMessage) => {
      (m.attachments || []).forEach((att) => {
        if (att && att.id && !map.has(att.id)) {
          map.set(att.id, att);
        }
      });
    });
    return Array.from(map.values());
  }, [chatMessages]);

  useEffect(() => {
    if (allConversationAttachments.length > 0) {
      useFileViewerStore.getState().setAllFiles(allConversationAttachments);
    }
  }, [allConversationAttachments]);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (sourcesDropdownRef.current && !sourcesDropdownRef.current.contains(e.target as Node)) {
        setShowSourcesDropdown(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    let mounted = true;
    const hasCached = useChatStore.getState().messages[chatId] !== undefined;
    if (!hasCached) {
      setIsLoadingMessages(true);
    }
    loadMessagesFromSupabase(chatId).finally(() => {
      if (mounted) {
        setIsLoadingMessages(false);
      }
    });
    return () => {
      mounted = false;
    };
  }, [chatId, loadMessagesFromSupabase]);

  // Track bottom distance on scroll
  const handleScroll = () => {
    if (!scrollRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = scrollRef.current;
    const distanceFromBottom = scrollHeight - scrollTop - clientHeight;
    const isNear = distanceFromBottom <= 60;
    isNearBottomRef.current = isNear;
    if (isNear) {
      setShowNewResponseButton(false);
    }
  };

  const scrollToBottom = (smooth = true) => {
    if (scrollRef.current) {
      scrollRef.current.scrollTo({
        top: scrollRef.current.scrollHeight,
        behavior: smooth ? 'smooth' : 'auto',
      });
      setShowNewResponseButton(false);
      isNearBottomRef.current = true;
    }
  };

  // Auto-stream first user message immediately if coming from new chat composer
  useEffect(() => {
    if (
      !triggeredInitialChats.has(chatId) &&
      !autoStreamTriggeredRef.current &&
      chatMessages.length === 1 &&
      chatMessages[0].role === 'user' &&
      chatMessages[0].metadata?.inputMode !== 'voice' &&
      !isStreaming &&
      !streamError
    ) {
      triggeredInitialChats.add(chatId);
      autoStreamTriggeredRef.current = true;
      executeStream(chatMessages[0].content, chatMessages[0].attachments);
    }
  }, [chatId, chatMessages, isStreaming, streamError]);

  // Intelligent Auto-scroll
  useEffect(() => {
    if (isNearBottomRef.current && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    } else if (isStreaming && !isNearBottomRef.current) {
      setShowNewResponseButton(true);
    }
  }, [chatMessages.length, isStreaming, streamError]);

  // Listen for voice interruption / barge-in to abort active model stream immediately
  useEffect(() => {
    const handleAbort = () => {
      console.log('[AI_STREAM] makkari:abort_stream received -> aborting generation immediately');
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        setIsStreaming(false);
        setCurrentStreamingMsgId(null);
      }
    };
    window.addEventListener('makkari:abort_stream', handleAbort);
    return () => window.removeEventListener('makkari:abort_stream', handleAbort);
  }, []);

  const executeStream = async (
    userContent?: string,
    attachments?: ChatAttachment[],
    explicitHistory?: ChatMessage[]
  ) => {
    if (isStreaming || isTurnExecutingRef.current) return;
    isTurnExecutingRef.current = true;

    // Snapshot authoritative model & provider atomically for this turn
    const turnProvider = activeProvider;
    const turnModel = activeModel;

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;

    // Single canonical assistant message identity for the entire turn
    const assistantMessageId = safeUUID();
    setCurrentStreamingMsgId(assistantMessageId);
    setIsStreaming(true);
    setStreamError(null);
    setShowNewResponseButton(false);

    // Progressive real-time speech pipeline for voice mode
    const activeVoiceSession = useVoiceSessionStore.getState().isOpen
      ? PipelineVoiceSession.getActiveSession()
      : null;
    if (activeVoiceSession) {
      activeVoiceSession.startExternalTurn(assistantMessageId);
    }

    const executionMode = resolveExecutionMode({
      providerId: turnProvider,
      modelId: turnModel,
    });

    // Isolate image-generation state strictly to turns using an image execution mode
    let imageGenState: { status: 'generating' | 'uploading' | 'success' | 'error'; prompt?: string; error?: string } | undefined =
      executionMode === 'image' ? { status: 'generating', prompt: userContent } : undefined;

    // Initial placeholder in client messages
    upsertMessage(chatId, {
      id: assistantMessageId,
      role: 'assistant',
      content: '',
      model_id: turnModel,
      provider_id: turnProvider,
      created_at: new Date().toISOString(),
      metadata: {
        imageGeneration: imageGenState,
        reasoning: {
          available: false,
          summary: '',
          events: [],
        },
      },
    });

    const startTime = Date.now();
    let reasoningStartTime: number | null = null;
    let reasoningEndTime: number | null = null;
    let reasoningDurationMs: number | null = null;
    let safeReasoningSummary: string | null = null;
    let reasoningSafeToDisplay: boolean = false;
    let isThinkingActive: boolean = false;
    let accumulatedText = '';
    let turnAttachments: ChatAttachment[] = [];
    const turnArtifacts: ConversationArtifact[] = [];
    const accumulatedEvents: ThinkingEventItem[] = [];

    try {
      // 1. Build deterministic message history
      let historyToUse: Array<{ role: 'user' | 'assistant' | 'system'; content: string }> = [];

      if (explicitHistory && explicitHistory.length > 0) {
        historyToUse = explicitHistory
          .filter(
            (m) =>
              m.id !== assistantMessageId &&
              (m.role !== 'assistant' ||
                (m.content && m.content.trim().length > 0) ||
                (m.attachments && m.attachments.length > 0))
          )
          .map((m) => ({ role: m.role as any, content: m.content }));
      } else {
        const currentList = messages[chatId] || [];
        historyToUse = currentList
          .filter(
            (m) =>
              m.id !== assistantMessageId &&
              (m.role !== 'assistant' ||
                (m.content && m.content.trim().length > 0) ||
                (m.attachments && m.attachments.length > 0))
          )
          .map((m) => ({ role: m.role as any, content: m.content }));
      }

      const effectiveUserPrompt = (userContent || '').trim() || (attachments && attachments.length > 0 ? 'Analyze the attached file and respond based on its contents.' : '');

      if (effectiveUserPrompt) {
        const last = historyToUse[historyToUse.length - 1];
        if (!last || last.role !== 'user' || last.content !== effectiveUserPrompt) {
          historyToUse.push({ role: 'user', content: effectiveUserPrompt });
        }
      }

      if (historyToUse.length === 0) {
        console.warn('[CHAT_RUNTIME] Skip streaming: Message history is empty.');
        setIsStreaming(false);
        return;
      }

      const turnId = safeUUID();
      const lastMsg = historyToUse[historyToUse.length - 1];
      const preview = (lastMsg?.content || '').slice(0, 50).replace(/\n/g, ' ');

      console.log(
        `[CHAT_RUNTIME] chatId=${chatId} turnId=${turnId} msgId=${assistantMessageId} provider=${activeProvider} model=${activeModel} messageCount=${historyToUse.length} lastRole=${lastMsg?.role} preview="${preview}"`
      );

      // Client-Side Puter Image Generation Execution Path (User-Pays Architecture)
      if (activeProvider === 'puter') {
        try {
          imageGenState = { status: 'generating', prompt: userContent };
          updateStreamingMessage(chatId, assistantMessageId, {
            content: '',
            metadata: {
              provider: 'puter',
              imageGeneration: imageGenState,
            },
          });

          // Resolve image attachments for image-to-image input
          const inputImages: string[] = [];
          if (Array.isArray(attachments)) {
            for (const att of attachments) {
              if (att.kind === 'image' && (att.url || att.content)) {
                inputImages.push(att.url || att.content || '');
              }
            }
          }

          const { PuterAdapter } = await import('@/lib/ai/providers/puter');
          const { ImageStorageService } = await import('@/lib/ai/storage/image-storage-service');

          const generatedImages = await PuterAdapter.generateImageClient({
            prompt: userContent || 'Generate image',
            modelId: activeModel,
            inputImages: inputImages.length > 0 ? inputImages : undefined,
            signal: controller.signal,
          });

          if (controller.signal.aborted) {
            setIsStreaming(false);
            return;
          }

          // 1. Immediately create display attachments from generated images
          const initialAttachments: ChatAttachment[] = generatedImages.map((img) => ({
            id: safeUUID(),
            name: `image-${img.index}.${img.mimeType === 'image/jpeg' ? 'jpg' : 'png'}`,
            mimeType: img.mimeType || 'image/png',
            size: 0,
            url: img.url || (img.data ? `data:${img.mimeType || 'image/png'};base64,${img.data}` : ''),
            storagePath: '',
            kind: 'image',
            status: 'uploaded',
            width: img.width || 1024,
            height: img.height || 1024,
            processing: {
              status: 'ready',
              extracted: false,
            },
          }));

          // 2. Mark turn as SUCCESS immediately so user sees the generated image with zero lag
          imageGenState = { status: 'success', prompt: userContent };
          turnAttachments = initialAttachments;

          updateStreamingMessage(chatId, assistantMessageId, {
            content: 'Generated image',
            attachments: turnAttachments,
            metadata: {
              durationMs: Date.now() - startTime,
              provider: 'puter',
              imageGeneration: imageGenState,
            },
          });

          // 3. Attempt Supabase persistent storage asynchronously without blocking or failing the turn
          try {
            const storedAttachments = await ImageStorageService.storeGeneratedImages({
              userId: 'user',
              chatId,
              turnId,
              attemptId: 'attempt-1',
              images: generatedImages,
            });

            if (storedAttachments && storedAttachments.length > 0) {
              turnAttachments = storedAttachments;
            }
          } catch (storageErr) {
            console.warn('[IMAGE_STORAGE] Storage persistence warning (retaining direct image URL):', storageErr);
          }

          if (controller.signal.aborted) {
            setIsStreaming(false);
            return;
          }

          // 4. Save assistant message with verified attachments
          await saveAssistantMessage(
            chatId,
            'Generated image',
            'puter',
            activeModel,
            {
              durationMs: Date.now() - startTime,
              provider: 'puter',
              imageGeneration: imageGenState,
            },
            assistantMessageId,
            turnAttachments
          );

          setIsStreaming(false);
          return;
        } catch (puterErr: any) {
          if (controller.signal.aborted) {
            setIsStreaming(false);
            return;
          }

          const { PuterAdapter } = await import('@/lib/ai/providers/puter');
          const normalizedErr = new PuterAdapter().normalizeError(puterErr);

          imageGenState = {
            status: 'error',
            error: normalizedErr.userMessage || normalizedErr.message,
            prompt: userContent,
          };
          updateStreamingMessage(chatId, assistantMessageId, {
            content: '',
            metadata: {
              durationMs: Date.now() - startTime,
              provider: 'puter',
              imageGeneration: imageGenState,
            },
          });

          setStreamError({
            message: normalizedErr.userMessage || normalizedErr.message,
            code: normalizedErr.code,
            retryable: normalizedErr.retryable,
          });

          setIsStreaming(false);
          return;
        }
      }

      const response = await fetch('/api/chat/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          chatId,
          messages: historyToUse,
          providerId: turnProvider,
          modelId: turnModel,
          attachments,
          attachmentIds: attachments?.map((a) => a.id),
        }),
      });

      if (!response.ok) {
        let errJson: any = null;
        try {
          errJson = await response.json();
        } catch {}
        const errorText =
          errJson?.message ||
          errJson?.error?.userMessage ||
          errJson?.error?.message ||
          `Stream failed: ${response.statusText}`;

        if (imageGenState) {
          imageGenState = { status: 'error', error: errorText, prompt: userContent };
        }

        setStreamError({
          message: errorText,
          code: errJson?.code || errJson?.error?.code,
          retryable: response.status === 429 || response.status >= 500,
        });
        setIsStreaming(false);
        return;
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();

      if (!reader) throw new Error('No readable stream available.');

      let buffer = '';
      let clientFirstChunkTime: number | null = null;
      let clientFirstTokenTime: number | null = null;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        if (clientFirstChunkTime === null) {
          clientFirstChunkTime = Date.now();
          console.log(`[STREAM_TIMING] turn=${turnId} provider=${turnProvider} model=${turnModel} client_first_chunk=${clientFirstChunkTime - startTime}ms`);
        }

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        let hasNewUpdates = false;

        for (const line of lines) {
          const trimmed = line.trim();
          if (trimmed.startsWith('data: ')) {
            const dataStr = trimmed.slice(6);
            if (dataStr === '[DONE]') break;

            try {
              const chunk = JSON.parse(dataStr);

              // 1. Process Canonical MakkariEventEnvelope format
              if (chunk.protocolVersion === 1 && chunk.event) {
                const evt = chunk.event;

                if (evt.type === 'STREAM_START') {
                  // Stream initialization
                } else if (evt.type === 'THINKING_START') {
                  isThinkingActive = true;
                  if (reasoningStartTime === null) {
                    reasoningStartTime = Date.now();
                  }
                  hasNewUpdates = true;
                } else if (evt.type === 'THINKING_STATUS') {
                  isThinkingActive = true;
                  if (reasoningStartTime === null) {
                    reasoningStartTime = Date.now();
                  }
                  if (evt.status && evt.status.trim()) {
                    accumulatedEvents.push({
                      type: 'status',
                      text: evt.status.trim(),
                      status: 'completed',
                      timestamp: Date.now(),
                    });
                  }
                  hasNewUpdates = true;
                } else if (evt.type === 'REASONING_SUMMARY') {
                  if (evt.durationMs) {
                    reasoningDurationMs = evt.durationMs;
                  }
                  if (evt.safeToDisplay && evt.summary?.trim()) {
                    safeReasoningSummary = evt.summary.trim();
                  }
                  reasoningSafeToDisplay = evt.safeToDisplay ?? false;
                  isThinkingActive = false;
                  hasNewUpdates = true;
                } else if (evt.type === 'IMAGE_GEN_START') {
                  imageGenState = { status: 'generating', prompt: evt.prompt || userContent };
                  hasNewUpdates = true;
                } else if (evt.type === 'IMAGE_GEN_PROGRESS') {
                  imageGenState = { status: evt.status || 'uploading', prompt: userContent };
                  hasNewUpdates = true;
                } else if (evt.type === 'IMAGE_GEN_SUCCESS') {
                  if (Array.isArray(evt.images) && evt.images.length > 0) {
                    turnAttachments = evt.images;
                  }
                  imageGenState = { status: 'success', prompt: userContent };
                  if (!accumulatedText.trim()) {
                    accumulatedText = 'Generated image';
                  }
                  hasNewUpdates = true;
                } else if (evt.type === 'IMAGE_GEN_ERROR') {
                  imageGenState = { status: 'error', error: evt.error, prompt: userContent };
                  hasNewUpdates = true;
                } else if (evt.type === 'TOOL_CALL') {
                  const toolName = evt.tool || 'tool';
                  accumulatedEvents.push({
                    type: 'tool',
                    name: toolName,
                    text: `Using ${toolName}…`,
                    status: 'started',
                    timestamp: Date.now(),
                  });
                  hasNewUpdates = true;
                } else if (evt.type === 'TOOL_PROGRESS') {
                  const progressMsg = evt.message || `Running ${evt.tool || 'tool'}…`;
                  const lastToolIdx = [...accumulatedEvents]
                    .reverse()
                    .findIndex((e) => e.type === 'tool' && e.status === 'started');
                  if (lastToolIdx !== -1) {
                    const actualIdx = accumulatedEvents.length - 1 - lastToolIdx;
                    accumulatedEvents[actualIdx] = {
                      ...accumulatedEvents[actualIdx],
                      text: progressMsg,
                    };
                  } else {
                    accumulatedEvents.push({
                      type: 'tool',
                      name: evt.tool,
                      text: progressMsg,
                      status: 'started',
                      timestamp: Date.now(),
                    });
                  }
                  hasNewUpdates = true;
                } else if (evt.type === 'TOOL_RESULT') {
                  const resSuccess = evt.result?.success !== false;
                  const toolName = evt.tool || 'Tool';
                  const lastToolIdx = [...accumulatedEvents]
                    .reverse()
                    .findIndex((e) => e.type === 'tool' && e.status === 'started');
                  if (lastToolIdx !== -1) {
                    const actualIdx = accumulatedEvents.length - 1 - lastToolIdx;
                    accumulatedEvents[actualIdx] = {
                      ...accumulatedEvents[actualIdx],
                      text: `${accumulatedEvents[actualIdx].name || toolName} ${resSuccess ? 'completed' : 'failed'}`,
                      status: resSuccess ? 'completed' : 'failed',
                    };
                  } else {
                    accumulatedEvents.push({
                      type: 'tool',
                      name: toolName,
                      text: `${toolName} ${resSuccess ? 'completed' : 'failed'}`,
                      status: resSuccess ? 'completed' : 'failed',
                      timestamp: Date.now(),
                    });
                  }
                  hasNewUpdates = true;
                } else if (evt.type === 'TEXT_DELTA') {
                  isThinkingActive = false;
                  if (clientFirstTokenTime === null) {
                    clientFirstTokenTime = Date.now();
                    console.log(`[STREAM_TIMING] turn=${turnId} provider=${turnProvider} model=${turnModel} client_first_token=${clientFirstTokenTime - startTime}ms`);
                  }
                  if (reasoningStartTime !== null && reasoningEndTime === null) {
                    reasoningEndTime = Date.now();
                  }
                  accumulatedText += evt.delta || '';
                  if (activeVoiceSession && evt.delta) {
                    activeVoiceSession.pushExternalDelta(evt.delta);
                  }
                  hasNewUpdates = true;
                } else if (evt.type === 'ARTIFACT_CREATE' && evt.artifact) {
                  const artPayload = evt.artifact as ArtifactEventPayload;
                  const newArt: ConversationArtifact = {
                    id: artPayload.artifactId,
                    user_id: '',
                    chat_id: chatId,
                    title: artPayload.title,
                    artifact_type: artPayload.artifactType,
                    files: artPayload.files.map((f, i): ArtifactFile => ({
                      id: f.id || `file_${i}`,
                      artifact_id: artPayload.artifactId,
                      user_id: '',
                      chat_id: chatId,
                      filename: f.filename,
                      language: f.language,
                      mime_type: f.mimeType,
                      size_bytes: f.sizeBytes,
                      content: f.content || '',
                      content_hash: '',
                      is_entry_file: f.isEntryFile ?? (i === 0),
                      version: artPayload.version || 1,
                      created_at: new Date().toISOString(),
                      updated_at: new Date().toISOString(),
                    })),
                    created_at: new Date().toISOString(),
                    updated_at: new Date().toISOString(),
                  };

                  const existingIdx = turnArtifacts.findIndex((a) => a.id === newArt.id);
                  if (existingIdx !== -1) {
                    turnArtifacts[existingIdx] = newArt;
                  } else {
                    turnArtifacts.push(newArt);
                  }
                  addOrUpdateArtifact(chatId, newArt);
                  openArtifact(newArt);

                  const artEventText = `Created artifact: ${artPayload.title}`;
                  if (!accumulatedEvents.some((e) => e.type === 'artifact' && e.text === artEventText)) {
                    accumulatedEvents.push({
                      type: 'artifact',
                      text: artEventText,
                      status: 'completed',
                      timestamp: Date.now(),
                    });
                  }
                  hasNewUpdates = true;
                } else if (evt.type === 'CANCELLED') {
                  accumulatedEvents.push({
                    type: 'status',
                    text: 'Generation stopped',
                    status: 'failed',
                    timestamp: Date.now(),
                  });
                  hasNewUpdates = true;
                  break;
                } else if (evt.type === 'ERROR') {
                  accumulatedEvents.push({
                    type: 'status',
                    text: evt.message || 'Generation interrupted',
                    status: 'failed',
                    timestamp: Date.now(),
                  });
                  if (imageGenState) {
                    imageGenState = { status: 'error', error: evt.message, prompt: userContent };
                  }
                  setStreamError({ message: evt.message, code: evt.code, retryable: evt.retryable });
                  hasNewUpdates = true;
                  break;
                } else if (evt.type === 'DONE') {
                  break;
                }
              }
              // 2. Legacy fallback
              else if (chunk.type === 'text') {
                if (clientFirstTokenTime === null) {
                  clientFirstTokenTime = Date.now();
                  console.log(`[STREAM_TIMING] turn=${turnId} provider=${turnProvider} model=${turnModel} client_first_token=${clientFirstTokenTime - startTime}ms`);
                }
                accumulatedText += chunk.content || '';
                if (activeVoiceSession && chunk.content) {
                  activeVoiceSession.pushExternalDelta(chunk.content);
                }
                hasNewUpdates = true;
              } else if (chunk.type === 'artifact' && chunk.artifact) {
                const newArt = chunk.artifact as ConversationArtifact;
                const existingIdx = turnArtifacts.findIndex((a) => a.id === newArt.id);
                if (existingIdx !== -1) {
                  turnArtifacts[existingIdx] = newArt;
                } else {
                  turnArtifacts.push(newArt);
                }
                addOrUpdateArtifact(chatId, newArt);
                openArtifact(newArt);
                hasNewUpdates = true;
              }
            } catch {
              // Ignore partial JSON
            }
          }
        }

        // Batch state update once per network read packet to prevent microtask flooding
        if (hasNewUpdates) {
          const hasEventsData = accumulatedEvents.length > 0;
          const hasSummary = Boolean(safeReasoningSummary && reasoningSafeToDisplay);
          const currentReasoningDuration =
            reasoningDurationMs ||
            (reasoningStartTime
              ? (reasoningEndTime || Date.now()) - reasoningStartTime
              : undefined);
          const shouldShowReasoning =
            isThinkingActive || hasEventsData || hasSummary || (reasoningStartTime !== null && !accumulatedText);

          updateStreamingMessage(chatId, assistantMessageId, {
            content: accumulatedText,
            attachments: turnAttachments.length > 0 ? turnAttachments : undefined,
            metadata: {
              durationMs: Date.now() - startTime,
              provider: turnProvider,
              imageGeneration: imageGenState,
              artifacts: turnArtifacts.length > 0 ? turnArtifacts : undefined,
              reasoning: shouldShowReasoning
                ? {
                    available: true,
                    status: isThinkingActive ? 'thinking' : 'completed',
                    summary: hasSummary ? safeReasoningSummary! : undefined,
                    safeToDisplay: reasoningSafeToDisplay,
                    provider: turnProvider,
                    events: hasEventsData ? accumulatedEvents : undefined,
                    durationMs: currentReasoningDuration,
                  }
                : undefined,
            },
          });
        }
      }

      if (activeVoiceSession) {
        activeVoiceSession.flushExternalTurn();
      }

      const clientTurnDuration = Date.now() - startTime;
      console.log(`[STREAM_TIMING] turn=${turnId} provider=${turnProvider} model=${turnModel} client_stream_complete=${clientTurnDuration}ms`);

      // Persist final assistant message authoritatively in background without blocking UI
      if (
        accumulatedText.trim().length > 0 ||
        turnArtifacts.length > 0 ||
        turnAttachments.length > 0
      ) {
        const hasFinalEvents = accumulatedEvents.length > 0;
        const hasFinalSummary = Boolean(safeReasoningSummary && reasoningSafeToDisplay);
        const finalReasoningDuration =
          reasoningDurationMs ||
          (reasoningStartTime
            ? (reasoningEndTime || Date.now()) - reasoningStartTime
            : undefined);
        const shouldPersistReasoning =
          hasFinalEvents || hasFinalSummary || (finalReasoningDuration !== undefined && finalReasoningDuration > 800);

        const finalMetadata = {
          durationMs: Date.now() - startTime,
          provider: turnProvider,
          imageGeneration: imageGenState,
          artifacts: turnArtifacts.length > 0 ? turnArtifacts : undefined,
          reasoning: shouldPersistReasoning
            ? {
                available: true,
                status: 'completed',
                summary: hasFinalSummary ? safeReasoningSummary! : undefined,
                safeToDisplay: reasoningSafeToDisplay,
                provider: turnProvider,
                durationMs: finalReasoningDuration,
                events: hasFinalEvents ? accumulatedEvents : undefined,
              }
            : undefined,
        };

        const cleanContentToSave =
          ResponseSanitizer.sanitizeVisibleContent(accumulatedText) ||
          (turnAttachments.length > 0 ? 'Generated image' : '');

        // Fire-and-forget background save to Supabase — DO NOT await
        saveAssistantMessage(
          chatId,
          cleanContentToSave,
          turnProvider,
          turnModel,
          finalMetadata,
          assistantMessageId,
          turnAttachments.length > 0 ? turnAttachments : undefined
        ).catch((saveErr) => {
          console.error('[AI_STREAM] Background assistant message save error:', saveErr);
        });
      } else {
        // If stream finished without any text or attachments produced (e.g. provider error occurred),
        // remove the empty placeholder assistant message from local UI state
        removeLocalMessage(chatId, assistantMessageId);
      }


    } catch (err: any) {
      if (activeVoiceSession) {
        activeVoiceSession.interrupt();
      }
      if (controller.signal.aborted) {
        console.log('[AI_STREAM] Generation cancelled by user.');
      } else {
        console.error('[AI_STREAM] Stream error:', err);
        setStreamError({ message: err.message || 'Stream processing failed' });
      }
    } finally {
      isTurnExecutingRef.current = false;
      setIsStreaming(false);
      setCurrentStreamingMsgId(null);
      abortControllerRef.current = null;
    }
  };

  const handleSendMessage = async (content: string, attachments?: ChatAttachment[]) => {
    if (!content.trim() && (!attachments || attachments.length === 0)) return;

    if (attachments && attachments.some((a) => a.status === 'uploading' || a.processing?.status === 'processing')) {
      console.warn('[CHAT_RUNTIME] Cannot send message while attachments are uploading or processing.');
      return;
    }

    const userMsg: ChatMessage = {
      role: 'user',
      content,
      attachments,
    };

    const currentMsgs = messages[chatId] || [];
    const nextHistory = [...currentMsgs, userMsg];

    // Optimistic zero-lag user message append with background asynchronous persistence
    addMessageOptimistic(chatId, userMsg);
    executeStream(content, attachments, nextHistory);
  };


  const handleStopStream = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      setIsStreaming(false);
      setCurrentStreamingMsgId(null);
    }
    PipelineVoiceSession.getActiveSession()?.interrupt();
  };

  return (
    <div className="flex-1 flex h-[calc(100vh-3.5rem)] h-[calc(100dvh-3.5rem)] overflow-hidden bg-[#FBF9F5] dark:bg-[#121212]">
      {/* Left / Main Chat Thread Container */}
      <div
        className={cn(
          'flex-1 flex flex-col min-w-0 transition-all duration-200 relative',
          (isWorkspaceOpen || isFileViewerOpen) && 'hidden lg:flex'
        )}
      >
        {/* Sticky Thread Header */}
        <div className="h-12 border-b border-[#E8E5E0] dark:border-[#2E2E2E] px-4 flex items-center justify-between bg-[#FBF9F5]/90 dark:bg-[#121212]/90 backdrop-blur-md shrink-0 z-10">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/chat"
              className="p-1.5 rounded-lg text-[#6B6B6B] hover:text-[#1A1A1A] dark:hover:text-[#E5E5E5] hover:bg-[#EFECE6] dark:hover:bg-[#2A2A2A] transition-colors md:hidden"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <h2 className="text-xs sm:text-sm font-semibold text-[#1A1A1A] dark:text-[#E5E5E5] truncate">
              {currentChat?.title || 'Conversation'}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            {/* Sources & Outputs Popover Button (ChatGPT-style reference) */}
            {(allConversationAttachments.length > 0 || chatArtifacts.length > 0) && (
              <div className="relative" ref={sourcesDropdownRef}>
                <button
                  type="button"
                  onClick={() => setShowSourcesDropdown(!showSourcesDropdown)}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white dark:bg-[#202020] border border-[#E8E5E0] dark:border-[#2E2E2E] hover:border-[#D97757]/60 text-xs font-medium text-[#1A1A1A] dark:text-[#E0E0E0] shadow-2xs hover:shadow-xs transition-all cursor-pointer"
                  title="Sources & Outputs"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-[#D97757]" />
                  <span>Files</span>
                  <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-[#EFECE6] dark:bg-[#2A2A2A] text-[#6B6B6B] dark:text-[#9E9E9E]">
                    {allConversationAttachments.length + chatArtifacts.length}
                  </span>
                </button>

                {showSourcesDropdown && (
                  <div className="absolute right-0 top-full mt-1.5 w-72 bg-white dark:bg-[#222222] border border-[#E8E5E0] dark:border-[#2E2E2E] rounded-2xl shadow-2xl p-3 z-50 text-xs space-y-3 animate-in fade-in zoom-in-95 duration-100">
                    {/* Outputs */}
                    {chatArtifacts.length > 0 && (
                      <div>
                        <div className="text-[10px] font-mono uppercase tracking-wider text-[#9E9E9E] mb-1.5 font-semibold">
                          Outputs ({chatArtifacts.length})
                        </div>
                        <div className="space-y-1 max-h-36 overflow-y-auto">
                          {chatArtifacts.map((art) => (
                            <button
                              key={art.id}
                              type="button"
                              onClick={() => {
                                openArtifact(art);
                                setShowSourcesDropdown(false);
                              }}
                              className="w-full flex items-center gap-2 p-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-left text-xs transition-colors cursor-pointer"
                            >
                              <Layers className="w-3.5 h-3.5 text-[#D97757] shrink-0" />
                              <span className="truncate flex-1 font-medium text-[#1A1A1A] dark:text-[#E5E5E5]">
                                {art.title || 'Generated Artifact'}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Sources */}
                    {allConversationAttachments.length > 0 && (
                      <div>
                        <div className="text-[10px] font-mono uppercase tracking-wider text-[#9E9E9E] mb-1.5 font-semibold">
                          Sources ({allConversationAttachments.length})
                        </div>
                        <div className="space-y-1 max-h-44 overflow-y-auto">
                          {allConversationAttachments.map((file: ChatAttachment) => {
                            const isPdf = file.mimeType === 'application/pdf' || file.name.endsWith('.pdf');
                            return (
                              <button
                                key={file.id}
                                type="button"
                                onClick={() => {
                                  openFileViewer(file, { allFiles: allConversationAttachments });
                                  setShowSourcesDropdown(false);
                                }}
                                className="w-full flex items-center gap-2 p-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-left text-xs transition-colors cursor-pointer"
                              >
                                {isPdf ? (
                                  <FileText className="w-3.5 h-3.5 text-red-500 shrink-0" />
                                ) : (
                                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                )}
                                <span className="truncate flex-1 text-[#1A1A1A] dark:text-[#E5E5E5]">
                                  {file.name}
                                </span>
                                <span className="text-[10px] font-mono text-[#888]">
                                  {formatFileSize(file.size)}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {chatArtifacts.length > 0 && !isWorkspaceOpen && (
              <button
                type="button"
                onClick={() => openArtifact(chatArtifacts[0])}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#D97757]/10 hover:bg-[#D97757]/20 text-[#D97757] text-xs font-semibold transition-all cursor-pointer shadow-xs"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Artifacts ({chatArtifacts.length})</span>
              </button>
            )}

            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#EFECE6] dark:bg-[#2A2A2A] text-[11px] font-mono text-[#6B6B6B] dark:text-[#9E9E9E]">
              <Zap className="w-3 h-3 text-[#D97757]" />
              <span className="capitalize">{activeProvider}</span>
              <span>/</span>
              <span className="truncate max-w-[140px]">{activeModel}</span>
            </div>
          </div>
        </div>

        {/* Scrollable Message List */}
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-6 relative"
        >
          <div className="max-w-3xl mx-auto space-y-4">
            {isLoadingMessages ? (
              <div className="flex flex-col items-center justify-center py-20 gap-3 text-xs text-[#6B6B6B] dark:text-[#9E9E9E]">
                <Loader2 className="w-5 h-5 animate-spin text-[#D97757]" />
                <span>Loading conversation history...</span>
              </div>
            ) : chatMessages.length === 0 ? (
              <div className="text-center py-20 text-xs text-[#6B6B6B] dark:text-[#9E9E9E]">
                Send a message to start this conversation.
              </div>
            ) : (
              chatMessages.map((msg: ChatMessage, index: number) => {
                const isThisMsgStreaming = isStreaming && msg.id === currentStreamingMsgId;
                const currentTree = trees[chatId];
                const siblings = msg.id && currentTree?.nodes[msg.id] ? getBranchSiblings(currentTree, msg.id) : [];
                const branchInfo = siblings.length > 1 ? {
                  current: siblings.findIndex((s) => s.id === msg.id) + 1,
                  total: siblings.length,
                } : undefined;

                const allChatAttachments = chatMessages.flatMap((m: any) => m.attachments || []);

                return (
                  <React.Fragment key={msg.id || index}>
                    <MessageItem
                      message={msg}
                      chatId={chatId}
                      allChatAttachments={allChatAttachments}
                      isStreaming={isThisMsgStreaming}
                      branchInfo={branchInfo}
                      onEdit={(newContent) => {
                        if (msg.id) {
                          ConversationController.getInstance().editUserMessage(chatId, msg.id, newContent);
                        }
                      }}
                      onRegenerate={() => {
                        if (msg.id) {
                          ConversationController.getInstance().regenerateAssistant(chatId, msg.id);
                        }
                      }}
                      onNavigateBranch={(direction) => {
                        if (msg.id) {
                          ConversationController.getInstance().navigateBranch(chatId, msg.id, direction);
                        }
                      }}
                      onShare={() => {
                        if (typeof navigator !== 'undefined' && navigator.clipboard) {
                          const url = `${window.location.origin}/chat/${chatId}`;
                          navigator.clipboard.writeText(url);
                        }
                      }}
                      onDelete={() => msg.id && deleteMessage(chatId, msg.id)}
                    />
                  </React.Fragment>
                );
              })
            )}

            {/* Any standalone conversation artifacts not attached to any message */}
            {unattachedArtifacts.length > 0 && (
              <div className="pl-10 space-y-2">
                {unattachedArtifacts.map((art: ConversationArtifact) => (
                  <ArtifactCard key={`unattached-${art.id}`} artifact={art} />
                ))}
              </div>
            )}

            {/* Bottom Sentinel for Intersection & Auto-scroll */}
            <div ref={bottomSentinelRef} className="h-px w-full" />

            {/* Error Banner */}
            {streamError && (
              <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-900 dark:text-amber-200 text-xs space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 flex-1 min-w-0">
                    <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="flex-1 min-w-0">
                      <div className="font-semibold text-sm">
                        {streamError.code === 'MODEL_NOT_AVAILABLE' ? 'Model Unavailable' : 'Generation Interrupted'}
                      </div>
                      <div className="mt-0.5 opacity-90">{streamError.message}</div>
                      {streamError.code && (
                        <div className="font-mono text-[10px] opacity-60 mt-0.5">Code: {streamError.code}</div>
                      )}
                    </div>
                  </div>
                  {streamError.retryable && (
                    <button
                      type="button"
                      onClick={() => {
                        const lastUserMsg = [...chatMessages].reverse().find((m: ChatMessage) => m.role === 'user');
                        if (lastUserMsg) executeStream(lastUserMsg.content, lastUserMsg.attachments);
                      }}
                      className="flex items-center gap-1 px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-medium cursor-pointer shadow-xs transition-colors shrink-0"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Retry</span>
                    </button>
                  )}
                </div>

                {/* Available alternative model chips when model is unavailable */}
                {streamError.code === 'MODEL_NOT_AVAILABLE' && (
                  <div className="pt-2 border-t border-amber-500/20">
                    <div className="text-[11px] font-medium text-amber-800 dark:text-amber-300 mb-1.5">
                      Choose an available {providers[activeProvider]?.name || activeProvider} model:
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(providers[activeProvider]?.models || [])
                        .filter((m: any) => m.id !== activeModel && m.availability !== 'unavailable')
                        .map((m: any) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              updateChatModel(chatId, activeProvider, m.id);
                              setSelectedModel(m.id);
                              setStreamError(null);
                              const lastUserMsg = [...chatMessages].reverse().find((msg: ChatMessage) => msg.role === 'user');
                              if (lastUserMsg) {
                                executeStream(lastUserMsg.content, lastUserMsg.attachments);
                              }
                            }}
                            className="px-2.5 py-1 rounded-lg bg-amber-600/15 hover:bg-amber-600/25 text-amber-900 dark:text-amber-100 font-medium border border-amber-500/30 transition-colors cursor-pointer text-[11px]"
                          >
                            {m.name || m.id}
                          </button>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>


        {/* Floating "↓ New response" button */}
        {showNewResponseButton && (
          <div className="absolute bottom-24 right-8 z-20 animate-in fade-in slide-in-from-bottom-2 duration-150">
            <button
              type="button"
              onClick={() => scrollToBottom(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#D97757] hover:bg-[#c2684b] text-white text-xs font-semibold shadow-md transition-transform hover:scale-105 cursor-pointer"
            >
              <ArrowDown className="w-3.5 h-3.5" />
              <span>New response</span>
            </button>
          </div>
        )}

        {/* Bottom Sticky Composer */}
        <div className="relative z-20 border-t border-[#E8E5E0] dark:border-[#2E2E2E] p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-[#FBF9F5]/90 dark:bg-[#121212]/90 backdrop-blur-md shrink-0">
          <div className="max-w-3xl mx-auto">
            <ChatBox
              chatId={chatId}
              isStreaming={isStreaming}
              onSendMessage={handleSendMessage}
              onStopStreaming={handleStopStream}
              messagesHistory={chatMessages.map((m: ChatMessage) => ({
                role: m.role,
                content: m.content,
              }))}
            />
          </div>
        </div>
      </div>

      {/* Right / Split Screen Artifact Workspace */}
      <ArtifactWorkspace />

      {/* Right / Split Screen Document & File Viewer Panel */}
      <DocumentViewerPanel />
    </div>
  );
}
