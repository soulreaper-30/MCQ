import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { createServiceClient, sha256Hex, verifyStudentToken } from '../_shared/token.ts';

interface SaveAnswerRequest {
  questionId: string;
  selectedOptionId: string | null;
  isMarkedForReview?: boolean;
  currentQuestionIndex?: number;
  timeSpentSeconds?: number;
  questionChanged?: boolean;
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

    const body = (await req.json()) as SaveAnswerRequest;
    if (!body.questionId) {
      return errorResponse('questionId is required.', 400, 'MISSING_QUESTION_ID');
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
      return jsonResponse({
        locked: true,
        status: attempt.status,
        message: 'Examination attempt is already finalized.',
      }, 409);
    }

    // Server-side deadline check (5s network grace for in-flight autosave)
    const now = new Date();
    if (attempt.server_deadline_at) {
      const deadlineMs = new Date(attempt.server_deadline_at).getTime();
      if (now.getTime() > deadlineMs + 5000) {
        const { data: result } = await supabase.rpc('grade_and_finalize_attempt', {
          p_attempt_id: attempt.id,
          p_final_status: 'expired',
          p_lock_reason: 'Examination deadline exceeded on server',
        });
        return jsonResponse({
          expired: true,
          status: 'expired',
          result,
        }, 409);
      }
    }

    // Verify questionId belongs to this attempt's assigned question_order
    const allowedIds = (attempt.question_order as string[]) ?? [];
    if (!allowedIds.includes(body.questionId)) {
      return errorResponse('Question does not belong to this attempt.', 403, 'INVALID_QUESTION');
    }

    // Upsert answer idempotently (prevents duplicate rows)
    const { error: upsertErr } = await supabase
      .from('student_answers')
      .upsert(
        {
          attempt_id: attempt.id,
          question_id: body.questionId,
          selected_option_id: body.selectedOptionId,
          is_marked_for_review: Boolean(body.isMarkedForReview),
          time_spent_seconds: Math.max(0, Math.floor(body.timeSpentSeconds ?? 0)),
          answered_at: now.toISOString(),
        },
        { onConflict: 'attempt_id,question_id' },
      );

    if (upsertErr) {
      return errorResponse('Failed to save answer.', 500, 'SAVE_FAILED');
    }

    const attemptPatch: Record<string, unknown> = {
      last_activity_at: now.toISOString(),
    };
    if (typeof body.currentQuestionIndex === 'number' && body.currentQuestionIndex >= 0) {
      attemptPatch.current_question_index = body.currentQuestionIndex;
    }
    if (body.questionChanged) {
      attemptPatch.question_started_at = now.toISOString();
    }

    await supabase
      .from('exam_attempts')
      .update(attemptPatch)
      .eq('id', attempt.id)
      .eq('status', 'in_progress');

    return jsonResponse({
      saved: true,
      serverNow: now.toISOString(),
      questionId: body.questionId,
    });
  } catch (err) {
    console.error('student-save-answer error:', err);
    return errorResponse('Internal error saving answer.', 500, 'SERVER_ERROR');
  }
});
