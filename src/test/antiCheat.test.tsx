import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import { useExamSecurityMonitor } from '../hooks/useExamSecurityMonitor';
import * as supabaseLib from '../lib/supabase';

function SecurityHarness(props: {
  onTerminated: (reason: string) => void;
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
    onTerminated: props.onTerminated,
    onWarning: props.onWarning,
    onNetworkChange: () => {},
  });

  return <div data-testid="exam-surface">Question 1</div>;
}

describe('Security & Anti-Cheating Monitor', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    vi.spyOn(supabaseLib, 'invokeEdgeFunction').mockResolvedValue({ data: { terminated: true }, error: null });
  });

  it('triggers immediate termination on the FIRST hidden visibilitychange event', () => {
    const onTerminated = vi.fn();
    render(<SecurityHarness onTerminated={onTerminated} onWarning={vi.fn()} />);

    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    fireEvent(document, new Event('visibilitychange'));

    expect(onTerminated).toHaveBeenCalledTimes(1);
    expect(supabaseLib.invokeEdgeFunction).toHaveBeenCalledWith(
      'student-security-event',
      expect.objectContaining({
        body: expect.objectContaining({ eventType: 'TAB_SWITCH', terminate: true }),
      }),
    );

    // Subsequent events are idempotent and do not trigger duplicate terminations
    fireEvent(document, new Event('visibilitychange'));
    expect(onTerminated).toHaveBeenCalledTimes(1);
  });

  it('silently tracks first 3 window blurs without warning and terminates when focus is lost more than 3 times', () => {
    vi.useFakeTimers();
    const onTerminated = vi.fn();
    const onWarning = vi.fn();
    render(<SecurityHarness onTerminated={onTerminated} onWarning={onWarning} />);

    // 1st, 2nd, 3rd blur -> silent logging only (participants are not notified mid-exam)
    for (let i = 1; i <= 3; i++) {
      vi.advanceTimersByTime(3500);
      fireEvent(window, new Event('blur'));
      expect(onTerminated).not.toHaveBeenCalled();
    }
    expect(onWarning).not.toHaveBeenCalled();

    // 4th blur (> 3) -> immediate termination
    vi.advanceTimersByTime(3500);
    fireEvent(window, new Event('blur'));
    expect(onTerminated).toHaveBeenCalledTimes(1);
    expect(supabaseLib.invokeEdgeFunction).toHaveBeenLastCalledWith(
      'student-security-event',
      expect.objectContaining({
        body: expect.objectContaining({ eventType: 'FOCUS_LOST', terminate: true }),
      }),
    );
    vi.useRealTimers();
  });

  it('allows default copy behavior while detecting and terminating on copy and cut events', () => {
    const onTerminatedCopy = vi.fn();
    const { unmount } = render(<SecurityHarness onTerminated={onTerminatedCopy} onWarning={vi.fn()} />);
    const copyAllowed = fireEvent.copy(document);
    expect(copyAllowed).toBe(true);
    expect(onTerminatedCopy).toHaveBeenCalledTimes(1);
    unmount();

    const onTerminatedCut = vi.fn();
    render(<SecurityHarness onTerminated={onTerminatedCut} onWarning={vi.fn()} />);
    fireEvent.cut(document);
    expect(onTerminatedCut).toHaveBeenCalledTimes(1);
  });

  it('warns without terminating when pastePolicy is block_and_log', () => {
    const onTerminated = vi.fn();
    const onWarning = vi.fn();
    render(<SecurityHarness onTerminated={onTerminated} onWarning={onWarning} pastePolicy="block_and_log" />);
    fireEvent.paste(document);
    expect(onTerminated).not.toHaveBeenCalled();
    expect(onWarning).toHaveBeenCalled();
  });
});
