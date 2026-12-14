import { useCallback, useEffect, useRef } from 'react';
import {
  clearPendingSecurityEvents,
  enqueuePendingSecurityEvent,
  getPendingSecurityEvents,
} from '../lib/examEngine';
import { invokeEdgeFunction } from '../lib/supabase';
import type { FullscreenPolicy, PastePolicy, SecurityEventType } from '../types/database';

interface SecurityMonitorOptions {
  enabled: boolean;
  attemptId: string;
  sessionToken: string;
  startedAtIso: string;
  currentQuestionId: string | null;
  fullscreenMode: boolean;
  fullscreenPolicy: FullscreenPolicy;
  pastePolicy: PastePolicy;
  onBreachSubmit: (payload: {
    submittedAt: string;
    resultsPublished?: boolean;
    result?: Record<string, unknown> | null;
  }) => void;
  onWarning: (message: string) => void;
  onNetworkChange: (isOnline: boolean) => void;
  onFullscreenChange?: (isFullscreen: boolean) => void;
}

export function useExamSecurityMonitor({
  enabled,
  attemptId,
  sessionToken,
  startedAtIso,
  currentQuestionId,
  fullscreenMode,
  fullscreenPolicy,
  pastePolicy,
  onBreachSubmit,
  onWarning,
  onNetworkChange,
  onFullscreenChange,
}: SecurityMonitorOptions) {
  const terminatedLockRef = useRef(false);
  const lastBlurAtRef = useRef(0);
  const focusLostCountRef = useRef(0);
  const currentQuestionRef = useRef<string | null>(currentQuestionId);
  currentQuestionRef.current = currentQuestionId;

  const getElapsedSeconds = useCallback(() => {
    const startMs = new Date(startedAtIso).getTime();
    if (Number.isNaN(startMs)) return 0;
    return Math.max(0, Math.floor((Date.now() - startMs) / 1000));
  }, [startedAtIso]);

  const dispatchSecurityEvent = useCallback(
    async (params: {
      eventType: SecurityEventType;
      terminate?: boolean;
      terminationReason?: string;
      metadata?: Record<string, unknown>;
    }) => {
      if (!attemptId || !sessionToken) return;
      const elapsedSeconds = getElapsedSeconds();
      const qId = currentQuestionRef.current;

      if (params.terminate) {
        if (terminatedLockRef.current) return;
        terminatedLockRef.current = true;
        onBreachSubmit({ submittedAt: new Date().toISOString() });
      }

      const payload = {
        eventType: params.eventType,
        questionId: qId,
        elapsedSeconds,
        metadata: params.metadata ?? {},
        terminate: Boolean(params.terminate),
        terminationReason: params.terminationReason,
      };

      const { data, error } = await invokeEdgeFunction<{
        breachSubmitted?: boolean;
        terminated?: boolean;
        submittedAt?: string;
        resultsPublished?: boolean;
        result?: Record<string, unknown> | null;
        focusLostCount?: number | null;
      }>('student-security-event', {
        headers: { 'x-exam-session': sessionToken },
        body: payload,
      });

      if (typeof data?.focusLostCount === 'number') {
        focusLostCountRef.current = Math.max(focusLostCountRef.current, data.focusLostCount);
      }

      if ((data?.breachSubmitted || data?.terminated) && !terminatedLockRef.current) {
        terminatedLockRef.current = true;
        onBreachSubmit({
          submittedAt: data.submittedAt || new Date().toISOString(),
          resultsPublished: data.resultsPublished,
          result: data.result,
        });
        return;
      }

      if (error && error.status === 0) {
        // Offline: preserve security evidence locally and reconcile upon reconnection
        enqueuePendingSecurityEvent(attemptId, {
          ...payload,
          queuedAt: new Date().toISOString(),
        });
      }
    },
    [attemptId, sessionToken, getElapsedSeconds, onBreachSubmit],
  );

  // Flush any queued offline security events when connectivity returns
  const flushPendingSecurityEvents = useCallback(async () => {
    if (!attemptId || !sessionToken) return;
    const queued = getPendingSecurityEvents(attemptId);
    if (queued.length === 0) return;

    const { error } = await invokeEdgeFunction('student-security-event', {
      headers: { 'x-exam-session': sessionToken },
      body: { events: queued },
    });

    if (!error) {
      clearPendingSecurityEvents(attemptId);
    }
  }, [attemptId, sessionToken]);

  useEffect(() => {
    if (!enabled) return;

    // 11.1 Tab Switching / Page Hidden — First detected hidden event triggers immediate termination
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        void dispatchSecurityEvent({
          eventType: 'TAB_SWITCH',
          terminate: true,
          terminationReason: 'Examination security violation (tab switch / page hidden).',
          metadata: { visibilityState: document.visibilityState },
        });
      }
    };

    // 11.2 Copy Detection — Allow copy operation while detecting & terminating immediately
    const handleCopy = () => {
      void dispatchSecurityEvent({
        eventType: 'COPY_ATTEMPT',
        terminate: true,
        terminationReason: 'Examination security violation (copy attempt detected).',
      });
    };

    // 11.3 Cut Detection — Immediate termination
    const handleCut = (e: ClipboardEvent) => {
      e.preventDefault();
      void dispatchSecurityEvent({
        eventType: 'CUT_ATTEMPT',
        terminate: true,
        terminationReason: 'Examination security violation (cut attempt detected).',
      });
    };

    // 11.4 Paste Detection — Configurable policy
    const handlePaste = (e: ClipboardEvent) => {
      if (pastePolicy === 'block_and_log') {
        e.preventDefault();
        onWarning('Pasting content is restricted during this examination.');
      } else if (pastePolicy === 'terminate') {
        e.preventDefault();
      }
      const targetEl = e.target as HTMLElement | null;
      void dispatchSecurityEvent({
        eventType: 'PASTE_ATTEMPT',
        terminate: pastePolicy === 'terminate',
        terminationReason:
          pastePolicy === 'terminate' ? 'Examination security violation (paste attempt).' : undefined,
        metadata: { fieldId: targetEl?.id || targetEl?.tagName || 'unknown' },
      });
    };

    // 11.5 Keyboard Shortcut Restrictions (best-effort; allow Ctrl/Cmd+C so copy event fires & is detected)
    const handleKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const k = e.key.toLowerCase();
      const restricted =
        (e.ctrlKey && ['x', 'u', 's', 'p', 'f'].includes(k)) ||
        (e.metaKey && ['f'].includes(k));

      if (restricted) {
        e.preventDefault();
        onWarning(`Restricted keyboard shortcut (${e.metaKey ? 'Cmd' : 'Ctrl'}+${k.toUpperCase()}) blocked.`);
        void dispatchSecurityEvent({
          eventType: 'RESTRICTED_SHORTCUT',
          metadata: { shortcut: `${e.metaKey ? 'Cmd' : 'Ctrl'}+${k.toUpperCase()}` },
        });
      }
    };

    // 11.6 Fullscreen Monitoring
    const handleFullscreenChange = () => {
      const activeFullscreen = Boolean(document.fullscreenElement);
      onFullscreenChange?.(activeFullscreen);
      if (fullscreenMode && !activeFullscreen) {
        if (fullscreenPolicy === 'warn') {
          onWarning('You exited fullscreen mode. Please remain in fullscreen during the examination.');
        }
        void dispatchSecurityEvent({
          eventType: 'FULLSCREEN_EXIT',
          terminate: fullscreenPolicy === 'terminate',
          terminationReason:
            fullscreenPolicy === 'terminate'
              ? 'Examination security violation (exited mandatory fullscreen mode).'
              : undefined,
        });
      }
    };

    // Silent focus-loss monitoring: participants are informed upfront only; >3 triggers termination with zero marks
    const handleWindowBlur = () => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastBlurAtRef.current < 3000) return;
      lastBlurAtRef.current = now;
      focusLostCountRef.current += 1;
      const count = focusLostCountRef.current;

      if (count > 3) {
        void dispatchSecurityEvent({
          eventType: 'FOCUS_LOST',
          terminate: true,
          terminationReason: 'Examination security violation (window focus lost more than 3 times).',
          metadata: { reason: 'window_blur', count },
        });
        return;
      }

      void dispatchSecurityEvent({
        eventType: 'FOCUS_LOST',
        terminate: false,
        metadata: { reason: 'window_blur', count },
      });
    };

    // 11.7 Page Lifecycle & Network Monitoring
    const handlePageHide = () => {
      if (document.visibilityState === 'hidden') {
        void dispatchSecurityEvent({
          eventType: 'PAGE_HIDDEN',
          terminate: true,
          terminationReason: 'Examination security violation (page hidden/navigated away).',
        });
      }
    };

    const handleOffline = () => {
      onNetworkChange(false);
      enqueuePendingSecurityEvent(attemptId, {
        eventType: 'NETWORK_DISCONNECTED',
        questionId: currentQuestionRef.current,
        elapsedSeconds: getElapsedSeconds(),
        queuedAt: new Date().toISOString(),
      });
    };

    const handleOnline = () => {
      onNetworkChange(true);
      void dispatchSecurityEvent({ eventType: 'NETWORK_RECONNECTED' });
      void flushPendingSecurityEvents();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    document.addEventListener('copy', handleCopy);
    document.addEventListener('cut', handleCut);
    document.addEventListener('paste', handlePaste);
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      document.removeEventListener('copy', handleCopy);
      document.removeEventListener('cut', handleCut);
      document.removeEventListener('paste', handlePaste);
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [
    enabled,
    attemptId,
    fullscreenMode,
    fullscreenPolicy,
    pastePolicy,
    dispatchSecurityEvent,
    flushPendingSecurityEvents,
    getElapsedSeconds,
    onFullscreenChange,
    onNetworkChange,
    onWarning,
  ]);

  return { flushPendingSecurityEvents };
}
