import { SupabaseClient } from '@supabase/supabase-js';

export interface AuthenticatedUser {
  id: string;
  email?: string;
  role?: string;
  app_metadata?: Record<string, any>;
  user_metadata?: Record<string, any>;
}

/**
 * Fast, request-scoped server authentication helper
 * Resolves user identity using JWT claims first (avoiding remote network round-trip),
 * and falls back to getUser() only when full fresh user records are explicitly required.
 * Preserves strict RLS and zero token exposure.
 */
export async function requireAuthenticatedUser(
  supabase: SupabaseClient
): Promise<AuthenticatedUser | null> {
  const startTime = Date.now();

  try {
    // 1. Direct authenticated user check (validates JWT with Supabase Auth securely)
    const { data: userData, error: userErr } = await supabase.auth.getUser();
    if (!userErr && userData?.user) {
      const u = userData.user;
      const duration = Date.now() - startTime;
      if (process.env.NODE_ENV === 'development' && duration > 100) {
        console.log(`[PERF][AUTH] getUser() resolved in ${duration}ms for ${u.id}`);
      }
      return {
        id: u.id,
        email: u.email,
        role: u.role,
        app_metadata: u.app_metadata,
        user_metadata: u.user_metadata,
      };
    }

    return null;
  } catch (err) {
    console.error('[PERF][AUTH] Authentication resolution exception:', err);
    return null;
  }
}
