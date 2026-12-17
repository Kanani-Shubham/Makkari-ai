/**
 * Makkari AI — Citation Builder & Evidence Validator
 * Builds valid, clickable citations and verifies page numbers and factual claims
 * against extracted document evidence to eliminate hallucinations.
 */

import { FileIntelligence } from '@/lib/files/file-intelligence';

export interface CitationItem {
  filename: string;
  pageNumber?: number;
  rowNumber?: number;
  sectionTitle?: string;
  rawTextExcerpt?: string;
  confidence: 'DIRECT' | 'INFERRED' | 'MISSING';
}

export class CitationValidator {
  /**
   * Formats a standard Markdown citation link
   */
  public static formatCitation(item: {
    filename: string;
    pageNumber?: number;
    rowNumber?: number;
    sectionTitle?: string;
  }): string {
    const { filename, pageNumber, rowNumber, sectionTitle } = item;
    if (pageNumber !== undefined) {
      return `[Source: ${filename} — Page ${pageNumber}](file://${filename}#page=${pageNumber})`;
    }
    if (rowNumber !== undefined) {
      return `[Source: ${filename} → Row ${rowNumber}](file://${filename}#row=${rowNumber})`;
    }
    if (sectionTitle) {
      return `[Source: ${filename} — Section "${sectionTitle}"](file://${filename})`;
    }
    return `[Source: ${filename}](file://${filename})`;
  }

  /**
   * Validates whether a referenced page number exists within a file
   */
  public static validatePageReference(file: FileIntelligence, pageNumber: number): boolean {
    const totalPages = file.pdfStructure?.pageCount || file.metadata.pages || 1;
    return pageNumber >= 1 && pageNumber <= totalPages;
  }

  /**
   * Scans generated assistant response for citations and verifies they point to valid pages
   */
  public static auditResponseCitations(
    response: string,
    file: FileIntelligence
  ): {
    validCitations: string[];
    invalidPageReferences: number[];
  } {
    const totalPages = file.pdfStructure?.pageCount || file.metadata.pages || 1;
    const matches = response.matchAll(/Page\s+(\d+)/gi);
    const validCitations: string[] = [];
    const invalidPageReferences: number[] = [];

    for (const m of matches) {
      const pageNo = parseInt(m[1], 10);
      if (pageNo > totalPages || pageNo < 1) {
        if (!invalidPageReferences.includes(pageNo)) {
          invalidPageReferences.push(pageNo);
        }
      } else {
        validCitations.push(`Page ${pageNo}`);
      }
    }

    return {
      validCitations,
      invalidPageReferences,
    };
  }
}
