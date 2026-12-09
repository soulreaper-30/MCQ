import { AlertTriangle, Database, Terminal } from 'lucide-react';
import { isSupabaseConfigured } from '../../lib/supabase';

export function SupabaseConfigAlert() {
  if (isSupabaseConfigured()) return null;

  return (
    <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950 shadow-sm">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
        <div className="space-y-2 text-sm">
          <p className="font-semibold">
            Supabase Backend Configuration Required
          </p>
          <p className="text-amber-900">
            This portal requires a connected Supabase PostgreSQL project and deployed Edge Functions.
            Database operations, student verification, and administrator login are disabled until environment
            variables are configured.
          </p>
          <div className="grid gap-2 rounded-lg bg-white/80 p-3 font-mono text-xs text-slate-800 sm:grid-cols-2">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-slate-500" />
              <span>VITE_SUPABASE_URL=https://...supabase.co</span>
            </div>
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-slate-500" />
              <span>VITE_SUPABASE_ANON_KEY=eyJ...</span>
            </div>
          </div>
          <p className="text-xs text-amber-800">
            See <code className="rounded bg-amber-100 px-1 py-0.5">README.md</code> and{' '}
            <code className="rounded bg-amber-100 px-1 py-0.5">supabase/migrations/</code> for schema, RLS, and Edge Function setup.
          </p>
        </div>
      </div>
    </div>
  );
}
