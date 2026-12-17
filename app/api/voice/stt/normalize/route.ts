import { NextRequest, NextResponse } from 'next/server';
import { normalizeTranscriptLocally } from '@/lib/ai/voice/stt-normalizer';
import { createClient } from '@/lib/supabase/server';
import { decryptKey } from '@/lib/ai/encryption';

const SYSTEM_PROMPT = `You are Makkari's Real-Time Speech-To-Text (STT) Phonetic Error Correction Engine.
Your task is to correct raw browser SpeechRecognition output into the accurate utterance the user actually intended to say.

CRITICAL RULES:
1. DO NOT REWRITE OR REPHRASE: If the user said "I want to build an app", do NOT change it to "I would like to construct an application". Preserve the user's natural speaking style and vocabulary.
2. DO NOT HALLUCINATE: Never invent facts or statements the user did not say.
3. FIX ACOUSTIC & PHONETIC SLIPS:
   - "I am want to become interviewed" -> "I want to become interview ready."
   - "now today I want to speak in English and how to talk with people" -> "Now today I want to speak in English and learn how to talk with people."
   - "where good morning good night and all other" -> "Where should I use good morning, good afternoon, good evening, and good night?"
   - "what time good afternoon wear" -> "When should I say good afternoon?"
   - "I want to give interview for AI engineer" -> "I want to give an interview for an AI Engineer role."
   - "i am studying b tech information technology" -> "I am studying B.Tech in Information Technology."
   - "tell me how I can introduce myself" -> "Tell me how I can introduce myself."
4. TECHNICAL TERMINOLOGY & CAPITALIZATION:
   Correctly capitalize and spell technical terms: AI, AI Engineer, Machine Learning, Deep Learning, RAG, LLM, React, Next.js, Node.js, Python, JavaScript, TypeScript, Supabase, PostgreSQL, GitHub, Docker, AWS, Gemini, Groq, OpenAI, ChatGPT, Claude, MCP, FastAPI, Django, Flutter, LeetCode, DSA, B.Tech.
5. INDIAN ENGLISH & ACCENTS:
   Users often speak with Indian English accents, non-native phrasing, or Hinglish (e.g. "Kal interview hai, mujhe prepare karna hai"). Respect natural intent without altering the meaning.
6. PUNCTUATION & CAPITALIZATION:
   Ensure proper initial capitalization and natural punctuation (? or .).

OUTPUT FORMAT:
Respond with valid JSON only:
{
  "normalizedTranscript": "The corrected user utterance",
  "confidence": 0.95,
  "corrected": true
}`;

export async function POST(req: NextRequest) {
  try {
    const { rawTranscript, recentMessages = [], recentTopic } = await req.json();

    if (!rawTranscript || typeof rawTranscript !== 'string' || !rawTranscript.trim()) {
      return NextResponse.json({ error: 'rawTranscript is required' }, { status: 400 });
    }

    const raw = rawTranscript.trim();

    // 1. Resolve API Keys (Groq for ultra-fast <120ms LPU inference, or OpenAI fallback)
    let groqKey = process.env.GROQ_API_KEY;
    let openAiKey = process.env.OPENAI_API_KEY;

    if (!groqKey && !openAiKey) {
      try {
        const supabase = await createClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
          const { data: keyRecords } = await supabase
            .from('user_api_keys')
            .select('provider, encrypted_key, iv')
            .eq('user_id', user.id);

          if (keyRecords) {
            for (const record of keyRecords) {
              if (record.provider === 'groq') {
                groqKey = await decryptKey(record.encrypted_key, record.iv);
              } else if (record.provider === 'openai') {
                openAiKey = await decryptKey(record.encrypted_key, record.iv);
              }
            }
          }
        }
      } catch {
        // Fallback to local
      }
    }

    // Build context summary from recent conversation
    let contextSnippet = '';
    if (recentMessages && recentMessages.length > 0) {
      contextSnippet = 'Recent conversation context:\n' +
        recentMessages
          .slice(-3)
          .map((m: any) => `${m.role}: ${m.content.slice(0, 150)}`)
          .join('\n');
    }
    if (recentTopic) {
      contextSnippet += `\nTopic: ${recentTopic}`;
    }

    const userPromptContent = `${contextSnippet ? contextSnippet + '\n\n' : ''}Raw Speech Transcript to correct:\n"${raw}"`;

    // 2. Fast Path: Groq Llama 3.1 8B Instant (Ultra-fast ~90ms LPU)
    if (groqKey) {
      try {
        const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${groqKey}`,
            'Content-Type': 'application/json',
          },
          signal: AbortSignal.timeout(2200), // Strict 2.2s latency cap
          body: JSON.stringify({
            model: 'llama-3.1-8b-instant',
            messages: [
              { role: 'system', content: SYSTEM_PROMPT },
              { role: 'user', content: userPromptContent },
            ],
            temperature: 0.05,
            max_tokens: 150,
            response_format: { type: 'json_object' },
          }),
        });

        if (groqRes.ok) {
          const groqData = await groqRes.json();
          const parsed = JSON.parse(groqData.choices?.[0]?.message?.content || '{}');
          if (parsed.normalizedTranscript && typeof parsed.normalizedTranscript === 'string') {
            console.log(`[STT_NORMALIZE_API] groq success raw="${raw}" normalized="${parsed.normalizedTranscript}"`);
            return NextResponse.json({
              rawTranscript: raw,
              normalizedTranscript: parsed.normalizedTranscript.trim(),
              confidence: parsed.confidence || 0.95,
              corrected: parsed.normalizedTranscript.trim() !== raw,
              provider: 'groq',
            });
          }
        }
      } catch (err: any) {
        console.warn('[STT_NORMALIZE_API] Groq call notice, falling back:', err.message);
      }
    }

    // 3. Fallback: OpenAI GPT-4o-mini
    if (openAiKey) {
      try {
        const oaiRes = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${openAiKey}`,
            'Content-Type': 'application/json',
          },
          signal: AbortSignal.timeout(2500),
          body: JSON.stringify({
            model: 'gpt-4o-mini',
            messages: [
              { role: 'system', content: SYSTEM_PROMPT },
              { role: 'user', content: userPromptContent },
            ],
            temperature: 0.05,
            max_tokens: 150,
            response_format: { type: 'json_object' },
          }),
        });

        if (oaiRes.ok) {
          const oaiData = await oaiRes.json();
          const parsed = JSON.parse(oaiData.choices?.[0]?.message?.content || '{}');
          if (parsed.normalizedTranscript && typeof parsed.normalizedTranscript === 'string') {
            console.log(`[STT_NORMALIZE_API] openai success raw="${raw}" normalized="${parsed.normalizedTranscript}"`);
            return NextResponse.json({
              rawTranscript: raw,
              normalizedTranscript: parsed.normalizedTranscript.trim(),
              confidence: parsed.confidence || 0.95,
              corrected: parsed.normalizedTranscript.trim() !== raw,
              provider: 'openai',
            });
          }
        }
      } catch (err: any) {
        console.warn('[STT_NORMALIZE_API] OpenAI call notice, falling back:', err.message);
      }
    }

    // 4. Deterministic Local Fallback (0ms)
    const local = normalizeTranscriptLocally(raw);
    return NextResponse.json({
      rawTranscript: raw,
      normalizedTranscript: local.text,
      confidence: local.changed ? 0.88 : 0.95,
      corrected: local.changed,
      provider: 'local_rules',
    });
  } catch (err: any) {
    console.error('[STT_NORMALIZE_API] error:', err);
    return NextResponse.json(
      { error: err.message || 'Internal normalization error' },
      { status: 500 }
    );
  }
}
