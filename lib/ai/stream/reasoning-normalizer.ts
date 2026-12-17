/**
 * Makkari AI — Production Streaming Reasoning & Thinking Normalizer
 *
 * Implements a strict streaming state machine that intercepts thinking and reasoning
 * tokens (<think>, <thought>, <reasoning>, [THINK], etc.) across arbitrary chunk
 * boundaries. Reasoning tokens are strictly separated from user-visible content.
 */

export interface NormalizedStreamResult {
  textDelta: string;
  reasoningDelta: string;
}

export class StreamingReasoningNormalizer {
  private buffer: string = '';
  private isInThinkingTag: boolean = false;
  private currentCloseTag: string = '';

  // Canonical opening tags (checked case-insensitively)
  private static readonly OPEN_TAG_SPECS: Array<{ open: string; close: string }> = [
    { open: '<think>', close: '</think>' },
    { open: '<thought>', close: '</thought>' },
    { open: '<reasoning>', close: '</reasoning>' },
    { open: '<thought_process>', close: '</thought_process>' },
    { open: '[think]', close: '[/think]' },
    { open: '[thought]', close: '[/thought]' },
  ];

  /**
   * Processes an incoming streaming chunk.
   * Emits user-visible text strictly in `textDelta` and internal thoughts in `reasoningDelta`.
   */
  public processChunk(chunk: string): NormalizedStreamResult {
    let textDelta = '';
    let reasoningDelta = '';

    this.buffer += chunk;

    while (this.buffer.length > 0) {
      if (!this.isInThinkingTag) {
        // Look for the earliest opening thinking tag
        let earliestIdx = -1;
        let matchedSpec: { open: string; close: string } | null = null;
        const lowerBuf = this.buffer.toLowerCase();

        for (const spec of StreamingReasoningNormalizer.OPEN_TAG_SPECS) {
          const idx = lowerBuf.indexOf(spec.open);
          if (idx !== -1 && (earliestIdx === -1 || idx < earliestIdx)) {
            earliestIdx = idx;
            matchedSpec = spec;
          }
        }

        if (earliestIdx === -1) {
          // Check if buffer ends with a partial opening tag like "<thi", "<th", or "[th"
          const partialMatch = this.buffer.match(/(?:<[a-z_0-9]*|\[[a-z_0-9]*)$/i);
          if (partialMatch && partialMatch.index !== undefined) {
            const safeIdx = partialMatch.index;
            textDelta += this.buffer.slice(0, safeIdx);
            this.buffer = this.buffer.slice(safeIdx);
          } else {
            textDelta += this.buffer;
            this.buffer = '';
          }
          break;
        } else {
          // Emit content before the opening tag as visible text
          textDelta += this.buffer.slice(0, earliestIdx);
          const tagLen = matchedSpec!.open.length;
          this.buffer = this.buffer.slice(earliestIdx + tagLen);
          this.isInThinkingTag = true;
          this.currentCloseTag = matchedSpec!.close;
        }
      }

      if (this.isInThinkingTag) {
        const lowerBuf = this.buffer.toLowerCase();
        // Look for closing tag, or any universal closing think tag
        const closingCandidates = [
          this.currentCloseTag,
          '</think>',
          '</thought>',
          '</reasoning>',
          '</thought_process>',
          '[/think]',
          '[/thought]',
        ];

        let closeIdx = -1;
        let matchedCloseTag = '';

        for (const candidate of closingCandidates) {
          const idx = lowerBuf.indexOf(candidate);
          if (idx !== -1 && (closeIdx === -1 || idx < closeIdx)) {
            closeIdx = idx;
            matchedCloseTag = candidate;
          }
        }

        if (closeIdx === -1) {
          // Check for partial closing tag like "</thi", "</", "[/"
          const partialCloseMatch = this.buffer.match(/(?:<\/[a-z_0-9]*|\[\/[a-z_0-9]*)$/i);
          if (partialCloseMatch && partialCloseMatch.index !== undefined) {
            const safeIdx = partialCloseMatch.index;
            reasoningDelta += this.buffer.slice(0, safeIdx);
            this.buffer = this.buffer.slice(safeIdx);
          } else {
            reasoningDelta += this.buffer;
            this.buffer = '';
          }
          break;
        } else {
          // Found closing tag
          reasoningDelta += this.buffer.slice(0, closeIdx);
          this.buffer = this.buffer.slice(closeIdx + matchedCloseTag.length);
          this.isInThinkingTag = false;
          this.currentCloseTag = '';
        }
      }
    }

    return { textDelta, reasoningDelta };
  }

  /**
   * Finalizes the stream and flushes any pending buffer.
   * If the stream closed while inside a think tag, the unclosed thought is NEVER emitted as text.
   */
  public flush(): NormalizedStreamResult {
    let textDelta = '';
    let reasoningDelta = '';

    if (this.isInThinkingTag) {
      // Unclosed thought: discard from visible text, emit to internal reasoning
      reasoningDelta = this.buffer;
      this.buffer = '';
      this.isInThinkingTag = false;
      this.currentCloseTag = '';
    } else if (this.buffer.length > 0) {
      // Buffer was a false partial tag (e.g. "<5" or "<table")
      textDelta = this.buffer;
      this.buffer = '';
    }

    return { textDelta, reasoningDelta };
  }

  /**
   * Static helper to strip any completed or uncompleted think tags from full text.
   */
  public static sanitizeFullText(text: string): string {
    if (!text) return '';
    return text
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .replace(/<thought>[\s\S]*?<\/thought>/gi, '')
      .replace(/<reasoning>[\s\S]*?<\/reasoning>/gi, '')
      .replace(/<thought_process>[\s\S]*?<\/thought_process>/gi, '')
      .replace(/\[think\][\s\S]*?\[\/think\]/gi, '')
      .replace(/\[thought\][\s\S]*?\[\/thought\]/gi, '')
      .replace(/<think>[\s\S]*$/gi, '') // unclosed think tag at the end
      .replace(/<thought>[\s\S]*$/gi, '')
      .replace(/<reasoning>[\s\S]*$/gi, '')
      .trim();
  }
}
