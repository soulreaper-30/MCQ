import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { createServiceClient, sha256Hex, verifyStudentToken } from '../_shared/token.ts';

const ALLOWED_VIOLATION_TYPES = new Set([
  'tab_switch',
  'visibility_hidden',
  'window_blur',
  'window_focus_restored',
  'fullscreen_exit',
  'copy',
  'paste',
  'cut',
  'context_menu',
  'text_select',
  'restricted_shortcut',
  'page_reload',
]);

const NON_PENALTY_EVENTS = new Set(['window_focus_restored']);

interface LogViolationRequest {
  violationType: string;
  details?: Record<string, unknown>;
  answers?: Array<{
    questionId: string;
    selectedOptionId: string | null;
    isMarkedForReview?: boolean;
  }>;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return errorResponse('Method not allowed', 405, 'METHOD_NOT_ALLOWED');
  }

  try {
    const token = req.headers.get('x-exam-session') ?? '';
    const session = await verifyStudentToken(token);
    if (!session) {
      return errorResponse('Invalid or expired session token.', 401, 'INVALID_SESSION');
    }

    const body = (await req.json()) as LogViolationRequest;
    if (!body.violationType || !ALLOWED_VIOLATION_TYPES.has(body.violationType)) {
      return errorResponse('Invalid violation type.', 400, 'INVALID_VIOLATION_TYPE');
    }

    const supabase = createServiceClient();
    const { data: attempt } = await supabase
      .from('exam_attempts')
      .select('*')
      .eq('id', session.attemptId)
      .single();

    if (!attempt) {
      return errorResponse('Attempt not found.', 404, 'ATTEMPT_NOT_FOUND');
    }

    const expectedHash = await sha256Hex(session.nonce);
    if (attempt.session_token_hash !== expectedHash) {
      return errorResponse('Session token mismatch.', 401, 'SESSION_MISMATCH');
    }

    if (attempt.status !== 'in_progress') {
      const { data: existingResult } = await supabase
        .from('result_records')
        .select('*')
        .eq('attempt_id', attempt.id)
        .maybeSingle();

      return jsonResponse({
        locked: attempt.status === 'auto_locked',
        status: attempt.status,
        violationCount: attempt.violation_count,
        lockReason: attempt.lock_reason,
        result: existingResult,
      });
    }

    // Save any pending client answers before locking
    if (Array.isArray(body.answers) && body.answers.length > 0) {
      const allowedIds = new Set((attempt.question_order as string[]) ?? []);
      const validRows = body.answers
        .filter((a) => allowedIds.has(a.questionId))
        .map((a) => ({
          attempt_id: attempt.id,
          question_id: a.questionId,
          selected_option_id: a.selectedOptionId,
          is_marked_for_review: Boolean(a.isMarkedForReview),
          answered_at: new Date().toISOString(),
        }));
      if (validRows.length > 0) {
        await supabase
          .from('student_answers')
          .upsert(validRows, { onConflict: 'attempt_id,question_id' });
      }
    }

    const { data: exam } = await supabase
      .from('examinations')
      .select('warning_threshold, max_violations, auto_lock_on_violation')
      .eq('id', attempt.exam_id)
      .single();

    const isPenalty = !NON_PENALTY_EVENTS.has(body.violationType);
    const nextViolationCount = isPenalty ? attempt.violation_count + 1 : attempt.violation_count;

    await supabase.from('exam_violations').insert({
      attempt_id: attempt.id,
      exam_id: attempt.exam_id,
      student_id: attempt.student_id,
      violation_type: body.violationType,
      details: body.details ?? {},
      violation_number: Math.max(1, nextViolationCount),
      occurred_at: new Date().toISOString(),
    });

    await supabase
      .from('exam_attempts')
      .update({
        violation_count: nextViolationCount,
        last_activity_at: new Date().toISOString(),
      })
      .eq('id', attempt.id)
      .eq('status', 'in_progress');

    const maxViolations = exam?.max_violations ?? 1;
    const warningThreshold = exam?.warning_threshold ?? 1;
    const shouldAutoLock =
      Boolean(exam?.auto_lock_on_violation) && isPenalty && nextViolationCount >= maxViolations;

    if (shouldAutoLock) {
      const customReason =
        typeof body.details?.reason === 'string' && body.details.reason
          ? body.details.reason
          : `Session Locked: Violation detected (${body.violationType})`;

      const { data: result } = await supabase.rpc('grade_and_finalize_attempt', {
        p_attempt_id: attempt.id,
        p_final_status: 'auto_locked',
        p_lock_reason: customReason,
      });

      return jsonResponse({
        locked: true,
        status: 'auto_locked',
        violationCount: nextViolationCount,
        maxViolations,
        warningThreshold,
        lockReason: customReason,
        result,
      });
    }

    return jsonResponse({
      locked: false,
      status: 'in_progress',
      violationCount: nextViolationCount,
      maxViolations,
      warningThreshold,
      showWarning: nextViolationCount >= warningThreshold,
    });
  } catch (err) {
    console.error('student-log-violation error:', err);
    return errorResponse('Internal error logging violation.', 500, 'SERVER_ERROR');
  }
});
