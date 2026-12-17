/**
 * Makkari Conversation Tree Data Structure & Operations
 *
 * Implements an immutable, branching tree structure for conversation turns.
 * Guarantees:
 * - Deterministic Active Path Reconstruction (from leaf up to root)
 * - Strict Non-Destructive Sibling Branching on User Edits & Assistant Regenerations
 * - Absolute Acyclic Invariant (node.parentId !== node.id)
 */

export interface ConversationNode {
  id: string; // Unique node identifier (UUID)
  clientMessageId?: string; // Client-side deduplication token for idempotency
  generationId?: string; // Unique generation run token for stream isolation
  parentId: string | null; // Pointer to predecessor node (null for root)
  branchGroupId: string | null; // Shared ID for all sibling alternatives at this tree depth
  branchIndex: number; // 0-indexed position within the sibling group
  role: 'user' | 'assistant' | 'system';
  content: string; // Text content or markdown
  status: 'pending' | 'streaming' | 'completed' | 'cancelled' | 'error';
  syncStatus: 'optimistic' | 'persisted' | 'failed';
  modelId?: string;
  providerId?: string;
  attachments?: any[];
  metadata?: Record<string, unknown>;
  createdAt: string; // ISO timestamp
}

export interface ConversationTree {
  chatId: string;
  nodes: Record<string, ConversationNode>;
  rootNodeId: string | null;
  activeLeafNodeId: string | null;
}

export function generateUUID(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Derives the active linear path of nodes from root down to activeLeafNodeId.
 * Guarantees activePath is always derived, preventing dual-state desynchronization.
 * Strictly guarantees acyclic traversal.
 */
export function getActivePath(tree: ConversationTree): ConversationNode[] {
  if (!tree.activeLeafNodeId || !tree.nodes[tree.activeLeafNodeId]) {
    // If no active leaf, fallback to root or empty
    if (!tree.rootNodeId || !tree.nodes[tree.rootNodeId]) return [];
    return [tree.nodes[tree.rootNodeId]];
  }

  const path: ConversationNode[] = [];
  let currentId: string | null = tree.activeLeafNodeId;
  const visited = new Set<string>();

  while (currentId && tree.nodes[currentId]) {
    if (visited.has(currentId)) {
      console.warn(`[TREE] Cycle detected at node ${currentId} — breaking cycle.`);
      break;
    }
    visited.add(currentId);
    const node: ConversationNode = tree.nodes[currentId];
    path.unshift(node);

    // Guard against self-parent
    if (node.parentId === currentId) {
      console.warn(`[TREE] Self-referential parent detected at node ${currentId} — terminating path.`);
      break;
    }

    currentId = node.parentId;
  }

  return path;
}

/**
 * Retrieves all sibling variants in the same branchGroupId.
 * Sibling variants share the same parentId and branchGroupId.
 */
export function getBranchSiblings(tree: ConversationTree, nodeId: string): ConversationNode[] {
  const node = tree.nodes[nodeId];
  if (!node) return [];

  if (!node.branchGroupId) {
    return [node];
  }

  return Object.values(tree.nodes)
    .filter(
      (n) =>
        n.parentId === node.parentId &&
        n.branchGroupId === node.branchGroupId &&
        n.role === node.role
    )
    .sort((a, b) => a.branchIndex - b.branchIndex);
}

/**
 * Finds the preferred/deepest completed leaf node descendant under a given start node.
 */
export function findDeepestLeaf(tree: ConversationTree, startNodeId: string): string {
  let currentId = startNodeId;
  const visited = new Set<string>();

  while (true) {
    if (visited.has(currentId)) break;
    visited.add(currentId);

    // Find children of current node
    const children = Object.values(tree.nodes).filter(
      (n) => n.parentId === currentId && n.id !== currentId
    );
    if (children.length === 0) {
      return currentId;
    }

    // Pick child with highest branchIndex or first completed
    const preferredChild =
      children.find((c) => c.status === 'completed') ||
      children[children.length - 1];

    currentId = preferredChild.id;
  }

  return currentId;
}

/**
 * Appends a new turn directly under the current active leaf node.
 */
export function appendNode(
  tree: ConversationTree,
  nodeData: Omit<ConversationNode, 'id' | 'parentId' | 'branchGroupId' | 'branchIndex' | 'createdAt'> & {
    id?: string;
    createdAt?: string;
  }
): { newTree: ConversationTree; newNodeId: string } {
  const newNodeId = nodeData.id || generateUUID();

  // If node already exists in tree, update it rather than creating a self-referential cycle
  if (tree.nodes[newNodeId]) {
    const existing = tree.nodes[newNodeId];
    const updatedNode: ConversationNode = {
      ...existing,
      ...nodeData,
      id: newNodeId,
      parentId: existing.parentId, // Preserve original parent
      status: nodeData.status || existing.status,
      syncStatus: nodeData.syncStatus || existing.syncStatus,
    };
    return {
      newTree: {
        ...tree,
        nodes: {
          ...tree.nodes,
          [newNodeId]: updatedNode,
        },
        activeLeafNodeId: newNodeId,
      },
      newNodeId,
    };
  }

  // Safe parent assignment: parent cannot be newNodeId
  const parentId =
    tree.activeLeafNodeId && tree.activeLeafNodeId !== newNodeId
      ? tree.activeLeafNodeId
      : null;
  const now = nodeData.createdAt || new Date().toISOString();

  const newNode: ConversationNode = {
    ...nodeData,
    id: newNodeId,
    parentId,
    branchGroupId: null,
    branchIndex: 0,
    createdAt: now,
    status: nodeData.status || 'completed',
    syncStatus: nodeData.syncStatus || 'optimistic',
  };

  const newNodes = {
    ...tree.nodes,
    [newNodeId]: newNode,
  };

  const rootNodeId = tree.rootNodeId || newNodeId;

  return {
    newTree: {
      ...tree,
      nodes: newNodes,
      rootNodeId,
      activeLeafNodeId: newNodeId,
    },
    newNodeId,
  };
}

/**
 * Forks a user message into a sibling variant under the same parent node.
 */
export function forkUserSibling(
  tree: ConversationTree,
  targetNodeId: string,
  newContent: string,
  clientMessageId?: string
): { newTree: ConversationTree; newNodeId: string } {
  const targetNode = tree.nodes[targetNodeId];
  if (!targetNode) {
    throw new Error(`Target node ${targetNodeId} not found in tree.`);
  }

  const branchGroupId = targetNode.branchGroupId || `bg_${targetNode.id}`;
  const siblings = getBranchSiblings(tree, targetNodeId);
  const nextBranchIndex = siblings.length > 0 ? Math.max(...siblings.map((s) => s.branchIndex)) + 1 : 1;

  const newNodeId = generateUUID();
  const now = new Date().toISOString();

  // If targetNode was not yet grouped, retroactively assign branchGroupId
  const updatedNodes = { ...tree.nodes };
  if (!targetNode.branchGroupId) {
    updatedNodes[targetNode.id] = {
      ...targetNode,
      branchGroupId,
      branchIndex: 0,
    };
  }

  const newNode: ConversationNode = {
    id: newNodeId,
    clientMessageId,
    parentId: targetNode.parentId, // Shares the same parent as target
    branchGroupId,
    branchIndex: nextBranchIndex,
    role: 'user',
    content: newContent,
    status: 'completed',
    syncStatus: 'optimistic',
    modelId: targetNode.modelId,
    providerId: targetNode.providerId,
    attachments: targetNode.attachments,
    metadata: {
      ...targetNode.metadata,
      editedFromId: targetNode.id,
    },
    createdAt: now,
  };

  updatedNodes[newNodeId] = newNode;

  return {
    newTree: {
      ...tree,
      nodes: updatedNodes,
      activeLeafNodeId: newNodeId,
    },
    newNodeId,
  };
}

/**
 * Forks an assistant response into a sibling variant with its own generationId.
 */
export function forkAssistantSibling(
  tree: ConversationTree,
  targetAssistantNodeId: string,
  newGenerationId: string,
  modelId?: string,
  providerId?: string
): { newTree: ConversationTree; newNodeId: string } {
  const targetNode = tree.nodes[targetAssistantNodeId];
  if (!targetNode) {
    throw new Error(`Target assistant node ${targetAssistantNodeId} not found in tree.`);
  }

  const branchGroupId = targetNode.branchGroupId || `bg_${targetNode.id}`;
  const siblings = getBranchSiblings(tree, targetAssistantNodeId);
  const nextBranchIndex = siblings.length > 0 ? Math.max(...siblings.map((s) => s.branchIndex)) + 1 : 1;

  const newNodeId = generateUUID();
  const now = new Date().toISOString();

  const updatedNodes = { ...tree.nodes };
  if (!targetNode.branchGroupId) {
    updatedNodes[targetNode.id] = {
      ...targetNode,
      branchGroupId,
      branchIndex: 0,
    };
  }

  const newNode: ConversationNode = {
    id: newNodeId,
    generationId: newGenerationId,
    parentId: targetNode.parentId, // Under the same user prompt node
    branchGroupId,
    branchIndex: nextBranchIndex,
    role: 'assistant',
    content: '',
    status: 'streaming',
    syncStatus: 'optimistic',
    modelId: modelId || targetNode.modelId,
    providerId: providerId || targetNode.providerId,
    metadata: {
      ...targetNode.metadata,
      regeneratedFromId: targetNode.id,
    },
    createdAt: now,
  };

  updatedNodes[newNodeId] = newNode;

  return {
    newTree: {
      ...tree,
      nodes: updatedNodes,
      activeLeafNodeId: newNodeId,
    },
    newNodeId,
  };
}

/**
 * Navigates across sibling branches (< 1/2 >).
 */
export function navigateSiblingBranch(
  tree: ConversationTree,
  nodeId: string,
  direction: 'prev' | 'next'
): { newTree: ConversationTree; selectedNodeId: string } {
  const node = tree.nodes[nodeId];
  if (!node || !node.branchGroupId) {
    return { newTree: tree, selectedNodeId: nodeId };
  }

  const siblings = getBranchSiblings(tree, nodeId);
  if (siblings.length <= 1) {
    return { newTree: tree, selectedNodeId: nodeId };
  }

  const currentIndex = siblings.findIndex((s) => s.id === nodeId);
  let targetIndex = direction === 'prev' ? currentIndex - 1 : currentIndex + 1;

  if (targetIndex < 0) targetIndex = siblings.length - 1;
  if (targetIndex >= siblings.length) targetIndex = 0;

  const targetSibling = siblings[targetIndex];

  // Resolve the deepest leaf for the selected sibling subtree
  const newActiveLeaf = findDeepestLeaf(tree, targetSibling.id);

  return {
    newTree: {
      ...tree,
      activeLeafNodeId: newActiveLeaf,
    },
    selectedNodeId: targetSibling.id,
  };
}
