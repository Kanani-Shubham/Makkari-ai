/**
 * Makkari AI — File Intelligence Builtin Tools
 * Enables the LLM to inspect, read, search, filter, sort, aggregate,
 * and verify records from structured files (CSV, XLSX, JSON).
 */

import { ToolDefinition } from '../types';
import { fileContextStore } from '@/lib/files/file-context-store';
import { FileQueryEngine } from '@/lib/files/file-query-engine';

export const fileGetMetadataTool: ToolDefinition = {
  id: 'file_get_metadata',
  name: 'file_get_metadata',
  description: 'Retrieves file metadata including row count, column count, delimiter, size, and category.',
  category: 'data',
  permissions: 'read',
  requiresConfirmation: false,
  enabled: true,
  source: 'builtin',
  inputSchema: {
    type: 'object',
    properties: {
      file_id: { type: 'string', description: 'Optional file ID or filename. Defaults to active attached file.' },
    },
  },
  handler: async (args, context) => {
    const file = fileContextStore.resolveFile(context?.chatId, args.file_id);
    if (!file) {
      return { success: false, error: 'No attached file found in conversation.' };
    }
    const meta = FileQueryEngine.getMetadata(file);
    return {
      success: true,
      result: meta,
      formattedOutput: JSON.stringify(meta, null, 2),
    };
  },
};

export const fileGetSchemaTool: ToolDefinition = {
  id: 'file_get_schema',
  name: 'file_get_schema',
  description: 'Retrieves the schema of the file including all column names, inferred data types, null counts, and sample values.',
  category: 'data',
  permissions: 'read',
  requiresConfirmation: false,
  enabled: true,
  source: 'builtin',
  inputSchema: {
    type: 'object',
    properties: {
      file_id: { type: 'string', description: 'Optional file ID or filename. Defaults to active attached file.' },
    },
  },
  handler: async (args, context) => {
    const file = fileContextStore.resolveFile(context?.chatId, args.file_id);
    if (!file) {
      return { success: false, error: 'No attached file found in conversation.' };
    }
    const schema = FileQueryEngine.getSchema(file);
    return {
      success: true,
      result: schema,
      formattedOutput: JSON.stringify(schema, null, 2),
    };
  },
};

export const fileGetPreviewTool: ToolDefinition = {
  id: 'file_get_preview',
  name: 'file_get_preview',
  description: 'Returns the first N preview rows of the file.',
  category: 'data',
  permissions: 'read',
  requiresConfirmation: false,
  enabled: true,
  source: 'builtin',
  inputSchema: {
    type: 'object',
    properties: {
      file_id: { type: 'string', description: 'Optional file ID or filename.' },
      limit: { type: 'number', description: 'Number of rows to return (default: 10, max: 25)' },
    },
  },
  handler: async (args, context) => {
    const file = fileContextStore.resolveFile(context?.chatId, args.file_id);
    if (!file) {
      return { success: false, error: 'No attached file found in conversation.' };
    }
    const limit = Math.min(25, Math.max(1, Number(args.limit) || 10));
    const preview = FileQueryEngine.getPreview(file, limit);
    return {
      success: true,
      result: preview,
      formattedOutput: JSON.stringify(preview, null, 2),
    };
  },
};

export const fileReadRowsTool: ToolDefinition = {
  id: 'file_read_rows',
  name: 'file_read_rows',
  description: 'Reads specific records from the file by 1-based row number (e.g. [1, 2, 5]) or by offset/limit.',
  category: 'data',
  permissions: 'read',
  requiresConfirmation: false,
  enabled: true,
  source: 'builtin',
  inputSchema: {
    type: 'object',
    properties: {
      file_id: { type: 'string', description: 'Optional file ID or filename.' },
      row_numbers: {
        type: 'array',
        items: { type: 'number' },
        description: 'Specific 1-indexed row numbers to read (e.g. [1] for first row, or [1, 3, 5])',
      },
      offset: { type: 'number', description: 'Starting offset (0-indexed)' },
      limit: { type: 'number', description: 'Maximum rows to read' },
    },
  },
  handler: async (args, context) => {
    const file = fileContextStore.resolveFile(context?.chatId, args.file_id);
    if (!file) {
      return { success: false, error: 'No attached file found in conversation.' };
    }
    const rowNumbers = Array.isArray(args.row_numbers) ? args.row_numbers.map(Number) : undefined;
    const offset = args.offset !== undefined ? Number(args.offset) : undefined;
    const limit = args.limit !== undefined ? Number(args.limit) : undefined;

    const res = FileQueryEngine.readRows(file, { rowNumbers, offset, limit });
    return {
      success: true,
      result: res,
      formattedOutput: `Found ${res.rows.length} rows (out of ${res.totalRows} total):\n${JSON.stringify(res.rows, null, 2)}`,
    };
  },
};

export const fileSearchTool: ToolDefinition = {
  id: 'file_search',
  name: 'file_search',
  description: 'Searches for text or substring across all columns or specific columns in the file.',
  category: 'data',
  permissions: 'read',
  requiresConfirmation: false,
  enabled: true,
  source: 'builtin',
  inputSchema: {
    type: 'object',
    properties: {
      file_id: { type: 'string', description: 'Optional file ID or filename.' },
      query: { type: 'string', description: 'The text query to search for' },
      columns: {
        type: 'array',
        items: { type: 'string' },
        description: 'Optional list of columns to restrict search to',
      },
    },
    required: ['query'],
  },
  handler: async (args, context) => {
    const file = fileContextStore.resolveFile(context?.chatId, args.file_id);
    if (!file) {
      return { success: false, error: 'No attached file found in conversation.' };
    }
    const query = String(args.query || '');
    const columns = Array.isArray(args.columns) ? args.columns.map(String) : undefined;

    const res = FileQueryEngine.search(file, query, columns);
    return {
      success: true,
      result: res,
      formattedOutput: `Found ${res.matchCount} matching rows for query "${query}":\n${JSON.stringify(res.rows, null, 2)}`,
    };
  },
};

export const fileFilterTool: ToolDefinition = {
  id: 'file_filter',
  name: 'file_filter',
  description: 'Filters rows in the file matching a condition (e.g. column: "Data Reliability", operator: "<", value: 50).',
  category: 'data',
  permissions: 'read',
  requiresConfirmation: false,
  enabled: true,
  source: 'builtin',
  inputSchema: {
    type: 'object',
    properties: {
      file_id: { type: 'string', description: 'Optional file ID or filename.' },
      column: { type: 'string', description: 'Column name to filter on (e.g. "Data Reliability", "Email", "Website Status")' },
      operator: {
        type: 'string',
        enum: ['=', '!=', '<', '>', '<=', '>=', 'contains', 'starts_with', 'ends_with', 'is_empty', 'not_empty', 'in'],
        description: 'Comparison operator',
      },
      value: { type: 'string', description: 'The value to compare against (e.g. "50", "PARKED", "")' },
    },
    required: ['column', 'operator'],
  },
  handler: async (args, context) => {
    const file = fileContextStore.resolveFile(context?.chatId, args.file_id);
    if (!file) {
      return { success: false, error: 'No attached file found in conversation.' };
    }
    const column = String(args.column || '');
    const operator = args.operator as any;
    const value = args.value;

    const res = FileQueryEngine.filter(file, { column, operator, value });
    return {
      success: true,
      result: res,
      formattedOutput: `Filter matched ${res.matchCount} rows (${column} ${operator} ${value ?? ''}):\n${JSON.stringify(res.rows, null, 2)}`,
    };
  },
};

export const fileSortTool: ToolDefinition = {
  id: 'file_sort',
  name: 'file_sort',
  description: 'Sorts rows by a specified column in ascending or descending order.',
  category: 'data',
  permissions: 'read',
  requiresConfirmation: false,
  enabled: true,
  source: 'builtin',
  inputSchema: {
    type: 'object',
    properties: {
      file_id: { type: 'string', description: 'Optional file ID or filename.' },
      column: { type: 'string', description: 'Column name to sort by' },
      direction: { type: 'string', enum: ['asc', 'desc'], description: 'Sort direction ("asc" or "desc")' },
    },
    required: ['column'],
  },
  handler: async (args, context) => {
    const file = fileContextStore.resolveFile(context?.chatId, args.file_id);
    if (!file) {
      return { success: false, error: 'No attached file found in conversation.' };
    }
    const column = String(args.column || '');
    const direction = (args.direction === 'desc' ? 'desc' : 'asc') as 'asc' | 'desc';

    const sorted = FileQueryEngine.sort(file, column, direction);
    return {
      success: true,
      result: sorted.slice(0, 20),
      formattedOutput: `Sorted by ${column} (${direction}):\n${JSON.stringify(sorted.slice(0, 20), null, 2)}`,
    };
  },
};

export const fileAggregateTool: ToolDefinition = {
  id: 'file_aggregate',
  name: 'file_aggregate',
  description: 'Calculates aggregate statistics on a column: count, sum, avg, min, max, distinct_count, or value_counts.',
  category: 'data',
  permissions: 'read',
  requiresConfirmation: false,
  enabled: true,
  source: 'builtin',
  inputSchema: {
    type: 'object',
    properties: {
      file_id: { type: 'string', description: 'Optional file ID or filename.' },
      column: { type: 'string', description: 'Column name' },
      operation: {
        type: 'string',
        enum: ['count', 'sum', 'avg', 'min', 'max', 'distinct_count', 'value_counts'],
        description: 'Aggregate operation to perform',
      },
    },
    required: ['column', 'operation'],
  },
  handler: async (args, context) => {
    const file = fileContextStore.resolveFile(context?.chatId, args.file_id);
    if (!file) {
      return { success: false, error: 'No attached file found in conversation.' };
    }
    const column = String(args.column || '');
    const operation = args.operation as any;

    const res = FileQueryEngine.aggregate(file, column, operation);
    return {
      success: true,
      result: res,
      formattedOutput: JSON.stringify(res, null, 2),
    };
  },
};

export const fileGetColumnTool: ToolDefinition = {
  id: 'file_get_column',
  name: 'file_get_column',
  description: 'Extracts all values or distinct values for a single column.',
  category: 'data',
  permissions: 'read',
  requiresConfirmation: false,
  enabled: true,
  source: 'builtin',
  inputSchema: {
    type: 'object',
    properties: {
      file_id: { type: 'string', description: 'Optional file ID or filename.' },
      column: { type: 'string', description: 'Column name to extract' },
      distinct: { type: 'boolean', description: 'If true, returns only unique values' },
    },
    required: ['column'],
  },
  handler: async (args, context) => {
    const file = fileContextStore.resolveFile(context?.chatId, args.file_id);
    if (!file) {
      return { success: false, error: 'No attached file found in conversation.' };
    }
    const column = String(args.column || '');
    const distinct = Boolean(args.distinct);

    const res = FileQueryEngine.getColumn(file, column, distinct);
    return {
      success: true,
      result: res,
      formattedOutput: `Column "${column}" (${distinct ? 'distinct' : 'all'} values, count: ${res.count}):\n${JSON.stringify(res.values, null, 2)}`,
    };
  },
};

export const fileFindDuplicatesTool: ToolDefinition = {
  id: 'file_find_duplicates',
  name: 'file_find_duplicates',
  description: 'Finds duplicate rows or duplicate values in a column.',
  category: 'data',
  permissions: 'read',
  requiresConfirmation: false,
  enabled: true,
  source: 'builtin',
  inputSchema: {
    type: 'object',
    properties: {
      file_id: { type: 'string', description: 'Optional file ID or filename.' },
      column: { type: 'string', description: 'Column name to inspect for duplicate values' },
    },
    required: ['column'],
  },
  handler: async (args, context) => {
    const file = fileContextStore.resolveFile(context?.chatId, args.file_id);
    if (!file) {
      return { success: false, error: 'No attached file found in conversation.' };
    }
    const column = String(args.column || '');

    const res = FileQueryEngine.findDuplicates(file, column);
    return {
      success: true,
      result: res,
      formattedOutput: `Duplicate analysis for "${column}": ${res.duplicateCount} duplicate records found.\n${JSON.stringify(res.duplicateGroups, null, 2)}`,
    };
  },
};

export const fileReadTool: ToolDefinition = {
  id: 'file_read',
  name: 'file_read',
  description: 'Reads text content and structure from an attached document (PDF, text, markdown). Can read the whole document or a specific page range.',
  category: 'data',
  permissions: 'read',
  requiresConfirmation: false,
  enabled: true,
  source: 'builtin',
  inputSchema: {
    type: 'object',
    properties: {
      file_id: { type: 'string', description: 'Optional file ID or filename.' },
      page_start: { type: 'number', description: 'Starting page number (1-indexed)' },
      page_end: { type: 'number', description: 'Ending page number (inclusive)' },
    },
  },
  handler: async (args, context) => {
    const file = fileContextStore.resolveFile(context?.chatId, args.file_id);
    if (!file) {
      return { success: false, error: 'No attached file found in conversation.' };
    }

    const doc = FileQueryEngine.readDocument(file, {
      pageStart: args.page_start ? Number(args.page_start) : undefined,
      pageEnd: args.page_end ? Number(args.page_end) : undefined,
    });

    return {
      success: true,
      result: doc,
      formattedOutput: doc.text,
    };
  },
};

export const fileReadPagesTool: ToolDefinition = {
  id: 'file_read_pages',
  name: 'file_read_pages',
  description: 'Reads specific page numbers from an attached document (e.g. pages: [1] or pages: [2]).',
  category: 'data',
  permissions: 'read',
  requiresConfirmation: false,
  enabled: true,
  source: 'builtin',
  inputSchema: {
    type: 'object',
    properties: {
      file_id: { type: 'string', description: 'Optional file ID or filename.' },
      pages: {
        type: 'array',
        items: { type: 'number' },
        description: 'Array of 1-indexed page numbers to read (e.g. [1] or [1, 2])',
      },
    },
    required: ['pages'],
  },
  handler: async (args, context) => {
    const file = fileContextStore.resolveFile(context?.chatId, args.file_id);
    if (!file) {
      return { success: false, error: 'No attached file found in conversation.' };
    }

    const pages = Array.isArray(args.pages) ? args.pages.map(Number) : [1];
    const res = FileQueryEngine.readPages(file, pages);

    const formatted = res.pages.map((p) => `--- PAGE ${p.pageNumber} (${p.wordCount} words) ---\n${p.text}`).join('\n\n');
    return {
      success: true,
      result: res,
      formattedOutput: formatted || 'No content found on the requested pages.',
    };
  },
};

export const fileGetSectionTool: ToolDefinition = {
  id: 'file_get_section',
  name: 'file_get_section',
  description: 'Retrieves a specific section (e.g. "Skills", "Experience", "Projects", "Education") from an attached document, or lists all detected sections.',
  category: 'data',
  permissions: 'read',
  requiresConfirmation: false,
  enabled: true,
  source: 'builtin',
  inputSchema: {
    type: 'object',
    properties: {
      file_id: { type: 'string', description: 'Optional file ID or filename.' },
      section_title: { type: 'string', description: 'Section title to retrieve (e.g. "Skills", "Experience", "Projects"). Omit to list all sections.' },
    },
  },
  handler: async (args, context) => {
    const file = fileContextStore.resolveFile(context?.chatId, args.file_id);
    if (!file) {
      return { success: false, error: 'No attached file found in conversation.' };
    }

    const res = FileQueryEngine.getSections(file, args.section_title);
    return {
      success: true,
      result: res,
      formattedOutput: res.matchedSection
        ? `Section: ${res.matchedSection.title} (Page ${res.matchedSection.pageNumber})\n\n${res.matchedSection.content}`
        : `Available sections in ${res.filename}:\n${res.availableSections.map((s) => `• ${s}`).join('\n')}`,
    };
  },
};

export const allFileTools: ToolDefinition[] = [
  fileGetMetadataTool,
  fileGetSchemaTool,
  fileGetPreviewTool,
  fileReadRowsTool,
  fileReadTool,
  fileReadPagesTool,
  fileGetSectionTool,
  fileSearchTool,
  fileFilterTool,
  fileSortTool,
  fileAggregateTool,
  fileGetColumnTool,
  fileFindDuplicatesTool,
];
