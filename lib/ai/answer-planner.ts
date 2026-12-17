/**
 * Makkari AI — Answer Planner Engine
 * Generates dynamic, structured answer outlines and execution directives
 * based on classified query intent, depth, and simple-word mode.
 */

import { QueryIntent, RetrievalResult } from '@/lib/files/file-retriever';
import { DocumentProfile } from '@/lib/files/file-intelligence';

export interface AnswerPlan {
  title: string;
  taskType: string;
  simpleWordsMode: boolean;
  depthDirective: string;
  outlineSections: Array<{
    heading: string;
    guidance: string;
    evidencePages?: number[];
  }>;
  toneAndStyleGuidelines: string[];
}

export class AnswerPlanner {
  /**
   * Constructs an adaptive answer plan tailored to the user's intent and retrieved evidence
   */
  public static generatePlan(options: {
    intent: QueryIntent;
    retrieval: RetrievalResult;
    profile?: DocumentProfile;
    filename: string;
  }): AnswerPlan {
    const { intent, retrieval, profile, filename } = options;
    const isSimple = intent.isSimpleWordsMode;

    // Detect unique pages present in evidence
    const evidencePages = Array.from(new Set(retrieval.evidence.map((e) => e.chunk.pageNumber))).sort(
      (a, b) => a - b
    );

    // 1. Project Explanation / Simple Words Plan
    if (intent.taskType === 'project_understanding' || intent.taskType === 'simple_explanation') {
      const outlineSections = [
        {
          heading: `1. What is ${profile?.documentSummary.split('(')[0] || 'the Project'}?`,
          guidance: isSimple
            ? 'Explain the project in clear, friendly plain English. Describe what it actually does and why it exists without relying on buzzwords.'
            : 'Provide a structured executive overview defining the product, its vision, and foundational premise.',
          evidencePages: evidencePages.filter((p) => p <= 3),
        },
        {
          heading: '2. The Problem It Solves',
          guidance:
            'Identify the exact real-world pain point, bottleneck, or limitation addressed in the document (e.g. latency, cloud costs, privacy risks, fragmentation).',
          evidencePages: evidencePages.filter((p) => p <= 5),
        },
        {
          heading: '3. The Core Idea: Local-First + Smart Cloud Adaptation',
          guidance: isSimple
            ? 'Use an everyday analogy to explain how it balances running on your local device vs tapping the cloud when heavier power is needed.'
            : 'Detail the hybrid local-first cloud architecture and autonomous orchestration mechanics.',
          evidencePages: evidencePages,
        },
        {
          heading: '4. How It Works (Step-by-Step Architecture)',
          guidance:
            'Walk through the end-to-end workflow from user input, local processing, adapter decision, to final output.',
          evidencePages: evidencePages,
        },
        {
          heading: '5. Why Edge AI Matters Here',
          guidance: isSimple
            ? 'Explain the tangible benefits in simple terms: absolute privacy (data stays on device), instant response (zero network lag), and lower server costs.'
            : 'Analyze edge compute benefits: data sovereignty, zero egress latency, deterministic processing, and edge efficiency.',
          evidencePages: evidencePages,
        },
        {
          heading: '6. Hardware It Targets (Explained Simply)',
          guidance: isSimple
            ? 'Explain the hardware (Snapdragon, ARM, NPU, CPU/GPU) in layman terms (e.g., explaining an NPU as a dedicated AI brain designed for high-speed math without draining battery).'
            : 'Detail the hardware compute tier: Snapdragon NPU acceleration, ARM efficiency, heterogeneous CPU/GPU fallback.',
          evidencePages: evidencePages.filter((p) => p >= 4),
        },
        {
          heading: '7. Key Technologies & Capabilities',
          guidance:
            'Extract and list the actual technical stack, models, frameworks, and tools explicitly mentioned in the document.',
          evidencePages: evidencePages,
        },
        {
          heading: '8. Concrete Real-World Example',
          guidance:
            'Walk through an authentic example scenario grounded strictly in the capabilities and features documented in the file.',
          evidencePages: evidencePages,
        },
        {
          heading: '9. What Makes It Different (Unique Advantages)',
          guidance:
            'Highlight the specific differentiation points stated in the document comparing it against conventional alternatives.',
          evidencePages: evidencePages,
        },
        {
          heading: '10. One-Minute Summary (For Judges / Quick Review)',
          guidance:
            'Provide a crisp, impactful 3-sentence summary ideal for presenting to an evaluator, investor, or hackathon judge.',
          evidencePages: evidencePages,
        },
      ];

      return {
        title: `${filename} — Comprehensive Project Breakdown`,
        taskType: intent.taskType,
        simpleWordsMode: isSimple,
        depthDirective: 'Deep structural explanation with high clarity. Simple != Short. Maintain full depth.',
        outlineSections,
        toneAndStyleGuidelines: [
          'DO NOT compress into a vague summary. Address every section with substantive detail.',
          'Explain technical acronyms (NPU, ARM, Edge AI) clearly before using them.',
          'Use bullet points and short, readable paragraphs.',
          'Provide exact page citations: [Source: {filename} — Page {N}].',
          'Strictly no hallucination: only state facts grounded in the retrieved document evidence.',
        ],
      };
    }

    // 2. Summary Plan
    if (intent.taskType === 'summary') {
      return {
        title: `${filename} — Executive Summary`,
        taskType: 'summary',
        simpleWordsMode: isSimple,
        depthDirective: 'Balanced executive synthesis covering all major pillars.',
        outlineSections: [
          { heading: 'Document Overview & Purpose', guidance: 'Define document title, author/type, and primary objective.' },
          { heading: 'Core Problem & Solution', guidance: 'Summarize the core premise and resolution.' },
          { heading: 'Key Pillars & Findings', guidance: 'Highlight 4-6 primary takeaways with page citations.' },
          { heading: 'Impact & Takeaways', guidance: 'Conclude with significance and next steps.' },
        ],
        toneAndStyleGuidelines: [
          'Ground all points in retrieved page evidence.',
          'Include citations [Source: {filename} — Page {N}].',
        ],
      };
    }

    // 3. Page Specific Plan
    if (intent.taskType === 'page_specific' && intent.targetPages.length > 0) {
      return {
        title: `${filename} — Page ${intent.targetPages.join(', ')} In-Depth Analysis`,
        taskType: 'page_specific',
        simpleWordsMode: isSimple,
        depthDirective: `Focused analysis strictly examining content on Page(s) ${intent.targetPages.join(', ')}.`,
        outlineSections: [
          {
            heading: `Content on Page ${intent.targetPages.join(', ')}`,
            guidance: 'Extract and analyze the precise text, tables, and claims located on the requested page(s).',
            evidencePages: intent.targetPages,
          },
          {
            heading: 'Detailed Breakdown & Insights',
            guidance: 'Explain the concepts in accessible language while citing specific statements.',
            evidencePages: intent.targetPages,
          },
        ],
        toneAndStyleGuidelines: [
          `Strictly cite Page ${intent.targetPages.join(', ')}.`,
          'If a topic is not on this page, note that explicitly.',
        ],
      };
    }

    // 4. Default / General Query Plan
    return {
      title: `${filename} — Document Grounded Response`,
      taskType: intent.taskType,
      simpleWordsMode: isSimple,
      depthDirective: 'Provide a thorough, direct answer grounded in document evidence.',
      outlineSections: [
        {
          heading: 'Direct Answer',
          guidance: 'Address the user question immediately using facts from the document.',
          evidencePages,
        },
        {
          heading: 'Supporting Evidence & Context',
          guidance: 'Elaborate with relevant details, architecture, or data from the file.',
          evidencePages,
        },
      ],
      toneAndStyleGuidelines: [
        'Answer directly without preamble.',
        'Use page citations for all factual assertions.',
        'If the document does not contain an answer, state: "I couldn\'t find that in the uploaded document."',
      ],
    };
  }
}
