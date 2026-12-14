import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export function isSupabaseConfigured(): boolean {
  return Boolean(
    supabaseUrl &&
      supabaseAnonKey &&
      !supabaseUrl.includes('your-project-ref') &&
      !supabaseAnonKey.includes('your-supabase-anon-key'),
  );
}

const resolvedUrl = supabaseUrl && supabaseUrl.startsWith('http') ? supabaseUrl : 'https://placeholder.supabase.co';
const resolvedKey = supabaseAnonKey || 'placeholder-anon-key';

export const supabase: SupabaseClient = createClient(resolvedUrl, resolvedKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
  realtime: {
    params: {
      eventsPerSecond: 10,
    },
  },
});

export interface EdgeFunctionError {
  message: string;
  code: string;
  status: number;
  extra?: Record<string, unknown>;
}

export async function invokeEdgeFunction<T>(
  functionName: string,
  options?: {
    method?: 'GET' | 'POST';
    body?: unknown;
    headers?: Record<string, string>;
    query?: Record<string, string>;
  },
): Promise<{ data: T | null; error: EdgeFunctionError | null }> {
  if (!isSupabaseConfigured()) {
    return {
      data: null,
      error: {
        message: 'Supabase environment variables are not configured.',
        code: 'SUPABASE_NOT_CONFIGURED',
        status: 500,
      },
    };
  }

  const baseUrl = resolvedUrl.replace(/\/$/, '');
  const qs = options?.query ? '?' + new URLSearchParams(options.query).toString() : '';
  const url = `${baseUrl}/functions/v1/${functionName}${qs}`;

  try {
    const res = await fetch(url, {
      method: options?.method ?? 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: resolvedKey,
        Authorization: `Bearer ${resolvedKey}`,
        ...(options?.headers ?? {}),
      },
      body: options?.method === 'GET' ? undefined : JSON.stringify(options?.body ?? {}),
    });

    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        data: null,
        error: {
          message: payload.error || `Request failed (${res.status})`,
          code: payload.code || 'EDGE_ERROR',
          status: res.status,
          extra: payload,
        },
      };
    }

    return { data: payload as T, error: null };
  } catch (err) {
    return {
      data: null,
      error: {
        message: err instanceof Error ? err.message : 'Network error occurred',
        code: 'NETWORK_ERROR',
        status: 0,
      },
    };
  }
}
