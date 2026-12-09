import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { createServiceClient, sha256Hex, verifyStudentToken } from '../_shared/token.ts';

interface SubmitExamRequest {
  reason?: 'manual' | 'timeout';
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

    const body = (await req.json().catch(() => ({}))) as SubmitExamRequest;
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

    if (attempt.status === 'in_progress' && Array.isArray(body.answers) && body.answers.length > 0) {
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

    const finalStatus = body.reason === 'timeout' ? 'expired' : 'completed';
    const { data: result, error: gradeErr } = await supabase.rpc('grade_and_finalize_attempt', {
      p_attempt_id: attempt.id,
      p_final_status: finalStatus,
      p_lock_reason: body.reason === 'timeout' ? 'Automatic submission on timer expiry' : null,
    });

    if (gradeErr || !result) {
      console.error('grade_and_finalize_attempt error:', gradeErr);
      return errorResponse('Failed to finalize and grade examination.', 500, 'GRADE_FAILED');
    }

    const { data: student } = await supabase
      .from('student_roster')
      .select('full_name, register_number, email, department')
      .eq('id', attempt.student_id)
      .single();

    return jsonResponse({
      attemptId: attempt.id,
      status: result.status,
      isReleased: result.is_released,
      student,
      result: result.is_released
        ? result
        : {
            attempt_id: result.attempt_id,
            status: result.status,
            is_released: false,
            submitted_at: result.submitted_at,
          },
    });
  } catch (err) {
    console.error('student-submit-exam error:', err);
    return errorResponse('Internal error submitting examination.', 500, 'SERVER_ERROR');
  }
});
