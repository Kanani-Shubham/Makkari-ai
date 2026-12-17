/**
 * Acceptance Test: PDF Text & Structure Extraction Pipeline
 * Tests parsePdfBuffer, FileQueryEngine, and buildFilePromptContext
 */

import zlib from 'zlib';
import { parsePdfBuffer } from '../lib/files/parsers/pdf-parser.js';
import { FileQueryEngine } from '../lib/files/file-query-engine.js';
import { buildFilePromptContext } from '../lib/files/file-prompt-context.js';
import { fileContextStore } from '../lib/files/file-context-store.js';

// Helper to construct a valid 2-page PDF binary with FlateDecode streams
function buildTestPdf() {
  const page1Content = `
BT
/F1 16 Tf
50 750 Td (Shubham Kanani) Tj
T*
/F1 12 Tf
0 -20 Td (Full-Stack Developer) Tj
T*
0 -20 Td (Email: shubham@kanani.dev | Phone: +1-555-123-4567 | GitHub: github.com/shubhamkanani) Tj
T*
0 -30 Td (PROFESSIONAL SUMMARY) Tj
T*
0 -20 Td (Full-Stack Engineer with 4+ years of experience delivering high-performing SaaS applications using React, Next.js, Node.js, and TypeScript.) Tj
T*
0 -30 Td (TECHNICAL SKILLS) Tj
T*
0 -20 Td (React, Next.js, TypeScript, Node.js, GraphQL, PostgreSQL, Docker, AWS) Tj
ET
  `.trim();

  const page2Content = `
BT
/F1 14 Tf
50 750 Td (WORK EXPERIENCE) Tj
T*
/F1 11 Tf
0 -20 Td (Senior Full-Stack Engineer - Acme SaaS - Jan 2022 to Present) Tj
T*
0 -20 Td (Designed and launched multi-tenant dashboard serving 12k daily users.) Tj
T*
0 -30 Td (PROJECTS) Tj
T*
0 -20 Td (KananiTask: Personal Kanban app built with Next.js, Prisma, AWS Amplify. Link: https://kananitask.vercel.app) Tj
T*
0 -30 Td (EDUCATION) Tj
T*
0 -20 Td (B.Sc. Computer Science - University of California - 2019) Tj
ET
  `.trim();

  const stream1 = zlib.deflateSync(Buffer.from(page1Content));
  const stream2 = zlib.deflateSync(Buffer.from(page2Content));

  let pdf = '%PDF-1.4\n';

  // Object 1: Catalog
  pdf += '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n';

  // Object 2: Pages tree
  pdf += '2 0 obj\n<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>\nendobj\n';

  // Object 3: Page 1
  pdf += '3 0 obj\n<< /Type /Page /Parent 2 0 R /Contents 5 0 R >>\nendobj\n';

  // Object 4: Page 2
  pdf += '4 0 obj\n<< /Type /Page /Parent 2 0 R /Contents 6 0 R >>\nendobj\n';

  // Object 5: Stream 1
  pdf += `5 0 obj\n<< /Length ${stream1.length} /Filter /FlateDecode >>\nstream\n`;
  const part1 = Buffer.from(pdf, 'latin1');
  const endStream1 = Buffer.from('\nendstream\nendobj\n', 'latin1');

  // Object 6: Stream 2
  const part2Header = Buffer.from(`6 0 obj\n<< /Length ${stream2.length} /Filter /FlateDecode >>\nstream\n`, 'latin1');
  const endStream2 = Buffer.from('\nendstream\nendobj\nxref\ntrailer\n<< /Root 1 0 R >>\n%%EOF', 'latin1');

  return Buffer.concat([part1, stream1, endStream1, part2Header, stream2, endStream2]);
}

async function runTests() {
  console.log('🧪 Starting PDF Pipeline Acceptance Tests...\n');
  let passed = 0;
  let failed = 0;

  const assert = (condition, name, details = '') => {
    if (condition) {
      console.log(`  ✓ ${name}`);
      passed++;
    } else {
      console.error(`  ✗ FAIL: ${name} ${details}`);
      failed++;
    }
  };

  const pdfBuffer = buildTestPdf();
  assert(pdfBuffer.length > 0, 'Generated test PDF buffer');

  // Test 1: parsePdfBuffer extraction
  console.log('\n--- 1. PDF Parser Extraction ---');
  const parsed = await parsePdfBuffer(pdfBuffer, 'Shubham_Kanani_FullStack_Developer_Resume.pdf');

  assert(parsed.extractionStatus === 'success', 'Extraction status is success');
  assert(parsed.pageCount === 2, `Detected exact 2 pages (got: ${parsed.pageCount})`);
  assert(parsed.pages.length === 2, 'Parsed exactly 2 page objects');
  assert(parsed.pages[0].text.includes('Shubham Kanani'), 'Page 1 contains candidate name "Shubham Kanani"');
  assert(parsed.pages[0].text.includes('Full-Stack Developer'), 'Page 1 contains title "Full-Stack Developer"');
  assert(parsed.pages[0].text.includes('React, Next.js, TypeScript'), 'Page 1 contains core technologies');
  assert(parsed.pages[1].text.includes('WORK EXPERIENCE'), 'Page 2 contains WORK EXPERIENCE');
  assert(parsed.pages[1].text.includes('Acme SaaS'), 'Page 2 contains Acme SaaS employer');
  assert(parsed.pages[1].text.includes('KananiTask'), 'Page 2 contains KananiTask project');

  // Links & Sections
  assert(parsed.links.some(l => l.includes('kananitask.vercel.app') || l.includes('github.com')), 'Extracted URLs from document');
  assert(parsed.sections.length >= 4, `Detected ${parsed.sections.length} resume sections (expected >= 4)`);

  // Test 2: FileQueryEngine queries
  console.log('\n--- 2. File Query Engine Document Methods ---');
  const fileIntel = {
    id: 'test-resume-123',
    name: 'Shubham_Kanani_FullStack_Developer_Resume.pdf',
    mimeType: 'application/pdf',
    size: pdfBuffer.length,
    category: 'pdf',
    status: 'ready',
    metadata: {
      pages: parsed.pageCount,
      wordCount: parsed.wordCount,
      characterCount: parsed.characterCount,
    },
    extractedText: parsed.fullText,
    pdfStructure: parsed,
    summary: parsed.summary,
    createdAt: new Date().toISOString(),
  };

  // file_get_metadata
  const meta = FileQueryEngine.getMetadata(fileIntel);
  assert(meta.pageCount === 2, `Metadata has pageCount: ${meta.pageCount}`);
  assert(meta.extractionStatus === 'success', `Metadata has extractionStatus: ${meta.extractionStatus}`);
  assert(meta.wordCount > 50, `Metadata word count is positive (${meta.wordCount})`);

  // file_read_pages
  const page2Read = FileQueryEngine.readPages(fileIntel, [2]);
  assert(page2Read.pages.length === 1, 'Read exact page 2');
  assert(page2Read.pages[0].text.includes('Acme SaaS'), 'Page 2 text contains "Acme SaaS"');

  // file_get_section
  const skillsSec = FileQueryEngine.getSections(fileIntel, 'Technical Skills');
  assert(Boolean(skillsSec.matchedSection), 'Found "Technical Skills" section');
  assert(skillsSec.matchedSection?.content.includes('TypeScript'), 'Skills section contains TypeScript');

  // file_search
  const searchRes = FileQueryEngine.search(fileIntel, 'KananiTask');
  assert(searchRes.passages && searchRes.passages.length > 0, 'Found search passages for "KananiTask"');
  assert(searchRes.passages[0].pageNumber === 2, `Search correctly identified Page 2 (got: ${searchRes.passages[0].pageNumber})`);

  // Test 3: LLM Prompt Context Construction
  console.log('\n--- 3. LLM Prompt Context ---');
  const promptCtx = buildFilePromptContext([fileIntel]);
  assert(promptCtx.includes('<attached_files_context>'), 'Contains <attached_files_context>');
  assert(promptCtx.includes('STATUS: READY'), 'Contains STATUS: READY');
  assert(promptCtx.includes('CONTENT_AVAILABLE: true'), 'Contains CONTENT_AVAILABLE: true');
  assert(promptCtx.includes('QUERYABLE: true'), 'Contains QUERYABLE: true');
  assert(promptCtx.includes('PAGE_COUNT: 2'), 'Contains PAGE_COUNT: 2');
  assert(promptCtx.includes('--- PAGE 1 OF 2'), 'Contains Page 1 demarcated text');
  assert(promptCtx.includes('--- PAGE 2 OF 2'), 'Contains Page 2 demarcated text');
  assert(promptCtx.includes('ABSOLUTE NO-FABRICATION RULE'), 'Contains strict no-fabrication rule');
  assert(promptCtx.includes('file_read_pages'), 'Documents file_read_pages tool availability');

  console.log(`\n========================================`);
  console.log(`TEST SUMMARY: ${passed} passed, ${failed} failed`);
  console.log(`========================================\n`);

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch(err => {
  console.error('Test execution error:', err);
  process.exit(1);
});
