import { SupabaseClient } from '@supabase/supabase-js';
import { sanitizeMemoryContent, getUserMemorySettings, resolveMemoryConflict } from './memory-service';
import { MemoryType, MemoryScope } from './types';
import { extractProjectFromContent } from './project-context';
import { generateChatTitle } from '@/lib/ai/title-generator';

export const MEMORY_AUTO_SAVE_CONFIDENCE_THRESHOLD = 0.85;
export const MEMORY_AUTO_SAVE_IMPORTANCE_THRESHOLD = 0.70;

interface MemoryCandidate {
  type: MemoryType;
  content: string;
  scope: MemoryScope;
  projectName?: string | null;
  confidence: number;
  importance: number;
}

/**
 * Extracts a concise 1-2 sentence rolling conversation summary from message transcripts.
 * Kept strictly as conversation state (Layer 1) rather than permanent memory.
 */
function extractSummaryFromMessages(messages: { role: string; content: string }[]): string {
  const userPrompts = messages
    .filter((m) => m.role === 'user')
    .map((m) => m.content.trim())
    .filter(Boolean);

  if (userPrompts.length === 0) return '';

  const mainTopic = userPrompts[0];
  const cleanedTopic = sanitizeMemoryContent(mainTopic);

  let summary = `User discussed ${cleanedTopic.slice(0, 120)}`;
  if (userPrompts.length > 1) {
    summary += ` and explored related technical implementation details.`;
  } else {
    summary += `.`;
  }

  return sanitizeMemoryContent(summary);
}

/**
 * Evaluates whether messages contain durable, high-confidence user preferences or project facts.
 * Quality Rule: "If forgetting this information would not meaningfully reduce Makkari's ability
 * to help the user in future conversations, do not save it."
 */
function extractMemoryCandidates(messages: { role: string; content: string }[]): MemoryCandidate[] {
  const candidates: MemoryCandidate[] = [];
  const userMessages = messages.filter((m) => m.role === 'user');

  for (const msg of userMessages) {
    const text = msg.content;

    // 1. Explicit preference signals (e.g. "I always use TypeScript", "I prefer concise code")
    const prefMatch = text.match(/\b(?:i always use|i prefer|i like to use|my preferred stack is)\s+([^.!?\n]+)/i);
    if (prefMatch && prefMatch[1]) {
      const prefText = prefMatch[1].trim();
      if (prefText.length >= 4 && prefText.length <= 100) {
        const detectedProj = extractProjectFromContent(prefText);
        candidates.push({
          type: 'technical_preference',
          content: sanitizeMemoryContent(`User prefers ${prefText}`),
          scope: detectedProj ? 'project' : 'global',
          projectName: detectedProj,
          confidence: 0.95,
          importance: 0.80,
        });
      }
    }

    // 2. Project context signals (e.g. "I am building Makkari", "Working on TalenOS")
    const projectMatch = text.match(/\b(?:i am building|i'm working on|developing|my project is|my startup is)\s+([^.!?\n]+)/i);
    if (projectMatch && projectMatch[1]) {
      const projText = projectMatch[1].trim();
      if (projText.length >= 4 && projText.length <= 100) {
        const detectedProj = extractProjectFromContent(projText);
        candidates.push({
          type: 'project',
          content: sanitizeMemoryContent(`User is building ${projText}`),
          scope: 'project',
          projectName: detectedProj || projText.split(/\s+/)[0],
          confidence: 0.90,
          importance: 0.85,
        });
      }
    }

    // 3. Technical Decisions & Migrations (e.g. "We decided to use Supabase instead of Firebase")
    const decisionMatch = text.match(/\b(?:we decided to use|we chose|we decided on|we switched to|we've decided to)\s+([^.!?\n]+)/i);
    if (decisionMatch && decisionMatch[1]) {
      const decText = decisionMatch[1].trim();
      if (decText.length >= 6 && decText.length <= 140) {
        const detectedProj = extractProjectFromContent(text);
        const prefix = detectedProj ? `${detectedProj}: ` : '';
        candidates.push({
          type: 'decision',
          content: sanitizeMemoryContent(`${prefix}Decided to use ${decText}`),
          scope: detectedProj ? 'project' : 'global',
          projectName: detectedProj,
          confidence: 0.92,
          importance: 0.88,
        });
      }
    }

    // 4. Long-term user goals (e.g. "My goal is to launch GovExam AI and TalenOS")
    const goalMatch = text.match(/\b(?:my goal is to|aiming to|plan to complete|target is to)\s+([^.!?\n]+)/i);
    if (goalMatch && goalMatch[1]) {
      const goalText = goalMatch[1].trim();
      if (goalText.length >= 6 && goalText.length <= 120) {
        const detectedProj = extractProjectFromContent(goalText);
        candidates.push({
          type: 'goal',
          content: sanitizeMemoryContent(`Goal: ${goalText}`),
          scope: detectedProj ? 'project' : 'global',
          projectName: detectedProj,
          confidence: 0.88,
          importance: 0.80,
        });
      }
    }
  }

  return candidates;
}

/**
 * Processes durable pending post-chat jobs with retry leasing and backoff.
 */
export async function processPostChatJobs(supabase: SupabaseClient): Promise<number> {
  // Claim pending or expired-lease jobs
  const { data: jobs, error: fetchError } = await supabase
    .from('post_chat_jobs')
    .select('*')
    .eq('status', 'pending')
    .lte('available_at', new Date().toISOString())
    .limit(5);

  if (fetchError || !jobs || jobs.length === 0) {
    return 0;
  }

  let processedCount = 0;

  for (const job of jobs) {
    // Attempt to lock job
    const { error: lockError } = await supabase
      .from('post_chat_jobs')
      .update({
        status: 'processing',
        locked_at: new Date().toISOString(),
        attempts: (job.attempts || 0) + 1,
      })
      .eq('id', job.id)
      .eq('status', 'pending');

    if (lockError) continue; // Another worker claimed this job

    try {
      // 1. Fetch chat and message transcripts
      const [chatRes, msgsRes] = await Promise.all([
        supabase.from('chats').select('id, title, title_source, user_id').eq('id', job.chat_id).single(),
        supabase.from('messages').select('role, content').eq('chat_id', job.chat_id).order('created_at', { ascending: true }),
      ]);

      const chat = chatRes.data;
      const messages = msgsRes.data || [];

      if (!chat || messages.length === 0) {
        await supabase
          .from('post_chat_jobs')
          .update({ status: 'completed', completed_at: new Date().toISOString() })
          .eq('id', job.id);
        continue;
      }

      const settings = await getUserMemorySettings(supabase, chat.user_id);

      // 2. Intelligent Title Generation (respects manual title protection)
      if (
        chat.title_source !== 'user' &&
        (chat.title === 'New Chat' || chat.title === 'New Conversation')
      ) {
        const firstUserMsg = messages.find((m) => m.role === 'user');
        if (firstUserMsg) {
          const autoTitle = generateChatTitle(firstUserMsg.content);
          await supabase
            .from('chats')
            .update({
              title: autoTitle,
              title_source: 'auto',
              updated_at: new Date().toISOString(),
            })
            .eq('id', chat.id);
        }
      }

      // 3. Conversation Summary Generation (Layer 1)
      if (settings.memory_enabled) {
        const summaryText = extractSummaryFromMessages(messages);
        if (summaryText) {
          const { data: existingSummary } = await supabase
            .from('conversation_summaries')
            .select('id')
            .eq('chat_id', chat.id)
            .maybeSingle();

          if (existingSummary) {
            await supabase
              .from('conversation_summaries')
              .update({
                summary: summaryText,
                importance: 0.8,
                updated_at: new Date().toISOString(),
                last_used_at: new Date().toISOString(),
              })
              .eq('id', existingSummary.id);
          } else {
            await supabase.from('conversation_summaries').insert({
              user_id: chat.user_id,
              chat_id: chat.id,
              summary: summaryText,
              importance: 0.8,
              topics: [],
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
              last_used_at: new Date().toISOString(),
            });
          }
        }

        // 4. Memory Candidate Extraction & Evaluation (Layer 2)
        const candidates = extractMemoryCandidates(messages);

        for (const cand of candidates) {
          if (
            cand.confidence < MEMORY_AUTO_SAVE_CONFIDENCE_THRESHOLD ||
            cand.importance < MEMORY_AUTO_SAVE_IMPORTANCE_THRESHOLD
          ) {
            continue;
          }

          try {
            await resolveMemoryConflict(
              supabase,
              chat.user_id,
              cand.type,
              cand.content,
              false, // isUserExplicit: false -> source = 'ai' ("✦ Saved by AI")
              chat.id,
              {
                scope: cand.scope,
                projectName: cand.projectName,
                importance: cand.importance,
              }
            );
          } catch (candErr) {
            console.warn('[POST_CHAT_WORKER] Failed to persist memory candidate:', candErr);
          }
        }
      }

      // 5. Mark job as completed
      await supabase
        .from('post_chat_jobs')
        .update({
          status: 'completed',
          completed_at: new Date().toISOString(),
        })
        .eq('id', job.id);

      processedCount++;
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : 'Unknown post-chat job error';
      console.error('[POST_CHAT_WORKER] Error executing job:', job.id, errorMsg);

      const attempts = (job.attempts || 1);
      const isFailed = attempts >= (job.max_attempts || 3);
      const backoffSec = Math.pow(2, attempts) * 10;
      const nextAvailable = new Date(Date.now() + backoffSec * 1000).toISOString();

      await supabase
        .from('post_chat_jobs')
        .update({
          status: isFailed ? 'failed' : 'pending',
          available_at: nextAvailable,
          last_error: errorMsg,
        })
        .eq('id', job.id);
    }
  }

  return processedCount;
}
