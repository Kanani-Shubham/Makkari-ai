import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { decryptKey } from '@/lib/ai/encryption';
import { getProviderModels } from '@/lib/ai/discovery-service';
import { getAIProvider } from '@/lib/ai/adapter';
import { ProviderId, MakkariModel, ProviderStatus } from '@/lib/ai/types';

interface DiscoveryServerCache {
  models: Partial<Record<ProviderId, MakkariModel[]>>;
  statuses: Partial<Record<ProviderId, ProviderStatus>>;
  timestamp: number;
}

const serverDiscoveryCache = new Map<string, DiscoveryServerCache>();
const inFlightDiscoveries = new Map<
  string,
  Promise<{
    models: Partial<Record<ProviderId, MakkariModel[]>>;
    statuses: Partial<Record<ProviderId, ProviderStatus>>;
    durationMs: number;
    timestamp: number;
  }>
>();
const DISCOVERY_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    const cacheKey = user ? user.id : 'global';
    const forceRefresh = request.nextUrl.searchParams.get('refresh') === 'true';
    const cached = serverDiscoveryCache.get(cacheKey);

    if (!forceRefresh && cached && Date.now() - cached.timestamp < DISCOVERY_CACHE_TTL_MS) {
      return NextResponse.json({
        success: true,
        models: cached.models,
        statuses: cached.statuses,
        timestamp: cached.timestamp,
        durationMs: 0,
        cached: true,
      });
    }

    // Deduplicate concurrent in-flight discovery requests for the same cacheKey
    if (!forceRefresh && inFlightDiscoveries.has(cacheKey)) {
      const inFlightResult = await inFlightDiscoveries.get(cacheKey)!;
      return NextResponse.json({
        success: true,
        models: inFlightResult.models,
        statuses: inFlightResult.statuses,
        timestamp: inFlightResult.timestamp,
        durationMs: inFlightResult.durationMs,
        cached: true,
      });
    }

    const providerKeys: Partial<Record<ProviderId, string>> = {};

    // 1. Check server environment variables first
    if (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY) {
      providerKeys.gemini = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
    }
    if (process.env.GROQ_API_KEY) {
      providerKeys.groq = process.env.GROQ_API_KEY;
    }
    if (process.env.OPENROUTER_API_KEY) {
      providerKeys.openrouter = process.env.OPENROUTER_API_KEY;
    }
    if (process.env.OPENAI_API_KEY) {
      providerKeys.openai = process.env.OPENAI_API_KEY;
    }
    if (process.env.ANTHROPIC_API_KEY) {
      providerKeys.anthropic = process.env.ANTHROPIC_API_KEY;
    }
    if (process.env.NVIDIA_API_KEY) {
      providerKeys.nvidia = process.env.NVIDIA_API_KEY;
    }

    // 2. If user is authenticated, check encrypted user_api_keys from Supabase
    if (user) {
      const { data: dbKeys } = await supabase
        .from('user_api_keys')
        .select('provider, encrypted_key, iv, is_valid')
        .eq('user_id', user.id);

      if (dbKeys && Array.isArray(dbKeys)) {
        for (const record of dbKeys) {
          const pId = record.provider as ProviderId;
          if (record.is_valid && record.encrypted_key && record.iv) {
            try {
              const decrypted = await decryptKey(record.encrypted_key, record.iv);
              providerKeys[pId] = decrypted;
            } catch (err) {
              console.warn(`[DISCOVERY_API] Could not decrypt key for provider: ${pId}`, err);
            }
          }
        }
      }
    }

    // 3. Discover models & health for all providers (cloud + Ollama) in parallel (with in-flight deduplication)
    const discoveryTask = (async () => {
      const allProviders: ProviderId[] = ['gemini', 'groq', 'openrouter', 'openai', 'anthropic', 'ollama', 'nvidia'];
      const modelsResult: Partial<Record<ProviderId, MakkariModel[]>> = {};
      const statusResult: Partial<Record<ProviderId, ProviderStatus>> = {};

      const startTime = Date.now();

      await Promise.allSettled(
        allProviders.map(async (pId) => {
          const apiKey = providerKeys[pId];
          const adapter = getAIProvider(pId);

          // Independent timeout per provider
          const timeoutPromise = new Promise<{ models: MakkariModel[]; health: { status: ProviderStatus } }>((_, reject) =>
            setTimeout(() => reject(new Error('Provider discovery timeout')), 3000)
          );

          const discoveryPromise = (async () => {
            const [discoveredModels, health] = await Promise.all([
              getProviderModels(pId, apiKey, false),
              adapter.healthCheck(apiKey),
            ]);
            return { models: discoveredModels, health };
          })();

          return Promise.race([discoveryPromise, timeoutPromise]).then(({ models, health }) => {
            modelsResult[pId] = models;
            statusResult[pId] = health.status;
          });
        })
      );

      const duration = Date.now() - startTime;
      if (process.env.NODE_ENV === 'development') {
        console.log(`[PERF][DISCOVERY] Completed in ${duration}ms across all providers`);
      }

      const cacheEntry = {
        models: modelsResult,
        statuses: statusResult,
        timestamp: Date.now(),
        durationMs: duration,
      };

      serverDiscoveryCache.set(cacheKey, cacheEntry);
      return cacheEntry;
    })();

    inFlightDiscoveries.set(cacheKey, discoveryTask);

    let result;
    try {
      result = await discoveryTask;
    } finally {
      inFlightDiscoveries.delete(cacheKey);
    }

    return NextResponse.json({
      success: true,
      models: result.models,
      statuses: result.statuses,
      timestamp: result.timestamp,
      durationMs: result.durationMs,
      cached: false,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unknown discovery error';
    console.error('[DISCOVERY_API] Exception:', msg);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

