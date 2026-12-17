export type ControlActionType = 'PAUSE' | 'CANCEL' | 'REPEAT' | 'CONTINUE' | 'NONE';

export interface ControlIntentResult {
  isControl: boolean;
  action: ControlActionType;
  confidence: number;
  rawText: string;
  normalizedText: string;
}

export class ControlIntentDetector {
  private static PAUSE_PATTERNS = [
    /^(please\s+)?(hold on|wait|wait a sec|wait a second|pause|hold up|just a second|just a sec|pause for a moment)(\s+please)?$/i,
  ];

  private static CANCEL_PATTERNS = [
    /^(please\s+)?(stop|cancel|terminate|abort|never mind|nevermind|forget it|stop speaking|stop talking|stop listening|stop now|cancel that|stop that|cancel research)(\s+(please|now))?$/i,
  ];

  private static REPEAT_PATTERNS = [
    /^(can you\s+)?(repeat that|repeat|say that again|what did you say|say again|come again)(\s+please)?$/i,
  ];

  private static CONTINUE_PATTERNS = [
    /^(please\s+)?(continue|go on|keep going|carry on|resume|keep talking|tell me more)(\s+please)?$/i,
  ];

  /**
   * Evaluates text against high-confidence priority control command patterns.
   */
  public static detect(text: string): ControlIntentResult {
    if (!text) {
      return { isControl: false, action: 'NONE', confidence: 0, rawText: '', normalizedText: '' };
    }

    const normalized = text.toLowerCase().trim().replace(/[.,!?;:'"()[\]{}]/g, '');

    // Check CANCEL
    for (const pattern of this.CANCEL_PATTERNS) {
      if (pattern.test(normalized)) {
        return { isControl: true, action: 'CANCEL', confidence: 0.98, rawText: text, normalizedText: normalized };
      }
    }

    // Check PAUSE
    for (const pattern of this.PAUSE_PATTERNS) {
      if (pattern.test(normalized)) {
        return { isControl: true, action: 'PAUSE', confidence: 0.95, rawText: text, normalizedText: normalized };
      }
    }

    // Check REPEAT
    for (const pattern of this.REPEAT_PATTERNS) {
      if (pattern.test(normalized)) {
        return { isControl: true, action: 'REPEAT', confidence: 0.95, rawText: text, normalizedText: normalized };
      }
    }

    // Check CONTINUE
    for (const pattern of this.CONTINUE_PATTERNS) {
      if (pattern.test(normalized)) {
        return { isControl: true, action: 'CONTINUE', confidence: 0.95, rawText: text, normalizedText: normalized };
      }
    }

    return {
      isControl: false,
      action: 'NONE',
      confidence: 0,
      rawText: text,
      normalizedText: normalized,
    };
  }
}
