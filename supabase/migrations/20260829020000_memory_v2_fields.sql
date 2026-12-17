-- =============================================================
-- MAKKARI AI: MEMORY 2.0 SCOPES, STATUS & PROJECT AWARENESS
-- Migration: 20260829020000_memory_v2_fields.sql
-- Fully idempotent & self-healing migration
-- =============================================================

-- 1. Ensure user_memory_settings table exists
CREATE TABLE IF NOT EXISTS public.user_memory_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE UNIQUE NOT NULL,
  personalization_enabled boolean DEFAULT true NOT NULL,
  memory_enabled boolean DEFAULT true NOT NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  updated_at timestamptz DEFAULT now() NOT NULL
);

-- 2. Ensure user_memories table exists (base + Memory 2.0 columns)
CREATE TABLE IF NOT EXISTS public.user_memories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  type text NOT NULL,
  content text NOT NULL,
  source text DEFAULT 'ai' NOT NULL CHECK (source IN ('ai', 'user')),
  source_chat_id uuid REFERENCES public.chats(id) ON DELETE SET NULL,
  confidence float DEFAULT 0.9 NOT NULL CHECK (confidence >= 0.0 AND confidence <= 1.0),
  scope text DEFAULT 'global' CHECK (scope IN ('global', 'project', 'conversation')),
  status text DEFAULT 'active' CHECK (status IN ('active', 'superseded', 'archived')),
  project_name text,
  importance float DEFAULT 0.8 CHECK (importance >= 0.0 AND importance <= 1.0),
  supersedes_id uuid REFERENCES public.user_memories(id) ON DELETE SET NULL,
  created_at timestamptz DEFAULT now() NOT NULL,
  updated_at timestamptz DEFAULT now() NOT NULL,
  last_used_at timestamptz DEFAULT now() NOT NULL
);

-- 3. If table already existed from earlier migrations, add new v2 columns safely
ALTER TABLE public.user_memories
  ADD COLUMN IF NOT EXISTS scope text DEFAULT 'global'
    CHECK (scope IN ('global', 'project', 'conversation')),
  ADD COLUMN IF NOT EXISTS status text DEFAULT 'active'
    CHECK (status IN ('active', 'superseded', 'archived')),
  ADD COLUMN IF NOT EXISTS project_name text,
  ADD COLUMN IF NOT EXISTS importance float DEFAULT 0.8
    CHECK (importance >= 0.0 AND importance <= 1.0),
  ADD COLUMN IF NOT EXISTS supersedes_id uuid
    REFERENCES public.user_memories(id) ON DELETE SET NULL;

-- 4. Extend chats table with project_name for deterministic context resolution
ALTER TABLE public.chats
  ADD COLUMN IF NOT EXISTS project_name text;

CREATE INDEX IF NOT EXISTS idx_chats_user_project
  ON public.chats(user_id, project_name);

-- 5. Safe backfill: only explicit project memories get scope='project'
UPDATE public.user_memories
  SET scope = 'project'
  WHERE type = 'project'
    AND (scope IS NULL OR scope = 'global');

-- For technical_preference: only set scope='project' if project_name is already present
UPDATE public.user_memories
  SET scope = 'project'
  WHERE type = 'technical_preference'
    AND project_name IS NOT NULL
    AND (scope IS NULL OR scope = 'global');

-- Backfill: ensure any preexisting memories have status = 'active'
UPDATE public.user_memories
  SET status = 'active'
  WHERE status IS NULL;

-- 6. Performance indexes
CREATE INDEX IF NOT EXISTS idx_user_memories_user_updated
  ON public.user_memories(user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_memories_active
  ON public.user_memories(user_id, updated_at DESC)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_user_memories_scope_project
  ON public.user_memories(user_id, scope, project_name)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_user_memories_conv_scope
  ON public.user_memories(user_id, source_chat_id)
  WHERE status = 'active' AND scope = 'conversation';

-- 7. Idempotent RLS Policies
ALTER TABLE public.user_memory_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_memories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage own memory settings" ON public.user_memory_settings;
CREATE POLICY "Users can manage own memory settings"
  ON public.user_memory_settings FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can manage own user memories" ON public.user_memories;
CREATE POLICY "Users can manage own user memories"
  ON public.user_memories FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

