/**
 * Makkari AI — Task Complexity & Safe Reasoning Classifier
 *
 * Classifies user tasks into LOW, MEDIUM, and HIGH complexity to:
 * 1. Keep simple requests ("hi", "2+2") clean without unnecessary thinking panels.
 * 2. Trigger rich thinking indicators ("Thinking..." -> "Thought for Xs") on complex tasks.
 * 3. Provide concise, task-aligned safe reasoning summaries without leaking private chain-of-thought.
 */

export type TaskComplexity = 'low' | 'medium' | 'high';

export interface ComplexityResult {
  complexity: TaskComplexity;
  isSimple: boolean;
  category:
    | 'greeting'
    | 'acknowledgment'
    | 'math'
    | 'identity'
    | 'factual_lookup'
    | 'file_analysis'
    | 'coding'
    | 'deep_reasoning'
    | 'general';
  safeSummary?: string;
}

export class ComplexityClassifier {
  // Regex for low-complexity triggers
  private static readonly GREETING_REGEX =
    /^(hi|hello|hey|greetings|good\s*(morning|afternoon|evening|day)|sup|yo)[\s!.?]*$/i;

  private static readonly ACK_REGEX =
    /^(thanks?|thank\s*you|ok|okay|cool|great|bye|goodbye|got\s*it|sure)[\s!.?]*$/i;

  private static readonly IDENTITY_REGEX =
    /^(who\s+are\s+you|what\s+is\s+your\s+name|what\s+are\s+you)[\s?.!]*$/i;

  private static readonly SIMPLE_MATH_REGEX =
    /^(\d+[\s+\-*/^%()]+\d+[\s+\-*/^%()0-9]*|what\s+is\s+\d+\s*[\s+\-*/x]\s*\d+)[\s?.!]*$/i;

  // Patterns indicating high-complexity tasks
  private static readonly FILE_ANALYSIS_REGEX =
    /\b(pdf|csv|document|attached|file|spreadsheet|sheet|excel|rows?|dataset|columns?)\b/i;

  private static readonly CODING_REGEX =
    /\b(code|function|implement|component|refactor|debug|typescript|javascript|python|sql|api|route|interface|algorithm|script|bug|error)\b/i;

  private static readonly DEEP_REASONING_REGEX =
    /\b(analyze|compare|contrast|architecture|tradeoffs?|in\s+detail|step\s+by\s+step|deep\s+dive|benchmark|pros\s+and\s+cons|root\s+cause|explain\s+how|strategy|plan)\b/i;

  /**
   * Classifies a user prompt and context into complexity and generates a safe summary.
   */
  public static classify(
    prompt: string,
    hasAttachments: boolean = false,
    modelId: string = ''
  ): ComplexityResult {
    const text = (prompt || '').trim();
    const isReasoningModel =
      modelId.includes('gpt-oss') ||
      modelId.includes('deepseek-r1') ||
      modelId.includes('o1') ||
      modelId.includes('o3') ||
      modelId.includes('thinking') ||
      modelId.includes('r1');

    // 1. Check for attachments (immediately HIGH complexity file analysis)
    if (hasAttachments || ComplexityClassifier.FILE_ANALYSIS_REGEX.test(text)) {
      return {
        complexity: 'high',
        isSimple: false,
        category: 'file_analysis',
        safeSummary:
          'I reviewed the document sections, verified the relevant evidence, and organized the explanation around the key findings.',
      };
    }

    // 2. Trivial Greetings & Acknowledgments
    if (ComplexityClassifier.GREETING_REGEX.test(text)) {
      return {
        complexity: 'low',
        isSimple: true,
        category: 'greeting',
      };
    }

    if (ComplexityClassifier.ACK_REGEX.test(text)) {
      return {
        complexity: 'low',
        isSimple: true,
        category: 'acknowledgment',
      };
    }

    if (ComplexityClassifier.IDENTITY_REGEX.test(text)) {
      return {
        complexity: 'low',
        isSimple: true,
        category: 'identity',
      };
    }

    // 3. Simple Arithmetic
    if (ComplexityClassifier.SIMPLE_MATH_REGEX.test(text)) {
      return {
        complexity: 'low',
        isSimple: true,
        category: 'math',
      };
    }

    // 4. Short simple queries (< 25 characters without technical keywords)
    if (
      text.length < 25 &&
      !ComplexityClassifier.CODING_REGEX.test(text) &&
      !ComplexityClassifier.DEEP_REASONING_REGEX.test(text) &&
      !isReasoningModel
    ) {
      return {
        complexity: 'low',
        isSimple: true,
        category: 'factual_lookup',
      };
    }

    // 5. Coding & Implementation
    if (ComplexityClassifier.CODING_REGEX.test(text)) {
      return {
        complexity: 'high',
        isSimple: false,
        category: 'coding',
        safeSummary:
          'I analyzed the technical requirements, checked data structures, and formulated the implementation solution.',
      };
    }

    // 6. Deep Comparison & Architecture
    if (ComplexityClassifier.DEEP_REASONING_REGEX.test(text)) {
      return {
        complexity: 'high',
        isSimple: false,
        category: 'deep_reasoning',
        safeSummary:
          'I evaluated the core concepts, compared relevant alternatives, and structured a comprehensive breakdown.',
      };
    }

    // 7. Questions to Reasoning Models
    if (isReasoningModel) {
      return {
        complexity: 'high',
        isSimple: false,
        category: 'general',
        safeSummary:
          'I synthesized the request requirements, evaluated the key considerations, and formulated the response.',
      };
    }

    // 8. General Questions (Medium Complexity)
    return {
      complexity: 'medium',
      isSimple: false,
      category: 'general',
      safeSummary:
        'I reviewed the relevant concepts and organized a clear, direct answer.',
    };
  }
}
