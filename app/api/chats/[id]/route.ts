import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

interface RouteContext {
  params: Promise<{ id: string }>;
}

// 1. GET /api/chats/[id] — Fetch single chat details
export async function GET(req: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    if (!id) {
      return NextResponse.json({ error: 'Chat ID required' }, { status: 400 });
    }

    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const { data: chat, error } = await supabase
      .from('chats')
      .select('*')
      .eq('id', id)
      .eq('user_id', user.id)
      .single();

    if (error || !chat) {
      return NextResponse.json({ error: 'Chat not found' }, { status: 404 });
    }

    return NextResponse.json({ chat });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

// 2. PATCH /api/chats/[id] — Update chat title, model, or status
export async function PATCH(req: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    if (!id) {
      return NextResponse.json({ error: 'Chat ID required' }, { status: 400 });
    }

    const body = await req.json();
    const { title, titleSource, providerId, modelId, isPinned, pinnedAt } = body;

    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const updatePayload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };

    if (title !== undefined) updatePayload.title = title;
    if (titleSource !== undefined) updatePayload.title_source = titleSource;
    if (providerId !== undefined) updatePayload.provider_id = providerId;
    if (modelId !== undefined) updatePayload.model_id = modelId;
    if (pinnedAt !== undefined) {
      updatePayload.pinned_at = pinnedAt;
      updatePayload.is_pinned = pinnedAt !== null;
    } else if (isPinned !== undefined) {
      updatePayload.is_pinned = isPinned;
      updatePayload.pinned_at = isPinned ? new Date().toISOString() : null;
    }

    console.log('[CHATS_PATCH] Updating chat:', id, updatePayload);

    const { data, error } = await supabase
      .from('chats')
      .update(updatePayload)
      .eq('id', id)
      .eq('user_id', user.id)
      .select()
      .single();

    if (error) {
      console.error('[CHATS_PATCH] Supabase update error:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, chat: data });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    console.error('[CHATS_PATCH] Exception:', msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

// 3. DELETE /api/chats/[id] — Delete chat
export async function DELETE(req: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    if (!id) {
      return NextResponse.json({ error: 'Chat ID required' }, { status: 400 });
    }

    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    console.log('[CHATS_DELETE] Deleting chat:', id, 'User:', user.id);

    const { error } = await supabase.from('chats').delete().eq('id', id).eq('user_id', user.id);

    if (error) {
      console.error('[CHATS_DELETE] Supabase delete error:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, id });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    console.error('[CHATS_DELETE] Exception:', msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
