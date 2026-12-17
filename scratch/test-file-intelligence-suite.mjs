/**
 * Makkari AI — File Understanding & Quality Test Suite
 * Tests:
 * 1. Document-aware PDF understanding & ingestion profiling
 * 2. Semantic page-preserving chunking
 * 3. Query classification & intent detection (simple words, depth, task type)
 * 4. Hierarchical query-aware retrieval
 * 5. Dynamic answer planner for project understanding in simple words
 * 6. Evidence citation formatting and page validation
 * 7. Capability-aware model routing (upgrades lite models for deep file analysis)
 */

import assert from 'assert';
import { DocumentUnderstanding } from '../lib/files/document-understanding.ts';
import { FileChunker } from '../lib/files/file-chunker.ts';
import { FileRetriever } from '../lib/files/file-retriever.ts';
import { AnswerPlanner } from '../lib/ai/answer-planner.ts';
import { CitationValidator } from '../lib/citations/citation-validator.ts';
import { ModelRouter } from '../lib/ai/model-router.ts';

console.log('--- RUNNING MAKKARI FILE INTELLIGENCE TEST SUITE ---');

// Mock PDF document matching the user's pitch deck scenario
const mockFilename = 'Makkari AI Hackathon Pitch.pdf';
const mockPages = [
  {
    pageNumber: 1,
    wordCount: 85,
    text: `# Makkari AI
The Intelligent Local-First Cloud-Adaptive AI Workspace
Built for Qualcomm Snapdragon, ARM, and Heterogeneous Edge Devices.
Author: Shubham Kanani
Hackathon Submission 2026`,
  },
  {
    pageNumber: 2,
    wordCount: 120,
    text: `## The Problem
Modern cloud AI models are expensive, leak sensitive user data to external servers, and suffer from high network latency.
Meanwhile, modern PC hardware with powerful NPUs (Neural Processing Units) and ARM chips sit idle with underutilized compute power.`,
  },
  {
    pageNumber: 3,
    wordCount: 145,
    text: `## The Solution: Local-First Cloud Adaptation
Makkari AI executes routine tasks, document reading, and fast inference locally on device using the Snapdragon NPU and local models.
When complex reasoning, multimodal generation, or huge queries are needed, Makkari seamlessly adapts to high-power cloud providers.`,
  },
  {
    pageNumber: 4,
    wordCount: 160,
    text: `## System Architecture & Workflow
1. User interacts via Text, Voice, or File Attachment.
2. Capability Router assesses device compute (NPU, CPU, GPU).
3. If capable: executes with sub-50ms local latency.
4. If cloud required: encrypts payload and routes to cloud adapter.
5. Strict isolation between internal thinking and user-visible answers.`,
  },
  {
    pageNumber: 7,
    wordCount: 130,
    text: `## Target Hardware Stack
- Qualcomm Snapdragon X Elite & Plus
- Dedicated NPU (up to 45 TOPS)
- ARM64 heterogeneous architecture
- Fallback CPU/GPU orchestration
- ONNX runtime & WebGPU acceleration`,
  },
  {
    pageNumber: 9,
    wordCount: 140,
    text: `## Differentiation
Unlike conventional cloud-only wrappers, Makkari keeps sensitive document data on the local machine.
It reduces cloud token egress costs by over 70% and provides offline resilience.`,
  },
  {
    pageNumber: 11,
    wordCount: 110,
    text: `## Conclusion & 1-Minute Summary
Makkari AI is the future of edge AI computing: private, instantaneous, and cloud-adaptive.
Delivers enterprise-grade AI intelligence while respecting user data privacy.`,
  },
];

const mockFullText = mockPages.map((p) => p.text).join('\n\n');

// TEST 1: Document Understanding & Profile Extraction
console.log('TEST 1: Ingestion Document Understanding Profile...');
const profile = DocumentUnderstanding.analyzeDocument({
  filename: mockFilename,
  text: mockFullText,
  pages: mockPages,
  category: 'pdf',
});

assert.strictEqual(profile.documentType, 'pitch_deck', 'Should identify pitch deck document type');
assert(profile.technologies.some((t) => t.toLowerCase() === 'snapdragon'), 'Should extract Snapdragon');
assert(profile.technologies.some((t) => t.toLowerCase() === 'npu'), 'Should extract NPU');
assert(profile.technologies.some((t) => t.toLowerCase() === 'arm'), 'Should extract ARM');
assert(profile.sections.length >= 4, 'Should detect document sections with page numbers');
console.log('✓ TEST 1 PASSED: Document profile generated dynamically.');

// TEST 2: Semantic Chunker
console.log('TEST 2: Semantic Page-Preserving Chunker...');
const chunks = FileChunker.chunkDocument({
  documentId: 'att_123',
  text: mockFullText,
  pages: mockPages,
  sections: profile.sections,
  maxChunkTokens: 300,
});

assert(chunks.length >= 6, 'Should generate multiple chunks across pages');
assert.strictEqual(chunks[0].pageNumber, 1, 'Chunk 1 should belong to page 1');
assert(chunks.some((c) => c.pageNumber === 7), 'Should have chunk on page 7');
console.log('✓ TEST 2 PASSED: Chunks generated preserving page numbers and section headers.');

// TEST 3: Query Intent Classification (User says: "give me detail of project explain me in simple word")
console.log('TEST 3: Query Intent Classification for Simple Words & Depth...');
const intent = FileRetriever.classifyQuery('give me detail of project explain me in simple word');

assert.strictEqual(intent.isSimpleWordsMode, true, 'Should detect simple words mode');
assert.strictEqual(intent.depth, 'deep', 'Should detect deep response depth');
assert.strictEqual(intent.taskType, 'simple_explanation', 'Should detect simple_explanation task type');
console.log('✓ TEST 3 PASSED: Correctly classified query intent (simple words + deep depth).');

// TEST 4: Query-Aware Retrieval
console.log('TEST 4: Hierarchical Query-Aware Retrieval...');
const mockFileIntel = {
  id: 'att_123',
  name: mockFilename,
  mimeType: 'application/pdf',
  size: 245000,
  category: 'pdf',
  status: 'ready',
  metadata: { pages: 11, wordCount: 890 },
  extractedText: mockFullText,
  pdfStructure: {
    pageCount: 11,
    pages: mockPages,
    sections: profile.sections,
    links: [],
    fullText: mockFullText,
    wordCount: 890,
    characterCount: mockFullText.length,
    extractionStatus: 'success',
  },
  profile,
  chunks,
  createdAt: new Date().toISOString(),
};

const retrieval = FileRetriever.retrieveRelevantContext({
  query: 'give me detail of project explain me in simple word',
  file: mockFileIntel,
  maxTokens: 5000,
});

assert(retrieval.evidence.length >= 4, 'Should retrieve multi-page evidence');
const retrievedPages = retrieval.evidence.map((e) => e.chunk.pageNumber);
assert(retrievedPages.includes(2) || retrievedPages.includes(3), 'Should retrieve problem/solution pages');
assert(retrievedPages.includes(7), 'Should retrieve target hardware page');
console.log('✓ TEST 4 PASSED: Retrieved hierarchical evidence across pages:', retrievedPages);

// TEST 5: Dynamic Answer Planner
console.log('TEST 5: Dynamic Answer Planner for Simple Words...');
const plan = AnswerPlanner.generatePlan({
  intent,
  retrieval,
  profile,
  filename: mockFilename,
});

assert.strictEqual(plan.simpleWordsMode, true, 'Plan should specify simpleWordsMode');
assert.strictEqual(plan.outlineSections.length, 10, 'Should generate 10 structured sections for complete project breakdown');
assert(plan.outlineSections[0].heading.includes('What is'), 'Section 1 should introduce project');
assert(plan.outlineSections[5].heading.includes('Hardware'), 'Section 6 should cover Hardware in simple words');
console.log('✓ TEST 5 PASSED: Answer plan generated with 10 structured sections.');

// TEST 6: Citation Validation & Formatting
console.log('TEST 6: Citation Validator & Page Check...');
const citation = CitationValidator.formatCitation({
  filename: mockFilename,
  pageNumber: 7,
});
assert.strictEqual(citation, `[Source: ${mockFilename} — Page 7](file://${mockFilename}#page=7)`);

const isValidPage = CitationValidator.validatePageReference(mockFileIntel, 7);
const isInvalidPage = CitationValidator.validatePageReference(mockFileIntel, 99);
assert.strictEqual(isValidPage, true, 'Page 7 should be valid');
assert.strictEqual(isInvalidPage, false, 'Page 99 should be invalid');
console.log('✓ TEST 6 PASSED: Citation formatting and page validation verified.');

// TEST 7: Capability-Aware Model Routing
console.log('TEST 7: Model Router Upgrades Lite Model on File Understanding...');
const routed = ModelRouter.resolveModelForTask({
  requestedModelId: 'gemini-flash-lite-latest',
  providerId: 'gemini',
  hasAttachments: true,
  taskType: 'simple_explanation',
  isSimpleWordsMode: true,
});

assert.strictEqual(routed.upgradedFromLite, true, 'Should upgrade from lite model');
assert.strictEqual(routed.modelId, 'gemini-2.0-flash', 'Should route to gemini-2.0-flash for deep understanding');
console.log('✓ TEST 7 PASSED: Successfully upgraded from lite to Gemini 2.0 Flash.');

console.log('\n======================================================');
console.log('ALL 7 SUITE TESTS PASSED SUCCESSFULLY!');
console.log('======================================================');
