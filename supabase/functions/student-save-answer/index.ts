import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { createServiceClient, verifyToken } from '../_shared/token.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return errorResponse('Method not allowed', 405, 'METHOD_NOT_ALLOWED');
  }

  try {
    const token = req.headers.get('x-exam-session') ?? '';
    const session = await verifyToken(token, 'exam');
    if (!session) {
      return errorResponse('Invalid or expired examination session.', 401, 'INVALID_SESSION');
    }

    const body = await req.json();
    const markExpiredQuestionId = body.markExpiredQuestionId ? String(body.markExpiredQuestionId) : null;
    const responses: Array<{ questionId: string; selectedOptionId: string | null; clientUpdatedAt?: string }> =
      Array.isArray(body.responses)
        ? body.responses
        : body.questionId
        ? [{ questionId: body.questionId, selectedOptionId: body.selectedOptionId ?? null, clientUpdatedAt: body.clientUpdatedAt }]
        : [];

    const supabase = createServiceClient();

    const { data: attempt, error: attemptErr } = await supabase
      .from('examination_attempts')
      .select('id, examination_id, student_id, status, deadline_at, termination_reason, expired_question_ids')
      .eq('id', session.attemptId)
      .single();

    if (attemptErr || !attempt) {
      return errorResponse('Attempt not found.', 404, 'ATTEMPT_NOT_FOUND');
    }

    if (attempt.status === 'TERMINATED') {
      return errorResponse('Examination has been terminated.', 409, 'ATTEMPT_TERMINATED', {
        terminated: true,
        terminationReason: attempt.termination_reason,
      });
    }

    if (attempt.status !== 'IN_PROGRESS') {
      return errorResponse('Examination has already been submitted.', 409, 'ATTEMPT_LOCKED', {
        status: attempt.status,
      });
    }

    // Allow a small 5s network grace window for queued responses prior to auto-submit
    if (Date.now() > new Date(attempt.deadline_at).getTime() + 5000) {
      return errorResponse('Examination time limit has expired.', 409, 'DEADLINE_EXPIRED');
    }

    const validQuestionIds = new Set<string>();
    const { data: examQs } = await supabase
      .from('questions')
      .select('id')
      .eq('examination_id', attempt.examination_id);
    for (const q of examQs ?? []) validQuestionIds.add(q.id);

    const expiredSet = new Set<string>(
      Array.isArray(attempt.expired_question_ids) ? (attempt.expired_question_ids as string[]) : [],
    );

    const savedAt = new Date().toISOString();
    const rowsToUpsert = [];

    for (const item of responses) {
      if (!item.questionId || !validQuestionIds.has(item.questionId)) {
        continue;
      }
      if (expiredSet.has(item.questionId)) {
        return errorResponse('Time expired for this question; no marks can be awarded.', 409, 'QUESTION_EXPIRED');
      }
      if (item.selectedOptionId) {
        const { data: optCheck } = await supabase
          .from('question_options')
          .select('id')
          .eq('id', item.selectedOptionId)
          .eq('question_id', item.questionId)
          .maybeSingle();
        if (!optCheck) {
          return errorResponse('Invalid option for question.', 400, 'INVALID_OPTION');
        }
      }
      rowsToUpsert.push({
        attempt_id: attempt.id,
        examination_id: attempt.examination_id,
        student_id: attempt.student_id,
        question_id: item.questionId,
        selected_option_id: item.selectedOptionId,
        client_updated_at: item.clientUpdatedAt ?? savedAt,
        saved_at: savedAt,
      });
    }

    if (rowsToUpsert.length > 0) {
      const { error: upsertErr } = await supabase
        .from('student_responses')
        .upsert(rowsToUpsert, { onConflict: 'attempt_id,question_id' });

      if (upsertErr) {
        return errorResponse('Failed to save response.', 500, 'SAVE_FAILED');
      }
    }

    if (markExpiredQuestionId && validQuestionIds.has(markExpiredQuestionId)) {
      expiredSet.add(markExpiredQuestionId);
    }

    await supabase
      .from('examination_attempts')
      .update({
        last_saved_at: savedAt,
        last_activity_at: savedAt,
        expired_question_ids: Array.from(expiredSet),
      })
      .eq('id', attempt.id);

    return jsonResponse({
      saved: true,
      count: rowsToUpsert.length,
      expiredQuestionIds: Array.from(expiredSet),
      savedAt,
    });
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : 'Unexpected server error', 500, 'INTERNAL_ERROR');
  }
});
