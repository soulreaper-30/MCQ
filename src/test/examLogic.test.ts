import { describe, expect, it, beforeEach } from 'vitest';
import {
  clearOfflineAnswersBackup,
  computeClockOffsetMs,
  computeQuestionRemainingSeconds,
  computeRemainingSeconds,
  formatDurationMMSS,
  formatHumanDuration,
  getQuestionVisualStatus,
  loadOfflineAnswersBackup,
  saveOfflineAnswersBackup,
  type LocalAnswerState,
} from '../lib/examLogic';

describe('examLogic timers and state management', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('computes clock offset and remaining deadline seconds accurately', () => {
    const clientNow = new Date('2026-12-09T10:00:00.000Z').getTime();
    const serverNow = '2026-12-09T10:00:30.000Z'; // Server is 30s ahead
    const offset = computeClockOffsetMs(serverNow, clientNow);
    expect(offset).toBe(30_000);

    const deadline = '2026-12-09T10:10:30.000Z'; // 10 minutes from serverNow
    const remaining = computeRemainingSeconds(deadline, offset, clientNow);
    expect(remaining).toBe(600);
  });

  it('returns 0 when deadline has already passed', () => {
    const clientNow = new Date('2026-12-09T10:15:00.000Z').getTime();
    const deadline = '2026-12-09T10:10:00.000Z';
    expect(computeRemainingSeconds(deadline, 0, clientNow)).toBe(0);
  });

  it('computes per-question countdown without resetting on reload', () => {
    const clientNow = new Date('2026-12-09T10:00:45.000Z').getTime();
    const qStarted = '2026-12-09T10:00:00.000Z';
    expect(computeQuestionRemainingSeconds(qStarted, 60, 0, clientNow)).toBe(15);
    expect(computeQuestionRemainingSeconds(qStarted, 0, 0, clientNow)).toBe(Infinity);
  });

  it('formats durations properly', () => {
    expect(formatDurationMMSS(65)).toBe('01:05');
    expect(formatDurationMMSS(0)).toBe('00:00');
    expect(formatHumanDuration(3665)).toBe('1h 1m 5s');
    expect(formatHumanDuration(125)).toBe('2m 5s');
  });

  it('computes visual palette status correctly', () => {
    const answers: Record<string, LocalAnswerState> = {
      q1: {
        questionId: 'q1',
        selectedOptionId: 'a',
        isMarkedForReview: false,
        timeSpentSeconds: 10,
        synced: true,
        updatedAt: 1,
      },
      q2: {
        questionId: 'q2',
        selectedOptionId: null,
        isMarkedForReview: true,
        timeSpentSeconds: 5,
        synced: true,
        updatedAt: 2,
      },
    };
    expect(getQuestionVisualStatus('q1', true, answers, true)).toBe('current');
    expect(getQuestionVisualStatus('q1', false, answers, true)).toBe('answered');
    expect(getQuestionVisualStatus('q2', false, answers, true)).toBe('marked');
    expect(getQuestionVisualStatus('q2', false, answers, false)).toBe('unanswered');
    expect(getQuestionVisualStatus('q3', false, answers, true)).toBe('unanswered');
  });

  it('persists and recovers offline answer backups across reloads', () => {
    const attemptId = 'attempt-123';
    const sample: Record<string, LocalAnswerState> = {
      q1: {
        questionId: 'q1',
        selectedOptionId: 'b',
        isMarkedForReview: false,
        timeSpentSeconds: 12,
        synced: false,
        updatedAt: 1000,
      },
    };
    saveOfflineAnswersBackup(attemptId, sample, 3);
    const loaded = loadOfflineAnswersBackup(attemptId);
    expect(loaded?.currentIndex).toBe(3);
    expect(loaded?.answers.q1.selectedOptionId).toBe('b');
    expect(loaded?.answers.q1.synced).toBe(false);

    clearOfflineAnswersBackup(attemptId);
    expect(loadOfflineAnswersBackup(attemptId)).toBeNull();
  });
});
