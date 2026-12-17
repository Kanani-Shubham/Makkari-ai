/**
 * Makkari Unified Conversation Controller
 *
 * Coordinates all conversation operations (Text, Realtime Voice turns, Sibling Branching,
 * In-place User Edits, Assistant Regenerations, and Read Aloud audio playback)
 * against a single authoritative ConversationTree state.
 */

import {
  ConversationNode,
  ConversationTree,
  getActivePath,
  appendNode,
  forkUserSibling,
  forkAssistantSibling,
  navigateSiblingBranch,
  generateUUID,
} from './conversation-tree';
import { ChatAttachment, ProviderId } from '@/lib/ai/types';
import { useChatStore } from '@/lib/store/use-chat-store';
import { useModelStore } from '@/lib/store/use-model-store';
import { useSettingsStore } from '@/lib/store/use-settings-store';
import { BrowserVoiceAdapter } from '@/lib/ai/voice/browser-voice-adapter';
import { ResponseSanitizer } from '@/lib/ai/stream/response-sanitizer';

export interface SendMessageOptions {
  attachments?: ChatAttachment[];
  metadata?: Record<string, unknown>;
  clientMessageId?: string;
  voiceSessionId?: string;
  isVoiceTurn?: boolean;
  onDelta?: (delta: string) => void;
  onComplete?: () => void;
}

export class ConversationController {
  private static instance: ConversationController | null = null;

  // Active streaming state
  private activeGenerationId: string | null = null;
  private activeAbortController: AbortController | null = null;
  private currentChatId: string | null = null;

  // Standalone message audio playback state
  private currentAudio: HTMLAudioElement | null = null;
  private currentPlayingMessageId: string | null = null;
  private audioCallbacks: Map<string, (isPlaying: boolean) => void> = new Map();

  private constructor() {}

  public static getInstance(): ConversationController {
    if (!ConversationController.instance) {
      ConversationController.instance = new ConversationController();
    }
    return ConversationController.instance;
  }

  public getActiveGenerationId(): string | null {
    return this.activeGenerationId;
  }

  public getPlayingMessageId(): string | null {
    return this.currentPlayingMessageId;
  }

  public onAudioPlaybackChange(messageId: string, callback: (isPlaying: boolean) => void): () => void {
    this.audioCallbacks.set(messageId, callback);
    return () => {
      this.audioCallbacks.delete(messageId);
    };
  }

  private notifyAudioState(messageId: string | null, isPlaying: boolean) {
    if (messageId && this.audioCallbacks.has(messageId)) {
      this.audioCallbacks.get(messageId)?.(isPlaying);
    }
  }

  /**
   * 1. Send Normal Typed User Text
   */
  public async sendText(
    chatId: string,
    content: string,
    options: SendMessageOptions = {}
  ): Promise<string> {
    if (!content.trim() && (!options.attachments || options.attachments.length === 0)) {
      return '';
    }

    const clientMsgId = options.clientMessageId || `cm_${generateUUID()}`;
    const { selectedProvider, selectedModel } = useModelStore.getState();

    // 1. Optimistically append user turn to chat store
    const userNodeData: Omit<ConversationNode, 'id' | 'parentId' | 'branchGroupId' | 'branchIndex' | 'createdAt'> = {
      clientMessageId: clientMsgId,
      role: 'user',
      content: content.trim(),
      status: 'completed',
      syncStatus: 'optimistic',
      modelId: selectedModel,
      providerId: selectedProvider,
      attachments: options.attachments,
      metadata: options.metadata,
    };

    const store = useChatStore.getState();
    const userMsgId = await store.addMessageNode(chatId, userNodeData);

    // 2. Trigger generation of assistant response
    this.executeStreamGeneration(
      chatId,
      content.trim(),
      options.attachments,
      undefined,
      undefined,
      options.onDelta,
      options.onComplete,
      options.isVoiceTurn
    );

    return userMsgId;
  }

  /**
   * 2. Send Realtime Voice Turn
   * Enforces the Realtime Persistence Contract:
   * Finalized speech turns create exactly ONE user turn with clientMessageId.
   */
  public async sendVoiceTurn(
    chatId: string,
    finalTranscript: string,
    clientMessageId?: string,
    voiceSessionId?: string,
    onDelta?: (delta: string) => void,
    onComplete?: () => void,
    extraMetadata?: Record<string, unknown>
  ): Promise<string> {
    if (!finalTranscript.trim()) return '';

    const clientMsgId = clientMessageId || `vcm_${generateUUID()}`;
    const metadata: Record<string, unknown> = {
      inputMode: 'voice',
      voiceSessionId: voiceSessionId || `vsession_${Date.now()}`,
      ...(extraMetadata || {}),
    };

    return this.sendText(chatId, finalTranscript.trim(), {
      clientMessageId: clientMsgId,
      metadata,
      voiceSessionId,
      isVoiceTurn: true,
      onDelta,
      onComplete,
    });
  }

  /**
   * 3. Sibling User Edit
   * Creates a sibling user node under the same parent node, forks a new descendant branch,
   * and regenerates the assistant response on the new branch.
   * Invariant: Historical nodes and subtrees are NEVER mutated or deleted.
   */
  public async editUserMessage(
    chatId: string,
    targetUserNodeId: string,
    newContent: string
  ): Promise<string> {
    if (!newContent.trim()) return '';

    this.cancelGeneration(chatId);

    const clientMsgId = `edit_${generateUUID()}`;
    const store = useChatStore.getState();

    const newUserNodeId = await store.forkUserMessage(chatId, targetUserNodeId, newContent.trim(), clientMsgId);

    // Regenerate stream on the new branch
    this.executeStreamGeneration(chatId, newContent.trim());

    return newUserNodeId;
  }

  /**
   * 4. Assistant Regeneration
   * Creates a sibling assistant variant with its own branchGroupId.
   * Invariant: Prior assistant variants and historical turns remain intact.
   */
  public async regenerateAssistant(
    chatId: string,
    targetAssistantNodeId: string
  ): Promise<string> {
    this.cancelGeneration(chatId);

    const generationId = `gen_${generateUUID()}`;
    const { selectedProvider, selectedModel } = useModelStore.getState();
    const store = useChatStore.getState();

    const newAssistantNodeId = await store.forkAssistantMessage(
      chatId,
      targetAssistantNodeId,
      generationId,
      selectedModel,
      selectedProvider
    );

    // Find the prompt (parent node of the assistant)
    const tree = store.trees[chatId];
    const assistantNode = tree?.nodes[targetAssistantNodeId];
    const promptNode = assistantNode?.parentId ? tree.nodes[assistantNode.parentId] : null;

    this.executeStreamGeneration(
      chatId,
      promptNode?.content || '',
      promptNode?.attachments,
      newAssistantNodeId,
      generationId
    );

    return newAssistantNodeId;
  }

  /**
   * 5. Navigate Sibling Branch (< 1/2 >)
   * Switches active branch index for the sibling group and updates the active leaf.
   */
  public navigateBranch(chatId: string, nodeId: string, direction: 'prev' | 'next'): void {
    const store = useChatStore.getState();
    store.navigateBranch(chatId, nodeId, direction);
  }

  /**
   * 6. Cancel Active Generation
   * Marks generation cancelled, invalidates generationId, and aborts stream reader.
   */
  public cancelGeneration(chatId?: string): void {
    if (this.activeAbortController) {
      this.activeAbortController.abort();
      this.activeAbortController = null;
    }

    if (this.activeGenerationId && this.currentChatId) {
      const store = useChatStore.getState();
      store.markGenerationCancelled(this.currentChatId, this.activeGenerationId);
    }

    this.activeGenerationId = null;
    this.currentChatId = null;
    useChatStore.getState().setIsStreaming(false);
  }

  /**
   * 7. Read Aloud / Play Assistant Audio (Private Cached TTS)
   */
  public async playMessageAudio(messageId: string, text: string): Promise<void> {
    // If clicking on already playing message, pause/stop it
    if (this.currentPlayingMessageId === messageId && this.currentAudio) {
      this.stopMessageAudio();
      return;
    }

    // Stop any existing audio first
    this.stopMessageAudio();

    if (!text.trim()) return;

    const { voiceId, voiceSpeed } = useSettingsStore.getState();
    this.currentPlayingMessageId = messageId;
    this.notifyAudioState(messageId, true);

    try {
      const { customKeys } = useModelStore.getState();
      const customApiKey = customKeys['openai'];

      const res = await fetch('/api/voice/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messageId,
          text,
          voice: voiceId || 'marin',
          speed: voiceSpeed || 1.05,
          customApiKey,
        }),
      });

      if (!res.ok) {
        throw new Error(`TTS synthesis returned ${res.status}`);
      }

      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('audio')) {
        const audioBlob = await res.blob();
        const audioUrl = URL.createObjectURL(audioBlob);
        const audio = new Audio(audioUrl);
        this.currentAudio = audio;

        audio.onended = () => {
          URL.revokeObjectURL(audioUrl);
          this.currentAudio = null;
          this.currentPlayingMessageId = null;
          this.notifyAudioState(messageId, false);
        };

        audio.onerror = () => {
          URL.revokeObjectURL(audioUrl);
          this.currentAudio = null;
          this.currentPlayingMessageId = null;
          this.notifyAudioState(messageId, false);
        };

        await audio.play();
      } else {
        // Fallback to browser synthesis configured with exact voice profile
        const data = await res.json().catch(() => ({}));
        if (data.fallback && typeof window !== 'undefined' && 'speechSynthesis' in window) {
          const utterance = new SpeechSynthesisUtterance(data.text || text);
          BrowserVoiceAdapter.configureUtterance(utterance, voiceId || 'marin', voiceSpeed || 1.05);
          utterance.onend = () => {
            this.currentPlayingMessageId = null;
            this.notifyAudioState(messageId, false);
          };
          utterance.onerror = () => {
            this.currentPlayingMessageId = null;
            this.notifyAudioState(messageId, false);
          };
          window.speechSynthesis.speak(utterance);
        } else {
          this.currentPlayingMessageId = null;
          this.notifyAudioState(messageId, false);
        }
      }
    } catch (err) {
      console.warn('[CONVERSATION_CONTROLLER] TTS playback error:', err);
      this.currentPlayingMessageId = null;
      this.notifyAudioState(messageId, false);
    }
  }

  public stopMessageAudio(): void {
    if (this.currentAudio) {
      try {
        this.currentAudio.pause();
        this.currentAudio.src = '';
      } catch {}
      this.currentAudio = null;
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }

    if (this.currentPlayingMessageId) {
      const prevId = this.currentPlayingMessageId;
      this.currentPlayingMessageId = null;
      this.notifyAudioState(prevId, false);
    }
  }

  /**
   * Internal Stream Execution Engine
   * Enforces generationId checks, monotonic state transitions, and server delta appending.
   */
  private async executeStreamGeneration(
    chatId: string,
    prompt: string,
    attachments?: ChatAttachment[],
    existingAssistantNodeId?: string,
    preallocatedGenerationId?: string,
    onDelta?: (delta: string) => void,
    onComplete?: () => void,
    isVoiceTurn?: boolean
  ): Promise<void> {
    this.cancelGeneration(chatId);

    const generationId = preallocatedGenerationId || `gen_${generateUUID()}`;
    const controller = new AbortController();

    this.activeGenerationId = generationId;
    this.activeAbortController = controller;
    this.currentChatId = chatId;

    const { selectedProvider, selectedModel } = useModelStore.getState();
    const store = useChatStore.getState();
    store.setIsStreaming(true);

    let assistantNodeId = existingAssistantNodeId;

    if (!assistantNodeId) {
      // Create optimistic streaming assistant node
      const astNodeData: Omit<ConversationNode, 'id' | 'parentId' | 'branchGroupId' | 'branchIndex' | 'createdAt'> = {
        generationId,
        role: 'assistant',
        content: '',
        status: 'streaming',
        syncStatus: 'optimistic',
        modelId: selectedModel,
        providerId: selectedProvider,
      };

      assistantNodeId = await store.addMessageNode(chatId, astNodeData);
    }

    // Build context history from activePath only
    const tree = store.trees[chatId] || { chatId, nodes: {}, rootNodeId: null, activeLeafNodeId: null };
    const activeNodes = getActivePath(tree);

    const historyPayload = activeNodes
      .filter((n) => n.id !== assistantNodeId && n.content.trim().length > 0)
      .map((n) => ({
        role: n.role,
        content: n.content,
      }));

    try {
      const res = await fetch('/api/chat/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          chatId,
          messages: historyPayload,
          providerId: selectedProvider,
          modelId: selectedModel,
          attachments,
          inputMode: isVoiceTurn ? 'voice' : 'text',
        }),
      });

      if (!res.ok || !res.body) {
        throw new Error(`Chat stream responded with status ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulatedText = '';

      while (true) {
        // Generation Guard: Check if generation was cancelled
        if (this.activeGenerationId !== generationId || controller.signal.aborted) {
          console.log(`[STREAM] Stale generation ${generationId} aborted — discarding chunks.`);
          reader.cancel();
          break;
        }

        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) continue;
          const payload = trimmed.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;

          try {
            const chunk = JSON.parse(payload);
            let delta = '';

            if (chunk.protocolVersion === 1 && chunk.event) {
              if (chunk.event.type === 'TEXT_DELTA' && typeof chunk.event.delta === 'string') {
                delta = chunk.event.delta;
              }
            } else if (chunk.type === 'text' && typeof chunk.content === 'string') {
              delta = chunk.content;
            } else if (typeof chunk.delta === 'string') {
              delta = chunk.delta;
            } else if (typeof chunk.text === 'string') {
              delta = chunk.text;
            }

            if (delta && this.activeGenerationId === generationId) {
              accumulatedText += delta;
              store.appendAssistantDelta(chatId, assistantNodeId, generationId, delta);
              onDelta?.(delta);
            }
          } catch {}
        }
      }

      if (this.activeGenerationId === generationId && !controller.signal.aborted) {
        const cleanContent = ResponseSanitizer.sanitizeVisibleContent(accumulatedText);
        if (cleanContent.trim().length > 0) {
          store.completeAssistantGeneration(
            chatId,
            assistantNodeId,
            generationId,
            cleanContent,
            selectedProvider,
            selectedModel
          );
          onComplete?.();
        } else {
          store.failAssistantGeneration(chatId, assistantNodeId, generationId, 'No response generated');
        }
      }
    } catch (err: any) {
      if (controller.signal.aborted || this.activeGenerationId !== generationId) {
        console.log(`[STREAM] Generation ${generationId} cancelled cleanly.`);
      } else {
        console.error('[STREAM] Generation error:', err);
        store.failAssistantGeneration(chatId, assistantNodeId, generationId, err.message || 'Stream failed');
      }
    } finally {
      if (this.activeGenerationId === generationId) {
        this.activeGenerationId = null;
        this.activeAbortController = null;
        this.currentChatId = null;
        store.setIsStreaming(false);
      }
    }
  }
}
