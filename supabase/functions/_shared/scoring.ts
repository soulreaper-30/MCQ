import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

interface QuestionRow {
  id: string;
  marks: number;
  negative_marks: number;
}

interface OptionRow {
  id: string;
  question_id: string;
  is_correct: boolean;
}

interface ResponseRow {
  question_id: string;
  selected_option_id: string | null;
}

export async function scoreAttemptAndPersist(
  supabase: SupabaseClient,
  params: {
    attemptId: string;
    examinationId: string;
    studentId: string;
    registrationId: string;
    attemptStatus: 'SUBMITTED' | 'AUTO_SUBMITTED' | 'TERMINATED';
    terminationReason: string | null;
    zeroScoreOnTermination: boolean;
    forceZeroScore?: boolean;
  },
) {
  const { data: exam } = await supabase
    .from('examinations')
    .select('negative_marking_enabled, negative_marks_per_question, marks_per_question')
    .eq('id', params.examinationId)
    .single();

  const { data: attemptRow } = await supabase
    .from('examination_attempts')
    .select('question_order')
    .eq('id', params.attemptId)
    .maybeSingle();

  const assignedSet =
    attemptRow && Array.isArray(attemptRow.question_order) && attemptRow.question_order.length > 0
      ? new Set(attemptRow.question_order as string[])
      : null;

  const { data: questions } = await supabase
    .from('questions')
    .select('id, marks, negative_marks')
    .eq('examination_id', params.examinationId);

  const qList = ((questions ?? []) as QuestionRow[]).filter((q) => !assignedSet || assignedSet.has(q.id));
  const qIds = qList.map((q) => q.id);

  const { data: options } = qIds.length
    ? await supabase
        .from('question_options')
        .select('id, question_id, is_correct')
        .in('question_id', qIds)
    : { data: [] };

  const correctOptionByQuestion = new Map<string, string>();
  for (const opt of (options ?? []) as OptionRow[]) {
    if (opt.is_correct) {
      correctOptionByQuestion.set(opt.question_id, opt.id);
    }
  }

  const { data: responses } = await supabase
    .from('student_responses')
    .select('question_id, selected_option_id')
    .eq('attempt_id', params.attemptId);

  const responseByQuestion = new Map<string, string | null>();
  for (const r of (responses ?? []) as ResponseRow[]) {
    responseByQuestion.set(r.question_id, r.selected_option_id);
  }

  let attemptedQuestions = 0;
  let correctAnswers = 0;
  let incorrectAnswers = 0;
  let unansweredQuestions = 0;
  let totalPossibleMarks = 0;
  let rawScore = 0;

  for (const q of qList) {
    const qMarks = Number(q.marks ?? exam?.marks_per_question ?? 1);
    const qNeg = Number(q.negative_marks ?? exam?.negative_marks_per_question ?? 0);
    totalPossibleMarks += qMarks;

    const selected = responseByQuestion.get(q.id);
    if (!selected) {
      unansweredQuestions += 1;
      continue;
    }

    attemptedQuestions += 1;
    const correctId = correctOptionByQuestion.get(q.id);
    if (correctId && selected === correctId) {
      correctAnswers += 1;
      rawScore += qMarks;
    } else {
      incorrectAnswers += 1;
      if (exam?.negative_marking_enabled) {
        rawScore -= qNeg;
      }
    }
  }

  const isZeroPenalty =
    Boolean(params.forceZeroScore) ||
    Boolean(params.terminationReason) ||
    (params.attemptStatus === 'TERMINATED' && params.zeroScoreOnTermination);

  const systemScore = isZeroPenalty ? 0 : Math.max(0, Number(rawScore.toFixed(2)));

  // Preserve any existing professor_adjusted_marks if recomputed
  const { data: existingResult } = await supabase
    .from('examination_results')
    .select('professor_adjusted_marks, adjustment_reason, adjusted_by, adjusted_at')
    .eq('attempt_id', params.attemptId)
    .maybeSingle();

  const adj = existingResult?.professor_adjusted_marks ?? null;
  const finalMarks = Math.max(0, Number((systemScore + (adj ?? 0)).toFixed(2)));
  const percentage =
    totalPossibleMarks > 0 ? Number(((finalMarks / totalPossibleMarks) * 100).toFixed(2)) : 0;

  const { data: savedResult, error: upsertError } = await supabase
    .from('examination_results')
    .upsert(
      {
        attempt_id: params.attemptId,
        examination_id: params.examinationId,
        student_id: params.studentId,
        registration_id: params.registrationId,
        total_questions: qList.length,
        attempted_questions: attemptedQuestions,
        correct_answers: correctAnswers,
        incorrect_answers: incorrectAnswers,
        unanswered_questions: unansweredQuestions,
        total_possible_marks: Number(totalPossibleMarks.toFixed(2)),
        system_score: systemScore,
        professor_adjusted_marks: adj,
        adjustment_reason: existingResult?.adjustment_reason ?? null,
        adjusted_by: existingResult?.adjusted_by ?? null,
        adjusted_at: existingResult?.adjusted_at ?? null,
        final_marks: finalMarks,
        percentage,
        attempt_status: params.attemptStatus,
        termination_reason: params.terminationReason,
        evaluated_at: new Date().toISOString(),
      },
      { onConflict: 'attempt_id' },
    )
    .select('*')
    .single();

  if (upsertError) {
    throw upsertError;
  }

  return savedResult;
}
