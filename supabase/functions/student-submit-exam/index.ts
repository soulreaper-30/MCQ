import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { scoreAttemptAndPersist } from '../_shared/scoring.ts';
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

    const body = await req.json().catch(() => ({}));
    const autoSubmit = Boolean(body.autoSubmit);
    const supabase = createServiceClient();

    const { data: attempt, error: attemptErr } = await supabase
      .from('examination_attempts')
      .select('*')
      .eq('id', session.attemptId)
      .single();

    if (attemptErr || !attempt) {
      return errorResponse('Attempt not found.', 404, 'ATTEMPT_NOT_FOUND');
    }

    const { data: settings } = await supabase
      .from('examination_settings')
      .select('publish_results_immediately, results_published, zero_score_on_termination')
      .eq('examination_id', attempt.examination_id)
      .maybeSingle();

    if (attempt.status === 'TERMINATED') {
      return errorResponse(
        'Your examination was terminated and cannot be submitted.',
        409,
        'ATTEMPT_TERMINATED',
        { terminated: true, terminationReason: attempt.termination_reason },
      );
    }

    // Idempotent duplicate submission protection
    if (attempt.status === 'SUBMITTED' || attempt.status === 'AUTO_SUBMITTED') {
      const { data: existingResult } = await supabase
        .from('examination_results')
        .select('*')
        .eq('attempt_id', attempt.id)
        .maybeSingle();

      const showScore = Boolean(settings?.publish_results_immediately || settings?.results_published);
      return jsonResponse({
        submitted: true,
        alreadySubmitted: true,
        attemptStatus: attempt.status,
        submittedAt: attempt.submitted_at,
        resultsPublished: showScore,
        result: showScore ? existingResult : null,
      });
    }

    // On manual submit, verify all required assigned (and non-expired) questions have an answer
    if (!autoSubmit) {
      const assignedIds = Array.isArray(attempt.question_order) ? new Set(attempt.question_order as string[]) : null;
      const expiredIds = new Set<string>(
        Array.isArray(attempt.expired_question_ids) ? (attempt.expired_question_ids as string[]) : [],
      );

      const { data: requiredQs } = await supabase
        .from('questions')
        .select('id')
        .eq('examination_id', attempt.examination_id)
        .eq('is_required', true);

      const checkableRequired = (requiredQs ?? []).filter(
        (q) => (!assignedIds || assignedIds.size === 0 || assignedIds.has(q.id)) && !expiredIds.has(q.id),
      );

      if (checkableRequired.length > 0) {
        const { data: saved } = await supabase
          .from('student_responses')
          .select('question_id, selected_option_id')
          .eq('attempt_id', attempt.id);

        const answeredSet = new Set(
          (saved ?? []).filter((r) => r.selected_option_id !== null).map((r) => r.question_id),
        );
        const missingIds = checkableRequired.filter((q) => !answeredSet.has(q.id)).map((q) => q.id);
        if (missingIds.length > 0) {
          return errorResponse(
            `Please answer all required questions before submitting (${missingIds.length} remaining).`,
            400,
            'REQUIRED_QUESTIONS_MISSING',
            { missingQuestionIds: missingIds },
          );
        }
      }
    }

    const submittedAt = new Date().toISOString();
    const finalStatus = autoSubmit ? 'AUTO_SUBMITTED' : 'SUBMITTED';

    const { data: updatedAttempt } = await supabase
      .from('examination_attempts')
      .update({
        status: finalStatus,
        submitted_at: submittedAt,
      })
      .eq('id', attempt.id)
      .eq('status', 'IN_PROGRESS')
      .select('*')
      .maybeSingle();

    if (!updatedAttempt) {
      return errorResponse('Concurrent submission or termination detected.', 409, 'CONCURRENT_STATE_CHANGE');
    }

    await supabase.from('security_events').insert({
      examination_id: attempt.examination_id,
      student_id: attempt.student_id,
      attempt_id: attempt.id,
      event_type: autoSubmit ? 'SESSION_EXPIRED' : 'EXAM_SUBMITTED',
      metadata: { autoSubmit },
      enforcement_outcome: 'LOGGED',
      server_timestamp: submittedAt,
    });

    const result = await scoreAttemptAndPersist(supabase, {
      attemptId: attempt.id,
      examinationId: attempt.examination_id,
      studentId: attempt.student_id,
      registrationId: attempt.registration_id,
      attemptStatus: finalStatus,
      terminationReason: null,
      zeroScoreOnTermination: settings?.zero_score_on_termination ?? true,
    });

    const showScore = Boolean(settings?.publish_results_immediately || settings?.results_published);

    return jsonResponse({
      submitted: true,
      alreadySubmitted: false,
      attemptStatus: finalStatus,
      submittedAt,
      resultsPublished: showScore,
      result: showScore ? result : null,
    });
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : 'Unexpected server error', 500, 'INTERNAL_ERROR');
  }
});
