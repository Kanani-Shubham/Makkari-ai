/**
 * Makkari AI — Production File Intelligence Architecture
 * Core types and data contracts for file detection, parsing, schema inference,
 * previews, and query engine.
 */

export type FileCategory =
  | 'csv'
  | 'xlsx'
  | 'pdf'
  | 'docx'
  | 'txt'
  | 'json'
  | 'markdown'
  | 'image'
  | 'code'
  | 'unknown';

export type ColumnType =
  | 'string'
  | 'integer'
  | 'float'
  | 'boolean'
  | 'date'
  | 'datetime'
  | 'email'
  | 'url'
  | 'phone'
  | 'percentage'
  | 'currency'
  | 'categorical';

export interface ColumnSchema {
  name: string;
  originalName: string;
  type: ColumnType;
  nullable: boolean;
  nullCount: number;
  distinctCount: number;
  sampleValues: (string | number | boolean)[];
  min?: number | string;
  max?: number | string;
  mean?: number;
}

export interface FileSchema {
  columns: ColumnSchema[];
  rowCount: number;
  columnCount: number;
  primaryKeyCandidate?: string;
}

export interface FileProcessingProgress {
  step: 'uploading' | 'detecting' | 'parsing' | 'indexing' | 'ready' | 'error';
  percent: number;
  message: string;
  details?: {
    rowsDetected?: number;
    columnsDetected?: number;
    fileType?: string;
  };
}

export interface FileIntelligence {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  category: FileCategory;
  status: 'uploading' | 'processing' | 'ready' | 'error';
  error?: string;

  metadata: {
    rowCount?: number;
    columnCount?: number;
    delimiter?: string;
    encoding?: string;
    hasHeaders?: boolean;
    pages?: number;
    sheets?: string[];
    lineCount?: number;
    wordCount?: number;
    characterCount?: number;
  };

  schema?: FileSchema;

  /** First 15-20 rows for quick UI preview and LLM context */
  previewRows?: Record<string, any>[];

  /** Complete rows for files within memory threshold (e.g. <= 2000 rows) */
  allRows?: Record<string, any>[];

  /** Summary of the file content for LLM ingestion */
  summary?: string;

  /** Extracted plaintext representation for non-tabular files (PDF, DOCX, TXT) */
  extractedText?: string;

  /** PDF-specific structured pages, sections, and links */
  pdfStructure?: {
    pageCount: number;
    pages: Array<{ pageNumber: number; text: string; wordCount: number; characterCount: number }>;
    sections: Array<{ title: string; pageNumber: number; snippet?: string }>;
    links: string[];
    fullText: string;
    wordCount: number;
    characterCount: number;
    extractionStatus: 'success' | 'partial' | 'empty';
  };

  /** Structured semantic chunks for query-aware retrieval */
  chunks?: DocumentChunk[];

  /** Rich hierarchical document understanding profile */
  profile?: DocumentProfile;

  createdAt: string;
}

export interface DocumentSection {
  title: string;
  pageNumber: number;
  snippet?: string;
  summary?: string;
  topics?: string[];
}

export interface DocumentClaim {
  statement: string;
  pageNumber: number;
  category?: 'architecture' | 'feature' | 'metric' | 'hardware' | 'privacy' | 'general';
}

export interface DocumentProfile {
  documentSummary: string;
  documentType: 'pitch_deck' | 'technical_spec' | 'academic_paper' | 'resume' | 'business_report' | 'spreadsheet' | 'code_doc' | 'general';
  keyTopics: string[];
  sections: DocumentSection[];
  entities: string[];
  technologies: string[];
  claims: DocumentClaim[];
  importantPages: number[];
  targetHardware?: string[];
  problemStatement?: string;
  solutionStatement?: string;
  differentiation?: string[];
  language?: string;
}

export interface DocumentChunk {
  chunkId: string;
  documentId: string;
  pageNumber: number;
  sectionTitle?: string;
  heading?: string;
  text: string;
  tokenCount: number;
  keywords: string[];
  metadata?: Record<string, any>;
}

export interface FileFilterCondition {
  column: string;
  operator: '=' | '!=' | '<' | '>' | '<=' | '>=' | 'contains' | 'starts_with' | 'ends_with' | 'is_empty' | 'not_empty' | 'in';
  value?: any;
}

export interface FileSortCondition {
  column: string;
  direction: 'asc' | 'desc';
}

export interface FileAggregateOptions {
  column: string;
  operation: 'count' | 'sum' | 'avg' | 'min' | 'max' | 'distinct_count' | 'value_counts';
}
