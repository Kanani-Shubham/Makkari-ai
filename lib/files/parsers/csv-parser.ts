/**
 * Production-Grade RFC 4180 Compliant CSV Parser & Schema Inference Engine
 */

import { ColumnSchema, ColumnType, FileSchema } from '../file-intelligence';

export interface ParsedCsvResult {
  headers: string[];
  originalHeaders: string[];
  rows: Record<string, any>[];
  rowCount: number;
  columnCount: number;
  delimiter: string;
  encoding: string;
  schema: FileSchema;
  previewRows: Record<string, any>[];
  summary: string;
}

/**
 * Detect delimiter by evaluating candidate characters against the first sample lines
 */
export function detectDelimiter(text: string): string {
  const sample = text.slice(0, 5000);
  const candidates = [',', '\t', ';', '|'];
  const lines = sample.split(/\r?\n/).filter((l) => l.trim().length > 0).slice(0, 5);

  if (lines.length === 0) return ',';

  let bestDelimiter = ',';
  let bestConsistency = -1;

  for (const delim of candidates) {
    const counts = lines.map((line) => {
      // count delimiter outside quotes
      let inQuotes = false;
      let count = 0;
      for (let i = 0; i < line.length; i++) {
        if (line[i] === '"') inQuotes = !inQuotes;
        else if (line[i] === delim && !inQuotes) count++;
      }
      return count;
    });

    const first = counts[0];
    const isConsistent = counts.length > 1 && counts.every((c) => c === first && c > 0);
    if (isConsistent && first > bestConsistency) {
      bestConsistency = first;
      bestDelimiter = delim;
    }
  }

  return bestDelimiter;
}

/**
 * RFC 4180 Full State-Machine CSV Tokenizer
 * Handles multi-line quotes, escaped quotes (""), and varied line endings.
 */
export function parseCsvRows(text: string, delimiter: string = ','): string[][] {
  // Strip UTF BOM if present
  let cleanText = text;
  if (cleanText.charCodeAt(0) === 0xfeff) {
    cleanText = cleanText.slice(1);
  }

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;
  let i = 0;
  const len = cleanText.length;

  while (i < len) {
    const char = cleanText[i];

    if (inQuotes) {
      if (char === '"') {
        if (i + 1 < len && cleanText[i + 1] === '"') {
          // Escaped quote "" -> "
          currentField += '"';
          i += 2;
          continue;
        } else {
          // Closing quote
          inQuotes = false;
          i++;
          continue;
        }
      } else {
        currentField += char;
        i++;
        continue;
      }
    } else {
      if (char === '"') {
        inQuotes = true;
        i++;
        continue;
      } else if (char === delimiter) {
        currentRow.push(currentField);
        currentField = '';
        i++;
        continue;
      } else if (char === '\r') {
        if (i + 1 < len && cleanText[i + 1] === '\n') {
          i++;
        }
        currentRow.push(currentField);
        currentField = '';
        if (currentRow.some((f) => f.trim().length > 0)) {
          rows.push(currentRow);
        }
        currentRow = [];
        i++;
        continue;
      } else if (char === '\n') {
        currentRow.push(currentField);
        currentField = '';
        if (currentRow.some((f) => f.trim().length > 0)) {
          rows.push(currentRow);
        }
        currentRow = [];
        i++;
        continue;
      } else {
        currentField += char;
        i++;
        continue;
      }
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    if (currentRow.some((f) => f.trim().length > 0)) {
      rows.push(currentRow);
    }
  }

  return rows;
}

/**
 * Infer data type of a column based on non-empty values
 */
export function inferColumnType(values: (string | null | undefined)[]): ColumnType {
  const nonNulls = values
    .map((v) => (v === null || v === undefined ? '' : String(v).trim()))
    .filter((v) => v.length > 0);

  if (nonNulls.length === 0) return 'string';

  const total = nonNulls.length;

  // 1. Phone number test (e.g. +91 99099 12345, (555) 123-4567, 9825067890)
  const phoneRegex = /^(?:\+?\d{1,4}[-.\s]?)?\(?\d{2,5}\)?[-.\s]?\d{3,5}[-.\s]?\d{3,5}$/;
  const phoneCount = nonNulls.filter((v) => phoneRegex.test(v.replace(/\s+/g, ' ')) && v.replace(/\D/g, '').length >= 7).length;
  if (phoneCount / total >= 0.7) return 'phone';

  // 2. Email test
  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  const emailCount = nonNulls.filter((v) => emailRegex.test(v)).length;
  if (emailCount / total >= 0.7) return 'email';

  // 3. URL test
  const urlRegex = /^(?:https?:\/\/|www\.)[^\s/$.?#].[^\s]*$|^[a-zA-Z0-9-]+\.(?:com|org|net|io|in|co|ai|biz|gov|edu)(?:\/[^\s]*)?$/i;
  const urlCount = nonNulls.filter((v) => urlRegex.test(v)).length;
  if (urlCount / total >= 0.7) return 'url';

  // 4. Percentage test
  const percentageRegex = /^[-+]?[0-9]+(?:\.[0-9]+)?\s*%$/;
  const percentageCount = nonNulls.filter((v) => percentageRegex.test(v)).length;
  if (percentageCount / total >= 0.8) return 'percentage';

  // 5. Currency test
  const currencyRegex = /^[$€£₹¥]\s*[-+]?[0-9,]+(?:\.[0-9]{1,2})?$/;
  const currencyCount = nonNulls.filter((v) => currencyRegex.test(v)).length;
  if (currencyCount / total >= 0.8) return 'currency';

  // 6. Boolean test
  const boolRegex = /^(true|false|yes|no|y|n|1|0)$/i;
  const boolCount = nonNulls.filter((v) => boolRegex.test(v)).length;
  if (boolCount / total >= 0.9) return 'boolean';

  // 7. Integer test
  const intRegex = /^[-+]?\d+$/;
  const intCount = nonNulls.filter((v) => intRegex.test(v)).length;
  if (intCount / total >= 0.9) return 'integer';

  // 8. Float test
  const floatRegex = /^[-+]?\d*\.\d+$/;
  const floatCount = nonNulls.filter((v) => floatRegex.test(v) || intRegex.test(v)).length;
  if (floatCount / total >= 0.9) return 'float';

  // 9. Date/DateTime test
  const isoDateRegex = /^\d{4}-\d{2}-\d{2}(?:[T\s]\d{2}:\d{2}(?::\d{2})?)?/;
  const dateCount = nonNulls.filter((v) => isoDateRegex.test(v) || (!isNaN(Date.parse(v)) && v.length >= 8 && /[/-]/.test(v))).length;
  if (dateCount / total >= 0.8) {
    const hasTime = nonNulls.some((v) => v.includes(':'));
    return hasTime ? 'datetime' : 'date';
  }

  // 10. Categorical test (e.g. status fields, low unique values)
  const uniqueCount = new Set(nonNulls.map((v) => v.toLowerCase())).size;
  if (total >= 5 && uniqueCount <= Math.max(3, total * 0.3) && uniqueCount <= 20) {
    return 'categorical';
  }

  return 'string';
}

/**
 * Deduplicate and normalize header names
 */
export function normalizeHeaders(rawHeaders: string[]): { headers: string[]; originalHeaders: string[] } {
  const seen: Record<string, number> = {};
  const headers: string[] = [];
  const originalHeaders = rawHeaders.map((h) => h.trim());

  rawHeaders.forEach((raw, idx) => {
    let clean = raw.trim();
    if (!clean) {
      clean = `Column_${idx + 1}`;
    }
    // Remove wrapping quotes if present
    if (clean.startsWith('"') && clean.endsWith('"')) {
      clean = clean.slice(1, -1).trim();
    }

    if (seen[clean]) {
      seen[clean]++;
      headers.push(`${clean}_${seen[clean]}`);
    } else {
      seen[clean] = 1;
      headers.push(clean);
    }
  });

  return { headers, originalHeaders };
}

/**
 * Main CSV Parser: parses raw content into structured intelligence
 */
export function parseCsv(content: string, options: { delimiter?: string } = {}): ParsedCsvResult {
  const delimiter = options.delimiter || detectDelimiter(content);
  const rawRows = parseCsvRows(content, delimiter);

  if (rawRows.length === 0) {
    return {
      headers: [],
      originalHeaders: [],
      rows: [],
      rowCount: 0,
      columnCount: 0,
      delimiter,
      encoding: 'UTF-8',
      schema: { columns: [], rowCount: 0, columnCount: 0 },
      previewRows: [],
      summary: 'Empty CSV file',
    };
  }

  const rawHeaderRow = rawRows[0];
  const dataRows = rawRows.slice(1);
  const { headers, originalHeaders } = normalizeHeaders(rawHeaderRow);

  // Map data rows to record objects
  const records: Record<string, any>[] = [];
  dataRows.forEach((row, rowIdx) => {
    const record: Record<string, any> = {
      _rowNumber: rowIdx + 1, // 1-indexed for human readability
    };
    headers.forEach((header, colIdx) => {
      const val = row[colIdx] !== undefined ? row[colIdx].trim() : '';
      record[header] = val;
    });
    records.push(record);
  });

  // Calculate Column Schemas & Statistics
  const columnSchemas: ColumnSchema[] = headers.map((header, colIdx) => {
    const colValues = records.map((r) => r[header]);
    const inferredType = inferColumnType(colValues);

    const nonNulls = colValues.filter((v) => v !== '' && v !== null && v !== undefined);
    const nullCount = colValues.length - nonNulls.length;
    const distinctSet = new Set(nonNulls);
    const distinctCount = distinctSet.size;
    const sampleValues = Array.from(distinctSet).slice(0, 5);

    let min: number | string | undefined;
    let max: number | string | undefined;
    let mean: number | undefined;

    if (inferredType === 'integer' || inferredType === 'float') {
      const numVals = nonNulls.map((v) => parseFloat(v)).filter((n) => !isNaN(n));
      if (numVals.length > 0) {
        min = Math.min(...numVals);
        max = Math.max(...numVals);
        mean = numVals.reduce((a, b) => a + b, 0) / numVals.length;
      }
    } else if (inferredType === 'percentage') {
      const numVals = nonNulls.map((v) => parseFloat(v.replace('%', ''))).filter((n) => !isNaN(n));
      if (numVals.length > 0) {
        min = `${Math.min(...numVals)}%`;
        max = `${Math.max(...numVals)}%`;
      }
    }

    return {
      name: header,
      originalName: originalHeaders[colIdx] || header,
      type: inferredType,
      nullable: nullCount > 0,
      nullCount,
      distinctCount,
      sampleValues,
      min,
      max,
      mean: mean !== undefined ? Math.round(mean * 100) / 100 : undefined,
    };
  });

  const schema: FileSchema = {
    columns: columnSchemas,
    rowCount: records.length,
    columnCount: headers.length,
    primaryKeyCandidate: columnSchemas.find((c) => c.distinctCount === records.length && !c.nullable)?.name,
  };

  const previewRows = records.slice(0, 15);

  const summary = `CSV dataset with ${records.length} rows and ${headers.length} columns. Columns: ${headers.slice(0, 10).join(', ')}${headers.length > 10 ? ` and ${headers.length - 10} more` : ''}.`;

  return {
    headers,
    originalHeaders,
    rows: records,
    rowCount: records.length,
    columnCount: headers.length,
    delimiter,
    encoding: 'UTF-8',
    schema,
    previewRows,
    summary,
  };
}

/**
 * Escapes CSV formulas to prevent spreadsheet injection (DDE attacks)
 */
export function sanitizeCellForDisplay(val: unknown): string {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}
