/**
 * Makkari AI — Semantic File Chunker
 * Chunks documents while strictly preserving page boundaries, headings,
 * section context, and keyword metadata for query-aware retrieval.
 */

import { DocumentChunk, DocumentSection } from './file-intelligence';

export class FileChunker {
  /**
   * Fast token estimation (approx 3.8 chars per token)
   */
  public static estimateTokens(text: string): number {
    return Math.ceil(text.length / 3.8);
  }

  /**
   * Extracts keywords from a text chunk
   */
  public static extractKeywords(text: string): string[] {
    const words = text
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));

    const freq: Record<string, number> = {};
    words.forEach((w) => {
      freq[w] = (freq[w] || 0) + 1;
    });

    return Object.entries(freq)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([word]) => word);
  }

  /**
   * Chunks a document preserving page numbers and section headings
   */
  public static chunkDocument(options: {
    documentId: string;
    text: string;
    pages?: Array<{ pageNumber: number; text: string; wordCount: number }>;
    sections?: DocumentSection[];
    maxChunkTokens?: number;
    overlapTokens?: number;
  }): DocumentChunk[] {
    const {
      documentId,
      text,
      pages = [],
      sections = [],
      maxChunkTokens = 400,
      overlapTokens = 50,
    } = options;

    const chunks: DocumentChunk[] = [];
    let chunkCounter = 1;

    // Helper to find the nearest section for a page number
    const getSectionForPage = (pageNo: number): string | undefined => {
      const match = sections
        .filter((s) => s.pageNumber <= pageNo)
        .sort((a, b) => b.pageNumber - a.pageNumber)[0];
      return match?.title;
    };

    if (pages.length > 0) {
      // Chunk page by page to strictly guarantee page-level provenance
      for (const page of pages) {
        const pageText = page.text.trim();
        if (!pageText) continue;

        const pageSection = getSectionForPage(page.pageNumber);
        const paragraphs = pageText.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);

        let currentChunkText = '';
        let currentHeading: string | undefined = undefined;

        for (const para of paragraphs) {
          // Detect subheadings inside the page
          const isHeading =
            /^#{1,4}\s+(.+)$/.test(para) ||
            (para.length < 70 && !para.includes('.') && /^[A-Z][A-Za-z0-9\s&/-]{3,60}$/.test(para));

          if (isHeading) {
            currentHeading = para.replace(/^#+\s*/, '');
          }

          const combined = currentChunkText ? `${currentChunkText}\n\n${para}` : para;
          const tokenCount = this.estimateTokens(combined);

          if (tokenCount > maxChunkTokens && currentChunkText) {
            // Push current chunk
            chunks.push({
              chunkId: `${documentId}_p${page.pageNumber}_c${chunkCounter++}`,
              documentId,
              pageNumber: page.pageNumber,
              sectionTitle: pageSection,
              heading: currentHeading,
              text: currentChunkText,
              tokenCount: this.estimateTokens(currentChunkText),
              keywords: this.extractKeywords(currentChunkText),
            });

            // Start new chunk with overlap if appropriate
            const words = currentChunkText.split(/\s+/);
            const overlapText = words.slice(-Math.min(words.length, overlapTokens)).join(' ');
            currentChunkText = `${overlapText}\n\n${para}`;
          } else {
            currentChunkText = combined;
          }
        }

        if (currentChunkText) {
          chunks.push({
            chunkId: `${documentId}_p${page.pageNumber}_c${chunkCounter++}`,
            documentId,
            pageNumber: page.pageNumber,
            sectionTitle: pageSection,
            heading: currentHeading,
            text: currentChunkText,
            tokenCount: this.estimateTokens(currentChunkText),
            keywords: this.extractKeywords(currentChunkText),
          });
        }
      }
    } else {
      // Fallback for single text blob
      const paragraphs = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
      let currentChunkText = '';

      for (const para of paragraphs) {
        const combined = currentChunkText ? `${currentChunkText}\n\n${para}` : para;
        if (this.estimateTokens(combined) > maxChunkTokens && currentChunkText) {
          chunks.push({
            chunkId: `${documentId}_c${chunkCounter++}`,
            documentId,
            pageNumber: 1,
            text: currentChunkText,
            tokenCount: this.estimateTokens(currentChunkText),
            keywords: this.extractKeywords(currentChunkText),
          });
          currentChunkText = para;
        } else {
          currentChunkText = combined;
        }
      }

      if (currentChunkText) {
        chunks.push({
          chunkId: `${documentId}_c${chunkCounter++}`,
          documentId,
          pageNumber: 1,
          text: currentChunkText,
          tokenCount: this.estimateTokens(currentChunkText),
          keywords: this.extractKeywords(currentChunkText),
        });
      }
    }

    return chunks;
  }
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'from', 'have', 'were', 'which',
  'what', 'when', 'where', 'will', 'your', 'about', 'more', 'some', 'such',
  'into', 'than', 'them', 'then', 'they', 'through', 'over', 'these', 'those',
  'each', 'their', 'there', 'could', 'would', 'should', 'also', 'been', 'being',
]);
