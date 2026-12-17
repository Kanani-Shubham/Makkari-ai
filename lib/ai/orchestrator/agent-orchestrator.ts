import { EventBus } from '../runtime/event-bus';
import { DeepResearcher, DeepResearchResult } from '../research/deep-researcher';

export type AgentRole = 'general' | 'research' | 'coding' | 'document';

export interface AgentDecision {
  selectedAgent: AgentRole;
  reason: string;
  confidence: number;
}

export class MultiAgentOrchestrator {
  /**
   * Intelligently routes queries to specialized agents.
   */
  public static routeQuery(prompt: string, context?: { hasAttachments?: boolean }): AgentDecision {
    const clean = prompt.toLowerCase().trim();

    // 1. Research Agent
    if (
      clean.includes('research') ||
      clean.includes('compare') ||
      clean.includes('what are the latest') ||
      clean.includes('competitors') ||
      clean.includes('market analysis')
    ) {
      return {
        selectedAgent: 'research',
        reason: 'Query requests in-depth research, comparison, or current external information.',
        confidence: 0.95,
      };
    }

    // 2. Coding & Project Agent
    if (
      clean.includes('code') ||
      clean.includes('debug') ||
      clean.includes('function') ||
      clean.includes('component') ||
      clean.includes('refactor') ||
      clean.includes('typescript') ||
      clean.includes('next.js') ||
      clean.includes('react') ||
      clean.includes('error')
    ) {
      return {
        selectedAgent: 'coding',
        reason: 'Query involves software engineering, debugging, or project architecture.',
        confidence: 0.9,
      };
    }

    // 3. Document / RAG Agent
    if (context?.hasAttachments || clean.includes('summarize this file') || clean.includes('read pdf')) {
      return {
        selectedAgent: 'document',
        reason: 'Query involves uploaded attachments or specific document context.',
        confidence: 0.92,
      };
    }

    // 4. Default: General Conversational Agent
    return {
      selectedAgent: 'general',
      reason: 'General conversational dialogue or rapid factual answer.',
      confidence: 0.85,
    };
  }

  /**
   * Executes a delegated task through the selected agent.
   */
  public static async execute(
    prompt: string,
    options: {
      mode?: 'voice' | 'text';
      signal?: AbortSignal;
      onProgress?: (msg: string) => void;
    } = {}
  ): Promise<{ text: string; voiceSummary?: string; metadata?: any }> {
    const decision = this.routeQuery(prompt);
    console.log(`[AGENT_ORCHESTRATOR] Selected agent "${decision.selectedAgent}" (${decision.reason})`);
    EventBus.emit('AGENT_SELECTED', { agentName: decision.selectedAgent, reason: decision.reason });

    if (decision.selectedAgent === 'research') {
      const researchResult: DeepResearchResult = await DeepResearcher.research(prompt, {
        signal: options.signal,
        onProgress: (stage, progress) => {
          options.onProgress?.(`[Research ${progress}%] ${stage}`);
        },
      });

      return {
        text: researchResult.markdownReport,
        voiceSummary: researchResult.voiceSummary,
        metadata: {
          sources: researchResult.sources,
          keyFindings: researchResult.keyFindings,
          durationMs: researchResult.durationMs,
        },
      };
    }

    // Other agents flow naturally through standard runtime
    return {
      text: prompt,
    };
  }
}
