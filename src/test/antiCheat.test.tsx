import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import { useExamSecurityMonitor } from '../hooks/useExamSecurityMonitor';
import * as supabaseLib from '../lib/supabase';

function SecurityHarness(props: {
  onBreachSubmit: () => void;
  onWarning: (msg: string) => void;
  pastePolicy?: 'log_only' | 'block_and_log' | 'terminate';
}) {
  useExamSecurityMonitor({
    enabled: true,
    attemptId: 'att-123',
    sessionToken: 'tok-123',
    startedAtIso: new Date(Date.now() - 10_000).toISOString(),
    currentQuestionId: 'q-1',
    fullscreenMode: false,
    fullscreenPolicy: 'log_only',
    pastePolicy: props.pastePolicy ?? 'block_and_log',
    onBreachSubmit: props.onBreachSubmit,
    onWarning: props.onWarning,
    onNetworkChange: () => {},
  });

  return <div data-testid="exam-surface">Question 1</div>;
}

describe('Security & Anti-Cheating Monitor', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    vi.spyOn(supabaseLib, 'invokeEdgeFunction').mockResolvedValue({
      data: { breachSubmitted: true, submittedAt: '2026-12-14T18:00:00Z' },
      error: null,
    });
  });

  it('auto-submits on the FIRST hidden visibilitychange event', () => {
    const onBreachSubmit = vi.fn();
    render(<SecurityHarness onBreachSubmit={onBreachSubmit} onWarning={vi.fn()} />);

    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    fireEvent(document, new Event('visibilitychange'));

    expect(onBreachSubmit).toHaveBeenCalledTimes(1);
    expect(supabaseLib.invokeEdgeFunction).toHaveBeenCalledWith(
      'student-security-event',
      expect.objectContaining({
        body: expect.objectContaining({ eventType: 'TAB_SWITCH', terminate: true }),
      }),
    );

    // Subsequent events are idempotent and do not duplicate submissions
    fireEvent(document, new Event('visibilitychange'));
    expect(onBreachSubmit).toHaveBeenCalledTimes(1);
  });

  it('silently tracks first 3 window blurs without warning and auto-submits when focus is lost more than 3 times', () => {
    vi.useFakeTimers();
    const onBreachSubmit = vi.fn();
    const onWarning = vi.fn();
    render(<SecurityHarness onBreachSubmit={onBreachSubmit} onWarning={onWarning} />);

    // 1st, 2nd, 3rd blur -> silent logging only (participants are not notified mid-exam)
    for (let i = 1; i <= 3; i++) {
      vi.advanceTimersByTime(3500);
      fireEvent(window, new Event('blur'));
      expect(onBreachSubmit).not.toHaveBeenCalled();
    }
    expect(onWarning).not.toHaveBeenCalled();

    // 4th blur (> 3) -> immediate 0-mark auto-submit
    vi.advanceTimersByTime(3500);
    fireEvent(window, new Event('blur'));
    expect(onBreachSubmit).toHaveBeenCalledTimes(1);
    expect(supabaseLib.invokeEdgeFunction).toHaveBeenLastCalledWith(
      'student-security-event',
      expect.objectContaining({
        body: expect.objectContaining({ eventType: 'FOCUS_LOST', terminate: true }),
      }),
    );
    vi.useRealTimers();
  });

  it('allows default copy behavior while detecting and auto-submitting on copy and cut events', () => {
    const onBreachSubmitCopy = vi.fn();
    const { unmount } = render(<SecurityHarness onBreachSubmit={onBreachSubmitCopy} onWarning={vi.fn()} />);
    const copyAllowed = fireEvent.copy(document);
    expect(copyAllowed).toBe(true);
    expect(onBreachSubmitCopy).toHaveBeenCalledTimes(1);
    unmount();

    const onBreachSubmitCut = vi.fn();
    render(<SecurityHarness onBreachSubmit={onBreachSubmitCut} onWarning={vi.fn()} />);
    fireEvent.cut(document);
    expect(onBreachSubmitCut).toHaveBeenCalledTimes(1);
  });

  it('warns without auto-submitting when pastePolicy is block_and_log', () => {
    const onBreachSubmit = vi.fn();
    const onWarning = vi.fn();
    render(<SecurityHarness onBreachSubmit={onBreachSubmit} onWarning={onWarning} pastePolicy="block_and_log" />);
    fireEvent.paste(document);
    expect(onBreachSubmit).not.toHaveBeenCalled();
    expect(onWarning).toHaveBeenCalled();
  });
});
