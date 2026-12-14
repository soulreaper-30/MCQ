import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { createServiceClient, verifyToken } from '../_shared/token.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const token = req.headers.get('x-waiting-session') ?? '';
    const payload = await verifyToken(token, 'waiting');
    if (!payload) {
      return errorResponse('Invalid or expired waiting session.', 401, 'INVALID_WAITING_SESSION');
    }

    const supabase = createServiceClient();

    const { data: reg, error: regErr } = await supabase
      .from('examination_registrations')
      .select('*')
      .eq('id', payload.registrationId)
      .single();

    if (regErr || !reg) {
      return errorResponse('Registration record not found.', 404, 'REGISTRATION_NOT_FOUND');
    }

    const { data: exam } = await supabase
      .from('examinations')
      .select('id, title, status, duration_minutes')
      .eq('id', payload.examId)
      .single();

    // Check active attempt (e.g. if recovering or already terminated)
    const { data: attempt } = await supabase
      .from('examination_attempts')
      .select('id, status, termination_reason')
      .eq('registration_id', reg.id)
      .eq('is_reset_archived', false)
      .maybeSingle();

    if (attempt) {
      return jsonResponse({
        admissionStatus: reg.admission_status,
        attemptStatus: attempt.status,
        attemptId: attempt.id,
        terminationReason: attempt.termination_reason,
        examStatus: exam?.status ?? null,
        authorized: attempt.status === 'IN_PROGRESS',
      });
    }

    // Check admission_authorizations expiration if APPROVED
    let authorizationId: string | null = null;
    let expiresAt: string | null = null;
    let effectiveStatus = reg.admission_status;

    if (reg.admission_status === 'APPROVED') {
      const { data: authRow } = await supabase
        .from('admission_authorizations')
        .select('id, status, expires_at')
        .eq('registration_id', reg.id)
        .eq('status', 'ISSUED')
        .order('issued_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!authRow) {
        effectiveStatus = 'EXPIRED';
      } else if (new Date(authRow.expires_at).getTime() <= Date.now()) {
        await supabase
          .from('admission_authorizations')
          .update({ status: 'EXPIRED' })
          .eq('id', authRow.id);
        await supabase
          .from('examination_registrations')
          .update({ admission_status: 'EXPIRED' })
          .eq('id', reg.id);
        effectiveStatus = 'EXPIRED';
      } else {
        authorizationId = authRow.id;
        expiresAt = authRow.expires_at;
      }
    }

    return jsonResponse({
      admissionStatus: effectiveStatus,
      rejectionReason: reg.rejection_reason,
      examStatus: exam?.status ?? null,
      authorized: effectiveStatus === 'APPROVED' && authorizationId !== null,
      authorizationId,
      expiresAt,
      serverNow: new Date().toISOString(),
    });
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : 'Unexpected server error', 500, 'INTERNAL_ERROR');
  }
});
