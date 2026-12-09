import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { createServiceClient, sha256Hex, verifyStudentToken } from '../_shared/token.ts';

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

    const body = await req.json().catch(() => ({}));
    const requestedAttemptId = (body?.attemptId as string | undefined) || session.attemptId;

    // Cross-student isolation: only allow reading the attempt bound to the signed token
    if (requestedAttemptId !== session.attemptId) {
      return errorResponse('Unauthorized access to another examination result.', 403, 'FORBIDDEN_RESULT_ACCESS');
    }

    const supabase = createServiceClient();
    const { data: attempt } = await supabase
      .from('exam_attempts')
      .select('id, student_id, exam_id, status, session_token_hash, lock_reason')
      .eq('id', session.attemptId)
      .single();

    if (!attempt) {
      return errorResponse('Attempt not found.', 404, 'ATTEMPT_NOT_FOUND');
    }

    const expectedHash = await sha256Hex(session.nonce);
    if (attempt.session_token_hash !== expectedHash) {
      return errorResponse('Session token mismatch.', 401, 'SESSION_MISMATCH');
    }

    const [{ data: result }, { data: student }, { data: exam }] = await Promise.all([
      supabase.from('result_records').select('*').eq('attempt_id', attempt.id).maybeSingle(),
      supabase.from('student_roster').select('full_name, register_number, email, department').eq('id', attempt.student_id).single(),
      supabase.from('examinations').select('code, title, show_results_immediately, results_released').eq('id', attempt.exam_id).single(),
    ]);

    if (!result) {
      return jsonResponse({
        available: false,
        status: 'Pending',
        student,
        exam: exam ? { code: exam.code, title: exam.title } : null,
      });
    }

    const isReleased = Boolean(result.is_released || exam?.results_released);

    if (!isReleased) {
      return jsonResponse({
        available: false,
        isReleased: false,
        status: result.status,
        submittedAt: result.submitted_at,
        lockReason: attempt.lock_reason,
        student,
        exam: exam ? { code: exam.code, title: exam.title } : null,
      });
    }

    return jsonResponse({
      available: true,
      isReleased: true,
      student,
      exam: exam ? { code: exam.code, title: exam.title } : null,
      lockReason: attempt.lock_reason,
      result,
    });
  } catch (err) {
    console.error('student-get-result error:', err);
    return errorResponse('Internal error fetching result.', 500, 'SERVER_ERROR');
  }
});
