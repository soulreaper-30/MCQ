import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { createServiceClient, verifyToken } from '../_shared/token.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const waitingToken = req.headers.get('x-waiting-session') ?? '';
    const examToken = req.headers.get('x-exam-session') ?? '';
    const waiting = waitingToken ? await verifyToken(waitingToken, 'waiting') : null;
    const examSession = examToken ? await verifyToken(examToken, 'exam') : null;

    if (!waiting && !examSession) {
      return errorResponse('Unauthorized: Valid session required.', 401, 'UNAUTHORIZED');
    }

    const registrationId = waiting?.registrationId ?? examSession!.registrationId;
    const examId = waiting?.examId ?? examSession!.examId;

    const supabase = createServiceClient();

    const { data: reg } = await supabase
      .from('examination_registrations')
      .select('student_name, registration_number, student_email')
      .eq('id', registrationId)
      .single();

    const { data: exam } = await supabase
      .from('examinations')
      .select('id, title')
      .eq('id', examId)
      .single();

    const { data: settings } = await supabase
      .from('examination_settings')
      .select('publish_results_immediately, results_published')
      .eq('examination_id', examId)
      .maybeSingle();

    const { data: attempt } = await supabase
      .from('examination_attempts')
      .select('id, status, started_at, submitted_at, terminated_at, termination_reason')
      .eq('registration_id', registrationId)
      .eq('is_reset_archived', false)
      .maybeSingle();

    if (!attempt) {
      return errorResponse('No completed or terminated attempt found.', 404, 'ATTEMPT_NOT_FOUND');
    }

    const resultsPublished = Boolean(settings?.publish_results_immediately || settings?.results_published);
    let result = null;
    if (resultsPublished && attempt.status !== 'TERMINATED') {
      const { data: resRow } = await supabase
        .from('examination_results')
        .select('total_questions, attempted_questions, correct_answers, incorrect_answers, unanswered_questions, total_possible_marks, final_marks, percentage, attempt_status, evaluated_at')
        .eq('attempt_id', attempt.id)
        .maybeSingle();
      result = resRow;
    }

    return jsonResponse({
      student: reg,
      examination: exam,
      attempt,
      resultsPublished,
      result,
    });
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : 'Unexpected server error', 500, 'INTERNAL_ERROR');
  }
});
