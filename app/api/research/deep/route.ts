import { NextRequest, NextResponse } from 'next/server';
import { DeepResearcher } from '@/lib/ai/research/deep-researcher';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const { query } = await req.json();
    if (!query || typeof query !== 'string') {
      return NextResponse.json({ error: 'Missing or invalid query' }, { status: 400 });
    }

    const controller = new AbortController();
    req.signal.addEventListener('abort', () => {
      console.log('[API_RESEARCH] Client disconnected — aborting Deep Research request');
      controller.abort();
    });

    const result = await DeepResearcher.research(query, {
      signal: controller.signal,
    });

    return NextResponse.json({
      success: true,
      result,
    });
  } catch (err: any) {
    if (req.signal.aborted) {
      return new NextResponse('Request aborted by client', { status: 499 });
    }
    console.error('[API_RESEARCH] Deep Research error:', err);
    return NextResponse.json({ error: err.message || 'Internal research error' }, { status: 500 });
  }
}
