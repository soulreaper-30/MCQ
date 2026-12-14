import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { createServiceClient } from '../_shared/token.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const url = new URL(req.url);
    let examIdentifier = url.searchParams.get('examId') ?? '';
    if (!examIdentifier && req.method === 'POST') {
      const body = await req.json().catch(() => ({}));
      examIdentifier = body.examId ?? '';
    }

    if (!examIdentifier) {
      return errorResponse('Missing examId parameter', 400, 'MISSING_EXAM_ID');
    }

    const supabase = createServiceClient();
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(examIdentifier);

    const query = supabase
      .from('examinations')
      .select(`
        id, share_code, title, description, instructions, status,
        duration_minutes, start_time, end_time, max_capacity, total_questions,
        marks_per_question, negative_marking_enabled, negative_marks_per_question,
        is_available
      `);

    const { data: exam, error } = isUuid
      ? await query.eq('id', examIdentifier).maybeSingle()
      : await query.eq('share_code', examIdentifier).maybeSingle();

    if (error) {
      console.error('student-exam-info query error:', error.message);
      return errorResponse('Unable to load examination metadata.', 500, 'QUERY_FAILED');
    }
    if (!exam) {
      return errorResponse('Examination not found', 404, 'EXAM_NOT_FOUND');
    }

    const { data: settings } = await supabase
      .from('examination_settings')
      .select(`
        presentation_mode, require_email, allowed_email_domains, require_access_code,
        registration_number_pattern, publish_results_immediately, results_published,
        fullscreen_mode, fullscreen_policy, paste_policy, zero_score_on_termination,
        questions_per_attempt, seconds_per_question
      `)
      .eq('examination_id', exam.id)
      .maybeSingle();

    const effectiveTotalQuestions =
      settings?.questions_per_attempt && settings.questions_per_attempt > 0
        ? Math.min(settings.questions_per_attempt, exam.total_questions)
        : exam.total_questions;

    return jsonResponse({
      examination: {
        ...exam,
        total_questions: effectiveTotalQuestions,
        settings: settings ?? {
          presentation_mode: 'single_question',
          require_email: true,
          allowed_email_domains: '',
          require_access_code: false,
          registration_number_pattern: '^[A-Za-z0-9/_-]{3,32}$',
          publish_results_immediately: false,
          results_published: false,
          fullscreen_mode: false,
          fullscreen_policy: 'log_only',
          paste_policy: 'log_only',
          zero_score_on_termination: true,
          questions_per_attempt: null,
          seconds_per_question: null,
        },
      },
      serverNow: new Date().toISOString(),
    });
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : 'Unexpected server error', 500, 'INTERNAL_ERROR');
  }
});
