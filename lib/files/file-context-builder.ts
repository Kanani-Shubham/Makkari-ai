/**
 * Makkari AI — Production File Context Builder
 * Assembles ChatGPT/Claude-level document context combining:
 * - Ingestion-time Document Profile
 * - Query-aware retrieved semantic evidence chunks
 * - Dynamic Answer Plan
 * - Simple-word mode directives
 * - Citation and evidence-first constraints
 */

import { FileIntelligence } from './file-intelligence';
import { RetrievalResult } from './file-retriever';
import { AnswerPlan } from '@/lib/ai/answer-planner';

export class FileContextBuilder {
  /**
   * Builds the comprehensive file intelligence prompt block for the system prompt
   */
  public static buildRichPromptContext(options: {
    files: FileIntelligence[];
    userQuery?: string;
    retrievals?: Map<string, RetrievalResult>;
    answerPlans?: Map<string, AnswerPlan>;
    mode?: 'compact' | 'retrieval' | 'full';
  }): string {
    const { files, userQuery, retrievals, answerPlans, mode = 'compact' } = options;
    if (!files || files.length === 0) return '';

    const blocks: string[] = [];

    blocks.push('<attached_files_context>');
    blocks.push('The user has attached the following file(s) to this conversation.');
    blocks.push('');
    blocks.push('===============================================================');
    blocks.push('CHATGPT / CLAUDE-GRADE DOCUMENT INTELLIGENCE CONTRACT');
    blocks.push('===============================================================');
    blocks.push('1. GROUNDED FACTUALITY: Every statement derived from the attached document must be strictly traceable to the document evidence provided below. If a detail is not present in the document, explicitly say: "I couldn\'t find that in the uploaded document." Never fabricate metrics, features, or page numbers.');
    blocks.push('2. EXACT CITATIONS: Provide exact source citations with page numbers (e.g. "[Source: {filename} — Page {N}]" or "[Source: {filename} → Row {N}]").');
    blocks.push('3. DEPTH & UNDERSTANDING: Do NOT merely provide a brief, shallow, or generic bulleted summary. Deeply explain the concepts, architecture, rationale, and workflow using the structured evidence below.');
    blocks.push('4. CONVERSATION CONTEXT: If the user asks follow-up questions ("what about hardware", "explain page 3", "tell me more"), maintain this document context as the active reference.');
    blocks.push('');

    for (const file of files) {
      const isPdf = file.category === 'pdf';
      const isTabular = file.category === 'csv' || file.category === 'xlsx';
      const retrieval = retrievals?.get(file.id);
      const plan = answerPlans?.get(file.id);
      const profile = file.profile;

      let fileBlock = `<attached_file id="${file.id}">\n`;
      fileBlock += `NAME: ${file.name}\n`;
      fileBlock += `CATEGORY: ${file.category.toUpperCase()} (${file.mimeType})\n`;
      fileBlock += `SIZE: ${(file.size / 1024).toFixed(1)} KB\n`;
      fileBlock += `STATUS: READY\n`;

      // 1. Ingestion Profile Block
      if (profile) {
        fileBlock += `\n--- STRUCTURED DOCUMENT PROFILE ---\n`;
        fileBlock += `TYPE: ${profile.documentType.toUpperCase()}\n`;
        fileBlock += `SUMMARY: ${profile.documentSummary}\n`;
        if (profile.problemStatement) fileBlock += `CORE PROBLEM: ${profile.problemStatement}\n`;
        if (profile.solutionStatement) fileBlock += `CORE SOLUTION: ${profile.solutionStatement}\n`;
        if (profile.targetHardware && profile.targetHardware.length > 0) {
          fileBlock += `TARGET HARDWARE: ${profile.targetHardware.join(', ')}\n`;
        }
        if (profile.technologies && profile.technologies.length > 0) {
          fileBlock += `KEY TECHNOLOGIES: ${profile.technologies.join(', ')}\n`;
        }
        if (profile.differentiation && profile.differentiation.length > 0) {
          fileBlock += `DIFFERENTIATION: ${profile.differentiation.join('; ')}\n`;
        }
        if (profile.sections && profile.sections.length > 0) {
          fileBlock += `SECTIONS: ${profile.sections.map((s) => `"${s.title}" (Page ${s.pageNumber})`).join(', ')}\n`;
        }
      }

      // 2. Dynamic Answer Plan Block (if generated for user query)
      if (plan) {
        fileBlock += `\n--- DYNAMIC ANSWER PLAN (TAILORED TO USER INTENT) ---\n`;
        fileBlock += `TASK: ${plan.taskType.toUpperCase()}\n`;
        fileBlock += `DIRECTIVE: ${plan.depthDirective}\n`;
        if (plan.simpleWordsMode) {
          fileBlock += `SIMPLE-WORD MODE ACTIVE:\n`;
          fileBlock += `- The user requested explanation in simple words / easy language.\n`;
          fileBlock += `- Translate technical concepts into accessible, clear English.\n`;
          fileBlock += `- Use intuitive real-world analogies (e.g., explain NPU as a dedicated AI co-processor designed for speed and battery efficiency).\n`;
          fileBlock += `- Avoid unnecessary opaque jargon, but DO NOT sacrifice depth or completeness. (Simple != Short).\n`;
        }
        fileBlock += `RECOMMENDED RESPONSE STRUCTURE:\n`;
        plan.outlineSections.forEach((sec, idx) => {
          const pagesInfo = sec.evidencePages && sec.evidencePages.length > 0 ? ` [Evidence: Page(s) ${sec.evidencePages.join(', ')}]` : '';
          fileBlock += `${sec.heading}${pagesInfo}: ${sec.guidance}\n`;
        });
      }

      // 3. Content Block (Full Injection prioritized for specifications, code, and text)
      const isSpecificationOrCode =
        file.name === 'Pasted content' ||
        file.category === 'code' ||
        file.category === 'txt' ||
        file.category === 'markdown' ||
        file.name.toLowerCase().includes('prompt') ||
        file.name.toLowerCase().includes('spec') ||
        file.name.toLowerCase().includes('requirement');

      const maxChars = 300000; // ~75k tokens safe budget

      if (isSpecificationOrCode && file.extractedText) {
        // ALWAYS inject complete specification, code, or pasted content
        fileBlock += `\n--- COMPLETE FILE CONTENT ---\n${file.extractedText.slice(0, maxChars)}\n`;
        if (file.extractedText.length > maxChars) {
          fileBlock += `\n[Note: Content truncated at ${maxChars} characters due to context window limits]\n`;
        }
      } else if (retrieval && retrieval.evidence.length > 0 && mode === 'retrieval') {
        fileBlock += `\n--- RETRIEVED EVIDENCE CHUNKS (${retrieval.coverageSummary}) ---\n`;
        fileBlock += `The following high-relevance sections were retrieved specifically for the user query:\n\n`;

        retrieval.evidence.forEach((ev, idx) => {
          const c = ev.chunk;
          const sectionLabel = c.sectionTitle ? ` | Section: "${c.sectionTitle}"` : '';
          const headingLabel = c.heading ? ` | Heading: "${c.heading}"` : '';
          fileBlock += `[EVIDENCE #${idx + 1} — PAGE ${c.pageNumber}${sectionLabel}${headingLabel}]\n`;
          fileBlock += `${c.text.trim()}\n\n`;
        });
      } else if (isPdf && file.pdfStructure?.pages) {
        const pages = file.pdfStructure.pages;
        fileBlock += `\n--- DOCUMENT CONTENT (Pages 1 to ${pages.length}) ---\n`;
        pages.slice(0, 30).forEach((p) => {
          fileBlock += `[PAGE ${p.pageNumber}]\n${p.text.trim()}\n\n`;
        });
      } else if (file.extractedText) {
        fileBlock += `\n--- EXTRACTED CONTENT ---\n${file.extractedText.slice(0, maxChars)}\n`;
      }

      // 4. Tabular Structure
      if (isTabular && file.schema) {
        const rowCount = file.metadata.rowCount ?? file.allRows?.length ?? 0;
        const colCount = file.metadata.columnCount ?? file.schema.columns.length ?? 0;
        fileBlock += `\n--- TABULAR DATASET ---\n`;
        fileBlock += `Rows: ${rowCount}, Columns: ${colCount}\n`;
        fileBlock += `Columns: ${file.schema.columns.map((c) => `${c.name} (${c.type})`).join(', ')}\n`;

        const sampleRows = file.previewRows || file.allRows?.slice(0, 20) || [];
        if (sampleRows.length > 0) {
          const colNames = file.schema.columns.map((c) => c.name);
          fileBlock += `\nSAMPLE ROWS (Markdown):\n`;
          fileBlock += `| ${colNames.join(' | ')} |\n`;
          fileBlock += `| ${colNames.map(() => '---').join(' | ')} |\n`;
          for (const r of sampleRows) {
            const vals = colNames.map((c) => String(r[c] ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').slice(0, 80));
            fileBlock += `| ${vals.join(' | ')} |\n`;
          }
        }
      }

      fileBlock += `</attached_file>`;
      blocks.push(fileBlock);
    }

    blocks.push('</attached_files_context>');
    return blocks.join('\n\n');
  }

  /**
   * Formats the canonical user message embedding both the explicit user prompt
   * and the extracted file content for instruction-tuned models.
   */
  public static formatCanonicalUserMessage(options: {
    userQuery: string;
    files: FileIntelligence[];
  }): string {
    const { userQuery, files } = options;
    const effectivePrompt = (userQuery || '').trim() || 'Analyze the attached file and respond based on its contents.';

    if (!files || files.length === 0) {
      return effectivePrompt;
    }

    const sections: string[] = [];
    sections.push(`CURRENT USER REQUEST:\n${effectivePrompt}`);

    for (const f of files) {
      const isPasted = f.name === 'Pasted content';
      const fileHeader = `=== ATTACHED FILE: ${f.name} (${f.category.toUpperCase()}) ===`;
      let content = f.extractedText || '';

      if (!content && f.pdfStructure?.fullText) {
        content = f.pdfStructure.fullText;
      }

      if (!content && f.allRows && f.allRows.length > 0) {
        // Tabular data
        const colNames = f.schema?.columns.map((c) => c.name) || Object.keys(f.allRows[0]);
        const header = `| ${colNames.join(' | ')} |\n| ${colNames.map(() => '---').join(' | ')} |`;
        const rows = f.allRows.slice(0, 50).map((r) => {
          return `| ${colNames.map((c) => String(r[c] ?? '').replace(/\|/g, '\\|').slice(0, 80)).join(' | ')} |`;
        });
        content = `${header}\n${rows.join('\n')}`;
      }

      if (content.trim()) {
        sections.push(`${fileHeader}\n[FILE CONTENT]\n${content.trim()}\n=== END OF ATTACHED FILE: ${f.name} ===`);
      } else {
        sections.push(`${fileHeader}\n[METADATA ONLY: ${f.summary || 'No extracted text available'}]\n=== END OF ATTACHED FILE: ${f.name} ===`);
      }
    }

    return sections.join('\n\n');
  }
}
