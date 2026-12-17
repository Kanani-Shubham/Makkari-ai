/**
 * Makkari AI — In-Memory / File Query Engine
 * Executes structured queries (filter, sort, search, read_rows, aggregate, duplicates)
 * over file intelligence datasets.
 */

import { FileIntelligence } from './file-intelligence';

export class FileQueryEngine {
  /**
   * Helper to resolve rows from a FileIntelligence instance
   */
  private static getRows(file: FileIntelligence): Record<string, any>[] {
    return file.allRows || file.previewRows || [];
  }

  /**
   * file_get_metadata: Returns high-level statistics and metadata
   */
  public static getMetadata(file: FileIntelligence): Record<string, any> {
    const isPdf = file.category === 'pdf';
    return {
      id: file.id,
      name: file.name,
      mimeType: file.mimeType,
      category: file.category,
      sizeBytes: file.size,
      rowCount: isPdf ? undefined : file.metadata.rowCount ?? file.allRows?.length ?? file.previewRows?.length ?? 0,
      columnCount: isPdf ? undefined : file.metadata.columnCount ?? file.schema?.columns.length ?? 0,
      pageCount: file.metadata.pages || file.pdfStructure?.pageCount,
      wordCount: file.metadata.wordCount || file.pdfStructure?.wordCount,
      characterCount: file.metadata.characterCount || file.pdfStructure?.characterCount,
      sections: file.pdfStructure?.sections || [],
      links: file.pdfStructure?.links || [],
      extractionStatus: file.pdfStructure?.extractionStatus || (file.extractedText ? 'success' : 'empty'),
      delimiter: file.metadata.delimiter,
      encoding: file.metadata.encoding,
      summary: file.summary,
      profile: file.profile,
    };
  }

  /**
   * file_get_schema: Returns columns and data types
   */
  public static getSchema(file: FileIntelligence): Record<string, any> {
    if (!file.schema) {
      return {
        columns: [],
        rowCount: file.metadata.rowCount ?? 0,
        columnCount: 0,
      };
    }

    return {
      rowCount: file.schema.rowCount,
      columnCount: file.schema.columnCount,
      primaryKeyCandidate: file.schema.primaryKeyCandidate,
      columns: file.schema.columns.map((col) => ({
        name: col.name,
        type: col.type,
        nullable: col.nullable,
        nullCount: col.nullCount,
        distinctCount: col.distinctCount,
        sampleValues: col.sampleValues,
        min: col.min,
        max: col.max,
        mean: col.mean,
      })),
    };
  }

  /**
   * file_get_preview: Returns first N rows
   */
  public static getPreview(file: FileIntelligence, limit: number = 10): Record<string, any>[] {
    const rows = this.getRows(file);
    return rows.slice(0, Math.min(limit, rows.length));
  }

  /**
   * file_read_rows: Read specific row numbers (1-indexed) or a slice
   */
  public static readRows(
    file: FileIntelligence,
    options: { rowNumbers?: number[]; offset?: number; limit?: number }
  ): { totalRows: number; rows: Record<string, any>[] } {
    const all = this.getRows(file);
    const total = file.metadata.rowCount || all.length;

    if (options.rowNumbers && options.rowNumbers.length > 0) {
      const targetIndices = new Set(options.rowNumbers);
      const matched = all.filter((r, idx) => {
        const rowNum = r._rowNumber || idx + 1;
        return targetIndices.has(rowNum);
      });
      return { totalRows: total, rows: matched };
    }

    const offset = Math.max(0, options.offset || 0);
    const limit = Math.min(100, Math.max(1, options.limit || 10));
    return {
      totalRows: total,
      rows: all.slice(offset, offset + limit),
    };
  }

  /**
   * file_search: Full-text search across tabular columns OR document/PDF pages
   */
  public static search(
    file: FileIntelligence,
    query: string,
    columns?: string[]
  ): { matchCount: number; rows?: Record<string, any>[]; passages?: Array<{ pageNumber: number; snippet: string }> } {
    const q = query.trim().toLowerCase();

    // Document / PDF search
    if (file.category === 'pdf' || (file.pdfStructure && file.pdfStructure.pages.length > 0)) {
      const pages = file.pdfStructure?.pages || [];
      if (pages.length > 0) {
        const matchingPassages: Array<{ pageNumber: number; snippet: string }> = [];
        for (const p of pages) {
          if (!p.text) continue;
          const lines = p.text.split(/\r?\n/);
          for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            if (line.toLowerCase().includes(q)) {
              // Context window of 1 line before and after
              const snippetStart = Math.max(0, i - 1);
              const snippetEnd = Math.min(lines.length - 1, i + 1);
              const contextSnippet = lines.slice(snippetStart, snippetEnd + 1).join(' ').trim();
              matchingPassages.push({
                pageNumber: p.pageNumber,
                snippet: contextSnippet,
              });
              if (matchingPassages.length >= 20) break;
            }
          }
          if (matchingPassages.length >= 20) break;
        }

        return {
          matchCount: matchingPassages.length,
          passages: matchingPassages,
        };
      }
    }

    const all = this.getRows(file);
    if (!q) return { matchCount: all.length, rows: all.slice(0, 20) };

    const matched = all.filter((row) => {
      const keysToSearch = columns && columns.length > 0 ? columns : Object.keys(row);
      return keysToSearch.some((k) => {
        if (k.startsWith('_')) return false;
        const val = row[k];
        if (val === null || val === undefined) return false;
        return String(val).toLowerCase().includes(q);
      });
    });

    return {
      matchCount: matched.length,
      rows: matched.slice(0, 50),
    };
  }

  /**
   * file_filter: Filter rows matching a condition (e.g. "Data Reliability < 50%" or "Email is empty")
   */
  public static filter(
    file: FileIntelligence,
    condition: {
      column: string;
      operator: '=' | '!=' | '<' | '>' | '<=' | '>=' | 'contains' | 'starts_with' | 'ends_with' | 'is_empty' | 'not_empty' | 'in';
      value?: any;
    }
  ): { matchCount: number; rows: Record<string, any>[] } {
    const all = this.getRows(file);
    const colName = condition.column.trim();

    // Helper to find closest column name case-insensitively
    const actualCol = Object.keys(all[0] || {}).find(
      (k) => k.toLowerCase() === colName.toLowerCase()
    ) || colName;

    const op = condition.operator;
    const targetVal = condition.value;

    const matched = all.filter((row) => {
      const rawVal = row[actualCol];
      const strVal = rawVal === null || rawVal === undefined ? '' : String(rawVal).trim();

      if (op === 'is_empty') {
        return strVal === '';
      }
      if (op === 'not_empty') {
        return strVal !== '';
      }

      // Percentage or numeric parsing
      const parseNum = (v: any): number => {
        if (typeof v === 'number') return v;
        const cleaned = String(v).replace('%', '').replace(/[$,]/g, '').trim();
        return parseFloat(cleaned);
      };

      const rowNum = parseNum(strVal);
      const targetNum = parseNum(targetVal);

      if (['<', '>', '<=', '>='].includes(op) && !isNaN(rowNum) && !isNaN(targetNum)) {
        if (op === '<') return rowNum < targetNum;
        if (op === '>') return rowNum > targetNum;
        if (op === '<=') return rowNum <= targetNum;
        if (op === '>=') return rowNum >= targetNum;
      }

      if (op === '=') {
        if (!isNaN(rowNum) && !isNaN(targetNum) && targetVal !== '') {
          return rowNum === targetNum;
        }
        return strVal.toLowerCase() === String(targetVal).trim().toLowerCase();
      }

      if (op === '!=') {
        if (!isNaN(rowNum) && !isNaN(targetNum) && targetVal !== '') {
          return rowNum !== targetNum;
        }
        return strVal.toLowerCase() !== String(targetVal).trim().toLowerCase();
      }

      if (op === 'contains') {
        return strVal.toLowerCase().includes(String(targetVal).toLowerCase());
      }
      if (op === 'starts_with') {
        return strVal.toLowerCase().startsWith(String(targetVal).toLowerCase());
      }
      if (op === 'ends_with') {
        return strVal.toLowerCase().endsWith(String(targetVal).toLowerCase());
      }
      if (op === 'in') {
        const list = Array.isArray(targetVal)
          ? targetVal.map((v) => String(v).toLowerCase())
          : String(targetVal).split(',').map((v) => v.trim().toLowerCase());
        return list.includes(strVal.toLowerCase());
      }

      return false;
    });

    return {
      matchCount: matched.length,
      rows: matched,
    };
  }

  /**
   * file_sort: Sort rows by a column ascending or descending
   */
  public static sort(
    file: FileIntelligence,
    column: string,
    direction: 'asc' | 'desc' = 'asc'
  ): Record<string, any>[] {
    const all = [...this.getRows(file)];
    const actualCol = Object.keys(all[0] || {}).find(
      (k) => k.toLowerCase() === column.trim().toLowerCase()
    ) || column;

    all.sort((a, b) => {
      const va = a[actualCol];
      const vb = b[actualCol];

      if (va === null || va === undefined || va === '') return 1;
      if (vb === null || vb === undefined || vb === '') return -1;

      const na = parseFloat(String(va).replace('%', '').replace(/[$,]/g, ''));
      const nb = parseFloat(String(vb).replace('%', '').replace(/[$,]/g, ''));

      if (!isNaN(na) && !isNaN(nb)) {
        return direction === 'asc' ? na - nb : nb - na;
      }

      const sa = String(va).toLowerCase();
      const sb = String(vb).toLowerCase();
      return direction === 'asc' ? sa.localeCompare(sb) : sb.localeCompare(sa);
    });

    return all;
  }

  /**
   * file_aggregate: Compute aggregate metrics (count, sum, avg, min, max, distinct)
   */
  public static aggregate(
    file: FileIntelligence,
    column: string,
    operation: 'count' | 'sum' | 'avg' | 'min' | 'max' | 'distinct_count' | 'value_counts'
  ): Record<string, any> {
    const all = this.getRows(file);
    const actualCol = Object.keys(all[0] || {}).find(
      (k) => k.toLowerCase() === column.trim().toLowerCase()
    ) || column;

    const values = all.map((r) => r[actualCol]).filter((v) => v !== '' && v !== null && v !== undefined);

    if (operation === 'count') {
      return { column: actualCol, count: values.length, totalRows: all.length };
    }

    if (operation === 'distinct_count') {
      const set = new Set(values.map((v) => String(v).toLowerCase()));
      return { column: actualCol, distinctCount: set.size };
    }

    if (operation === 'value_counts') {
      const counts: Record<string, number> = {};
      values.forEach((v) => {
        const s = String(v);
        counts[s] = (counts[s] || 0) + 1;
      });
      return { column: actualCol, valueCounts: counts };
    }

    // Numerical ops
    const nums = values
      .map((v) => parseFloat(String(v).replace('%', '').replace(/[$,]/g, '')))
      .filter((n) => !isNaN(n));

    if (nums.length === 0) {
      return { column: actualCol, operation, result: null, error: 'No numeric values in column' };
    }

    if (operation === 'sum') {
      const sum = nums.reduce((a, b) => a + b, 0);
      return { column: actualCol, sum: Math.round(sum * 100) / 100 };
    }
    if (operation === 'avg') {
      const sum = nums.reduce((a, b) => a + b, 0);
      return { column: actualCol, average: Math.round((sum / nums.length) * 100) / 100 };
    }
    if (operation === 'min') {
      return { column: actualCol, min: Math.min(...nums) };
    }
    if (operation === 'max') {
      return { column: actualCol, max: Math.max(...nums) };
    }

    return { column: actualCol, error: `Unsupported operation ${operation}` };
  }

  /**
   * file_get_column: Returns all values or distinct values for a column
   */
  public static getColumn(
    file: FileIntelligence,
    column: string,
    distinct: boolean = false
  ): { column: string; count: number; values: any[] } {
    const all = this.getRows(file);
    const actualCol = Object.keys(all[0] || {}).find(
      (k) => k.toLowerCase() === column.trim().toLowerCase()
    ) || column;

    const values = all.map((r) => r[actualCol]);
    if (distinct) {
      const distinctVals = Array.from(new Set(values));
      return { column: actualCol, count: distinctVals.length, values: distinctVals };
    }
    return { column: actualCol, count: values.length, values };
  }

  /**
   * file_find_duplicates: Identifies duplicate entries based on one or more columns
   */
  public static findDuplicates(
    file: FileIntelligence,
    column: string
  ): { column: string; duplicateCount: number; duplicateGroups: Record<string, Record<string, any>[]> } {
    const all = this.getRows(file);
    const actualCol = Object.keys(all[0] || {}).find(
      (k) => k.toLowerCase() === column.trim().toLowerCase()
    ) || column;

    const groups: Record<string, Record<string, any>[]> = {};
    for (const row of all) {
      const val = String(row[actualCol] || '').trim().toLowerCase();
      if (!val) continue;
      if (!groups[val]) groups[val] = [];
      groups[val].push(row);
    }

    const duplicates: Record<string, Record<string, any>[]> = {};
    let totalDups = 0;
    for (const [val, rows] of Object.entries(groups)) {
      if (rows.length > 1) {
        duplicates[val] = rows;
        totalDups += rows.length;
      }
    }

    return {
      column: actualCol,
      duplicateCount: totalDups,
      duplicateGroups: duplicates,
    };
  }

  /**
   * file_read: Reads full text or page range from a document/PDF
   */
  public static readDocument(
    file: FileIntelligence,
    options?: { pageStart?: number; pageEnd?: number; maxCharacters?: number }
  ): {
    filename: string;
    pageCount: number;
    pages: Array<{ pageNumber: number; text: string; wordCount: number }>;
    text: string;
    truncated: boolean;
  } {
    const pdfPages = file.pdfStructure?.pages || [];
    const totalPages = file.pdfStructure?.pageCount || pdfPages.length || (file.metadata.pages ?? 1);

    const start = Math.max(1, options?.pageStart || 1);
    const end = Math.min(totalPages, options?.pageEnd || totalPages);

    let selectedPages: Array<{ pageNumber: number; text: string; wordCount: number }> = [];

    if (pdfPages.length > 0) {
      selectedPages = pdfPages
        .filter((p) => p.pageNumber >= start && p.pageNumber <= end)
        .map((p) => ({
          pageNumber: p.pageNumber,
          text: p.text,
          wordCount: p.wordCount,
        }));
    } else if (file.extractedText) {
      selectedPages = [{
        pageNumber: 1,
        text: file.extractedText,
        wordCount: file.extractedText.split(/\s+/).filter(Boolean).length,
      }];
    }

    const maxChars = options?.maxCharacters || 25000;
    let combined = selectedPages.map((p) => `--- PAGE ${p.pageNumber} ---\n${p.text}`).join('\n\n');
    let truncated = false;

    if (combined.length > maxChars) {
      combined = combined.slice(0, maxChars) + '\n\n... [Content truncated due to length]';
      truncated = true;
    }

    return {
      filename: file.name,
      pageCount: totalPages,
      pages: selectedPages,
      text: combined,
      truncated,
    };
  }

  /**
   * file_read_pages: Reads specific page numbers (1-indexed)
   */
  public static readPages(
    file: FileIntelligence,
    pageNumbers: number[]
  ): {
    filename: string;
    requestedPages: number[];
    pages: Array<{ pageNumber: number; text: string; wordCount: number }>;
  } {
    const pdfPages = file.pdfStructure?.pages || [];
    const targetSet = new Set(pageNumbers);

    const matched = pdfPages
      .filter((p) => targetSet.has(p.pageNumber))
      .map((p) => ({
        pageNumber: p.pageNumber,
        text: p.text,
        wordCount: p.wordCount,
      }));

    return {
      filename: file.name,
      requestedPages: pageNumbers,
      pages: matched,
    };
  }

  /**
   * file_get_section: Returns section text or lists available sections
   */
  public static getSections(
    file: FileIntelligence,
    sectionTitle?: string
  ): {
    filename: string;
    availableSections: string[];
    matchedSection?: { title: string; pageNumber: number; content: string };
  } {
    const sections = file.pdfStructure?.sections || [];
    const available = sections.map((s) => s.title);

    if (!sectionTitle) {
      return {
        filename: file.name,
        availableSections: available,
      };
    }

    const query = sectionTitle.trim().toLowerCase();
    const matched = sections.find((s) => s.title.toLowerCase().includes(query) || query.includes(s.title.toLowerCase()));

    if (!matched) {
      return {
        filename: file.name,
        availableSections: available,
      };
    }

    // Find section content from the page
    const page = file.pdfStructure?.pages.find((p) => p.pageNumber === matched.pageNumber);
    let sectionContent = matched.snippet || '';

    if (page && page.text) {
      const lines = page.text.split(/\r?\n/);
      const titleIdx = lines.findIndex((l) => l.trim().toLowerCase().includes(query));
      if (titleIdx !== -1) {
        sectionContent = lines.slice(titleIdx, titleIdx + 30).join('\n');
      }
    }

    return {
      filename: file.name,
      availableSections: available,
      matchedSection: {
        title: matched.title,
        pageNumber: matched.pageNumber,
        content: sectionContent,
      },
    };
  }
}
