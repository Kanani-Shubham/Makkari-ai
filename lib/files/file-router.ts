/**
 * Makkari AI — File Router & Intelligence Processor
 * Dispatches uploaded files to appropriate parsers and produces standard FileIntelligence.
 */

import { FileIntelligence, FileCategory } from './file-intelligence';
import { parseCsv } from './parsers/csv-parser';
import { parsePdfBuffer } from './parsers/pdf-parser';
import { DocumentUnderstanding } from './document-understanding';
import { FileChunker } from './file-chunker';
import JSZip from 'jszip';

export interface ProcessFileInput {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  content?: string;
  buffer?: Buffer | ArrayBuffer;
}

/**
 * Determine high-level category from filename and mimeType
 */
export function determineFileCategory(name: string, mimeType: string): FileCategory {
  const ext = (name.split('.').pop() || '').toLowerCase();

  if (ext === 'csv') return 'csv';
  if (ext === 'xlsx' || ext === 'xls') return 'xlsx';
  if (ext === 'pdf') return 'pdf';
  if (ext === 'docx' || ext === 'doc') return 'docx';
  if (ext === 'json') return 'json';
  if (ext === 'md' || ext === 'markdown') return 'markdown';
  if (['txt', 'log', 'rtf', 'tsv'].includes(ext)) return 'txt';
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'ico', 'avif'].includes(ext) || mimeType.startsWith('image/')) {
    return 'image';
  }
  if (['js', 'ts', 'jsx', 'tsx', 'py', 'html', 'css', 'scss', 'c', 'cpp', 'rs', 'go', 'java', 'sql', 'sh', 'yaml', 'yml'].includes(ext)) {
    return 'code';
  }

  if (mimeType === 'text/csv') return 'csv';
  if (mimeType.includes('spreadsheet') || mimeType.includes('excel')) return 'xlsx';
  if (mimeType === 'application/pdf') return 'pdf';
  if (mimeType === 'application/json') return 'json';
  if (mimeType.startsWith('text/')) return 'txt';

  return 'unknown';
}

/**
 * Parses XLSX files using JSZip to read sharedStrings and sheet data
 */
async function parseXlsxBuffer(buffer: ArrayBuffer | Buffer): Promise<{
  rows: Record<string, any>[];
  headers: string[];
  rowCount: number;
  columnCount: number;
  sheetNames: string[];
}> {
  try {
    const zip = await JSZip.loadAsync(buffer);
    const workbookXml = await zip.file('xl/workbook.xml')?.async('text');
    const sheetNames: string[] = [];

    if (workbookXml) {
      const sheetMatches = workbookXml.match(/<sheet[^>]+name="([^"]+)"/g);
      if (sheetMatches) {
        for (const m of sheetMatches) {
          const nameMatch = m.match(/name="([^"]+)"/);
          if (nameMatch) sheetNames.push(nameMatch[1]);
        }
      }
    }

    // Shared strings
    const sharedStringsXml = await zip.file('xl/sharedStrings.xml')?.async('text');
    const sharedStrings: string[] = [];
    if (sharedStringsXml) {
      const strMatches = sharedStringsXml.match(/<si>([\s\S]*?)<\/si>/g) || [];
      for (const si of strMatches) {
        const textParts = si.match(/<t[^>]*>([\s\S]*?)<\/t>/g) || [];
        const combined = textParts.map((t) => t.replace(/<[^>]+>/g, '')).join('');
        sharedStrings.push(combined);
      }
    }

    // First sheet
    const sheet1Xml = await zip.file('xl/worksheets/sheet1.xml')?.async('text');
    if (!sheet1Xml) {
      return { rows: [], headers: [], rowCount: 0, columnCount: 0, sheetNames };
    }

    const rowMatches = sheet1Xml.match(/<row[^>]*>([\s\S]*?)<\/row>/g) || [];
    const tableData: string[][] = [];

    for (const rowXml of rowMatches) {
      const cellMatches = rowXml.match(/<c[^>]*>([\s\S]*?)<\/c>/g) || [];
      const rowValues: string[] = [];

      for (const cellXml of cellMatches) {
        const isString = cellXml.includes('t="s"');
        const vMatch = cellXml.match(/<v>(.*?)<\/v>/);
        if (vMatch) {
          const val = vMatch[1];
          if (isString) {
            const idx = parseInt(val, 10);
            rowValues.push(sharedStrings[idx] || '');
          } else {
            rowValues.push(val);
          }
        } else {
          rowValues.push('');
        }
      }
      if (rowValues.some((v) => v.trim().length > 0)) {
        tableData.push(rowValues);
      }
    }

    if (tableData.length === 0) {
      return { rows: [], headers: [], rowCount: 0, columnCount: 0, sheetNames };
    }

    const headers = tableData[0].map((h, i) => h.trim() || `Column_${i + 1}`);
    const rows = tableData.slice(1).map((r, rowIdx) => {
      const rec: Record<string, any> = { _rowNumber: rowIdx + 1 };
      headers.forEach((h, colIdx) => {
        rec[h] = r[colIdx] || '';
      });
      return rec;
    });

    return {
      rows,
      headers,
      rowCount: rows.length,
      columnCount: headers.length,
      sheetNames: sheetNames.length > 0 ? sheetNames : ['Sheet1'],
    };
  } catch (err) {
    console.warn('[XLSX_PARSER] Failed parsing XLSX buffer:', err);
    return { rows: [], headers: [], rowCount: 0, columnCount: 0, sheetNames: [] };
  }
}

/**
 * Master Processor: Converts raw file into rich FileIntelligence
 */
export async function processUploadedFile(input: ProcessFileInput): Promise<FileIntelligence> {
  const category = determineFileCategory(input.name, input.mimeType);
  const now = new Date().toISOString();

  const base: FileIntelligence = {
    id: input.id,
    name: input.name,
    mimeType: input.mimeType,
    size: input.size,
    category,
    status: 'ready',
    metadata: {},
    createdAt: now,
  };

  try {
    if (category === 'csv') {
      const text = input.content || '';
      if (!text.trim()) {
        base.status = 'ready';
        base.metadata = { rowCount: 0, columnCount: 0 };
        base.summary = 'Empty CSV file.';
        return base;
      }

      const parsed = parseCsv(text);
      base.metadata = {
        rowCount: parsed.rowCount,
        columnCount: parsed.columnCount,
        delimiter: parsed.delimiter,
        encoding: parsed.encoding,
        hasHeaders: true,
      };
      base.schema = parsed.schema;
      base.previewRows = parsed.previewRows;
      // Keep all rows in memory for quick querying if <= 2000 rows
      if (parsed.rowCount <= 2000) {
        base.allRows = parsed.rows;
      }
      base.summary = parsed.summary;
      return base;
    }

    if (category === 'xlsx' && (input.buffer || input.content)) {
      let buf: any = undefined;
      if (input.buffer) {
        buf = input.buffer;
      } else if (typeof Buffer !== 'undefined') {
        buf = Buffer.from(input.content || '', 'utf-8');
      } else {
        buf = new TextEncoder().encode(input.content || '').buffer;
      }

      const parsed = await parseXlsxBuffer(buf);
      base.metadata = {
        rowCount: parsed.rowCount,
        columnCount: parsed.columnCount,
        sheets: parsed.sheetNames,
        hasHeaders: true,
      };

      if (parsed.rows.length > 0) {
        // Convert to CSV-like format to reuse column inference
        const csvSimulated = [
          parsed.headers.join(','),
          ...parsed.rows.map((r) => parsed.headers.map((h) => `"${String(r[h] || '').replace(/"/g, '""')}"`).join(',')),
        ].join('\n');

        const csvIntel = parseCsv(csvSimulated);
        base.schema = csvIntel.schema;
        base.previewRows = csvIntel.previewRows;
        if (parsed.rowCount <= 2000) {
          base.allRows = parsed.rows;
        }
        base.summary = `Excel spreadsheet (${parsed.sheetNames.join(', ')}) with ${parsed.rowCount} rows and ${parsed.columnCount} columns.`;
      } else {
        base.summary = `Excel workbook with sheet(s): ${parsed.sheetNames.join(', ')}`;
      }
      return base;
    }

    if (category === 'json') {
      const text = input.content || '';
      try {
        const parsed = JSON.parse(text);
        if (Array.isArray(parsed)) {
          const rowCount = parsed.length;
          const first = parsed[0] || {};
          const keys = typeof first === 'object' && first !== null ? Object.keys(first) : ['value'];

          base.metadata = {
            rowCount,
            columnCount: keys.length,
          };
          base.previewRows = parsed.slice(0, 15);
          if (rowCount <= 2000) {
            base.allRows = parsed;
          }
          base.summary = `JSON array containing ${rowCount} objects with fields: ${keys.slice(0, 10).join(', ')}.`;
        } else if (typeof parsed === 'object' && parsed !== null) {
          const keys = Object.keys(parsed);
          base.metadata = {
            columnCount: keys.length,
          };
          base.summary = `JSON object with ${keys.length} top-level keys: ${keys.slice(0, 15).join(', ')}.`;
          base.extractedText = text.slice(0, 5000);
        }
      } catch {
        base.summary = 'JSON file (raw content preview available).';
        base.extractedText = text.slice(0, 3000);
      }
      return base;
    }

    if (category === 'txt' || category === 'markdown' || category === 'code') {
      const text = input.content || '';
      const lines = text.split(/\r?\n/);
      const words = text.trim() ? text.trim().split(/\s+/).length : 0;

      base.metadata = {
        lineCount: lines.length,
        wordCount: words,
      };
      base.extractedText = text;
      base.profile = DocumentUnderstanding.analyzeDocument({
        filename: input.name,
        text,
        category,
      });
      base.chunks = FileChunker.chunkDocument({
        documentId: input.id,
        text,
      });
      base.summary = base.profile.documentSummary;
      return base;
    }

    if (category === 'pdf') {
      let buf: ArrayBuffer | Buffer | Uint8Array | undefined = input.buffer;
      if (!buf && input.content) {
        if (typeof Buffer !== 'undefined') {
          buf = Buffer.from(input.content, input.content.startsWith('data:') ? 'base64' : 'latin1');
        } else {
          buf = new TextEncoder().encode(input.content);
        }
      }

      if (buf) {
        const parsedPdf = await parsePdfBuffer(buf, input.name);
        base.metadata = {
          pages: parsedPdf.pageCount,
          wordCount: parsedPdf.wordCount,
          characterCount: parsedPdf.characterCount,
          lineCount: parsedPdf.fullText ? parsedPdf.fullText.split(/\r?\n/).length : 0,
        };
        base.extractedText = parsedPdf.fullText;
        base.pdfStructure = parsedPdf;
        base.profile = DocumentUnderstanding.analyzeDocument({
          filename: input.name,
          text: parsedPdf.fullText,
          pages: parsedPdf.pages,
          category: 'pdf',
        });
        base.chunks = FileChunker.chunkDocument({
          documentId: input.id,
          text: parsedPdf.fullText,
          pages: parsedPdf.pages,
          sections: base.profile.sections,
        });
        base.summary = base.profile.documentSummary || parsedPdf.summary;
        base.status = 'ready';
        return base;
      } else {
        base.summary = `PDF document (${input.name}, ${(input.size / 1024).toFixed(1)} KB).`;
        return base;
      }
    }

    // Fallback for DOCX or unknown
    base.summary = `Attached file: ${input.name} (${(input.size / 1024).toFixed(1)} KB, type: ${input.mimeType})`;
    return base;
  } catch (err: any) {
    console.error(`[FILE_PROCESSOR] Error processing ${input.name}:`, err);
    base.status = 'error';
    base.error = err.message || 'File processing failed';
    return base;
  }
}
