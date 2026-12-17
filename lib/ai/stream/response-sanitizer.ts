/**
 * Makkari AI — Production Response & Persistence Sanitizer
 *
 * Guarantees that no internal model reasoning, chain-of-thought, or raw tool
 * protocols can leak into user-visible chat messages or database persistence.
 */

import { StreamingReasoningNormalizer } from './reasoning-normalizer';

export class ResponseSanitizer {
  /**
   * Sanitizes assistant message content before rendering or database insertion.
   * Strips all hidden tags, tool protocols, and meta-monologue artifacts.
   */
  public static sanitizeVisibleContent(content: string): string {
    if (!content || typeof content !== 'string') return '';

    let clean = content;

    // 1. Remove XML/bracket thinking and reasoning blocks
    clean = StreamingReasoningNormalizer.sanitizeFullText(clean);

    // 2. Remove tool call protocol blocks
    clean = clean
      .replace(/<dots_function_call>[\s\S]*?<\/dots_function_call>/gi, '')
      .replace(/<function_call>[\s\S]*?<\/function_call>/gi, '')
      .replace(/<tool_call>[\s\S]*?<\/tool_call>/gi, '')
      .replace(/<invoke[\s\S]*?<\/invoke>/gi, '')
      .replace(/<tool_result[\s\S]*?<\/tool_result>/gi, '')
      .replace(/<dots_function_call>[\s\S]*$/gi, '')
      .replace(/<tool_call>[\s\S]*$/gi, '')
      .replace(/<invoke[\s\S]*$/gi, '');

    // 3. Remove raw base64 data URLs in text
    clean = clean.replace(/!\[.*?\]\(data:image\/[^)]+\)/g, '');

    // 4. Clean up any remaining leading/trailing whitespace
    return clean.trim();
  }
}
