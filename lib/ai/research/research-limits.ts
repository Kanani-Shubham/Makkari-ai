/**
 * Resource Limits & Timeout Protection for Deep Research & Tool Workflows
 */

export interface ResearchLimitsConfig {
  maxQueries: number;
  maxSources: number;
  maxParallelTools: number;
  maxResearchDurationMs: number;
  maxTokens: number;
  timeouts: {
    llmStreamMs: number;
    toolExecutionMs: number;
    webSearchMs: number;
    voiceSessionInactivityMs: number;
  };
}

export const DEFAULT_RESEARCH_LIMITS: ResearchLimitsConfig = {
  maxQueries: 8,
  maxSources: 15,
  maxParallelTools: 4,
  maxResearchDurationMs: 60000, // 60s hard ceiling
  maxTokens: 8192,
  timeouts: {
    llmStreamMs: 45000,
    toolExecutionMs: 20000,
    webSearchMs: 15000,
    voiceSessionInactivityMs: 300000, // 5 min
  },
};
