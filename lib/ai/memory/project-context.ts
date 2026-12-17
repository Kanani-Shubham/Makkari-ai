import { SupabaseClient } from '@supabase/supabase-js';

// Seed patterns for initial detection before user creates many memories
const SEED_PROJECTS = ['talenos', 'govexam', 'makkari', 'rubixrank'];

// In-memory cache for user project registries (TTL: 60 seconds)
const registryCache = new Map<string, { projects: string[]; expiresAt: number }>();
const CACHE_TTL_MS = 60_000;

/**
 * Returns list of distinct known project names from user's own active project memories.
 * Cached in-memory per user for 60s to avoid redundant DB roundtrips.
 */
export async function getUserProjectRegistry(
  supabase: SupabaseClient,
  userId: string
): Promise<string[]> {
  const now = Date.now();
  const cached = registryCache.get(userId);
  if (cached && cached.expiresAt > now) {
    return cached.projects;
  }

  try {
    const { data, error } = await supabase
      .from('user_memories')
      .select('project_name')
      .eq('user_id', userId)
      .eq('status', 'active')
      .eq('scope', 'project')
      .not('project_name', 'is', null);

    if (error || !data) {
      return SEED_PROJECTS;
    }

    const customProjects = data
      .map((d) => (d.project_name ? d.project_name.trim() : ''))
      .filter(Boolean);

    // Merge custom projects with seed projects
    const all = Array.from(new Set([...customProjects, ...SEED_PROJECTS]));

    registryCache.set(userId, {
      projects: all,
      expiresAt: now + CACHE_TTL_MS,
    });

    return all;
  } catch (err) {
    console.warn('[PROJECT_REGISTRY] Failed to fetch project registry, using fallback seeds:', err);
    return SEED_PROJECTS;
  }
}

/**
 * Invalidate registry cache when user adds/updates a project memory.
 */
export function invalidateProjectRegistryCache(userId: string): void {
  registryCache.delete(userId);
}

/**
 * Resolves the project context for the current turn in priority order:
 * 1. Explicit conversation/chat metadata (conversationProjectName) -> 0 DB queries!
 * 2. Matches against seed project names in message text -> 0 DB queries!
 * 3. Matches against user's dynamic project registry (cached)
 * 4. null (global scope)
 */
export async function resolveProjectContext(
  supabase: SupabaseClient,
  userId: string,
  messageText: string,
  conversationProjectName?: string | null,
  cachedProjects?: string[]
): Promise<string | null> {
  // 1. Explicit conversation metadata takes absolute top priority
  if (conversationProjectName && conversationProjectName.trim()) {
    return conversationProjectName.trim();
  }

  if (!messageText || !messageText.trim()) {
    return null;
  }

  const textLower = messageText.toLowerCase();

  // 2. Check seed projects first without DB query
  for (const seed of SEED_PROJECTS) {
    const regex = new RegExp(`\\b${seed}\\b`, 'i');
    if (regex.test(textLower)) {
      return seed;
    }
  }

  // 3. Use provided cached projects or fetch cached user registry
  const projects = cachedProjects || (await getUserProjectRegistry(supabase, userId));

  // Check from longest to shortest project name to avoid sub-match collisions
  const sortedProjects = [...projects].sort((a, b) => b.length - a.length);

  for (const proj of sortedProjects) {
    const projLower = proj.toLowerCase();
    const regex = new RegExp(`\\b${projLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    if (regex.test(textLower)) {
      return proj;
    }
  }

  return null;
}

/**
 * Extracts a project name from memory content if present.
 */
export function extractProjectFromContent(
  content: string,
  knownProjects: string[] = SEED_PROJECTS
): string | null {
  if (!content) return null;
  const lower = content.toLowerCase();

  // Sort longest first
  const sorted = [...knownProjects].sort((a, b) => b.length - a.length);
  for (const proj of sorted) {
    const projLower = proj.toLowerCase();
    const regex = new RegExp(`\\b${projLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    if (regex.test(lower)) {
      return proj;
    }
  }

  // Regex pattern check: "project called [Name]", "for project [Name]"
  const patternMatch = content.match(/\b(?:project|app|startup|platform)\s+(?:called|named)?\s*([A-Za-z0-9_-]+)/i);
  if (patternMatch && patternMatch[1] && patternMatch[1].length >= 3) {
    const candidate = patternMatch[1];
    const ignoreList = ['called', 'named', 'that', 'this', 'with', 'using', 'from', 'about'];
    if (!ignoreList.includes(candidate.toLowerCase())) {
      return candidate;
    }
  }

  return null;
}
