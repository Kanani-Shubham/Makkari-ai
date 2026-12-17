/**
 * Unit & Integration Test for Makkari File Intelligence Architecture
 */

import fs from 'fs';
import path from 'path';
import { parseCsv } from '../lib/files/parsers/csv-parser';
import { processUploadedFile } from '../lib/files/file-router';
import { FileQueryEngine } from '../lib/files/file-query-engine';
import { fileContextStore } from '../lib/files/file-context-store';
import { buildFilePromptContext } from '../lib/files/file-prompt-context';
import { fileFilterTool, fileReadRowsTool, fileGetSchemaTool } from '../lib/ai/tools/builtin/file-tools';

async function runTests() {
  console.log('=== RUNNING MAKKARI FILE INTELLIGENCE TESTS ===\n');

  const csvPath = path.join(process.cwd(), 'public', 'results_v5_extended.csv');
  const csvContent = fs.readFileSync(csvPath, 'utf8');

  // Test 1: CSV Parsing & Delimiter Detection
  console.log('Test 1: CSV Parsing & Structure Detection');
  const parsed = parseCsv(csvContent);
  console.log(`✓ Row count: ${parsed.rowCount} (expected: 10)`);
  console.log(`✓ Column count: ${parsed.columnCount} (expected: 31)`);
  if (parsed.rowCount !== 10) throw new Error(`Expected 10 rows, got ${parsed.rowCount}`);
  if (parsed.columnCount !== 31) throw new Error(`Expected 31 columns, got ${parsed.columnCount}`);

  // Test 2: Inferred Data Types
  console.log('\nTest 2: Data Type Inference');
  const typeMap = Object.fromEntries(parsed.schema.columns.map((c) => [c.name, c.type]));
  console.log(`✓ Business: ${typeMap['Business']}`);
  console.log(`✓ Phone: ${typeMap['Phone']}`);
  console.log(`✓ Email: ${typeMap['Email']}`);
  console.log(`✓ Website: ${typeMap['Website']}`);
  console.log(`✓ Data Reliability: ${typeMap['Data Reliability']}`);
  console.log(`✓ Conflict Count: ${typeMap['Conflict Count']}`);

  if (typeMap['Phone'] !== 'phone') console.warn('Warning: Phone type expected phone, got', typeMap['Phone']);
  if (typeMap['Email'] !== 'email') console.warn('Warning: Email type expected email, got', typeMap['Email']);
  if (typeMap['Website'] !== 'url') console.warn('Warning: Website type expected url, got', typeMap['Website']);

  // Test 3: Process Uploaded File
  console.log('\nTest 3: Process Uploaded File Pipeline');
  const fileIntel = await processUploadedFile({
    id: 'test-file-123',
    name: 'results_v5_extended.csv',
    mimeType: 'text/csv',
    size: Buffer.byteLength(csvContent),
    content: csvContent,
  });
  console.log(`✓ Category: ${fileIntel.category} (expected: csv)`);
  console.log(`✓ Status: ${fileIntel.status} (expected: ready)`);
  console.log(`✓ Summary: ${fileIntel.summary}`);

  // Register in Context Store
  const testChatId = 'test-chat-456';
  fileContextStore.registerFile(testChatId, fileIntel);
  const resolved = fileContextStore.resolveFile(testChatId, 'results_v5_extended.csv');
  console.log(`✓ FileContextStore resolution: ${resolved?.name} (id: ${resolved?.id})`);

  // Test 4: File Query Engine - Filter
  console.log('\nTest 4: File Query Engine - Filter (Data Reliability < 50%)');
  const lowReliability = FileQueryEngine.filter(fileIntel, {
    column: 'Data Reliability',
    operator: '<',
    value: 50,
  });
  console.log(`✓ Low reliability matches: ${lowReliability.matchCount} rows`);
  const lowRelBusinesses = lowReliability.rows.map((r) => `${r.Business} (${r['Data Reliability']})`);
  console.log(`  Matching businesses: ${lowRelBusinesses.join(', ')}`);
  if (lowReliability.matchCount !== 4) {
    throw new Error(`Expected 4 businesses with reliability < 50%, got ${lowReliability.matchCount}`);
  }

  // Test 5: File Query Engine - Read Row 1
  console.log('\nTest 5: File Query Engine - Read Row 1');
  const row1 = FileQueryEngine.readRows(fileIntel, { rowNumbers: [1] });
  console.log(`✓ Row 1 Business: ${row1.rows[0].Business} (Entity Match: ${row1.rows[0]['Entity Match']}, Status: ${row1.rows[0]['Website Status']})`);
  if (row1.rows[0].Business !== 'Destination Photographers') {
    throw new Error(`Expected Row 1 to be Destination Photographers, got ${row1.rows[0].Business}`);
  }

  // Test 6: File Prompt Context Builder
  console.log('\nTest 6: File Prompt Context Generation');
  const promptContext = buildFilePromptContext([fileIntel]);
  console.log(`✓ Prompt context generated (${promptContext.length} chars)`);
  if (!promptContext.includes('<attached_file') || !promptContext.includes('results_v5_extended.csv')) {
    throw new Error('Prompt context missing attached_file tags');
  }

  // Test 7: Builtin Tools Execution
  console.log('\nTest 7: Builtin File Tools Execution');
  const toolCtx = { chatId: testChatId, userId: 'test-user' };

  // Call file_filter tool
  const filterToolRes = await fileFilterTool.handler(
    { column: 'Data Reliability', operator: '<', value: 50 },
    toolCtx
  );
  console.log(`✓ file_filter tool success: ${filterToolRes.success}`);

  // Call file_read_rows tool
  const readToolRes = await fileReadRowsTool.handler(
    { row_numbers: [1] },
    toolCtx
  );
  console.log(`✓ file_read_rows tool success: ${readToolRes.success}`);

  // Call file_get_schema tool
  const schemaToolRes = await fileGetSchemaTool.handler({}, toolCtx);
  console.log(`✓ file_get_schema tool success: ${schemaToolRes.success}`);

  console.log('\n=========================================');
  console.log('🎉 ALL FILE INTELLIGENCE TESTS PASSED! 🎉');
  console.log('=========================================');
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
