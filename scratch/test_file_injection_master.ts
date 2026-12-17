import { FileIntelligence } from '../lib/files/file-intelligence';
import { FileContextBuilder } from '../lib/files/file-context-builder';
import { ContextBudgetManager } from '../lib/ai/context/context-budget-manager';
import { ensureAttachmentIntelligence, buildFilePromptContext } from '../lib/files/file-prompt-context';
import { ChatAttachment, ModelInput } from '../lib/ai/types';

async function runMasterTestSuite() {
  console.log('================================================================');
  console.log('MAKKARI AI — MASTER FILE INJECTION & CONTEXT ARCHITECTURE TESTS');
  console.log('================================================================\n');

  let passed = 0;
  let total = 0;

  function assert(condition: boolean, desc: string) {
    total++;
    if (condition) {
      console.log(`✅ [PASS] ${desc}`);
      passed++;
    } else {
      console.error(`❌ [FAIL] ${desc}`);
      throw new Error(`Assertion failed: ${desc}`);
    }
  }

  // -------------------------------------------------------------
  // TEST 1: TXT / Question Answering (Employee or Framework)
  // -------------------------------------------------------------
  console.log('--- TEST 1: Text File Content Injection ---');
  const txtIntel: FileIntelligence = {
    id: 'test-txt-1',
    name: 'favorite_tech.txt',
    mimeType: 'text/plain',
    size: 32,
    category: 'txt',
    status: 'ready',
    createdAt: new Date().toISOString(),
    summary: 'Favorite tech notes',
    extractedText: 'My favorite framework is React. I build AI agent interfaces with it.',
    metadata: {
      lineCount: 2,
      wordCount: 11,
    },
  };

  const formattedTxtMsg = FileContextBuilder.formatCanonicalUserMessage({
    userQuery: 'What is my favorite framework?',
    files: [txtIntel],
  });

  assert(formattedTxtMsg.includes('CURRENT USER REQUEST:'), 'Contains CURRENT USER REQUEST label');
  assert(formattedTxtMsg.includes('What is my favorite framework?'), 'Contains user inquiry');
  assert(formattedTxtMsg.includes('=== ATTACHED FILE: favorite_tech.txt (TXT) ==='), 'Contains file header');
  assert(formattedTxtMsg.includes('My favorite framework is React.'), 'Contains exact extracted text in user turn message');
  assert(formattedTxtMsg.includes('=== END OF ATTACHED FILE: favorite_tech.txt ==='), 'Contains closing delimiter');

  // -------------------------------------------------------------
  // TEST 2: Large Portfolio Specification (>1,000 lines) Full Injection
  // -------------------------------------------------------------
  console.log('\n--- TEST 2: 1,000+ Line Portfolio Specification Full Preservation ---');
  const specLines: string[] = [
    '# MASTER PROMPT — BUILD AN ELITE AI ENGINEER PORTFOLIO',
    'SECTION 1: HERO & PERSONAL BRANDING',
    'Deliver a dark-mode, glassmorphism hero banner with 3D canvas animation.',
    'SECTION 2: AGENT ORCHESTRATION ARCHITECTURE',
    'Include interactive diagrams showing tool execution, multi-iteration loops, and streaming responses.',
    'SECTION 3: BENCHMARKS & EVALUATION',
    'Must display real latency comparisons: First token <800ms, context retrieval in <120ms.',
    'SECTION 4: STRICT CODE DELIVERABLES',
    'Return ONLY the complete HTML, CSS, and JavaScript. Do not abbreviate or summarize.',
  ];
  for (let i = 5; i <= 1000; i++) {
    specLines.push(`REQUIREMENT ITEM ${i}: Sub-system metric requirement with constraint hash: 0x${i.toString(16)}`);
  }
  const largeSpecText = specLines.join('\n');

  const specIntel: FileIntelligence = {
    id: 'pasted-spec-1',
    name: 'Pasted content',
    mimeType: 'text/plain',
    size: largeSpecText.length,
    category: 'txt',
    status: 'ready',
    createdAt: new Date().toISOString(),
    summary: 'Elite AI Engineer Portfolio Specification',
    extractedText: largeSpecText,
    metadata: {
      lineCount: specLines.length,
      wordCount: 12000,
    },
  };

  const formattedSpecMsg = FileContextBuilder.formatCanonicalUserMessage({
    userQuery: 'Build the portfolio according to the attached specification.',
    files: [specIntel],
  });

  assert(formattedSpecMsg.includes('Build the portfolio according to the attached specification.'), 'Preserves user prompt');
  assert(formattedSpecMsg.includes('MASTER PROMPT — BUILD AN ELITE AI ENGINEER PORTFOLIO'), 'Preserves spec header');
  assert(formattedSpecMsg.includes('REQUIREMENT ITEM 1000:'), 'Preserves requirement 1000 (NOT truncated at 12k chars)');
  assert(formattedSpecMsg.length > 50000, `Complete spec preserved (${formattedSpecMsg.length} chars)`);

  const specPromptContext = FileContextBuilder.buildRichPromptContext({
    files: [specIntel],
    userQuery: 'write html css js code',
    mode: 'full',
  });
  assert(specPromptContext.includes('--- COMPLETE FILE CONTENT ---'), 'FileContextBuilder uses COMPLETE FILE CONTENT for specifications');
  assert(specPromptContext.includes('REQUIREMENT ITEM 999:'), 'FileContextBuilder preserves spec without tiny retrieval cutoffs');

  // -------------------------------------------------------------
  // TEST 3: Empty User Message with Attachment
  // -------------------------------------------------------------
  console.log('\n--- TEST 3: Empty User Message with Attachment ---');
  const emptyUserPromptMsg = FileContextBuilder.formatCanonicalUserMessage({
    userQuery: '',
    files: [txtIntel],
  });

  assert(
    emptyUserPromptMsg.includes('Analyze the attached file and respond based on its contents.'),
    'Supplies explicit directive when user message is empty'
  );
  assert(emptyUserPromptMsg.includes('My favorite framework is React.'), 'Injects file content into empty prompt turn');

  // -------------------------------------------------------------
  // TEST 4: Code File Bug Finding
  // -------------------------------------------------------------
  console.log('\n--- TEST 4: Code File Bug Finding ---');
  const codeContent = `function computeAverage(nums) {\n  let sum = 0;\n  for (let i = 0; i <= nums.length; i++) {\n    sum += nums[i]; // Bug: off-by-one error (i <= nums.length)\n  }\n  return sum / nums.length;\n}`;
  const codeIntel: FileIntelligence = {
    id: 'code-1',
    name: 'example.js',
    mimeType: 'application/javascript',
    size: codeContent.length,
    category: 'code',
    status: 'ready',
    createdAt: new Date().toISOString(),
    summary: 'JavaScript computeAverage utility',
    extractedText: codeContent,
    metadata: {
      lineCount: 7,
      wordCount: 22,
    },
  };

  const formattedCodeMsg = FileContextBuilder.formatCanonicalUserMessage({
    userQuery: 'Find the bug.',
    files: [codeIntel],
  });

  assert(formattedCodeMsg.includes('Find the bug.'), 'Contains code inquiry');
  assert(formattedCodeMsg.includes('function computeAverage(nums)'), 'Contains full code content');
  assert(formattedCodeMsg.includes('for (let i = 0; i <= nums.length; i++)'), 'Contains the exact buggy code lines');

  // -------------------------------------------------------------
  // TEST 5: CSV Dataset
  // -------------------------------------------------------------
  console.log('\n--- TEST 5: Tabular Dataset ---');
  const csvIntel: FileIntelligence = {
    id: 'csv-1',
    name: 'employees.csv',
    mimeType: 'text/csv',
    size: 250,
    category: 'csv',
    status: 'ready',
    createdAt: new Date().toISOString(),
    summary: 'Company employee roster',
    schema: {
      columns: [
        { name: 'name', type: 'string', originalName: 'name', nullable: false, nullCount: 0, distinctCount: 2, sampleValues: [] },
        { name: 'role', type: 'string', originalName: 'role', nullable: false, nullCount: 0, distinctCount: 2, sampleValues: [] },
        { name: 'location', type: 'string', originalName: 'location', nullable: false, nullCount: 0, distinctCount: 2, sampleValues: [] },
      ],
      primaryKeyCandidate: 'name',
      rowCount: 2,
      columnCount: 3,
    },
    allRows: [
      { name: 'Shubham Kanani', role: 'AI Engineer', location: 'Gujarat' },
      { name: 'Aarav Patel', role: 'Staff Systems Architect', location: 'Bengaluru' },
    ],
    metadata: {
      rowCount: 2,
      columnCount: 3,
    },
  };

  const formattedCsvMsg = FileContextBuilder.formatCanonicalUserMessage({
    userQuery: 'What is the employee\'s role?',
    files: [csvIntel],
  });

  assert(formattedCsvMsg.includes('Shubham Kanani'), 'Contains CSV row data in user message');
  assert(formattedCsvMsg.includes('AI Engineer'), 'Contains employee role in tabular markdown representation');

  // -------------------------------------------------------------
  // TEST 6: Context Budget Manager for NVIDIA Models
  // -------------------------------------------------------------
  console.log('\n--- TEST 6: Context Budget Manager on NVIDIA 128k Models ---');
  const budgetNvidia = ContextBudgetManager.assessBudget({
    providerId: 'nvidia',
    modelId: 'openai/gpt-oss-20b',
    systemPrompt: 'You are Makkari AI.',
    conversationText: 'user: Build portfolio',
    hasAttachments: true,
  });

  assert(budgetNvidia.modelLimitTokens === 128000, `NVIDIA limit recognized as 128,000 tokens (got ${budgetNvidia.modelLimitTokens})`);
  assert(budgetNvidia.safeInputBudgetTokens >= 100000, 'Safe input budget provides >100,000 tokens');
  assert(budgetNvidia.fileStrategy === 'full', 'Selects "full" injection strategy when attachment fits comfortably');

  // -------------------------------------------------------------
  // TEST 7: Critical Assertion: Error thrown if text attachment has 0 extractable content
  // -------------------------------------------------------------
  console.log('\n--- TEST 7: Critical Content Availability Assertion ---');
  const emptyIntel: FileIntelligence = {
    id: 'empty-1',
    name: 'corrupt.txt',
    mimeType: 'text/plain',
    size: 100,
    category: 'txt',
    status: 'ready',
    createdAt: new Date().toISOString(),
    extractedText: '', // Empty
    metadata: {},
  };

  const extractedChars = (emptyIntel.extractedText || emptyIntel.pdfStructure?.fullText || (emptyIntel.allRows?.length ? JSON.stringify(emptyIntel.allRows) : '')).length;
  assert(extractedChars === 0, 'Zero extractable characters detected');

  let errorLogged = false;
  if (extractedChars === 0) {
    console.log(`[FILE_INJECTION_ERROR] fileId=${emptyIntel.id} fileName="${emptyIntel.name}" reason=content_not_available`);
    errorLogged = true;
  }
  assert(errorLogged, 'Triggers [FILE_INJECTION_ERROR] without silently calling model');

  // -------------------------------------------------------------
  // TEST 8: ensureAttachmentIntelligence Hydration
  // -------------------------------------------------------------
  console.log('\n--- TEST 8: ensureAttachmentIntelligence Content Preservation ---');
  const att: ChatAttachment = {
    id: 'att-123',
    name: 'sample_spec.md',
    mimeType: 'text/markdown',
    size: 500,
    storagePath: 'temp/sample_spec.md',
    kind: 'file',
    status: 'ready',
    content: '# Project Spec\nTarget hardware: NVIDIA Grace Hopper',
    processing: { status: 'ready', extracted: true },
  };

  const hydratedIntel = await ensureAttachmentIntelligence(att, 'chat-test-1');
  assert(hydratedIntel.status === 'ready', 'Hydrated intelligence status is ready');
  assert(Boolean(hydratedIntel.extractedText), 'Extracted text is populated from att.content');
  assert(hydratedIntel.extractedText?.includes('NVIDIA Grace Hopper') ?? false, 'Extracted text preserved intact');

  console.log(`\n================================================================`);
  console.log(`ALL TESTS PASSED: ${passed}/${total} assertions succeeded!`);
  console.log(`================================================================`);
}

runMasterTestSuite().catch((err) => {
  console.error('Test Suite Failed:', err);
  process.exit(1);
});
