import { getSupabaseClient, isSupabaseConfigured } from './supabase';

export async function recordAdminAudit(params: {
  action: string;
  entityType: string;
  entityId?: string | null;
  details?: Record<string, unknown>;
}) {
  if (!isSupabaseConfigured()) return;
  const supabase = getSupabaseClient();
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;

  await supabase.from('admin_audit_logs').insert({
    admin_user_id: user?.id ?? null,
    admin_email: user?.email ?? null,
    action: params.action,
    entity_type: params.entityType,
    entity_id: params.entityId ?? null,
    details: params.details ?? {},
  });
}
