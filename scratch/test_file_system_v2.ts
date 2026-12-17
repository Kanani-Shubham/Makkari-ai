/**
 * Makkari AI — File System & Code Block v2 Verification Test Suite
 */

import { useFileViewerStore } from '../lib/store/use-file-viewer-store';
import { ChatAttachment } from '../lib/ai/types';
import hljs from 'highlight.js';

function assert(condition: boolean, message: string) {
  if (!condition) {
    console.error(`❌ FAIL: ${message}`);
    process.exit(1);
  }
  console.log(`✅ ${message}`);
}

async function runTests() {
  console.log('===============================================================');
  console.log('MAKKARI AI: FILE SYSTEM & CODE BLOCK V2 TEST SUITE');
  console.log('===============================================================\n');

  console.log('--- TEST 1: File Viewer Zustand Store Invariants ---');
  const store = useFileViewerStore.getState();
  assert(!store.isOpen, 'Initial viewer state is closed');

  const testPdf: ChatAttachment = {
    id: 'test-pdf-1',
    name: 'Tech_Khoj_Questions.pdf',
    mimeType: 'application/pdf',
    size: 3600000,
    storagePath: 'test/path/pdf1',
    kind: 'file',
    status: 'ready',
    intelligence: {
      id: 'test-pdf-1',
      name: 'Tech_Khoj_Questions.pdf',
      mimeType: 'application/pdf',
      size: 3600000,
      category: 'pdf',
      status: 'ready',
      createdAt: new Date().toISOString(),
      metadata: { pages: 13 },
      pdfStructure: {
        pageCount: 13,
        pages: [
          { pageNumber: 1, text: 'Title page', wordCount: 20, characterCount: 100 },
          { pageNumber: 7, text: 'Page 7 Content: Architecture and Cloud', wordCount: 120, characterCount: 700 },
        ],
        sections: [{ title: 'Architecture', pageNumber: 7 }],
        links: [],
        fullText: 'All text',
        wordCount: 140,
        characterCount: 800,
        extractionStatus: 'success',
      },
    },
  };

  const testCsv: ChatAttachment = {
    id: 'test-csv-2',
    name: 'results.csv',
    mimeType: 'text/csv',
    size: 8192,
    storagePath: 'test/path/csv2',
    kind: 'spreadsheet',
    status: 'ready',
  };

  // Open PDF at page 7
  useFileViewerStore.getState().openFile(testPdf, { page: 7, allFiles: [testPdf, testCsv] });
  const openState = useFileViewerStore.getState();
  assert(openState.isOpen === true, 'Viewer is open');
  assert(openState.activeAttachment?.id === 'test-pdf-1', 'Active attachment is test-pdf-1');
  assert(openState.targetPage === 7, 'Target page is 7');
  assert(openState.allFiles.length === 2, 'All files list has 2 items');

  // Zoom control
  useFileViewerStore.getState().setZoom(83);
  assert(useFileViewerStore.getState().zoom === 83, 'Zoom updated to 83%');

  // Zoom bounds clamp
  useFileViewerStore.getState().setZoom(500);
  assert(useFileViewerStore.getState().zoom === 250, 'Zoom clamped to maximum 250%');

  useFileViewerStore.getState().setZoom(10);
  assert(useFileViewerStore.getState().zoom === 30, 'Zoom clamped to minimum 30%');

  // Switch to CSV
  useFileViewerStore.getState().switchFile(testCsv);
  assert(useFileViewerStore.getState().activeAttachment?.id === 'test-csv-2', 'Switched to CSV');

  // Toggle fullscreen
  useFileViewerStore.getState().toggleFullscreen();
  assert(useFileViewerStore.getState().isFullscreen === true, 'Fullscreen toggled to true');

  // Close viewer
  useFileViewerStore.getState().closeViewer();
  assert(useFileViewerStore.getState().isOpen === false, 'Viewer closed');
  assert(useFileViewerStore.getState().activeAttachment === null, 'Active attachment reset to null');

  console.log('\n--- TEST 2: Syntax Highlighting Engine ---');
  const pythonCode = `numbers = [4, 7, 2, 9, 5]
numbers.append(6)
numbers.remove(7)
print(numbers[2])`;

  const highlighted = hljs.highlight(pythonCode, { language: 'python' });
  assert(highlighted.value.includes('hljs-number'), 'Numbers are highlighted with hljs-number token');
  assert(highlighted.value.includes('4'), 'Code characters are intact without corruption');
  assert(highlighted.value.includes('append'), 'Method call append is intact');

  console.log('\n--- TEST 3: Citation Pattern Matching ---');
  const messageWithCitations = 'In [Page 7] of the document, the firewall rules are explained. Also see results [results.csv → Row 12].';

  const rowMatch = messageWithCitations.match(/([a-zA-Z0-9_\-.]+\.csv)\s*(?:→|:|-)\s*Row(?:s)?\s*(\d+)/i);
  assert(rowMatch !== null, 'CSV row citation matched');
  assert(rowMatch![1] === 'results.csv', 'CSV file name captured');
  assert(rowMatch![2] === '12', 'CSV target row 12 captured');

  const pageMatch = messageWithCitations.match(/\[Page\s*(\d+)\]/i);
  assert(pageMatch !== null, 'PDF page citation matched');
  assert(pageMatch![1] === '7', 'PDF target page 7 captured');

  console.log('\n===============================================================');
  console.log('FILE SYSTEM & CODE BLOCK V2 TEST COMPLETE: ALL INVARIANTS PASS');
  console.log('===============================================================');
}

runTests().catch((err) => {
  console.error('Unhandled test failure:', err);
  process.exit(1);
});
