import { MultiAgentOrchestrator } from '../lib/ai/orchestrator/agent-orchestrator';
import { DeepResearcher } from '../lib/ai/research/deep-researcher';
import { DEFAULT_RESEARCH_LIMITS } from '../lib/ai/research/research-limits';

async function runOrchestratorAndResearchTestSuite() {
  console.log('===============================================================');
  console.log('SUITE 3: MULTI-AGENT ORCHESTRATION & DEEP RESEARCH');
  console.log('===============================================================\n');

  // Test 3.1: Intelligent Agent Routing
  console.log('Test 3.1: Multi-Agent Query Routing');
  const researchDecision = MultiAgentOrchestrator.routeQuery('Research the best state management libraries in React 19');
  const codingDecision = MultiAgentOrchestrator.routeQuery('Debug this TypeScript function that crashes with undefined');
  const generalDecision = MultiAgentOrchestrator.routeQuery('What is the weather like in Paris?');
  const docDecision = MultiAgentOrchestrator.routeQuery('Please summarize this document', { hasAttachments: true });

  if (researchDecision.selectedAgent !== 'research') {
    throw new Error(`Test 3.1 Failed: Expected research agent, got ${researchDecision.selectedAgent}`);
  }
  if (codingDecision.selectedAgent !== 'coding') {
    throw new Error(`Test 3.1 Failed: Expected coding agent, got ${codingDecision.selectedAgent}`);
  }
  if (generalDecision.selectedAgent !== 'general') {
    throw new Error(`Test 3.1 Failed: Expected general agent, got ${generalDecision.selectedAgent}`);
  }
  if (docDecision.selectedAgent !== 'document') {
    throw new Error(`Test 3.1 Failed: Expected document agent, got ${docDecision.selectedAgent}`);
  }
  console.log('✓ Test 3.1 Passed: Multi-Agent query routing verified.');

  // Test 3.2: Deep Research Multi-Query Planning & Dual Output Synthesis
  console.log('\nTest 3.2: Deep Research Planning & Output Synthesis');
  const query = 'Next.js 16 App Router best practices';
  const researchResult = await DeepResearcher.research(query);

  if (!researchResult.voiceSummary || researchResult.voiceSummary.length === 0) {
    throw new Error('Test 3.2 Failed: Voice summary missing in research result');
  }
  if (!researchResult.markdownReport || !researchResult.markdownReport.includes('Deep Research Report')) {
    throw new Error('Test 3.2 Failed: Structured markdown report missing');
  }
  if (researchResult.sources.length > DEFAULT_RESEARCH_LIMITS.maxSources) {
    throw new Error('Test 3.2 Failed: Source count exceeded hard limit');
  }
  console.log('✓ Test 3.2 Passed: Dual output synthesis (voice summary + markdown report) verified.');

  console.log('\n===============================================================');
  console.log('SUITE 3 PASSED SUCCESSFULLY ✅');
  console.log('===============================================================');
}

runOrchestratorAndResearchTestSuite().catch((err) => {
  console.error('Suite 3 Failed:', err);
  process.exit(1);
});
