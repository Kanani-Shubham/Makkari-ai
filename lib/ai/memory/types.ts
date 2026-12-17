/**
 * Makkari AI: Memory & Personalization Normalized Types
 */

export type MemoryType =
  | 'preference'
  | 'profile'
  | 'project'
  | 'goal'
  | 'workflow'
  | 'technical_preference'
  | 'other'
  | 'decision'
  | 'instruction'
  | 'fact'
  | 'relationship';

export type MemoryScope = 'global' | 'project' | 'conversation';

export type MemoryStatus = 'active' | 'superseded' | 'archived';

export type MemorySource = 'ai' | 'user';

export type SummaryStatus = 'pending' | 'processing' | 'completed' | 'failed';

export type JobStatus = 'pending' | 'processing' | 'completed' | 'failed';

export interface UserMemorySettings {
  id: string;
  user_id: string;
  personalization_enabled: boolean;
  memory_enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface ConversationSummary {
  id: string;
  user_id: string;
  chat_id: string;
  summary: string;
  importance: number;
  topics: string[];
  created_at: string;
  updated_at: string;
  last_used_at?: string | null;
}

export interface UserMemory {
  id: string;
  user_id: string;
  type: MemoryType;
  content: string;
  source: MemorySource;
  source_chat_id?: string | null;
  confidence: number;
  created_at: string;
  updated_at: string;
  last_used_at?: string | null;
  // Memory 2.0 Additions
  scope?: MemoryScope;
  status?: MemoryStatus;
  project_name?: string | null;
  importance?: number;
  supersedes_id?: string | null;
}

// Retrieval thresholds
export const MEMORY_MIN_RELEVANCE_SCORE = 0.35; // Memories below this score are never injected
export const MEMORY_MAX_CANDIDATES = 100;       // Max candidates generated from DB query
export const MEMORY_DEFAULT_LIMIT = 5;          // Max memories injected into context

export interface MemorySearchOptions {
  userId: string;
  query: string;
  projectName?: string | null;
  conversationId?: string | null;
  scope?: MemoryScope;
  type?: MemoryType;
  limit?: number;
  minScore?: number;
}

// Explicit, unambiguous score structure
export interface MemorySearchResult {
  memory: UserMemory;
  baseScore: number;        // [0.0 to 1.0] from token overlap & recency
  projectBoost: number;     // [0.0 to 0.3] added if project matches
  importanceBoost: number;  // [0.0 to 0.1] added from memory importance
  score: number;            // [0.0 to 1.4] final composite score
}

export interface MemoryContext {
  recentSummaries: ConversationSummary[];
  persistentMemories: UserMemory[];
}

export interface PostChatJob {
  id: string;
  user_id: string;
  chat_id: string;
  job_type: string;
  status: JobStatus;
  attempts: number;
  max_attempts: number;
  available_at: string;
  locked_at?: string | null;
  last_error?: string | null;
  created_at: string;
  completed_at?: string | null;
}

// Strict context budget constraints
export const MAX_MEMORY_ITEMS = 5;
export const MAX_MEMORY_CHARS = 1200;
export const MAX_RECENT_SUMMARY_CHARS = 1000;
export const MAX_PINNED_CHATS = 10;
