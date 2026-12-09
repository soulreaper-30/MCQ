import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export function isSupabaseConfigured(): boolean {
  return Boolean(
    supabaseUrl &&
      supabaseAnonKey &&
      supabaseUrl.startsWith('https://') &&
      !supabaseUrl.includes('your-project-ref') &&
      !supabaseAnonKey.includes('your-supabase-anon-key'),
  );
}

let clientInstance: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient {
  if (!isSupabaseConfigured()) {
    throw new Error(
      'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your .env file.',
    );
  }
  if (!clientInstance) {
    clientInstance = createClient(supabaseUrl!, supabaseAnonKey!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return clientInstance;
}

export async function invokeEdgeFunction<TResponse>(
  functionName: string,
  body: unknown,
  examSessionToken?: string,
): Promise<TResponse> {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase backend is not configured. Check your .env settings.');
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    apikey: supabaseAnonKey!,
  };

  if (!supabaseAnonKey!.startsWith('sb_publishable_')) {
    headers.Authorization = `Bearer ${supabaseAnonKey!}`;
  }

  if (examSessionToken) {
    headers['x-exam-session'] = examSessionToken;
  }

  const response = await fetch(`${supabaseUrl}/functions/v1/${functionName}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data?.error || `Request failed (${response.status})`) as Error & {
      code?: string;
      status?: number;
      payload?: unknown;
    };
    err.code = data?.code;
    err.status = response.status;
    err.payload = data;
    throw err;
  }

  return data as TResponse;
}
