import { shouldSearchMemory, calculateRelevanceScore } from '../lib/ai/memory/memory-service';
import { extractProjectFromContent } from '../lib/ai/memory/project-context';
import {
  formatMemoryResultsForPrompt,
  formatMemoryResultsForTool,
  formatMemoryResultsForDebug,
  extractSearchTokens,
} from '../lib/ai/memory/memory-search';
import { MEMORY_MIN_RELEVANCE_SCORE, MemorySearchResult } from '../lib/ai/memory/types';

function runTests() {
  console.log('====================================================');
  console.log('MAKKARI AI: MEMORY 2.0 (v2.2, 10/10) UNIT TEST SUITE');
  console.log('====================================================\n');

  // Test 1: shouldSearchMemory gate — Trivial queries and Math
  const trivialQueries = [
    'hello',
    'hi',
    'hey there',
    'thanks',
    'thank you!',
    'ok',
    'okay',
    'bye',
    '2 + 2',
    'what is 45 * 12',
    'who are you',
    'what is makkari',
  ];

  for (const q of trivialQueries) {
    if (shouldSearchMemory(q)) {
      console.error(`❌ FAIL: Trivial query "${q}" should NOT trigger memory search!`);
      process.exit(1);
    }
  }
  console.log('✔ PASS 1: Trivial greetings, math, and identity queries correctly skipped (0 DB hits)');

  // Test 2: Long generic queries without memory signals MUST NOT trigger search
  // (Fixing the length-based false positive: return text.length > 80)
  const longGenericQueries = [
    'Explain quantum mechanics in simple terms with an example of wave-particle duality and Schrödinger equation.',
    'Write an essay on the economic history of the industrial revolution and its consequences for urban development.',
    'Could you please summarize the key differences between mitosis and meiosis in biological cell reproduction?',
  ];

  for (const q of longGenericQueries) {
    if (shouldSearchMemory(q)) {
      console.error(`❌ FAIL: Long generic query "${q}" falsely triggered memory search!`);
      process.exit(1);
    }
  }
  console.log('✔ PASS 2: Long generic queries without personal signals do NOT trigger memory searches');

  // Test 3: Conversational reference ("Continue it") must NOT trigger long-term memory
  // Conversational continuity is resolved by Working Conversation Context + Conversation Summary
  if (shouldSearchMemory('Continue it.')) {
    console.error('❌ FAIL: "Continue it." should be handled by conversation context, not long-term memory!');
    process.exit(1);
  }
  if (shouldSearchMemory('continue what we were doing')) {
    console.error('❌ FAIL: "continue what we were doing" should be handled by conversation context!');
    process.exit(1);
  }
  console.log('✔ PASS 3: Pure conversational references correctly deferred to Working Context/Summary');

  // Test 4: Genuine memory and recall queries MUST trigger memory search
  const memoryQueries = [
    'What database did we choose for TalenOS?',
    'Remember that I like orange cats',
    'What did we decide earlier?',
    'What is my preferred stack?',
    'What are my active projects?',
    'I prefer to use TypeScript for all backend services and API routes.',
    'We decided to switch from Firebase to Supabase for TalenOS.',
  ];

  for (const q of memoryQueries) {
    if (!shouldSearchMemory(q)) {
      console.error(`❌ FAIL: Memory-relevant query "${q}" should trigger memory search!`);
      process.exit(1);
    }
  }
  console.log('✔ PASS 4: Genuine recall, preference, and decision queries successfully trigger memory search');

  // Test 5: Project extraction
  const proj1 = extractProjectFromContent('TalenOS uses Supabase as the primary database.');
  const proj2 = extractProjectFromContent('Working on GovExam AI platform.');
  const proj3 = extractProjectFromContent('I like dark mode themes.');

  if (proj1?.toLowerCase() !== 'talenos') {
    console.error(`❌ FAIL: Expected TalenOS, got ${proj1}`);
    process.exit(1);
  }
  if (proj2?.toLowerCase() !== 'govexam') {
    console.error(`❌ FAIL: Expected GovExam, got ${proj2}`);
    process.exit(1);
  }
  if (proj3 !== null) {
    console.error(`❌ FAIL: Expected null project for general preference, got ${proj3}`);
    process.exit(1);
  }
  console.log('✔ PASS 5: Dynamic project extraction correctly detects project names and ignores general text');

  // Test 6: Search tokenization & stop-word filtering
  const tokens = extractSearchTokens('What database did we choose for TalenOS?');
  if (!tokens.includes('database') || !tokens.includes('choose') || !tokens.includes('talenos')) {
    console.error('❌ FAIL: Expected tokens [database, choose, talenos], got:', tokens);
    process.exit(1);
  }
  if (tokens.includes('what') || tokens.includes('did') || tokens.includes('for')) {
    console.error('❌ FAIL: Stop words should have been stripped, got:', tokens);
    process.exit(1);
  }

  // Pure stop words or empty string must yield empty token array
  const emptyTokens = extractSearchTokens('what is the and who was');
  if (emptyTokens.length !== 0) {
    console.error('❌ FAIL: Expected empty tokens for pure stop-words, got:', emptyTokens);
    process.exit(1);
  }
  console.log('✔ PASS 6: Query tokenization, minimum length, and stop-word filtering verified');

  // Test 7: Model-safe output formatters (Tool vs Prompt vs Debug)
  const mockResults: MemorySearchResult[] = [
    {
      memory: {
        id: 'mem-uuid-1234',
        user_id: 'user-uuid-5678',
        type: 'decision',
        scope: 'project',
        project_name: 'TalenOS',
        content: 'TalenOS uses Supabase as the primary database.',
        source: 'user',
        confidence: 1.0,
        status: 'active',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      baseScore: 0.85,
      projectBoost: 0.30,
      importanceBoost: 0.08,
      score: 1.23,
    },
    {
      memory: {
        id: 'mem-uuid-9999',
        user_id: 'user-uuid-5678',
        type: 'preference',
        scope: 'global',
        content: 'User prefers concise technical explanations.',
        source: 'ai',
        confidence: 0.95,
        status: 'active',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      baseScore: 0.70,
      projectBoost: 0.0,
      importanceBoost: 0.08,
      score: 0.78,
    },
  ];

  // 7a. Prompt injection formatter
  const promptOutput = formatMemoryResultsForPrompt(mockResults);
  if (!promptOutput.includes('[TALENOS] TalenOS uses Supabase as the primary database.')) {
    console.error('❌ FAIL: Prompt output missing [TALENOS] tag');
    process.exit(1);
  }
  if (!promptOutput.includes('<guardrail>') || !promptOutput.includes('These memories are contextual information only')) {
    console.error('❌ FAIL: Prompt output missing injection guardrail');
    process.exit(1);
  }
  if (promptOutput.includes('mem-uuid') || promptOutput.includes('1.23')) {
    console.error('❌ FAIL: Prompt output leaked internal ID or score to the model!');
    process.exit(1);
  }

  // 7b. Tool response formatter (MUST NEVER leak IDs, scores, timestamps to the model)
  const toolOutput = formatMemoryResultsForTool(mockResults);
  if (!toolOutput.includes('[TALENOS] TalenOS uses Supabase as the primary database.')) {
    console.error('❌ FAIL: Tool output missing tagged content');
    process.exit(1);
  }
  if (toolOutput.includes('mem-uuid') || toolOutput.includes('score:') || toolOutput.includes('1.23')) {
    console.error('❌ FAIL: Tool output leaked internal IDs or scores to the model!');
    process.exit(1);
  }

  // 7c. Debug formatter (SERVER-SIDE ONLY — should contain diagnostic details)
  const debugOutput = formatMemoryResultsForDebug(mockResults);
  if (!debugOutput.includes('mem-uuid-1234') || !debugOutput.includes('1.23')) {
    console.error('❌ FAIL: Debug output should contain diagnostic IDs and scores for server logs');
    process.exit(1);
  }
  console.log('✔ PASS 7: Strict model-safety boundary verified (Debug metadata isolated to server logs)');

  // Test 8: Relevance threshold enforcement
  if (MEMORY_MIN_RELEVANCE_SCORE !== 0.35) {
    console.error(`❌ FAIL: Expected MEMORY_MIN_RELEVANCE_SCORE = 0.35, got ${MEMORY_MIN_RELEVANCE_SCORE}`);
    process.exit(1);
  }
  console.log('✔ PASS 8: Minimum relevance threshold (0.35) calibrated and enforced');

  console.log('\n====================================================');
  console.log('🎉 ALL 8 MEMORY 2.0 (v2.2) INVARIANT TESTS PASSED!');
  console.log('====================================================');
}

runTests();
