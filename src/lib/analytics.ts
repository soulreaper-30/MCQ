import type {
  ExaminationAttempt,
  ExaminationRegistration,
  ExaminationResult,
  Question,
  SecurityEvent,
  StudentResponse,
} from '../types/database';

export interface QuestionAnalyticsRow {
  questionId: string;
  questionText: string;
  totalResponses: number;
  correctResponses: number;
  incorrectResponses: number;
  unansweredResponses: number;
  accuracyPercentage: number;
  mostFrequentIncorrectOption: string | null;
}

export interface OverallAnalyticsSummary {
  totalRegistered: number;
  totalAdmitted: number;
  totalParticipants: number;
  totalCompleted: number;
  totalTerminated: number;
  averageScore: number;
  highestScore: number;
  lowestScore: number;
  completionPercentage: number;
  passPercentageRate: number;
}

export function computeQuestionAnalysis(
  questions: Question[],
  attempts: ExaminationAttempt[],
  responses: StudentResponse[],
): QuestionAnalyticsRow[] {
  const activeAttempts = attempts.filter((a) => !a.is_reset_archived);
  const activeAttemptIds = new Set(activeAttempts.map((a) => a.id));
  const totalParticipants = activeAttempts.length;

  return questions.map((q) => {
    const qResponses = responses.filter((r) => activeAttemptIds.has(r.attempt_id) && r.question_id === q.id);
    const options = q.question_options ?? [];
    const correctOption = options.find((o) => o.is_correct);

    let correctCount = 0;
    let incorrectCount = 0;
    const incorrectCountsByOption = new Map<string, number>();

    for (const r of qResponses) {
      if (!r.selected_option_id) continue;
      if (correctOption && r.selected_option_id === correctOption.id) {
        correctCount += 1;
      } else {
        incorrectCount += 1;
        incorrectCountsByOption.set(
          r.selected_option_id,
          (incorrectCountsByOption.get(r.selected_option_id) ?? 0) + 1,
        );
      }
    }

    const answeredCount = correctCount + incorrectCount;
    const unansweredCount = Math.max(0, totalParticipants - answeredCount);
    const accuracyPercentage = totalParticipants > 0 ? (correctCount / totalParticipants) * 100 : 0;

    let mostFrequentIncorrectOption: string | null = null;
    let maxWrong = 0;
    for (const [optId, cnt] of incorrectCountsByOption.entries()) {
      if (cnt > maxWrong) {
        maxWrong = cnt;
        const opt = options.find((o) => o.id === optId);
        mostFrequentIncorrectOption = opt ? `${opt.option_label}. ${opt.option_text} (${cnt})` : null;
      }
    }

    return {
      questionId: q.id,
      questionText: q.question_text,
      totalResponses: answeredCount,
      correctResponses: correctCount,
      incorrectResponses: incorrectCount,
      unansweredResponses: unansweredCount,
      accuracyPercentage,
      mostFrequentIncorrectOption,
    };
  });
}

export function computeOverallAnalytics(params: {
  passPercentage: number;
  registrations: ExaminationRegistration[];
  attempts: ExaminationAttempt[];
  results: ExaminationResult[];
}): OverallAnalyticsSummary {
  const activeAttempts = params.attempts.filter((a) => !a.is_reset_archived);
  const totalRegistered = params.registrations.length;
  const totalAdmitted = params.registrations.filter((r) => r.admission_status === 'APPROVED').length;
  const totalParticipants = activeAttempts.length;
  const totalCompleted = activeAttempts.filter(
    (a) => a.status === 'SUBMITTED' || a.status === 'AUTO_SUBMITTED',
  ).length;
  const totalTerminated = activeAttempts.filter((a) => a.status === 'TERMINATED').length;

  const scores = params.results.map((r) => Number(r.final_marks));
  const averageScore = scores.length > 0 ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
  const highestScore = scores.length > 0 ? Math.max(...scores) : 0;
  const lowestScore = scores.length > 0 ? Math.min(...scores) : 0;

  const completionPercentage = totalParticipants > 0 ? (totalCompleted / totalParticipants) * 100 : 0;
  const passedCount = params.results.filter(
    (r) => r.attempt_status !== 'TERMINATED' && Number(r.percentage) >= params.passPercentage,
  ).length;
  const passPercentageRate = params.results.length > 0 ? (passedCount / params.results.length) * 100 : 0;

  return {
    totalRegistered,
    totalAdmitted,
    totalParticipants,
    totalCompleted,
    totalTerminated,
    averageScore,
    highestScore,
    lowestScore,
    completionPercentage,
    passPercentageRate,
  };
}

export function computeScoreDistribution(results: ExaminationResult[]) {
  const buckets = [
    { range: '0-20%', count: 0 },
    { range: '21-40%', count: 0 },
    { range: '41-60%', count: 0 },
    { range: '61-80%', count: 0 },
    { range: '81-100%', count: 0 },
  ];

  for (const r of results) {
    const pct = Number(r.percentage);
    if (pct <= 20) buckets[0].count += 1;
    else if (pct <= 40) buckets[1].count += 1;
    else if (pct <= 60) buckets[2].count += 1;
    else if (pct <= 80) buckets[3].count += 1;
    else buckets[4].count += 1;
  }

  return buckets;
}

export function computeSecurityViolationChart(events: SecurityEvent[]) {
  const counts = new Map<string, number>();
  for (const ev of events) {
    if (['EXAM_SUBMITTED', 'NETWORK_RECONNECTED'].includes(ev.event_type)) continue;
    counts.set(ev.event_type, (counts.get(ev.event_type) ?? 0) + 1);
  }
  return Array.from(counts.entries()).map(([eventType, count]) => ({
    eventType: eventType.replace(/_/g, ' '),
    count,
  }));
}
