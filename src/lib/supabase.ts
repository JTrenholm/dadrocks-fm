import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export function getSupabaseConfig(): { url: string; anonKey: string } {
  const url = (import.meta.env?.VITE_SUPABASE_URL ?? '').trim();
  const anonKey = (import.meta.env?.VITE_SUPABASE_ANON_KEY ?? '').trim();
  return { url, anonKey };
}

export function isSupabaseConfigured(): boolean {
  const { url, anonKey } = getSupabaseConfig();
  return Boolean(url && anonKey && !url.includes('YOUR_PROJECT_ID') && !anonKey.includes('YOUR_SUPABASE_ANON_KEY'));
}

const clientCache = new Map<string, SupabaseClient>();

/**
 * Creates (or reuses) a Supabase client with the user's 4-digit PIN injected in the global
 * `x-family-pin` header so Supabase Row Level Security validates access on every request.
 */
export function createPinSupabaseClient(pin: string): SupabaseClient {
  const { url, anonKey } = getSupabaseConfig();
  if (!url || !anonKey) {
    throw new Error('Supabase environment variables VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are not configured.');
  }

  const cacheKey = `${url}::${pin}`;
  const cached = clientCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const client = createClient(url, anonKey, {
    global: {
      headers: {
        'x-family-pin': pin,
      },
    },
    auth: {
      storageKey: `dadrocks-pin-${pin}`,
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  clientCache.set(cacheKey, client);
  return client;
}
