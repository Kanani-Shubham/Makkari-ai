import { create } from 'zustand';
import { ChatMessage, ProviderId, ChatAttachment } from '@/lib/ai/types';
import { generateChatTitle } from '@/lib/ai/title-generator';
import {
  ConversationNode,
  ConversationTree,
  getActivePath,
  appendNode,
  forkUserSibling,
  forkAssistantSibling,
  navigateSiblingBranch,
  generateUUID,
} from '@/lib/ai/runtime/conversation-tree';
import { ResponseSanitizer } from '@/lib/ai/stream/response-sanitizer';

export { generateUUID };

export interface ChatThread {
  id: string;
  title: string;
  providerId: ProviderId;
  modelId: string;
  pinnedAt: string | null;
  isPinned: boolean;
  titleSource?: 'auto' | 'user';
  createdAt: string;
  updatedAt: string;
}

export interface TimelineGroupedChats {
  pinned: ChatThread[];
  today: ChatThread[];
  yesterday: ChatThread[];
  previous7Days: ChatThread[];
  older: ChatThread[];
}

export function groupChatsByTimeline(chats: ChatThread[]): TimelineGroupedChats {
  const pinned: ChatThread[] = [];
  const today: ChatThread[] = [];
  const yesterday: ChatThread[] = [];
  const previous7Days: ChatThread[] = [];
  const older: ChatThread[] = [];

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
  const startOf7DaysAgo = startOfToday - 7 * 24 * 60 * 60 * 1000;

  for (const chat of chats) {
    if (chat.pinnedAt !== null || chat.isPinned) {
      pinned.push(chat);
      continue;
    }

    const chatTime = new Date(chat.updatedAt || chat.createdAt).getTime();

    if (chatTime >= startOfToday) {
      today.push(chat);
    } else if (chatTime >= startOfYesterday) {
      yesterday.push(chat);
    } else if (chatTime >= startOf7DaysAgo) {
      previous7Days.push(chat);
    } else {
      older.push(chat);
    }
  }

  return { pinned, today, yesterday, previous7Days, older };
}

interface ChatStoreState {
  activeChatId: string | null;
  chats: ChatThread[];
  trees: Record<string, ConversationTree>;
  messages: Record<string, ChatMessage[]>; // Derived activePath view for UI
  isStreaming: boolean;
  streamingContent: string;
  streamingReasoning: string;
  reasoningStartTime: number | null;
  reasoningDurationMs: number | null;
  systemPrompt: string;
  isLoadingChats: boolean;
  isLoadingMessages: boolean;
  activeAbortController: AbortController | null;
  pinErrorMessage: string | null;

  // Actions
  setPinErrorMessage: (msg: string | null) => void;
  setActiveChat: (chatId: string | null) => void;
  loadChatsFromSupabase: (force?: boolean) => Promise<void>;
  loadMessagesFromSupabase: (chatId: string) => Promise<void>;
  createNewChat: (providerId: ProviderId, modelId: string, initialTitle?: string) => Promise<string>;
  createNewChatOptimistic: (providerId?: ProviderId, modelId?: string, initialTitle?: string) => string;
  addMessageOptimistic: (chatId: string, message: ChatMessage) => string;

  // Tree & Message Operations
  addMessageNode: (
    chatId: string,
    nodeData: Omit<ConversationNode, 'id' | 'parentId' | 'branchGroupId' | 'branchIndex' | 'createdAt'> & {
      id?: string;
      createdAt?: string;
    }
  ) => Promise<string>;
  forkUserMessage: (
    chatId: string,
    targetUserNodeId: string,
    newContent: string,
    clientMessageId?: string
  ) => Promise<string>;
  forkAssistantMessage: (
    chatId: string,
    targetAssistantNodeId: string,
    generationId: string,
    modelId?: string,
    providerId?: string
  ) => Promise<string>;
  navigateBranch: (chatId: string, nodeId: string, direction: 'prev' | 'next') => void;
  appendAssistantDelta: (chatId: string, nodeId: string, generationId: string, delta: string) => void;
  completeAssistantGeneration: (
    chatId: string,
    nodeId: string,
    generationId: string,
    fullContent: string,
    providerId?: ProviderId,
    modelId?: string,
    metadata?: Record<string, unknown>
  ) => Promise<void>;
  failAssistantGeneration: (chatId: string, nodeId: string, generationId: string, error: string) => void;
  markGenerationCancelled: (chatId: string, generationId: string) => void;

  // Legacy compatibility helpers
  addMessage: (chatId: string, message: ChatMessage) => Promise<string>;
  upsertMessage: (chatId: string, message: ChatMessage) => void;
  updateStreamingMessage: (chatId: string, messageId: string, updates: Partial<ChatMessage>) => void;
  saveAssistantMessage: (
    chatId: string,
    content: string,
    providerId?: ProviderId,
    modelId?: string,
    metadata?: Record<string, unknown>,
    messageId?: string,
    attachments?: ChatAttachment[]
  ) => Promise<void>;
  deleteMessage: (chatId: string, messageId: string) => Promise<void>;
  removeLocalMessage: (chatId: string, messageId: string) => void;
  togglePinChat: (chatId: string) => Promise<void>;
  deleteChat: (chatId: string) => Promise<void>;
  renameChat: (chatId: string, newTitle: string) => Promise<void>;
  updateChatModel: (chatId: string, providerId: ProviderId, modelId: string) => Promise<void>;
  setIsStreaming: (streaming: boolean) => void;
  setStreamingContent: (content: string) => void;
  setStreamingReasoning: (reasoning: string) => void;
  setSystemPrompt: (prompt: string) => void;
  abortCurrentStream: () => void;
  setActiveAbortController: (ctrl: AbortController | null) => void;
}

function nodeToChatMessage(node: ConversationNode): ChatMessage {
  return {
    id: node.id,
    role: node.role,
    content: node.content,
    model_id: node.modelId,
    provider_id: node.providerId as ProviderId | undefined,
    attachments: node.attachments,
    metadata: {
      ...node.metadata,
      parentId: node.parentId,
      branchGroupId: node.branchGroupId,
      branchIndex: node.branchIndex,
      clientMessageId: node.clientMessageId,
      generationId: node.generationId,
      status: node.status,
    },
    created_at: node.createdAt,
  };
}

let inFlightLoadChats: Promise<void> | null = null;
let lastChatsLoadTime = 0;

export const useChatStore = create<ChatStoreState>((set, get) => ({
  activeChatId: null,
  chats: [],
  trees: {},
  messages: {},
  isStreaming: false,
  streamingContent: '',
  streamingReasoning: '',
  reasoningStartTime: null,
  reasoningDurationMs: null,
  systemPrompt: '',
  isLoadingChats: false,
  isLoadingMessages: false,
  activeAbortController: null,
  pinErrorMessage: null,

  setPinErrorMessage: (msg) => set({ pinErrorMessage: msg }),
  setActiveChat: (chatId) => set({ activeChatId: chatId }),

  abortCurrentStream: () => {
    const { activeAbortController } = get();
    if (activeAbortController) {
      activeAbortController.abort();
      set({ activeAbortController: null, isStreaming: false });
    }
  },

  setActiveAbortController: (ctrl) => set({ activeAbortController: ctrl }),

  // 1. Fetch all chats from Supabase (with deduplication & TTL caching)
  loadChatsFromSupabase: async (force = false) => {
    if (!force && inFlightLoadChats) {
      return inFlightLoadChats;
    }
    if (!force && Date.now() - lastChatsLoadTime < 15000 && get().chats.length > 0) {
      return;
    }
    inFlightLoadChats = (async () => {
      set({ isLoadingChats: true });
      try {
        const res = await fetch('/api/chats');
        if (res.ok) {
          const contentType = res.headers.get('content-type') || '';
          if (contentType.includes('application/json')) {
            const data = await res.json();
            if (Array.isArray(data.chats)) {
              const normalizedChats: ChatThread[] = data.chats.map((c: any) => ({
                ...c,
                pinnedAt: c.pinnedAt ?? (c.isPinned ? new Date().toISOString() : null),
                isPinned: c.pinnedAt !== null || !!c.isPinned,
                titleSource: c.titleSource || 'auto',
              }));
              set({ chats: normalizedChats });
              lastChatsLoadTime = Date.now();
            }
          }
        }
      } catch (err) {
        console.error('[CHAT_STORE] Error loading conversations from Supabase:', err);
      } finally {
        set({ isLoadingChats: false });
        inFlightLoadChats = null;
      }
    })();
    return inFlightLoadChats;
  },

  // 2. Fetch messages & build ConversationTree from Supabase
  loadMessagesFromSupabase: async (chatId: string) => {
    if (!chatId) return;
    set({ isLoadingMessages: true });
    try {
      const res = await fetch(`/api/chats/${chatId}/messages`);
      if (res.ok) {
        const contentType = res.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
          const data = await res.json();
          if (Array.isArray(data.messages)) {
            const nodes: Record<string, ConversationNode> = {};
            let rootNodeId: string | null = null;
            let lastNodeId: string | null = null;

            // Deduplicate incoming raw rows
            const uniqueMessages: any[] = [];
            const seenIds = new Set<string>();
            data.messages.forEach((m: any) => {
              const msgId = m.id || generateUUID();
              if (!seenIds.has(msgId)) {
                seenIds.add(msgId);
                uniqueMessages.push({ ...m, id: msgId });
              }
            });

            uniqueMessages.forEach((m: any, idx: number) => {
              const rawParent = m.metadata?.parentId ?? (idx > 0 ? uniqueMessages[idx - 1].id : null);
              const safeParentId = rawParent && rawParent !== m.id ? rawParent : null;

              const node: ConversationNode = {
                id: m.id,
                clientMessageId: m.metadata?.clientMessageId,
                generationId: m.metadata?.generationId,
                parentId: safeParentId,
                branchGroupId: m.metadata?.branchGroupId || null,
                branchIndex: Number(m.metadata?.branchIndex || 0),
                role: m.role || 'user',
                content: m.content || '',
                status: m.metadata?.status || 'completed',
                syncStatus: 'persisted',
                modelId: m.model_id || m.modelId,
                providerId: m.provider_id || m.providerId,
                attachments: m.attachments,
                metadata: m.metadata,
                createdAt: m.created_at || m.createdAt || new Date().toISOString(),
              };

              nodes[node.id] = node;
              if (idx === 0) rootNodeId = node.id;
              lastNodeId = node.id;
            });

            const tree: ConversationTree = {
              chatId,
              nodes,
              rootNodeId,
              activeLeafNodeId: lastNodeId,
            };

            const activePathNodes = getActivePath(tree);
            const activePathMessages = activePathNodes.map(nodeToChatMessage);

            set((state) => {
              // Guard: If currently streaming or turn is executing for this chat, never clobber optimistic state!
              if (state.isStreaming && state.activeChatId === chatId) {
                return state;
              }
              const currentLocalMessages = state.messages[chatId] || [];
              if (currentLocalMessages.length > 0 && activePathMessages.length === 0) {
                return state;
              }
              return {
                trees: { ...state.trees, [chatId]: tree },
                messages: { ...state.messages, [chatId]: activePathMessages },
              };
            });
          }
        }
      }
    } catch (err) {
      console.error('[CHAT_STORE] Error loading messages for chat:', chatId, err);
    } finally {
      set({ isLoadingMessages: false });
    }
  },

  // 3a. Optimistic New Chat Creation (Instant UI Navigation, Background Persistence)
  createNewChatOptimistic: (providerId = 'gemini', modelId = 'gemini-2.0-flash', initialTitle = 'New Conversation') => {
    const tempId = generateUUID();
    const newChat: ChatThread = {
      id: tempId,
      title: initialTitle,
      providerId,
      modelId,
      pinnedAt: null,
      isPinned: false,
      titleSource: 'auto',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    set((state) => ({
      chats: [newChat, ...state.chats],
      activeChatId: tempId,
      trees: {
        ...state.trees,
        [tempId]: {
          chatId: tempId,
          nodes: {},
          rootNodeId: null,
          activeLeafNodeId: null,
        },
      },
      messages: {
        ...state.messages,
        [tempId]: [],
      },
    }));

    // Background asynchronous persistence without blocking UI navigation
    fetch('/api/chats', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: tempId,
        title: initialTitle,
        providerId,
        modelId,
      }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.chat) {
          set((state) => ({
            chats: state.chats.map((c) =>
              c.id === tempId
                ? {
                    ...data.chat,
                    pinnedAt: data.chat.pinnedAt ?? null,
                    isPinned: data.chat.pinnedAt !== null || !!data.chat.isPinned,
                  }
                : c
            ),
          }));
        }
      })
      .catch((err) => {
        console.error('[CHAT_STORE] Background chat insert error:', err);
      });

    return tempId;
  },

  // 3b. Create New Chat in Supabase
  createNewChat: async (providerId = 'gemini', modelId = 'gemini-1.5-flash', initialTitle = 'New Conversation') => {
    const tempId = generateUUID();
    const newChat: ChatThread = {
      id: tempId,
      title: initialTitle,
      providerId,
      modelId,
      pinnedAt: null,
      isPinned: false,
      titleSource: 'auto',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    set((state) => ({
      chats: [newChat, ...state.chats],
      activeChatId: tempId,
      trees: {
        ...state.trees,
        [tempId]: {
          chatId: tempId,
          nodes: {},
          rootNodeId: null,
          activeLeafNodeId: null,
        },
      },
      messages: {
        ...state.messages,
        [tempId]: [],
      },
    }));

    try {
      const res = await fetch('/api/chats', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: tempId,
          title: initialTitle,
          providerId,
          modelId,
        }),
      });

      if (res.ok) {
        const contentType = res.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
          const data = await res.json();
          if (data.chat) {
            set((state) => ({
              chats: state.chats.map((c) =>
                c.id === tempId
                  ? {
                      ...data.chat,
                      pinnedAt: data.chat.pinnedAt ?? null,
                      isPinned: data.chat.pinnedAt !== null || !!data.chat.isPinned,
                    }
                  : c
              ),
              activeChatId: data.chat.id,
            }));
            return data.chat.id;
          }
        }
      }
    } catch (err) {
      console.error('[CHAT_STORE] Failed to insert new chat in Supabase:', err);
    }

    return tempId;
  },

  // 4. Add Message Node to Conversation Tree
  addMessageNode: async (chatId, nodeData) => {
    const currentTree = get().trees[chatId] || {
      chatId,
      nodes: {},
      rootNodeId: null,
      activeLeafNodeId: null,
    };

    // Client-side idempotency check
    if (nodeData.clientMessageId) {
      const existing = Object.values(currentTree.nodes).find(
        (n) => n.clientMessageId === nodeData.clientMessageId
      );
      if (existing) {
        return existing.id;
      }
    }

    const { newTree, newNodeId } = appendNode(currentTree, nodeData);
    const activePathMessages = getActivePath(newTree).map(nodeToChatMessage);

    set((state) => ({
      trees: { ...state.trees, [chatId]: newTree },
      messages: { ...state.messages, [chatId]: activePathMessages },
    }));

    // Server-side persist: Non-blocking asynchronous persistence for immediate user messages
    // so LLM generation starts with zero network waiting.
    if (nodeData.role === 'user' || (nodeData.status === 'completed' && nodeData.role === 'assistant' && nodeData.content.trim().length > 0)) {
      const persistPromise = fetch(`/api/chats/${chatId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: newNodeId,
          role: nodeData.role,
          content: nodeData.content,
          modelId: nodeData.modelId,
          providerId: nodeData.providerId,
          attachments: nodeData.attachments,
          metadata: {
            ...nodeData.metadata,
            clientMessageId: nodeData.clientMessageId,
            parentId: newTree.nodes[newNodeId].parentId,
            branchGroupId: newTree.nodes[newNodeId].branchGroupId,
            branchIndex: newTree.nodes[newNodeId].branchIndex,
          },
        }),
      }).then(async (res) => {
        if (res.ok) {
          // Auto title generation if first user message
          const currentChat = get().chats.find((c) => c.id === chatId);
          if (
            currentChat &&
            currentChat.titleSource !== 'user' &&
            (currentChat.title === 'New Chat' || currentChat.title === 'New Conversation') &&
            nodeData.role === 'user' &&
            nodeData.content.trim()
          ) {
            const autoTitle = generateChatTitle(nodeData.content);
            get().renameChat(chatId, autoTitle);
          }
        }
      }).catch((err) => {
        console.error('[CHAT_STORE] Error saving node to Supabase in background:', err);
      });

      // Avoid unhandled rejection while letting caller proceed immediately
      persistPromise.catch(() => {});
    }

    return newNodeId;
  },

  // 5. Fork User Sibling (In-place user edit)
  forkUserMessage: async (chatId, targetUserNodeId, newContent, clientMessageId) => {
    const currentTree = get().trees[chatId];
    if (!currentTree) throw new Error(`Chat tree not found: ${chatId}`);

    const { newTree, newNodeId: newUserNodeId } = forkUserSibling(
      currentTree,
      targetUserNodeId,
      newContent,
      clientMessageId
    );

    const activePathMessages = getActivePath(newTree).map(nodeToChatMessage);

    set((state) => ({
      trees: { ...state.trees, [chatId]: newTree },
      messages: { ...state.messages, [chatId]: activePathMessages },
    }));

    const newNode = newTree.nodes[newUserNodeId];

    // Server-side persist new user variant
    try {
      await fetch(`/api/chats/${chatId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: newUserNodeId,
          role: 'user',
          content: newContent,
          modelId: newNode.modelId,
          providerId: newNode.providerId,
          metadata: {
            clientMessageId: newNode.clientMessageId,
            parentId: newNode.parentId,
            branchGroupId: newNode.branchGroupId,
            branchIndex: newNode.branchIndex,
          },
        }),
      });
    } catch (err) {
      console.error('[CHAT_STORE] Error persisting user fork:', err);
    }

    return newUserNodeId;
  },

  // 6. Fork Assistant Sibling (Regeneration)
  forkAssistantMessage: async (chatId, targetAssistantNodeId, generationId, modelId, providerId) => {
    const currentTree = get().trees[chatId];
    if (!currentTree) throw new Error(`Chat tree not found: ${chatId}`);

    const { newTree, newNodeId: newAssistantNodeId } = forkAssistantSibling(
      currentTree,
      targetAssistantNodeId,
      generationId,
      modelId,
      providerId
    );

    const activePathMessages = getActivePath(newTree).map(nodeToChatMessage);

    set((state) => ({
      trees: { ...state.trees, [chatId]: newTree },
      messages: { ...state.messages, [chatId]: activePathMessages },
    }));

    return newAssistantNodeId;
  },

  // 7. Navigate Sibling Branch (< 1/2 >)
  navigateBranch: (chatId, nodeId, direction) => {
    const currentTree = get().trees[chatId];
    if (!currentTree) return;

    const { newTree } = navigateSiblingBranch(currentTree, nodeId, direction);
    const activePathMessages = getActivePath(newTree).map(nodeToChatMessage);

    set((state) => ({
      trees: { ...state.trees, [chatId]: newTree },
      messages: { ...state.messages, [chatId]: activePathMessages },
    }));
  },

  // 8. Append streaming assistant delta
  appendAssistantDelta: (chatId, nodeId, generationId, delta) => {
    set((state) => {
      const tree = state.trees[chatId];
      if (!tree || !tree.nodes[nodeId]) return state;

      const node = tree.nodes[nodeId];
      // Generation guard: reject chunks from cancelled/stale generations
      if (node.generationId && node.generationId !== generationId) {
        return state;
      }

      const updatedNode: ConversationNode = {
        ...node,
        content: node.content + delta,
        status: 'streaming',
      };

      const updatedTree: ConversationTree = {
        ...tree,
        nodes: {
          ...tree.nodes,
          [nodeId]: updatedNode,
        },
      };

      const activePathMessages = getActivePath(updatedTree).map(nodeToChatMessage);

      return {
        trees: { ...state.trees, [chatId]: updatedTree },
        messages: { ...state.messages, [chatId]: activePathMessages },
      };
    });
  },

  // 9. Complete assistant generation & persist to server
  completeAssistantGeneration: async (
    chatId,
    nodeId,
    generationId,
    fullContent,
    providerId,
    modelId,
    metadata
  ) => {
    const tree = get().trees[chatId];
    if (!tree || !tree.nodes[nodeId]) return;

    const node = tree.nodes[nodeId];
    if (node.generationId && node.generationId !== generationId) return;

    const updatedNode: ConversationNode = {
      ...node,
      content: fullContent,
      status: 'completed',
      syncStatus: 'persisted',
      providerId: providerId || node.providerId,
      modelId: modelId || node.modelId,
      metadata: { ...node.metadata, ...metadata, generationId },
    };

    const updatedTree: ConversationTree = {
      ...tree,
      nodes: {
        ...tree.nodes,
        [nodeId]: updatedNode,
      },
    };

    const activePathMessages = getActivePath(updatedTree).map(nodeToChatMessage);

    set((state) => ({
      trees: { ...state.trees, [chatId]: updatedTree },
      messages: { ...state.messages, [chatId]: activePathMessages },
      isStreaming: false,
    }));

    // Server-side persist only if content is non-empty
    if (fullContent && fullContent.trim().length > 0) {
      try {
        await fetch(`/api/chats/${chatId}/messages`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: nodeId,
            role: 'assistant',
            content: ResponseSanitizer.sanitizeVisibleContent(fullContent),
            modelId: updatedNode.modelId,
            providerId: updatedNode.providerId,
            metadata: {
              ...updatedNode.metadata,
              generationId,
              parentId: updatedNode.parentId,
              branchGroupId: updatedNode.branchGroupId,
              branchIndex: updatedNode.branchIndex,
            },
          }),
        });
      } catch (err) {
        console.error('[CHAT_STORE] Error persisting completed assistant generation:', err);
      }
    }
  },

  // 10. Fail assistant generation
  failAssistantGeneration: (chatId, nodeId, generationId, error) => {
    set((state) => {
      const tree = state.trees[chatId];
      if (!tree || !tree.nodes[nodeId]) return state;

      const node = tree.nodes[nodeId];
      if (node.generationId && node.generationId !== generationId) return state;

      const updatedNode: ConversationNode = {
        ...node,
        status: 'error',
        metadata: { ...node.metadata, error, generationId },
      };

      const updatedTree: ConversationTree = {
        ...tree,
        nodes: {
          ...tree.nodes,
          [nodeId]: updatedNode,
        },
      };

      const activePathMessages = getActivePath(updatedTree).map(nodeToChatMessage);

      return {
        trees: { ...state.trees, [chatId]: updatedTree },
        messages: { ...state.messages, [chatId]: activePathMessages },
        isStreaming: false,
      };
    });
  },

  // 11. Mark generation cancelled
  markGenerationCancelled: (chatId, generationId) => {
    set((state) => {
      const tree = state.trees[chatId];
      if (!tree) return state;

      const nodes = { ...tree.nodes };
      let changed = false;

      Object.keys(nodes).forEach((id) => {
        if (nodes[id].generationId === generationId && nodes[id].status === 'streaming') {
          nodes[id] = { ...nodes[id], status: 'cancelled' };
          changed = true;
        }
      });

      if (!changed) return state;

      const updatedTree: ConversationTree = { ...tree, nodes };
      const activePathMessages = getActivePath(updatedTree).map(nodeToChatMessage);

      return {
        trees: { ...state.trees, [chatId]: updatedTree },
        messages: { ...state.messages, [chatId]: activePathMessages },
        isStreaming: false,
      };
    });
  },

  // Legacy methods kept for backward compatibility
  upsertMessage: (chatId, message) => {
    const isAssistantPlaceholder = message.role === 'assistant' && (!message.content || message.content.trim().length === 0);
    const nodeData: Omit<ConversationNode, 'id' | 'parentId' | 'branchGroupId' | 'branchIndex' | 'createdAt'> = {
      role: message.role,
      content: message.content || '',
      modelId: message.model_id,
      providerId: message.provider_id,
      attachments: message.attachments,
      metadata: message.metadata,
      status: isAssistantPlaceholder ? 'streaming' : 'completed',
      syncStatus: isAssistantPlaceholder ? 'optimistic' : 'persisted',
    };
    get().addMessageNode(chatId, { ...nodeData, id: message.id });
  },

  addMessage: async (chatId, message) => {
    const nodeData: Omit<ConversationNode, 'id' | 'parentId' | 'branchGroupId' | 'branchIndex' | 'createdAt'> = {
      clientMessageId: message.metadata?.clientMessageId as string | undefined,
      role: message.role,
      content: message.content,
      modelId: message.model_id,
      providerId: message.provider_id,
      attachments: message.attachments,
      metadata: message.metadata,
      status: 'completed',
      syncStatus: 'persisted',
    };
    return get().addMessageNode(chatId, { ...nodeData, id: message.id });
  },

  addMessageOptimistic: (chatId, message) => {
    const currentTree = get().trees[chatId] || {
      chatId,
      nodes: {},
      rootNodeId: null,
      activeLeafNodeId: null,
    };

    const nodeData: Omit<ConversationNode, 'id' | 'parentId' | 'branchGroupId' | 'branchIndex' | 'createdAt'> = {
      clientMessageId: message.metadata?.clientMessageId as string | undefined,
      role: message.role,
      content: message.content,
      modelId: message.model_id,
      providerId: message.provider_id,
      attachments: message.attachments,
      metadata: message.metadata,
      status: 'completed',
      syncStatus: 'persisted',
    };

    const { newTree, newNodeId } = appendNode(currentTree, nodeData);
    const activePathMessages = getActivePath(newTree).map(nodeToChatMessage);

    set((state) => ({
      trees: { ...state.trees, [chatId]: newTree },
      messages: { ...state.messages, [chatId]: activePathMessages },
    }));

    // Background server persist
    fetch(`/api/chats/${chatId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: newNodeId,
        role: nodeData.role,
        content: nodeData.content,
        modelId: nodeData.modelId,
        providerId: nodeData.providerId,
        attachments: nodeData.attachments,
        metadata: {
          ...nodeData.metadata,
          clientMessageId: nodeData.clientMessageId,
          parentId: newTree.nodes[newNodeId].parentId,
          branchGroupId: newTree.nodes[newNodeId].branchGroupId,
          branchIndex: newTree.nodes[newNodeId].branchIndex,
        },
      }),
    })
      .then((res) => {
        if (res.ok) {
          const currentChat = get().chats.find((c) => c.id === chatId);
          if (
            currentChat &&
            currentChat.titleSource !== 'user' &&
            (currentChat.title === 'New Chat' || currentChat.title === 'New Conversation') &&
            nodeData.role === 'user' &&
            nodeData.content.trim()
          ) {
            const autoTitle = generateChatTitle(nodeData.content);
            get().renameChat(chatId, autoTitle);
          }
        }
      })
      .catch((err) => {
        console.error('[CHAT_STORE] Background message save error:', err);
      });

    return newNodeId;
  },

  updateStreamingMessage: (chatId, messageId, updates) => {
    set((state) => {
      const tree = state.trees[chatId];
      if (!tree) return state;

      const node = tree.nodes[messageId];
      if (!node) return state;

      const updatedNode: ConversationNode = {
        ...node,
        content: updates.content !== undefined ? updates.content : node.content,
        attachments: updates.attachments !== undefined ? updates.attachments : node.attachments,
        metadata: updates.metadata ? { ...node.metadata, ...updates.metadata } : node.metadata,
      };

      const updatedTree: ConversationTree = {
        ...tree,
        nodes: { ...tree.nodes, [messageId]: updatedNode },
      };

      // Reference-stable message array: preserve exact object references for all non-streaming messages
      // to allow React.memo on MessageItem to skip re-rendering the rest of the thread.
      const currentList = state.messages[chatId] || [];
      const hasMsg = currentList.some((m) => m.id === messageId);
      const nextMessages = hasMsg
        ? currentList.map((m) =>
            m.id === messageId
              ? {
                  ...m,
                  content: updatedNode.content,
                  attachments: updatedNode.attachments,
                  metadata: updatedNode.metadata,
                }
              : m
          )
        : getActivePath(updatedTree).map(nodeToChatMessage);

      return {
        trees: { ...state.trees, [chatId]: updatedTree },
        messages: { ...state.messages, [chatId]: nextMessages },
      };
    });
  },

  saveAssistantMessage: async (chatId, content, providerId, modelId, metadata, messageId, attachments) => {
    // If metadata contains isVoiceSessionCard, do NOT save it to prevent "Voice chat ended" cards!
    if (metadata?.isVoiceSessionCard) {
      console.log('[CHAT_STORE] Ignoring legacy voiceSessionCard save to preserve clean chat.');
      return;
    }

    const astNodeData: Omit<ConversationNode, 'id' | 'parentId' | 'branchGroupId' | 'branchIndex' | 'createdAt'> = {
      role: 'assistant',
      content: ResponseSanitizer.sanitizeVisibleContent(content),
      providerId,
      modelId,
      metadata,
      attachments,
      status: 'completed',
      syncStatus: 'persisted',
    };
    await get().addMessageNode(chatId, { ...astNodeData, id: messageId });
  },

  deleteMessage: async (chatId, messageId) => {
    try {
      await fetch(`/api/chats/${chatId}/messages?messageId=${messageId}`, {
        method: 'DELETE',
      });
      get().loadMessagesFromSupabase(chatId);
    } catch (err) {
      console.error('[CHAT_STORE] Error deleting message:', err);
    }
  },

  removeLocalMessage: (chatId, messageId) => {
    set((state) => {
      const tree = state.trees[chatId];
      const newMessages = (state.messages[chatId] || []).filter((m) => m.id !== messageId);
      if (!tree || !tree.nodes[messageId]) {
        return {
          messages: { ...state.messages, [chatId]: newMessages },
        };
      }
      const newNodes = { ...tree.nodes };
      const parentId = newNodes[messageId]?.parentId || tree.rootNodeId;
      delete newNodes[messageId];
      const newTree: ConversationTree = {
        ...tree,
        nodes: newNodes,
        activeLeafNodeId: tree.activeLeafNodeId === messageId ? parentId : tree.activeLeafNodeId,
      };
      return {
        trees: { ...state.trees, [chatId]: newTree },
        messages: { ...state.messages, [chatId]: newMessages },
      };
    });
  },

  togglePinChat: async (chatId) => {
    const chat = get().chats.find((c) => c.id === chatId);
    if (!chat) return;

    const newPinned = !chat.isPinned;
    const now = new Date().toISOString();

    set((state) => ({
      chats: state.chats.map((c) =>
        c.id === chatId ? { ...c, isPinned: newPinned, pinnedAt: newPinned ? now : null } : c
      ),
    }));

    try {
      await fetch(`/api/chats/${chatId}/pin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isPinned: newPinned }),
      });
    } catch (err) {
      console.error('[CHAT_STORE] Error toggling pin:', err);
    }
  },

  deleteChat: async (chatId) => {
    set((state) => ({
      chats: state.chats.filter((c) => c.id !== chatId),
      activeChatId: state.activeChatId === chatId ? null : state.activeChatId,
    }));

    try {
      await fetch(`/api/chats/${chatId}`, { method: 'DELETE' });
    } catch (err) {
      console.error('[CHAT_STORE] Error deleting chat:', err);
    }
  },

  renameChat: async (chatId, newTitle) => {
    set((state) => ({
      chats: state.chats.map((c) => (c.id === chatId ? { ...c, title: newTitle, titleSource: 'user' } : c)),
    }));

    try {
      await fetch(`/api/chats/${chatId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: newTitle, titleSource: 'user' }),
      });
    } catch (err) {
      console.error('[CHAT_STORE] Error renaming chat:', err);
    }
  },

  updateChatModel: async (chatId, providerId, modelId) => {
    set((state) => ({
      chats: state.chats.map((c) => (c.id === chatId ? { ...c, providerId, modelId } : c)),
    }));

    try {
      await fetch(`/api/chats/${chatId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ providerId, modelId }),
      });
    } catch (err) {
      console.error('[CHAT_STORE] Error updating chat model:', err);
    }
  },

  setIsStreaming: (streaming) => set({ isStreaming: streaming }),
  setStreamingContent: (content) => set({ streamingContent: content }),
  setStreamingReasoning: (reasoning) => set({ streamingReasoning: reasoning }),
  setSystemPrompt: (prompt) => set({ systemPrompt: prompt }),
}));
