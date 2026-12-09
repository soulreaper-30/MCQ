import type { VerifiedStudentSession } from '../types/database';

export interface LocalAnswerState {
  questionId: string;
  selectedOptionId: string | null;
  isMarkedForReview: boolean;
  timeSpentSeconds: number;
  synced: boolean;
  updatedAt: number;
}

export function computeClockOffsetMs(serverNowIso: string, clientNowMs = Date.now()): number {
  const serverMs = new Date(serverNowIso).getTime();
  if (Number.isNaN(serverMs)) return 0;
  return serverMs - clientNowMs;
}

export function computeRemainingSeconds(
  serverDeadlineIso: string | null,
  clockOffsetMs: number,
  clientNowMs = Date.now(),
): number {
  if (!serverDeadlineIso) return 0;
  const deadlineMs = new Date(serverDeadlineIso).getTime();
  if (Number.isNaN(deadlineMs)) return 0;
  const adjustedNow = clientNowMs + clockOffsetMs;
  return Math.max(0, Math.ceil((deadlineMs - adjustedNow) / 1000));
}

export function computeQuestionRemainingSeconds(
  questionStartedAtIso: string | null,
  perQuestionSeconds: number,
  clockOffsetMs: number,
  clientNowMs = Date.now(),
): number {
  if (perQuestionSeconds <= 0) return Infinity;
  if (!questionStartedAtIso) return perQuestionSeconds;
  const startedMs = new Date(questionStartedAtIso).getTime();
  if (Number.isNaN(startedMs)) return perQuestionSeconds;
  const elapsedSec = Math.floor((clientNowMs + clockOffsetMs - startedMs) / 1000);
  return Math.max(0, perQuestionSeconds - Math.max(0, elapsedSec));
}

export function formatDurationMMSS(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '00:00';
  const mins = Math.floor(totalSeconds / 60);
  const secs = Math.floor(totalSeconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatHumanDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export type QuestionVisualStatus = 'current' | 'answered' | 'marked' | 'unanswered';

export function getQuestionVisualStatus(
  questionId: string,
  isCurrent: boolean,
  answersMap: Record<string, LocalAnswerState>,
  allowMarkForReview: boolean,
): QuestionVisualStatus {
  if (isCurrent) return 'current';
  const entry = answersMap[questionId];
  if (allowMarkForReview && entry?.isMarkedForReview) return 'marked';
  if (entry?.selectedOptionId) return 'answered';
  return 'unanswered';
}

const SESSION_KEY = 'uniexam_active_student_session_v1';

export function saveStudentSession(session: VerifiedStudentSession): void {
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function loadStudentSession(): VerifiedStudentSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as VerifiedStudentSession;
  } catch {
    return null;
  }
}

export function clearStudentSession(): void {
  sessionStorage.removeItem(SESSION_KEY);
}

export function saveOfflineAnswersBackup(
  attemptId: string,
  answers: Record<string, LocalAnswerState>,
  currentIndex: number,
): void {
  try {
    localStorage.setItem(
      `uniexam_backup_${attemptId}`,
      JSON.stringify({ answers, currentIndex, savedAt: Date.now() }),
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function loadOfflineAnswersBackup(attemptId: string): {
  answers: Record<string, LocalAnswerState>;
  currentIndex: number;
} | null {
  try {
    const raw = localStorage.getItem(`uniexam_backup_${attemptId}`);
    if (!raw) return null;
    return JSON.parse(raw) as {
      answers: Record<string, LocalAnswerState>;
      currentIndex: number;
    };
  } catch {
    return null;
  }
}

export function clearOfflineAnswersBackup(attemptId: string): void {
  try {
    localStorage.removeItem(`uniexam_backup_${attemptId}`);
  } catch {
    // Ignore
  }
}
