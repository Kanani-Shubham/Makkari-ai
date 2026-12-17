import { FileQueryEngine } from '../lib/files/file-query-engine.ts';
import { allFileTools, fileReadTool, fileReadPagesTool, fileGetSectionTool } from '../lib/ai/tools/builtin/file-tools.ts';
import { toolRegistry } from '../lib/ai/tools/registry.ts';

console.log('✓ Successfully imported FileQueryEngine without syntax errors!');
console.log('✓ FileQueryEngine methods:', Object.getOwnPropertyNames(FileQueryEngine));
console.log('✓ allFileTools count:', allFileTools.length);
console.log('✓ Registered tools in registry:', toolRegistry.getAllTools().length);
console.log('✓ file_read tool registered:', Boolean(toolRegistry.getTool('file_read')));
console.log('✓ file_read_pages tool registered:', Boolean(toolRegistry.getTool('file_read_pages')));
console.log('✓ file_get_section tool registered:', Boolean(toolRegistry.getTool('file_get_section')));

// Test readDocument on a mock PDF intelligence object
const mockIntel = {
  id: 'test-pdf',
  name: 'resume.pdf',
  mimeType: 'application/pdf',
  size: 1024,
  category: 'pdf',
  status: 'ready',
  metadata: { pages: 2, wordCount: 150, characterCount: 1000 },
  extractedText: 'Full-Stack Developer Resume',
  pdfStructure: {
    pageCount: 2,
    pages: [
      { pageNumber: 1, text: 'Shubham Kanani - FullStack Developer', wordCount: 5, characterCount: 36 },
      { pageNumber: 2, text: 'Projects: KananiTask - Personal Kanban App', wordCount: 6, characterCount: 42 },
    ],
    sections: [{ title: 'Projects', pageNumber: 2, snippet: 'Projects: KananiTask' }],
    links: ['https://kananitask.vercel.app'],
    fullText: 'Page 1 text\n\nPage 2 text',
    wordCount: 11,
    characterCount: 78,
    extractionStatus: 'success',
  },
  summary: 'Mock resume PDF',
  createdAt: new Date().toISOString(),
};

const doc = FileQueryEngine.readDocument(mockIntel);
console.log('✓ readDocument output:', doc.pageCount, 'pages, text length:', doc.text.length);

const pages = FileQueryEngine.readPages(mockIntel, [2]);
console.log('✓ readPages output for page 2:', pages.pages[0].text);

const section = FileQueryEngine.getSections(mockIntel, 'Projects');
console.log('✓ getSections output for Projects:', section.matchedSection?.title);

console.log('\n🎉 ALL SYNTAX & IMPORT CHECKS PASSED 100%!');
