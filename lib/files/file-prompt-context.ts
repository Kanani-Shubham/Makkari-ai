/**
 * Makkari AI — File Context Builder for LLM Prompt Ingestion
 * Formats attached files into rich, structured ChatGPT/Claude-grade contexts
 * with document profile, query-aware retrieved evidence, and dynamic answer plans.
 */

import { ChatAttachment } from '@/lib/ai/types';
import { FileIntelligence } from './file-intelligence';
import { processUploadedFile } from './file-router';
import { fileContextStore } from './file-context-store';
import { FileRetriever, RetrievalResult } from './file-retriever';
import { AnswerPlanner, AnswerPlan } from '@/lib/ai/answer-planner';
import { FileContextBuilder } from './file-context-builder';
import { DocumentUnderstanding } from './document-understanding';
import { FileChunker } from './file-chunker';

/**
 * Ensures an attachment has full FileIntelligence including document profile and semantic chunks
 */
export async function ensureAttachmentIntelligence(
  att: ChatAttachment,
  chatId: string,
  supabaseClient?: any
): Promise<FileIntelligence> {
  const isPdf = att.mimeType === 'application/pdf' || att.name.toLowerCase().endsWith('.pdf');

  const checkHasContent = (intel?: FileIntelligence | null): boolean => {
    if (!intel) return false;
    if (intel.extractedText && intel.extractedText.trim().length > 0) return true;
    if (intel.allRows && intel.allRows.length > 0) return true;
    if (intel.previewRows && intel.previewRows.length > 0) return true;
    if (intel.schema && intel.schema.columns && intel.schema.columns.length > 0) return true;
    if (intel.pdfStructure?.fullText && intel.pdfStructure.fullText.trim().length > 0) return true;
    if (intel.chunks && intel.chunks.length > 0) return true;
    return false;
  };

  // Helper to ensure profile and chunks exist on intelligence
  const hydrateProfileAndChunks = (intel: FileIntelligence): FileIntelligence => {
    // If extractedText is missing but att.content exists, hydrate extractedText
    if (!intel.extractedText && att.content) {
      intel.extractedText = att.content;
    }
    if (intel.extractedText && (!intel.profile || !intel.chunks || intel.chunks.length === 0)) {
      intel.profile = DocumentUnderstanding.analyzeDocument({
        filename: intel.name,
        text: intel.extractedText,
        pages: intel.pdfStructure?.pages,
        category: intel.category,
      });
      intel.chunks = FileChunker.chunkDocument({
        documentId: intel.id,
        text: intel.extractedText,
        pages: intel.pdfStructure?.pages,
        sections: intel.profile.sections,
      });
    }
    return intel;
  };

  // If intelligence is already ready AND has content, return it
  if (att.intelligence && att.intelligence.status === 'ready') {
    if (checkHasContent(att.intelligence)) {
      const hydrated = hydrateProfileAndChunks(att.intelligence);
      fileContextStore.registerFile(chatId, hydrated);
      return hydrated;
    }
  }

  // Check if already in context store with content
  const existing = fileContextStore.resolveFile(chatId, att.id);
  if (existing && existing.status === 'ready') {
    if (checkHasContent(existing)) {
      const hydrated = hydrateProfileAndChunks(existing);
      att.intelligence = hydrated;
      return hydrated;
    }
  }

  let buffer: ArrayBuffer | undefined = undefined;

  // If storage path exists and buffer is needed for PDF / XLSX, download from Supabase storage
  if (supabaseClient && att.storagePath && (isPdf || att.name.endsWith('.xlsx'))) {
    try {
      const { data: fileBlob } = await supabaseClient.storage.from('chat-attachments').download(att.storagePath);
      if (fileBlob) {
        buffer = await fileBlob.arrayBuffer();
      }
    } catch {
      // Ignore storage download error
    }
  }

  // Process from buffer or content (preserve att.content or existing intelligence extractedText)
  const contentToProcess = att.content || att.intelligence?.extractedText;

  const intel = await processUploadedFile({
    id: att.id,
    name: att.name,
    mimeType: att.mimeType,
    size: att.size,
    content: contentToProcess,
    buffer,
  });

  const hydrated = hydrateProfileAndChunks(intel);
  att.intelligence = hydrated;
  fileContextStore.registerFile(chatId, hydrated);
  return hydrated;
}

/**
 * Builds the comprehensive ChatGPT/Claude-level document context block for the system prompt
 */
export function buildFilePromptContext(
  files: FileIntelligence[],
  options?: {
    mode?: 'compact' | 'retrieval' | 'full';
    userQuery?: string;
  }
): string {
  if (!files || files.length === 0) return '';

  const mode = options?.mode || 'compact';
  const userQuery = options?.userQuery || '';

  const retrievals = new Map<string, RetrievalResult>();
  const answerPlans = new Map<string, AnswerPlan>();

  // If userQuery is present, run query understanding, hierarchical retrieval, and answer planning
  if (userQuery) {
    for (const file of files) {
      const retrieval = FileRetriever.retrieveRelevantContext({
        query: userQuery,
        file,
        maxTokens: mode === 'retrieval' ? 4500 : 7500,
      });
      retrievals.set(file.id, retrieval);

      const plan = AnswerPlanner.generatePlan({
        intent: retrieval.intent,
        retrieval,
        profile: file.profile,
        filename: file.name,
      });
      answerPlans.set(file.id, plan);
    }
  }

  return FileContextBuilder.buildRichPromptContext({
    files,
    userQuery,
    retrievals,
    answerPlans,
    mode,
  });
}
