/**
 * Makkari AI — Query Understanding & Multi-Strategy File Retriever
 * Classifies user intent (task type, requested depth, simple-word mode) and executes
 * hierarchical multi-strategy context retrieval across document chunks, pages, and metadata.
 */

import { DocumentChunk, FileIntelligence, DocumentProfile } from './file-intelligence';

export type TaskType =
  | 'summary'
  | 'project_understanding'
  | 'simple_explanation'
  | 'technical_deep_dive'
  | 'technology_extraction'
  | 'problem_solution'
  | 'hardware_analysis'
  | 'differentiation'
  | 'page_specific'
  | 'table_query'
  | 'search'
  | 'general';

export type ResponseDepth = 'concise' | 'medium' | 'deep' | 'comprehensive';

export interface QueryIntent {
  rawQuery: string;
  taskType: TaskType;
  depth: ResponseDepth;
  isSimpleWordsMode: boolean;
  targetPages: number[];
  targetEntities: string[];
  targetSections: string[];
  isFollowUp: boolean;
}

export interface RetrievedEvidence {
  chunk: DocumentChunk;
  relevanceScore: number;
  matchReasons: string[];
}

export interface RetrievalResult {
  intent: QueryIntent;
  evidence: RetrievedEvidence[];
  profile?: DocumentProfile;
  totalTokensRetrieved: number;
  coverageSummary: string;
}

export class FileRetriever {
  /**
   * Classifies user query into structured intent, task type, depth, and simple-word preference
   */
  public static classifyQuery(query: string, availableSections: string[] = []): QueryIntent {
    const qLower = query.toLowerCase().trim();

    // 1. Detect Simple-Word Mode
    const isSimpleWordsMode = [
      'simple word',
      'simple words',
      'explain simply',
      'easy language',
      'beginner friendly',
      'eli5',
      'explain like i',
      'plain english',
      'layman',
      'in simple terms',
      'simple explanation',
    ].some((k) => qLower.includes(k));

    // 2. Detect Response Depth
    let depth: ResponseDepth = 'medium';
    if (
      qLower.includes('in 2 line') ||
      qLower.includes('in two line') ||
      qLower.includes('one sentence') ||
      qLower.includes('briefly') ||
      qLower.includes('quick summary')
    ) {
      depth = 'concise';
    } else if (
      qLower.includes('detail') ||
      qLower.includes('deep dive') ||
      qLower.includes('thorough') ||
      qLower.includes('in depth') ||
      qLower.includes('comprehensive') ||
      qLower.includes('everything') ||
      qLower.includes('complete project')
    ) {
      depth = qLower.includes('everything') || qLower.includes('complete') ? 'comprehensive' : 'deep';
    }

    // 3. Detect Targeted Page Numbers (e.g. "page 3", "p. 7", "pages 10-11")
    const targetPages: number[] = [];
    const pageMatches = qLower.matchAll(/(?:page|p\.)\s*(\d+)/gi);
    for (const m of pageMatches) {
      const pNum = parseInt(m[1], 10);
      if (!isNaN(pNum) && !targetPages.includes(pNum)) {
        targetPages.push(pNum);
      }
    }

    // 4. Detect Task Type
    let taskType: TaskType = 'general';
    if (targetPages.length > 0) {
      taskType = 'page_specific';
    } else if (
      qLower.includes('summarize') ||
      qLower.includes('summary') ||
      qLower.startsWith('what is this file') ||
      qLower.startsWith('what is this pdf')
    ) {
      taskType = 'summary';
    } else if (
      qLower.includes('detail of project') ||
      qLower.includes('explain project') ||
      qLower.includes('about the project') ||
      qLower.includes('what is the project') ||
      qLower.includes('explain this project') ||
      qLower.includes('overview of project')
    ) {
      taskType = isSimpleWordsMode ? 'simple_explanation' : 'project_understanding';
    } else if (isSimpleWordsMode) {
      taskType = 'simple_explanation';
    } else if (
      qLower.includes('tech stack') ||
      qLower.includes('technologies') ||
      qLower.includes('stack') ||
      qLower.includes('tools used') ||
      qLower.includes('framework')
    ) {
      taskType = 'technology_extraction';
    } else if (
      qLower.includes('hardware') ||
      qLower.includes('snapdragon') ||
      qLower.includes('npu') ||
      qLower.includes('cpu') ||
      qLower.includes('gpu') ||
      qLower.includes('arm')
    ) {
      taskType = 'hardware_analysis';
    } else if (
      qLower.includes('problem') ||
      qLower.includes('solution') ||
      qLower.includes('what problem does this solve')
    ) {
      taskType = 'problem_solution';
    } else if (
      qLower.includes('different') ||
      qLower.includes('differentiation') ||
      qLower.includes('why edge') ||
      qLower.includes('why local') ||
      qLower.includes('unique')
    ) {
      taskType = 'differentiation';
    } else if (
      qLower.includes('table') ||
      qLower.includes('rows') ||
      qLower.includes('columns') ||
      qLower.includes('spreadsheet')
    ) {
      taskType = 'table_query';
    } else if (
      qLower.includes('architecture') ||
      qLower.includes('workflow') ||
      qLower.includes('how does it work')
    ) {
      taskType = 'technical_deep_dive';
    }

    // 5. Match targeted sections
    const targetSections = availableSections.filter((sec) => qLower.includes(sec.toLowerCase()));

    // 6. Detect follow-up signals
    const isFollowUp = [
      'and ',
      'what about',
      'how about',
      'why is',
      'does it also',
      'can it',
      'tell me more',
      'what else',
    ].some((k) => qLower.startsWith(k));

    return {
      rawQuery: query,
      taskType,
      depth,
      isSimpleWordsMode,
      targetPages,
      targetEntities: [],
      targetSections,
      isFollowUp,
    };
  }

  /**
   * Retrieves relevant document chunks and synthesizes hierarchical evidence
   */
  public static retrieveRelevantContext(options: {
    query: string;
    file: FileIntelligence;
    maxTokens?: number;
    maxChunks?: number;
  }): RetrievalResult {
    const { file, maxTokens = 6000, maxChunks = 12 } = options;
    const availableSections = file.pdfStructure?.sections?.map((s) => s.title) || file.profile?.sections?.map((s) => s.title) || [];
    const intent = this.classifyQuery(options.query, availableSections);

    const chunks = file.chunks || [];
    if (chunks.length === 0) {
      return {
        intent,
        evidence: [],
        profile: file.profile,
        totalTokensRetrieved: 0,
        coverageSummary: 'No chunks available for retrieval.',
      };
    }

    const qWords = intent.rawQuery
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3);

    // Scoring function for each chunk
    const scoredEvidence: RetrievedEvidence[] = chunks.map((chunk) => {
      let score = 0;
      const reasons: string[] = [];
      const chunkTextLower = chunk.text.toLowerCase();
      const headingLower = (chunk.heading || '').toLowerCase();
      const sectionLower = (chunk.sectionTitle || '').toLowerCase();

      // 1. Page match boost
      if (intent.targetPages.includes(chunk.pageNumber)) {
        score += 80;
        reasons.push(`Target page ${chunk.pageNumber} match`);
      }

      // 2. Section / Heading match boost
      for (const targetSec of intent.targetSections) {
        if (sectionLower.includes(targetSec.toLowerCase()) || headingLower.includes(targetSec.toLowerCase())) {
          score += 40;
          reasons.push(`Target section "${targetSec}" match`);
        }
      }

      // 3. Task-specific boosts
      if (intent.taskType === 'project_understanding' || intent.taskType === 'simple_explanation') {
        // High boost for overview, problem, solution, architecture, edge AI, hardware
        if (
          sectionLower.includes('overview') ||
          sectionLower.includes('summary') ||
          headingLower.includes('problem') ||
          headingLower.includes('solution') ||
          headingLower.includes('architecture') ||
          headingLower.includes('edge') ||
          headingLower.includes('stack') ||
          headingLower.includes('hardware') ||
          headingLower.includes('differentiation')
        ) {
          score += 35;
          reasons.push('Key project foundation section');
        }
        // Early pages (first 3-5 pages usually set project premise)
        if (chunk.pageNumber <= 4) {
          score += 15;
          reasons.push('Executive intro page');
        }
      } else if (intent.taskType === 'hardware_analysis') {
        if (
          chunkTextLower.includes('snapdragon') ||
          chunkTextLower.includes('npu') ||
          chunkTextLower.includes('cpu') ||
          chunkTextLower.includes('gpu') ||
          chunkTextLower.includes('arm') ||
          chunkTextLower.includes('qualcomm')
        ) {
          score += 50;
          reasons.push('Direct hardware term mention');
        }
      } else if (intent.taskType === 'technology_extraction') {
        if (
          chunkTextLower.includes('stack') ||
          chunkTextLower.includes('technology') ||
          chunkTextLower.includes('libraries') ||
          chunkTextLower.includes('framework') ||
          chunkTextLower.includes('api')
        ) {
          score += 40;
          reasons.push('Technology stack section');
        }
      } else if (intent.taskType === 'differentiation') {
        if (
          chunkTextLower.includes('different') ||
          chunkTextLower.includes('unlike') ||
          chunkTextLower.includes('competitive') ||
          chunkTextLower.includes('why edge')
        ) {
          score += 45;
          reasons.push('Differentiation topic');
        }
      }

      // 4. Keyword frequency matching
      let keywordHits = 0;
      for (const kw of qWords) {
        if (chunk.keywords.includes(kw) || chunkTextLower.includes(kw)) {
          keywordHits++;
        }
      }
      if (keywordHits > 0) {
        score += keywordHits * 10;
        reasons.push(`${keywordHits} query keyword hit(s)`);
      }

      return {
        chunk,
        relevanceScore: score,
        matchReasons: reasons,
      };
    });

    // Sort by relevance score descending
    scoredEvidence.sort((a, b) => b.relevanceScore - a.relevanceScore);

    // Multi-page coverage guarantee for broad questions:
    // If project_understanding or simple_explanation, ensure chunks from different pages are included
    const selected: RetrievedEvidence[] = [];
    const seenPages = new Set<number>();
    let totalTokens = 0;

    // First pass: add top scoring evidence ensuring page diversity
    for (const ev of scoredEvidence) {
      if (selected.length >= maxChunks || totalTokens + ev.chunk.tokenCount > maxTokens) break;

      // In broad modes, give slight preference to new pages until we cover 5 distinct pages
      const isNewPage = !seenPages.has(ev.chunk.pageNumber);
      if (
        (intent.taskType === 'project_understanding' || intent.taskType === 'simple_explanation') &&
        seenPages.size < 6 &&
        !isNewPage &&
        ev.relevanceScore < 50
      ) {
        continue;
      }

      selected.push(ev);
      seenPages.add(ev.chunk.pageNumber);
      totalTokens += ev.chunk.tokenCount;
    }

    // Second pass: fill remaining capacity with best available chunks if budget permits
    for (const ev of scoredEvidence) {
      if (selected.length >= maxChunks || totalTokens + ev.chunk.tokenCount > maxTokens) break;
      if (!selected.some((s) => s.chunk.chunkId === ev.chunk.chunkId)) {
        selected.push(ev);
        seenPages.add(ev.chunk.pageNumber);
        totalTokens += ev.chunk.tokenCount;
      }
    }

    // Sort selected chunks by pageNumber ascending for logical reading order
    selected.sort((a, b) => a.chunk.pageNumber - b.chunk.pageNumber);

    const pagesCovered = Array.from(seenPages).sort((a, b) => a - b);
    const coverageSummary = `Retrieved ${selected.length} chunk(s) across page(s): [${pagesCovered.join(', ')}] (${totalTokens} estimated tokens).`;

    return {
      intent,
      evidence: selected,
      profile: file.profile,
      totalTokensRetrieved: totalTokens,
      coverageSummary,
    };
  }
}
