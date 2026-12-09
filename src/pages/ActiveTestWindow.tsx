import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { PER_QUESTION_SECONDS, TOTAL_TIME_SECONDS } from '../config/exam';
import {
  clearOfflineAnswersBackup,
  computeClockOffsetMs,
  computeRemainingSeconds,
  formatDurationMMSS,
  loadOfflineAnswersBackup,
  loadStudentSession,
  saveOfflineAnswersBackup,
  type LocalAnswerState,
} from '../lib/examLogic';
import { invokeEdgeFunction } from '../lib/supabase';
import type { SanitizedQuestion, VerifiedStudentSession, ViolationType } from '../types/database';
import { QuestionPreviewModal } from '../components/exam/QuestionPreviewModal';

interface StartExamPayload {
  alreadyFinished?: boolean;
  status?: string;
  attemptId?: string;
  serverNow: string;
  attempt: {
    id: string;
    status: string;
    startedAt: string;
    serverDeadlineAt: string;
    questionStartedAt: string;
    currentQuestionIndex: number;
    violationCount: number;
  };
  student: VerifiedStudentSession['student'] | null;
  exam: VerifiedStudentSession['exam'];
  questions: SanitizedQuestion[];
  savedAnswers: Array<{
    question_id: string;
    selected_option_id: string | null;
    is_marked_for_review: boolean;
    time_spent_seconds: number;
  }>;
}

const SNAPSHOT_KEY = 'ml_assessment_active_snapshot_v1';

interface ActiveSnapshot {
  attemptId: string;
  questionTimers: number[];
  expiredQuestions: boolean[];
  currentIndex: number;
}

export function ActiveTestWindow() {
  const { id: routeExamId } = useParams();
  const navigate = useNavigate();

  const [session] = useState<VerifiedStudentSession | null>(() => loadStudentSession());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [attemptId, setAttemptId] = useState('');
  const [examConfig, setExamConfig] = useState<VerifiedStudentSession['exam'] | null>(null);
  const [studentEmail, setStudentEmail] = useState('');
  const [questions, setQuestions] = useState<SanitizedQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, LocalAnswerState>>({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [slideDirection, setSlideDirection] = useState(1);

  const [questionTimers, setQuestionTimers] = useState<number[]>([]);
  const [expiredQuestions, setExpiredQuestions] = useState<boolean[]>([]);
  const [globalRemaining, setGlobalRemaining] = useState<number>(TOTAL_TIME_SECONDS);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [serverDeadlineAt, setServerDeadlineAt] = useState<string | null>(null);

  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [isFullscreenActive, setIsFullscreenActive] = useState<boolean>(() =>
    Boolean(document.fullscreenElement),
  );

  const answersRef = useRef(answers);
  answersRef.current = answers;
  const globalRemainingRef = useRef(globalRemaining);
  globalRemainingRef.current = globalRemaining;
  const currentIndexRef = useRef(currentIndex);
  currentIndexRef.current = currentIndex;
  const questionTimersRef = useRef(questionTimers);
  questionTimersRef.current = questionTimers;
  const expiredQuestionsRef = useRef(expiredQuestions);
  expiredQuestionsRef.current = expiredQuestions;
  const questionsRef = useRef(questions);
  questionsRef.current = questions;

  const hasSubmittedRef = useRef(false);
  const enteredFullscreenRef = useRef(Boolean(document.fullscreenElement));
  const lockdownArmedRef = useRef(false);
  const baselineWidthRef = useRef<number>(window.innerWidth);

  const syncAnswerToServer = useCallback(
    async (entry: LocalAnswerState, nextIndex: number) => {
      if (!session || hasSubmittedRef.current) return;
      try {
        await invokeEdgeFunction(
          'student-save-answer',
          {
            questionId: entry.questionId,
            selectedOptionId: entry.selectedOptionId,
            isMarkedForReview: false,
            currentQuestionIndex: nextIndex,
            timeSpentSeconds: entry.timeSpentSeconds,
            questionChanged: false,
          },
          session.sessionToken,
        );
        setAnswers((prev) => {
          const cur = prev[entry.questionId];
          if (!cur || cur.updatedAt > entry.updatedAt) return prev;
          return { ...prev, [entry.questionId]: { ...cur, synced: true } };
        });
      } catch {
        // Answer remains in local backup queue and will flush on submit or reconnect
      }
    },
    [session],
  );

  const finalizeAssessment = useCallback(
    async (locked: boolean, violationType: ViolationType = 'tab_switch', violationReason?: string) => {
      if (!session || hasSubmittedRef.current) return;
      hasSubmittedRef.current = true;
      sessionStorage.removeItem(SNAPSHOT_KEY);

      const pendingPayload = Object.values(answersRef.current).map((a) => ({
        questionId: a.questionId,
        selectedOptionId: a.selectedOptionId,
        isMarkedForReview: false,
      }));

      try {
        if (locked) {
          const res = await invokeEdgeFunction<{ attemptId?: string; result?: unknown }>(
            'student-log-violation',
            {
              violationType,
              details: { reason: violationReason || 'Session Locked: Violation detected' },
              answers: pendingPayload,
            },
            session.sessionToken,
          );
          if (attemptId) clearOfflineAnswersBackup(attemptId);
          if (document.fullscreenElement && document.exitFullscreen) {
            await document.exitFullscreen().catch(() => undefined);
          }
          navigate(`/result/${res.attemptId || attemptId}`, { replace: true });
          return;
        }

        const res = await invokeEdgeFunction<{ attemptId: string }>(
          'student-submit-exam',
          {
            reason: globalRemainingRef.current <= 0 ? 'timeout' : 'manual',
            answers: pendingPayload,
          },
          session.sessionToken,
        );
        if (attemptId) clearOfflineAnswersBackup(attemptId);
        if (document.fullscreenElement && document.exitFullscreen) {
          await document.exitFullscreen().catch(() => undefined);
        }
        navigate(`/result/${res.attemptId || attemptId}`, { replace: true });
      } catch (err) {
        hasSubmittedRef.current = false;
        setLoadError(
          err instanceof Error
            ? `Submission error: ${err.message}. Please click Submit Test again.`
            : 'Submission failed. Please retry.',
        );
      }
    },
    [attemptId, navigate, session],
  );

  // Load / resume active server session & detect page reload interruption
  useEffect(() => {
    if (!session) {
      navigate('/', { replace: true });
      return;
    }
    if (routeExamId && routeExamId !== session.exam.id) {
      navigate(`/exam/${session.exam.id}`, { replace: true });
      return;
    }

    let mounted = true;
    invokeEdgeFunction<StartExamPayload>(
      'student-start-exam',
      { acknowledged: true },
      session.sessionToken,
    )
      .then(async (data) => {
        if (!mounted) return;
        if (data.alreadyFinished) {
          sessionStorage.removeItem(SNAPSHOT_KEY);
          navigate(`/result/${data.attemptId || session.attempt.id}`, { replace: true });
          return;
        }

        // Check if active exam snapshot already existed on this tab (mid-exam page reload)
        const existingSnapRaw = sessionStorage.getItem(SNAPSHOT_KEY);
        if (existingSnapRaw) {
          try {
            const snap = JSON.parse(existingSnapRaw) as ActiveSnapshot;
            if (snap.attemptId === data.attempt.id) {
              sessionStorage.removeItem(SNAPSHOT_KEY);
              const backup = loadOfflineAnswersBackup(data.attempt.id);
              const pendingAnswers = backup
                ? Object.values(backup.answers).map((a) => ({
                    questionId: a.questionId,
                    selectedOptionId: a.selectedOptionId,
                    isMarkedForReview: false,
                  }))
                : [];
              await invokeEdgeFunction(
                'student-log-violation',
                {
                  violationType: 'page_reload',
                  details: { reason: 'Session Locked: Page reload or navigation during active exam' },
                  answers: pendingAnswers,
                },
                session.sessionToken,
              );
              clearOfflineAnswersBackup(data.attempt.id);
              navigate(`/result/${data.attempt.id}`, { replace: true });
              return;
            }
          } catch {
            // Ignore malformed snapshot
          }
        }

        const offset = computeClockOffsetMs(data.serverNow);
        const perQ = data.exam.perQuestionSeconds || PER_QUESTION_SECONDS;

        setClockOffsetMs(offset);
        setAttemptId(data.attempt.id);
        setExamConfig(data.exam);
        setStudentEmail(data.student?.email ?? session.student.email);
        setQuestions(data.questions);
        setServerDeadlineAt(data.attempt.serverDeadlineAt);
        setGlobalRemaining(computeRemainingSeconds(data.attempt.serverDeadlineAt, offset));

        const initTimers = Array.from({ length: data.questions.length }, () => perQ);
        const initExpired = Array.from({ length: data.questions.length }, () => false);
        setQuestionTimers(initTimers);
        setExpiredQuestions(initExpired);

        const initialAnswers: Record<string, LocalAnswerState> = {};
        for (const sa of data.savedAnswers) {
          initialAnswers[sa.question_id] = {
            questionId: sa.question_id,
            selectedOptionId: sa.selected_option_id,
            isMarkedForReview: false,
            timeSpentSeconds: sa.time_spent_seconds ?? 0,
            synced: true,
            updatedAt: Date.now(),
          };
        }
        setAnswers(initialAnswers);
        setCurrentIndex(
          Math.min(Math.max(0, data.attempt.currentQuestionIndex ?? 0), Math.max(0, data.questions.length - 1)),
        );

        sessionStorage.setItem(
          SNAPSHOT_KEY,
          JSON.stringify({
            attemptId: data.attempt.id,
            questionTimers: initTimers,
            expiredQuestions: initExpired,
            currentIndex: 0,
          }),
        );

        setLoading(false);
      })
      .catch((err) => {
        if (!mounted) return;
        const typed = err as Error & { payload?: { alreadyFinished?: boolean; attemptId?: string } };
        if (typed.payload?.alreadyFinished) {
          navigate(`/result/${typed.payload.attemptId || session.attempt.id}`, { replace: true });
          return;
        }
        setLoadError(typed.message || 'Unable to load assessment session.');
        setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [navigate, routeExamId, session]);

  // Persist local backup & active snapshot
  useEffect(() => {
    if (!attemptId || hasSubmittedRef.current) return;
    saveOfflineAnswersBackup(attemptId, answers, currentIndex);
    sessionStorage.setItem(
      SNAPSHOT_KEY,
      JSON.stringify({
        attemptId,
        questionTimers,
        expiredQuestions,
        currentIndex,
      }),
    );
  }, [attemptId, answers, currentIndex, expiredQuestions, questionTimers]);

  // Dual-Timer Engine: server-anchored overall timer + independent per-question countdown
  useEffect(() => {
    if (loading || !serverDeadlineAt || !examConfig) return;

    const interval = window.setInterval(() => {
      if (hasSubmittedRef.current) return;

      const nextGlobal = computeRemainingSeconds(serverDeadlineAt, clockOffsetMs);
      globalRemainingRef.current = nextGlobal;
      setGlobalRemaining(nextGlobal);

      if (nextGlobal <= 0) {
        void finalizeAssessment(false);
        return;
      }

      const idx = currentIndexRef.current;
      if (expiredQuestionsRef.current[idx]) return;

      const perQ = examConfig.perQuestionSeconds;
      if (perQ <= 0) return;

      const nextQLeft = (questionTimersRef.current[idx] ?? perQ) - 1;
      const updatedTimers = [...questionTimersRef.current];

      if (nextQLeft <= 0) {
        updatedTimers[idx] = 0;
        questionTimersRef.current = updatedTimers;
        setQuestionTimers(updatedTimers);

        const nextExp = [...expiredQuestionsRef.current];
        nextExp[idx] = true;
        expiredQuestionsRef.current = nextExp;
        setExpiredQuestions(nextExp);

        if (idx < questionsRef.current.length - 1) {
          setSlideDirection(1);
          setCurrentIndex(idx + 1);
        } else {
          const firstOpen = nextExp.findIndex((exp) => !exp);
          if (firstOpen !== -1) {
            setSlideDirection(-1);
            setCurrentIndex(firstOpen);
          } else {
            void finalizeAssessment(false);
          }
        }
      } else {
        updatedTimers[idx] = nextQLeft;
        questionTimersRef.current = updatedTimers;
        setQuestionTimers(updatedTimers);
      }
    }, 1000);

    return () => window.clearInterval(interval);
  }, [clockOffsetMs, examConfig, finalizeAssessment, loading, serverDeadlineAt]);

  // Strict Anti-Cheating & Full-Screen Lockdown (matching reference behavior)
  useEffect(() => {
    if (loading || !examConfig) return;

    const isTouchDevice =
      window.matchMedia('(pointer: coarse)').matches ||
      navigator.maxTouchPoints > 0 ||
      'ontouchstart' in window;

    if (document.fullscreenElement) {
      enteredFullscreenRef.current = true;
      setIsFullscreenActive(true);
    } else if (examConfig.fullscreenRequired && document.documentElement.requestFullscreen) {
      try {
        void Promise.resolve(document.documentElement.requestFullscreen())
          .then(() => {
            if (document.fullscreenElement) {
              enteredFullscreenRef.current = true;
              setIsFullscreenActive(true);
            }
          })
          .catch(() => {
            enteredFullscreenRef.current = false;
            setIsFullscreenActive(false);
          });
      } catch {
        enteredFullscreenRef.current = false;
        setIsFullscreenActive(false);
      }
    }

    const armTimer = window.setTimeout(() => {
      baselineWidthRef.current = window.innerWidth;
      lockdownArmedRef.current = true;
    }, 400);

    // Block browser Back / Forward navigation
    window.history.pushState({ examLock: true }, '', window.location.href);
    const handlePopState = () => {
      window.history.pushState({ examLock: true }, '', window.location.href);
    };

    const handleFullscreenChange = () => {
      if (document.fullscreenElement) {
        enteredFullscreenRef.current = true;
        setIsFullscreenActive(true);
        return;
      }
      setIsFullscreenActive(false);
      if (enteredFullscreenRef.current && !hasSubmittedRef.current) {
        void finalizeAssessment(true, 'fullscreen_exit', 'Session Locked: Full-screen mode exited');
      }
    };

    const handleVisibilityChange = () => {
      if (lockdownArmedRef.current && document.hidden && !hasSubmittedRef.current) {
        void finalizeAssessment(true, 'visibility_hidden', 'Session Locked: Tab or app switch detected');
      }
    };

    const handlePageHide = () => {
      if (lockdownArmedRef.current && !hasSubmittedRef.current) {
        void finalizeAssessment(
          true,
          'tab_switch',
          'Session Locked: Browser page backgrounded or closed',
        );
      }
    };

    const handleWindowBlur = () => {
      if (!isTouchDevice && lockdownArmedRef.current && !hasSubmittedRef.current) {
        void finalizeAssessment(true, 'window_blur', 'Session Locked: Window focus lost');
      }
    };

    const handleResize = () => {
      if (!lockdownArmedRef.current || hasSubmittedRef.current) return;
      if (window.innerWidth < baselineWidthRef.current * 0.75) {
        void finalizeAssessment(
          true,
          'window_blur',
          'Session Locked: Split-screen or floating window detected',
        );
      }
    };

    const preventEvent = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;

      const isBlockedCombo =
        (mod && ['c', 'v', 'x', 'a', 'p', 's', 'u'].includes(key)) ||
        (mod && e.shiftKey && ['i', 'j', 'c'].includes(key)) ||
        (e.metaKey && e.altKey && ['i', 'j'].includes(key)) ||
        e.key === 'F12' ||
        e.key === 'PrintScreen';

      if (isBlockedCombo) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!hasSubmittedRef.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };

    window.addEventListener('popstate', handlePopState);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('resize', handleResize);
    if (!isTouchDevice) {
      window.addEventListener('blur', handleWindowBlur);
    }

    document.addEventListener('copy', preventEvent, { capture: true });
    document.addEventListener('cut', preventEvent, { capture: true });
    document.addEventListener('paste', preventEvent, { capture: true });
    document.addEventListener('dragstart', preventEvent, { capture: true });
    document.addEventListener('contextmenu', preventEvent, { capture: true });
    document.addEventListener('selectstart', preventEvent, { capture: true });
    window.addEventListener('keydown', handleKeyDown, { capture: true });
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      window.clearTimeout(armTimer);
      window.removeEventListener('popstate', handlePopState);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('resize', handleResize);
      if (!isTouchDevice) {
        window.removeEventListener('blur', handleWindowBlur);
      }

      document.removeEventListener('copy', preventEvent, { capture: true });
      document.removeEventListener('cut', preventEvent, { capture: true });
      document.removeEventListener('paste', preventEvent, { capture: true });
      document.removeEventListener('dragstart', preventEvent, { capture: true });
      document.removeEventListener('contextmenu', preventEvent, { capture: true });
      document.removeEventListener('selectstart', preventEvent, { capture: true });
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [examConfig, finalizeAssessment, loading]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-warm-ivory text-deep-teal font-label text-label-lg">
        Loading assessment...
      </div>
    );
  }

  if (loadError && questions.length === 0) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-warm-ivory p-4 text-deep-teal">
        <div className="max-w-md rounded-xl bg-crisp-card border border-deep-teal-border p-6 text-center shadow-sm flex flex-col gap-4">
          <h2 className="font-headline text-headline-md">Session Error</h2>
          <p className="font-body text-body-md text-deep-teal-muted">{loadError}</p>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="px-5 py-2.5 rounded-md bg-deep-teal text-on-deep-teal font-label text-label-lg"
          >
            Return to Entry
          </button>
        </div>
      </div>
    );
  }

  const currentQuestion = questions[currentIndex];
  if (!currentQuestion || !examConfig) return null;

  const perQTotal = examConfig.perQuestionSeconds || PER_QUESTION_SECONDS;
  const isCurrentExpired = Boolean(expiredQuestions[currentIndex]);
  const currentQuestionSeconds = isCurrentExpired
    ? 0
    : (questionTimers[currentIndex] ?? perQTotal);
  const questionProgressPercent = Math.max(
    0,
    Math.min(100, (currentQuestionSeconds / perQTotal) * 100),
  );
  const selectedOption = answers[currentQuestion.id]?.selectedOptionId;

  const handleSelectOption = (optionId: string) => {
    if (isCurrentExpired) return;
    const entry: LocalAnswerState = {
      questionId: currentQuestion.id,
      selectedOptionId: optionId,
      isMarkedForReview: false,
      timeSpentSeconds: perQTotal - currentQuestionSeconds,
      synced: false,
      updatedAt: Date.now(),
    };
    setAnswers((prev) => ({ ...prev, [currentQuestion.id]: entry }));
    void syncAnswerToServer(entry, currentIndex);
  };

  const handleNavigate = (targetIndex: number) => {
    if (targetIndex < 0 || targetIndex >= questions.length || targetIndex === currentIndex) return;
    setSlideDirection(targetIndex > currentIndex ? 1 : -1);
    setCurrentIndex(targetIndex);
  };

  return (
    <div
      className={`${
        isFullscreenActive
          ? 'min-h-screen'
          : 'fixed inset-0 z-30 h-[100dvh] overflow-y-auto overscroll-none'
      } flex flex-col justify-between bg-warm-ivory text-deep-teal select-none exam-no-select`}
    >
      {/* Top Status Bar */}
      <header className="sticky top-0 z-20 w-full bg-crisp-card border-b border-deep-teal-border">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          {/* Verified Student Email */}
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="material-symbols-outlined text-title-md text-deep-teal shrink-0"
              aria-hidden="true"
            >
              verified_user
            </span>
            <span className="font-mono text-mono-sm text-deep-teal truncate">{studentEmail}</span>
          </div>

          {/* Deep Teal Global Countdown */}
          <div
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-full shrink-0 transition-colors ${
              globalRemaining <= 30
                ? 'bg-coral-orange text-on-coral-orange'
                : 'bg-deep-teal text-on-deep-teal'
            }`}
            aria-label="Global time remaining"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              timer
            </span>
            <span className="font-mono text-mono-md tabular-nums">
              {formatDurationMMSS(globalRemaining)}
            </span>
          </div>
        </div>

        {/* Coral Orange Per-Question Progress Bar */}
        <div className="w-full bg-surface-dim">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 py-2 flex items-center gap-3">
            <span className="font-label text-label-md text-deep-teal shrink-0">
              Question Timer
            </span>
            <div
              className="flex-1 h-2 rounded-full bg-crisp-card border border-deep-teal-border/60 overflow-hidden"
              role="progressbar"
              aria-valuenow={currentQuestionSeconds}
              aria-valuemin={0}
              aria-valuemax={perQTotal}
            >
              <motion.div
                className="h-full rounded-full bg-coral-orange"
                initial={false}
                animate={{ width: `${questionProgressPercent}%` }}
                transition={{ duration: 0.35, ease: 'easeOut' }}
              />
            </div>
            <span className="font-mono text-mono-sm text-deep-teal tabular-nums shrink-0">
              {formatDurationMMSS(currentQuestionSeconds)} / {formatDurationMMSS(perQTotal)}
            </span>
          </div>
        </div>
      </header>

      {/* Center Question Card */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 sm:px-6 py-6 sm:py-10 overflow-hidden">
        {loadError && (
          <div className="w-full max-w-3xl mb-4 rounded-md bg-coral-tint border border-coral-orange p-3 text-coral-orange font-label text-label-md">
            {loadError}
          </div>
        )}

        <div className="w-full max-w-3xl relative">
          <AnimatePresence mode="popLayout" initial={false} custom={slideDirection}>
            <motion.article
              key={currentQuestion.id}
              custom={slideDirection}
              initial={{ opacity: 0, x: slideDirection * 28 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: slideDirection * -28, pointerEvents: 'none' }}
              transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
              className="w-full bg-crisp-card border border-deep-teal-border rounded-xl p-5 sm:p-8 shadow-sm flex flex-col gap-6"
            >
              {/* Question Counter & Topic */}
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-deep-teal-subtle pb-4">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono text-mono-md text-deep-teal tabular-nums px-3 py-1 rounded-full bg-surface-tint border border-deep-teal-border">
                    Question {String(currentIndex + 1).padStart(2, '0')} /{' '}
                    {String(questions.length).padStart(2, '0')}
                  </span>

                  {isCurrentExpired && (
                    <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-error-container text-on-error-container font-label text-label-md">
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        lock_clock
                      </span>
                      <span>Time Expired · Read-Only</span>
                    </span>
                  )}
                </div>

                <span className="font-label text-label-md text-deep-teal-muted">
                  {currentQuestion.topic ?? 'Machine Learning'} · {currentQuestion.marks} Mark
                </span>
              </header>

              {/* Question Stem */}
              <div className="flex flex-col gap-2">
                <h1 className="font-headline text-headline-lg-mobile sm:text-headline-md text-deep-teal text-pretty">
                  {currentQuestion.questionText}
                </h1>
              </div>

              {/* 4 Selectable Option Cards (A, B, C, D) */}
              <div
                className="grid grid-cols-1 gap-3.5"
                role="radiogroup"
                aria-label="Answer options"
              >
                {currentQuestion.options.map((option, optIdx) => {
                  const isSelected = selectedOption === option.id;
                  const letter = String.fromCharCode(65 + optIdx);
                  return (
                    <motion.button
                      key={option.id}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      disabled={isCurrentExpired}
                      whileHover={isCurrentExpired ? undefined : { scale: 1.008 }}
                      whileTap={isCurrentExpired ? undefined : { scale: 0.992 }}
                      onClick={() => handleSelectOption(option.id)}
                      className={`text-left w-full flex items-center gap-4 p-4 rounded-md transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal ${
                        isSelected
                          ? 'bg-deep-teal border-2 border-deep-teal text-on-deep-teal'
                          : 'bg-crisp-card border border-deep-teal text-deep-teal hover:bg-surface-tint'
                      } ${isCurrentExpired ? 'opacity-75 cursor-not-allowed hover:bg-crisp-card' : 'cursor-pointer'}`}
                    >
                      <span
                        className={`font-mono text-mono-md w-8 h-8 rounded-sm flex items-center justify-center shrink-0 ${
                          isSelected
                            ? 'bg-coral-orange text-on-coral-orange'
                            : 'text-deep-teal border border-deep-teal bg-surface-tint'
                        }`}
                      >
                        {letter}
                      </span>
                      <span
                        className={`font-body text-body-md sm:text-body-lg ${
                          isSelected ? 'text-on-deep-teal' : 'text-deep-teal'
                        }`}
                      >
                        {option.text}
                      </span>
                    </motion.button>
                  );
                })}
              </div>
            </motion.article>
          </AnimatePresence>
        </div>
      </main>

      {/* Bottom Action Bar */}
      <footer className="sticky bottom-0 z-20 w-full bg-crisp-card border-t border-deep-teal-border">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-3.5 grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center sm:justify-between gap-2.5 sm:gap-3">
          {/* Navigation Group */}
          <div className="contents sm:flex sm:items-center sm:gap-3">
            <button
              type="button"
              disabled={currentIndex === 0}
              onClick={() => handleNavigate(currentIndex - 1)}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-md bg-crisp-card border border-deep-teal text-deep-teal font-label text-label-lg hover:bg-surface-tint disabled:bg-surface-dim disabled:text-deep-teal-muted disabled:border-deep-teal-border disabled:cursor-not-allowed"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                arrow_back
              </span>
              <span>Previous</span>
            </button>

            <button
              type="button"
              disabled={currentIndex === questions.length - 1}
              onClick={() => handleNavigate(currentIndex + 1)}
              className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-md bg-deep-teal text-on-deep-teal font-label text-label-lg transition-opacity hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal"
            >
              <span>Next</span>
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                arrow_forward
              </span>
            </button>
          </div>

          {/* Preview Grid & Submit Test */}
          <div className="contents sm:flex sm:items-center sm:gap-3">
            <button
              type="button"
              onClick={() => setIsPreviewOpen(true)}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-crisp-card border border-deep-teal text-deep-teal font-label text-label-lg transition-colors hover:bg-surface-tint focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                grid_view
              </span>
              <span>Preview Grid</span>
            </button>

            <button
              type="button"
              onClick={() => void finalizeAssessment(false)}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-md bg-coral-orange text-on-coral-orange font-label text-label-lg transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal"
            >
              <span>Submit Test</span>
            </button>
          </div>
        </div>
      </footer>

      <QuestionPreviewModal
        isOpen={isPreviewOpen}
        questions={questions}
        currentIndex={currentIndex}
        answers={answers}
        expiredQuestions={expiredQuestions}
        onSelectQuestion={(idx) => handleNavigate(idx)}
        onClose={() => setIsPreviewOpen(false)}
        onSubmitTest={() => void finalizeAssessment(false)}
      />
    </div>
  );
}
