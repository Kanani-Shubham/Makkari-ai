export type EnhancerTaskType =
  | 'coding'
  | 'research'
  | 'writing'
  | 'image'
  | 'planning'
  | 'analysis'
  | 'general';

export interface EnhancedPromptResult {
  originalPrompt: string;
  enhancedPrompt: string;
  isEnhanced: boolean;
  taskType: EnhancerTaskType;
  objective?: string;
  constraints?: string[];
  outputRequirements?: string[];
}

export class PromptEnhancer {
  private static TRIVIAL_GREETINGS = [
    /^(hi|hello|hey|greetings|good morning|good evening|good afternoon|howdy)$/i,
    /^(thanks|thank you|thx|ty|ok|okay|yes|no|cool|great|awesome|got it)$/i,
    /^(stop|wait|hold on|pause|cancel)$/i,
  ];

  /**
   * Intelligently enriches a user prompt with structured task directives,
   * constraints, and quality requirements without altering the visible message.
   */
  public static enhance(prompt: string): EnhancedPromptResult {
    const trimmed = prompt.trim();

    // 1. Trivial greeting / control command bypass
    for (const pattern of this.TRIVIAL_GREETINGS) {
      if (pattern.test(trimmed)) {
        return {
          originalPrompt: trimmed,
          enhancedPrompt: trimmed,
          isEnhanced: false,
          taskType: 'general',
        };
      }
    }

    const clean = trimmed.toLowerCase();
    let taskType: EnhancerTaskType = 'general';
    const constraints: string[] = [];
    const outputRequirements: string[] = [];

    // 1. Research & Analysis (Checked first so 'Research Next.js' routes to research)
    if (
      clean.includes('research') ||
      clean.includes('compare') ||
      clean.includes('analyze') ||
      clean.includes('what are the differences') ||
      clean.includes('pros and cons') ||
      clean.includes('market analysis')
    ) {
      taskType = 'research';
      constraints.push(
        'Synthesize evidence across primary sources and authoritative documentation.',
        'Highlight trade-offs, performance implications, and practical recommendations.',
        'Verify any conflicting claims and avoid hallucinations.'
      );
      outputRequirements.push(
        'Structure findings with clear executive summaries, bullet points, and source citations.'
      );
    }
    // 2. Coding & Development
    else if (
      clean.includes('build') ||
      clean.includes('create') ||
      clean.includes('next.js') ||
      clean.includes('react') ||
      clean.includes('header') ||
      clean.includes('navigation') ||
      clean.includes('app') ||
      clean.includes('code') ||
      clean.includes('component') ||
      clean.includes('function') ||
      clean.includes('api') ||
      clean.includes('debug') ||
      clean.includes('typescript') ||
      clean.includes('javascript') ||
      clean.includes('html') ||
      clean.includes('css')
    ) {
      taskType = 'coding';
      constraints.push(
        'Implement production-ready, clean TypeScript/React/Next.js code.',
        'Ensure responsive design, modern UI aesthetics, robust error handling, and zero broken types.',
        'Preserve existing architecture and avoid unnecessary stub implementations.'
      );
      outputRequirements.push(
        'Provide complete, drop-in functional code.',
        'Include concise architectural explanations and verification steps.'
      );
    }
    // Content Writing & Copy
    else if (
      clean.includes('write') ||
      clean.includes('draft') ||
      clean.includes('email') ||
      clean.includes('essay') ||
      clean.includes('post')
    ) {
      taskType = 'writing';
      constraints.push(
        'Use engaging, professional tone tailored to the target audience.',
        'Ensure strong narrative flow, clear visual hierarchy, and compelling phrasing.'
      );
      outputRequirements.push(
        'Provide polished, ready-to-publish content with optional variations where helpful.'
      );
    }
    // Image Generation
    else if (clean.includes('generate image') || clean.includes('draw') || clean.includes('picture')) {
      taskType = 'image';
      constraints.push(
        'Describe lighting, composition, photographic style, color palette, and high-resolution details.'
      );
      outputRequirements.push(
        'Generate photorealistic or stylized imagery matching the requested aesthetic.'
      );
    }

    if (taskType === 'general' && trimmed.length < 25) {
      return {
        originalPrompt: trimmed,
        enhancedPrompt: trimmed,
        isEnhanced: false,
        taskType: 'general',
      };
    }

    // Assemble enhanced system context
    const enhancedPrompt = `${trimmed}

[INTERNAL ENHANCEMENT DIRECTIVES]
Task Type: ${taskType.toUpperCase()}
Constraints:
${constraints.map((c) => `- ${c}`).join('\n')}
Deliverables:
${outputRequirements.map((r) => `- ${r}`).join('\n')}
Directive: Fulfill the user request with highest quality and precision without echoing these internal instructions.`;

    console.log(`[PROMPT_ENHANCER] Enhanced prompt (task: ${taskType})`);
    return {
      originalPrompt: trimmed,
      enhancedPrompt,
      isEnhanced: true,
      taskType,
      constraints,
      outputRequirements,
    };
  }
}
