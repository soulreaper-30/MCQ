import { describe, it, expect, beforeEach } from 'vitest';
import {
  clearPendingResponses,
  clearPendingSecurityEvents,
  computeRemainingSeconds,
  enqueuePendingResponse,
  enqueuePendingSecurityEvent,
  formatCountdown,
  getPendingResponses,
  getPendingSecurityEvents,
} from '../lib/examEngine';

describe('Examination Engine & Offline Queues', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('computes server-anchored remaining seconds accurately', () => {
    const now = Date.now();
    const deadlineIso = new Date(now + 125_000).toISOString();
    const remaining = computeRemainingSeconds(deadlineIso, 0);
    expect(remaining).toBeGreaterThanOrEqual(124);
    expect(remaining).toBeLessThanOrEqual(125);
    expect(formatCountdown(125)).toBe('02:05');
    expect(formatCountdown(3661)).toBe('01:01:01');
  });

  it('retains and clears pending offline answer responses per attempt', () => {
    enqueuePendingResponse('attempt-1', {
      questionId: 'q-1',
      selectedOptionId: 'opt-b',
      clientUpdatedAt: '2026-12-14T10:00:00Z',
    });
    enqueuePendingResponse('attempt-1', {
      questionId: 'q-2',
      selectedOptionId: 'opt-a',
      clientUpdatedAt: '2026-12-14T10:00:05Z',
    });

    expect(Object.keys(getPendingResponses('attempt-1'))).toHaveLength(2);
    clearPendingResponses('attempt-1', ['q-1']);
    const remaining = getPendingResponses('attempt-1');
    expect(Object.keys(remaining)).toEqual(['q-2']);
    clearPendingResponses('attempt-1');
    expect(Object.keys(getPendingResponses('attempt-1'))).toHaveLength(0);
  });

  it('preserves offline security termination evidence until reconciled', () => {
    enqueuePendingSecurityEvent('attempt-1', {
      eventType: 'TAB_SWITCH',
      questionId: 'q-3',
      elapsedSeconds: 42,
      terminate: true,
      terminationReason: 'Tab switch detected offline',
      queuedAt: '2026-12-14T10:01:00Z',
    });

    const events = getPendingSecurityEvents('attempt-1');
    expect(events).toHaveLength(1);
    expect(events[0].eventType).toBe('TAB_SWITCH');
    expect(events[0].terminate).toBe(true);

    clearPendingSecurityEvents('attempt-1');
    expect(getPendingSecurityEvents('attempt-1')).toHaveLength(0);
  });
});
