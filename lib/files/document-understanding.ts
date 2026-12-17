/**
 * Makkari AI — Document Understanding Engine
 * Extracts hierarchical structural profiles (summary, key topics, problem/solution,
 * target hardware, technologies, claims, and important pages) from documents at ingestion time.
 */

import { DocumentProfile, DocumentSection, DocumentClaim } from './file-intelligence';

export class DocumentUnderstanding {
  /**
   * Builds a structured DocumentProfile from raw document text and page breakdown
   */
  public static analyzeDocument(options: {
    filename: string;
    text: string;
    pages?: Array<{ pageNumber: number; text: string; wordCount: number }>;
    category?: string;
  }): DocumentProfile {
    const { filename, text, pages = [] } = options;
    const lowerText = text.toLowerCase();
    const filenameLower = filename.toLowerCase();

    // 1. Detect Document Type
    let documentType: DocumentProfile['documentType'] = 'general';
    if (
      filenameLower.includes('pitch') ||
      filenameLower.includes('deck') ||
      lowerText.includes('pitch deck') ||
      lowerText.includes('the problem') && lowerText.includes('the solution') ||
      lowerText.includes('market opportunity') ||
      lowerText.includes('differentiation')
    ) {
      documentType = 'pitch_deck';
    } else if (
      filenameLower.includes('resume') ||
      filenameLower.includes('cv') ||
      lowerText.includes('curriculum vitae') ||
      lowerText.includes('work experience') && lowerText.includes('education')
    ) {
      documentType = 'resume';
    } else if (
      filenameLower.includes('spec') ||
      filenameLower.includes('architecture') ||
      lowerText.includes('system architecture') ||
      lowerText.includes('api reference')
    ) {
      documentType = 'technical_spec';
    } else if (
      lowerText.includes('abstract') &&
      lowerText.includes('introduction') &&
      lowerText.includes('conclusion') &&
      lowerText.includes('references')
    ) {
      documentType = 'academic_paper';
    } else if (filenameLower.endsWith('.csv') || filenameLower.endsWith('.xlsx')) {
      documentType = 'spreadsheet';
    }

    // 2. Discover Sections
    const sections: DocumentSection[] = [];
    const importantPages = new Set<number>();

    // Heading patterns: lines in uppercase, markdown headings, or prominent title-like lines
    const lineEntries: Array<{ line: string; pageNumber: number }> = [];
    if (pages.length > 0) {
      pages.forEach((p) => {
        const lines = p.text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        lines.forEach((l) => lineEntries.push({ line: l, pageNumber: p.pageNumber }));
      });
    } else {
      const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      lines.forEach((l) => lineEntries.push({ line: l, pageNumber: 1 }));
    }

    for (let i = 0; i < lineEntries.length; i++) {
      const entry = lineEntries[i];
      const trimmed = entry.line;
      const isMdHeading = /^#{1,4}\s+(.+)$/.test(trimmed);
      const isCapHeading =
        trimmed.length >= 3 &&
        trimmed.length <= 60 &&
        !trimmed.endsWith('.') &&
        !trimmed.includes(':') &&
        (trimmed === trimmed.toUpperCase() || /^[A-Z][A-Za-z0-9\s&/-]{3,50}$/.test(trimmed));

      const isKnownSection = [
        'overview',
        'executive summary',
        'the problem',
        'the solution',
        'problem & solution',
        'architecture',
        'system architecture',
        'key components',
        'target stack',
        'why edge ai',
        'why local-first',
        'differentiation',
        'privacy',
        'security',
        'hardware',
        'implementation',
        'demo',
        'conclusion',
        'next steps',
      ].some((k) => trimmed.toLowerCase().includes(k));

      if (isMdHeading || isKnownSection || (isCapHeading && i > 0 && lineEntries[i - 1].line.length === 0)) {
        const title = trimmed.replace(/^#+\s*/, '').trim();
        if (title.length > 2 && !sections.some((s) => s.title.toLowerCase() === title.toLowerCase())) {
          // Grab snippet of following lines
          const snippetLines = lineEntries.slice(i + 1, i + 4).map((e) => e.line).join(' ');
          sections.push({
            title,
            pageNumber: entry.pageNumber,
            snippet: snippetLines.slice(0, 200),
          });
          importantPages.add(entry.pageNumber);
        }
      }
    }

    // 3. Extract Technologies & Hardware
    const techPatterns = [
      'snapdragon',
      'npu',
      'cpu',
      'gpu',
      'arm',
      'qualcomm',
      'local-first',
      'edge ai',
      'onnx',
      'llama',
      'qwen',
      'deepseek',
      'gemini',
      'groq',
      'openai',
      'anthropic',
      'claude',
      'ollama',
      'next.js',
      'react',
      'typescript',
      'python',
      'fastapi',
      'sqlite',
      'postgres',
      'supabase',
      'redis',
      'docker',
      'webassembly',
      'wasm',
      'webgpu',
      'transformers',
      'pytorch',
    ];

    const foundTechnologies = new Set<string>();
    const foundHardware = new Set<string>();

    techPatterns.forEach((tech) => {
      const reg = new RegExp(`\\b${tech}\\b`, 'i');
      if (reg.test(text)) {
        const canonical = tech.charAt(0).toUpperCase() + tech.slice(1);
        foundTechnologies.add(canonical);
        if (['snapdragon', 'npu', 'cpu', 'gpu', 'arm', 'qualcomm'].includes(tech)) {
          foundHardware.add(tech.toUpperCase());
        }
      }
    });

    // 4. Extract Problem & Solution Statements
    let problemStatement: string | undefined;
    let solutionStatement: string | undefined;

    const probMatch = text.match(/(?:problem|the problem|challenge)[:\s]+([^.\n]+(?:\.[^.\n]+){1,3})/i);
    if (probMatch) {
      problemStatement = probMatch[1].trim();
    }

    const solMatch = text.match(/(?:solution|the solution|our approach|core idea)[:\s]+([^.\n]+(?:\.[^.\n]+){1,3})/i);
    if (solMatch) {
      solutionStatement = solMatch[1].trim();
    }

    // 5. Extract Key Claims & Differentiation
    const claims: DocumentClaim[] = [];
    const differentiation: string[] = [];

    const claimKeywords = ['provides', 'delivers', 'achieves', 'reduces', 'accelerates', 'features', 'enables', 'unique'];
    if (pages.length > 0) {
      pages.forEach((p) => {
        const sentences = p.text.split(/(?<=[.!?])\s+/);
        sentences.forEach((s) => {
          const sTrimmed = s.trim();
          if (sTrimmed.length > 30 && sTrimmed.length < 250) {
            const hasKeyword = claimKeywords.some((k) => sTrimmed.toLowerCase().includes(k));
            if (hasKeyword && claims.length < 15) {
              claims.push({
                statement: sTrimmed,
                pageNumber: p.pageNumber,
                category: sTrimmed.toLowerCase().includes('hardware') || sTrimmed.toLowerCase().includes('npu')
                  ? 'hardware'
                  : sTrimmed.toLowerCase().includes('privacy')
                  ? 'privacy'
                  : sTrimmed.toLowerCase().includes('architecture')
                  ? 'architecture'
                  : 'feature',
              });
            }
            if (
              (sTrimmed.toLowerCase().includes('unlike') ||
                sTrimmed.toLowerCase().includes('difference') ||
                sTrimmed.toLowerCase().includes('differentiation') ||
                sTrimmed.toLowerCase().includes('compared to')) &&
              differentiation.length < 5
            ) {
              differentiation.push(sTrimmed);
            }
          }
        });
      });
    }

    // 6. Key Topics
    const keyTopics: string[] = Array.from(foundTechnologies);
    if (documentType === 'pitch_deck') keyTopics.push('Pitch Deck', 'Product Strategy', 'Edge AI', 'Local-First');
    sections.forEach((s) => {
      if (s.title.length < 30 && !keyTopics.includes(s.title)) {
        keyTopics.push(s.title);
      }
    });

    // 7. Compact Document Summary
    const pageCount = pages.length > 0 ? pages.length : 1;
    const summaryPrefix = `${documentType.replace('_', ' ').toUpperCase()} (${filename}, ${pageCount} page(s)):`;
    const corePoints = [
      problemStatement ? `Problem: ${problemStatement}` : '',
      solutionStatement ? `Solution: ${solutionStatement}` : '',
      foundHardware.size > 0 ? `Target Hardware: ${Array.from(foundHardware).join(', ')}` : '',
      foundTechnologies.size > 0 ? `Key Tech: ${Array.from(foundTechnologies).slice(0, 8).join(', ')}` : '',
    ]
      .filter(Boolean)
      .join(' | ');

    const documentSummary = `${summaryPrefix} ${corePoints || text.slice(0, 300).replace(/\s+/g, ' ')}`;

    return {
      documentSummary,
      documentType,
      keyTopics: keyTopics.slice(0, 15),
      sections,
      entities: Array.from(foundTechnologies),
      technologies: Array.from(foundTechnologies),
      claims: claims.slice(0, 12),
      importantPages: Array.from(importantPages).sort((a, b) => a - b),
      targetHardware: foundHardware.size > 0 ? Array.from(foundHardware) : undefined,
      problemStatement,
      solutionStatement,
      differentiation: differentiation.length > 0 ? differentiation : undefined,
      language: 'en',
    };
  }
}
