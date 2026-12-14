import { AlertCircle } from 'lucide-react';
import { isSupabaseConfigured } from '../../lib/supabase';

export function SupabaseConfigAlert() {
  if (isSupabaseConfigured()) return null;

  return (
    <div className="mx-auto my-4 max-w-3xl rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950 shadow-sm">
      <div className="flex items-start gap-3">
        <AlertCircle className="h-5 w-5 shrink-0 text-amber-600 mt-0.5" />
        <div className="text-sm space-y-1">
          <p className="font-semibold">Supabase Backend Configuration Required</p>
          <p className="text-amber-900">
            Configure <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-xs">VITE_SUPABASE_URL</code> and{' '}
            <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-xs">VITE_SUPABASE_ANON_KEY</code> in{' '}
            <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-xs">.env</code>, run the SQL migrations in{' '}
            <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-xs">supabase/migrations/</code>, and deploy the Edge Functions.
          </p>
        </div>
      </div>
    </div>
  );
}
