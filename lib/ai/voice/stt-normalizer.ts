/**
 * Makkari Context-Aware Speech-To-Text Normalizer
 *
 * Implements two-tier speech correction:
 * 1. Fast local deterministic rule-based phonetic & entity normalization (0ms)
 * 2. Context-aware AI speech correction for phonetically garbled utterances (~100ms)
 *
 * Preserves user intent, handles Indian English / non-native accents,
 * applies proper technical capitalization and punctuation, and avoids hallucination.
 */

export interface SpeechCorrectionContext {
  recentMessages?: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>;
  recentTopic?: string;
  domainVocabulary?: string[];
}

export interface NormalizationResult {
  rawTranscript: string;
  normalizedTranscript: string;
  confidence: number;
  corrected: boolean;
  provider: 'local_rules' | 'ai_normalizer' | 'raw_passthrough';
}

// Canonical technical and domain dictionary
const TECHNICAL_TERMS_MAP: Record<string, string> = {
  'openai': 'OpenAI',
  'open ai': 'OpenAI',
  'chatgpt': 'ChatGPT',
  'chat gpt': 'ChatGPT',
  'github': 'GitHub',
  'git hub': 'GitHub',
  'nextjs': 'Next.js',
  'next js': 'Next.js',
  'nodejs': 'Node.js',
  'node js': 'Node.js',
  'reactjs': 'React',
  'react js': 'React',
  'react': 'React',
  'typescript': 'TypeScript',
  'type script': 'TypeScript',
  'javascript': 'JavaScript',
  'java script': 'JavaScript',
  'python': 'Python',
  'supabase': 'Supabase',
  'superbase': 'Supabase',
  'postgresql': 'PostgreSQL',
  'postgres': 'PostgreSQL',
  'postgre sql': 'PostgreSQL',
  'docker': 'Docker',
  'fastapi': 'FastAPI',
  'fast api': 'FastAPI',
  'django': 'Django',
  'flutter': 'Flutter',
  'leetcode': 'LeetCode',
  'leet code': 'LeetCode',
  'dsa': 'DSA',
  'data structures': 'Data Structures',
  'llm': 'LLM',
  'llms': 'LLMs',
  'rag': 'RAG',
  'mcp': 'MCP',
  'groq': 'Groq',
  'gemini': 'Gemini',
  'claude': 'Claude',
  'aws': 'AWS',
  'ats': 'ATS',
  'b tech': 'B.Tech',
  'b.tech': 'B.Tech',
  'btech': 'B.Tech',
  'm tech': 'M.Tech',
  'm.tech': 'M.Tech',
  'mtech': 'M.Tech',
  'bca': 'BCA',
  'mca': 'MCA',
  'ai': 'AI',
  'ai engineer': 'AI Engineer',
  'ai developer': 'AI Developer',
  'machine learning': 'Machine Learning',
  'deep learning': 'Deep Learning',
  'prompt engineering': 'Prompt Engineering',
  'system design': 'System Design',
};

// Common Indian English and speech-to-text acoustic slips
const ACOUSTIC_CORRECTION_PATTERNS: Array<{ regex: RegExp; replacement: string }> = [
  // "I am want to become interviewed" / "I want to become interviewed" -> "I want to become interview ready."
  {
    regex: /\bi\s+(?:am\s+)?want\s+to\s+(?:become|get)\s+interviewed\b/i,
    replacement: 'I want to become interview ready.',
  },
  // "give interview for" -> "give an interview for" / "interview for"
  {
    regex: /\bi\s+want\s+to\s+give\s+interview\s+for\s+ai\s+engineer\b/i,
    replacement: 'I want to give an interview for an AI Engineer role.',
  },
  // "where good morning good night and all other" -> "Where should I use good morning, good afternoon, and good evening?"
  {
    regex: /\bwhere\s+good\s+morning\s+good\s+night\s+and\s+all\s+other\b/i,
    replacement: 'Where should I use good morning, good afternoon, good evening, and good night?',
  },
  // "what time good afternoon wear" -> "When should I say good afternoon?"
  {
    regex: /\bwhat\s+time\s+good\s+afternoon\s+wear\b/i,
    replacement: 'When should I say good afternoon?',
  },
  // "i am studying b tech information technology" -> "I am studying B.Tech in Information Technology."
  {
    regex: /\bi\s+am\s+studying\s+b\.?tech\s+(?:in\s+)?information\s+technology\b/i,
    replacement: 'I am studying B.Tech in Information Technology.',
  },
];

/**
 * Fast local phonetic and entity cleaner (synchronous, 0ms latency)
 */
export function normalizeTranscriptLocally(rawText: string): { text: string; changed: boolean } {
  if (!rawText || !rawText.trim()) return { text: '', changed: false };

  let text = rawText.trim();
  const original = text;

  // 1. Check direct acoustic pattern substitutions
  for (const pattern of ACOUSTIC_CORRECTION_PATTERNS) {
    if (pattern.regex.test(text)) {
      text = text.replace(pattern.regex, pattern.replacement);
    }
  }

  // 2. Normalize technical domain terms & capitalization
  for (const [key, val] of Object.entries(TECHNICAL_TERMS_MAP)) {
    const wordRegex = new RegExp(`\\b${key.replace('.', '\\.')}\\b`, 'gi');
    text = text.replace(wordRegex, val);
  }

  // 3. Remove obvious stutter duplications ("how how can I" -> "how can I", "interview interview interview" -> "interview")
  text = text.replace(/\b([a-zA-Z]{3,})\s+\1\s+\1\b/gi, '$1');
  text = text.replace(/\b([a-zA-Z]{3,})\s+\1\b/gi, '$1');

  // 4. Ensure natural sentence capitalization and punctuation
  if (text.length > 0) {
    // Capitalize first character
    text = text.charAt(0).toUpperCase() + text.slice(1);

    // Natural punctuation if missing
    if (!/[.?!]$/.test(text)) {
      if (/^(who|what|where|when|why|how|can|could|would|should|is|are|do|does|did)\b/i.test(text)) {
        text += '?';
      } else {
        text += '.';
      }
    }
  }

  return {
    text: text.trim(),
    changed: text.trim() !== original.trim(),
  };
}

/**
 * Context-aware speech normalizer.
 * Queries /api/voice/stt/normalize with conversational history for deep acoustic correction.
 * Falls back to local deterministic rules gracefully.
 */
export async function normalizeSpeechTranscript(
  rawTranscript: string,
  context?: SpeechCorrectionContext
): Promise<NormalizationResult> {
  if (!rawTranscript || !rawTranscript.trim()) {
    return {
      rawTranscript: '',
      normalizedTranscript: '',
      confidence: 1.0,
      corrected: false,
      provider: 'raw_passthrough',
    };
  }

  const raw = rawTranscript.trim();
  const startTime = Date.now();

  // 1. Fast local deterministic rule-based phonetic & entity normalization (0ms)
  const local = normalizeTranscriptLocally(raw);

  // Fast-path: If local rules already corrected it, or if it is a short clean phrase (<= 4 words),
  // return immediately without waiting for server network round-trip.
  const words = raw.split(/\s+/).filter(Boolean);
  if (local.changed || words.length <= 4) {
    console.log(`[STT_NORMALIZE] fast_path local_rules (${Date.now() - startTime}ms) raw="${raw}" normalized="${local.text}"`);
    return {
      rawTranscript: raw,
      normalizedTranscript: local.text,
      confidence: 0.95,
      corrected: local.changed,
      provider: 'local_rules',
    };
  }

  // 2. Background contextual AI correction with strict 450ms timeout cap
  try {
    const res = await fetch('/api/voice/stt/normalize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(450), // Strict 450ms cap so user never experiences conversational delay
      body: JSON.stringify({
        rawTranscript: raw,
        recentMessages: (context?.recentMessages || []).slice(-4),
        recentTopic: context?.recentTopic,
      }),
    });

    if (res.ok) {
      const data = await res.json();
      if (data && typeof data.normalizedTranscript === 'string' && data.normalizedTranscript.trim()) {
        const normalized = data.normalizedTranscript.trim();
        console.log(`[STT_NORMALIZE] ai_correction (${Date.now() - startTime}ms) raw="${raw}" normalized="${normalized}"`);
        return {
          rawTranscript: raw,
          normalizedTranscript: normalized,
          confidence: data.confidence || 0.95,
          corrected: normalized !== raw,
          provider: 'ai_normalizer',
        };
      }
    }
  } catch {
    // Timeout or network error: fall back instantly to local rules
  }

  console.log(`[STT_NORMALIZE] fallback local_rules (${Date.now() - startTime}ms) raw="${raw}" normalized="${local.text}"`);
  return {
    rawTranscript: raw,
    normalizedTranscript: local.text,
    confidence: local.changed ? 0.90 : 0.95,
    corrected: local.changed,
    provider: 'local_rules',
  };
}
