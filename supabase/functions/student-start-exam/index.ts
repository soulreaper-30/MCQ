import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { createServiceClient, sha256Hex, verifyStudentToken } from '../_shared/token.ts';

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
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
      return errorResponse('Invalid or expired examination session token.', 401, 'INVALID_SESSION');
    }

    const body = await req.json().catch(() => ({}));
    const acknowledged = Boolean(body?.acknowledged);

    const supabase = createServiceClient();

    const { data: attempt, error: attErr } = await supabase
      .from('exam_attempts')
      .select('*')
      .eq('id', session.attemptId)
      .single();

    if (attErr || !attempt) {
      return errorResponse('Examination attempt not found.', 404, 'ATTEMPT_NOT_FOUND');
    }

    const expectedHash = await sha256Hex(session.nonce);
    if (attempt.session_token_hash !== expectedHash) {
      return errorResponse('Session token superseded by another session.', 401, 'SESSION_MISMATCH');
    }

    const { data: exam } = await supabase
      .from('examinations')
      .select('*')
      .eq('id', attempt.exam_id)
      .single();

    if (!exam || !exam.is_active) {
      return errorResponse('This examination is no longer active.', 403, 'EXAM_INACTIVE');
    }

    // If already finished, inform client
    if (attempt.status === 'completed' || attempt.status === 'auto_locked' || attempt.status === 'expired') {
      return jsonResponse({
        alreadyFinished: true,
        status: attempt.status,
        attemptId: attempt.id,
      }, 409);
    }

    let currentAttempt = attempt;

    // Transition pending -> in_progress on explicit start
    if (currentAttempt.status === 'pending') {
      if (!acknowledged) {
        return errorResponse('You must acknowledge all examination instructions before starting.', 400, 'INSTRUCTIONS_NOT_ACKNOWLEDGED');
      }

      const { data: rawQuestions, error: qErr } = await supabase
        .from('questions')
        .select('id, question_text, options, marks, topic, difficulty, display_order')
        .eq('exam_id', exam.id)
        .eq('is_active', true)
        .order('display_order', { ascending: true });

      if (qErr || !rawQuestions || rawQuestions.length === 0) {
        return errorResponse('No active questions are configured for this examination.', 400, 'NO_QUESTIONS');
      }

      const ordered = exam.randomize_questions
        ? shuffleArray(rawQuestions)
        : rawQuestions;
      const selectedQuestions = ordered.slice(0, exam.total_questions);

      const questionOrder = selectedQuestions.map((q) => q.id);
      const optionOrder: Record<string, string[]> = {};

      for (const q of selectedQuestions) {
        const opts = Array.isArray(q.options) ? q.options : [];
        const optIds = opts.map((o: { id: string }) => o.id);
        optionOrder[q.id] = exam.randomize_options ? shuffleArray(optIds) : optIds;
      }

      const startedAt = new Date();
      const serverDeadline = new Date(startedAt.getTime() + exam.duration_minutes * 60 * 1000);

      const { data: startedAttempt, error: startErr } = await supabase
        .from('exam_attempts')
        .update({
          status: 'in_progress',
          question_order: questionOrder,
          option_order: optionOrder,
          current_question_index: 0,
          started_at: startedAt.toISOString(),
          server_deadline_at: serverDeadline.toISOString(),
          question_started_at: startedAt.toISOString(),
          last_activity_at: startedAt.toISOString(),
        })
        .eq('id', currentAttempt.id)
        .eq('status', 'pending')
        .select('*')
        .single();

      if (startErr || !startedAttempt) {
        return errorResponse('Failed to start examination session.', 500, 'START_FAILED');
      }
      currentAttempt = startedAttempt;
    } else {
      // Resuming after accidental reload: check if server deadline already elapsed
      if (
        currentAttempt.server_deadline_at &&
        Date.now() >= new Date(currentAttempt.server_deadline_at).getTime()
      ) {
        const { data: finalized } = await supabase.rpc('grade_and_finalize_attempt', {
          p_attempt_id: currentAttempt.id,
          p_final_status: 'expired',
          p_lock_reason: 'Examination deadline expired',
        });
        return jsonResponse({
          alreadyFinished: true,
          status: 'expired',
          attemptId: currentAttempt.id,
          result: finalized,
        }, 409);
      }

      await supabase
        .from('exam_attempts')
        .update({ last_activity_at: new Date().toISOString() })
        .eq('id', currentAttempt.id);
    }

    // Fetch sanitized questions in exact saved question_order (NEVER selecting answer keys!)
    const qIds = (currentAttempt.question_order as string[]) ?? [];
    const { data: dbQuestions } = await supabase
      .from('questions')
      .select('id, question_text, options, marks, topic, difficulty')
      .in('id', qIds);

    const qMap = new Map((dbQuestions ?? []).map((q) => [q.id, q]));
    const optOrderMap = (currentAttempt.option_order as Record<string, string[]>) ?? {};

    const sanitizedQuestions = qIds
      .map((id) => qMap.get(id))
      .filter((q): q is NonNullable<typeof q> => Boolean(q))
      .map((q) => {
        const rawOpts = (q.options as Array<{ id: string; text: string }>) ?? [];
        const optMap = new Map(rawOpts.map((o) => [o.id, o]));
        const orderedIds = optOrderMap[q.id] ?? rawOpts.map((o) => o.id);
        const orderedOptions = orderedIds
          .map((oid) => optMap.get(oid))
          .filter((o): o is { id: string; text: string } => Boolean(o));

        return {
          id: q.id,
          questionText: q.question_text,
          options: orderedOptions,
          marks: Number(q.marks),
          topic: q.topic,
        };
      });

    // Fetch existing saved answers for resume recovery
    const { data: savedAnswers } = await supabase
      .from('student_answers')
      .select('question_id, selected_option_id, is_marked_for_review, time_spent_seconds')
      .eq('attempt_id', currentAttempt.id);

    const { data: student } = await supabase
      .from('student_roster')
      .select('id, full_name, register_number, email, department')
      .eq('id', currentAttempt.student_id)
      .single();

    return jsonResponse({
      serverNow: new Date().toISOString(),
      attempt: {
        id: currentAttempt.id,
        status: currentAttempt.status,
        startedAt: currentAttempt.started_at,
        serverDeadlineAt: currentAttempt.server_deadline_at,
        questionStartedAt: currentAttempt.question_started_at,
        currentQuestionIndex: currentAttempt.current_question_index,
        violationCount: currentAttempt.violation_count,
      },
      student: student
        ? {
            id: student.id,
            fullName: student.full_name,
            registerNumber: student.register_number,
            email: student.email,
            department: student.department,
          }
        : null,
      exam: {
        id: exam.id,
        code: exam.code,
        title: exam.title,
        totalQuestions: sanitizedQuestions.length,
        durationMinutes: exam.duration_minutes,
        perQuestionSeconds: exam.per_question_seconds,
        marksPerQuestion: Number(exam.marks_per_question),
        negativeMarks: Number(exam.negative_marks),
        fullscreenRequired: exam.fullscreen_required,
        tabSwitchWarning: exam.tab_switch_warning,
        autoLockOnViolation: exam.auto_lock_on_violation,
        warningThreshold: exam.warning_threshold,
        maxViolations: exam.max_violations,
        autoSubmitOnTimeout: exam.auto_submit_on_timeout,
        allowMarkForReview: exam.allow_mark_for_review,
        showResultsImmediately: exam.show_results_immediately,
      },
      questions: sanitizedQuestions,
      savedAnswers: savedAnswers ?? [],
    });
  } catch (err) {
    console.error('student-start-exam error:', err);
    return errorResponse('Unable to load examination session.', 500, 'SERVER_ERROR');
  }
});
