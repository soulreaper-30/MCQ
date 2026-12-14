import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  CheckCircle2,
  WifiOff,
  Loader2,
  AlertTriangle,
  ChevronRight,
  ChevronLeft,
  Send,
  Maximize2,
} from 'lucide-react';
import { useExamSecurityMonitor } from '../../hooks/useExamSecurityMonitor';
import {
  clearPendingResponses,
  computeRemainingSeconds,
  enqueuePendingResponse,
  formatCountdown,
  getPendingResponses,
} from '../../lib/examEngine';
import { invokeEdgeFunction } from '../../lib/supabase';
import type { QuestionSection, StudentQuestion } from '../../types/database';
import { ConfirmDialog } from '../common/ConfirmDialog';
import type { PublicExamInfo } from './StudentVerificationCard';

type SaveStatus = 'idle' | 'saving' | 'saved' | 'offline' | 'reconnecting' | 'error';

interface ExamRunnerProps {
  exam: PublicExamInfo;
  attemptId: string;
  sessionToken: string;
  startedAtIso: string;
  deadlineAtIso: string;
  serverNowIso: string;
  studentName: string;
  registrationNumber: string;
  sections: QuestionSection[];
  questions: StudentQuestion[];
  initialResponses: Array<{ question_id: string; selected_option_id: string | null }>;
  initialExpiredQuestionIds?: string[];
  onSubmitted: (payload: {
    attemptStatus: 'SUBMITTED' | 'AUTO_SUBMITTED';
    submittedAt: string;
    resultsPublished: boolean;
    result: Record<string, unknown> | null;
  }) => void;
}

export function StudentExamRunner({
  exam,
  attemptId,
  sessionToken,
  startedAtIso,
  deadlineAtIso,
  serverNowIso,
  studentName,
  registrationNumber,
  sections,
  questions,
  initialResponses,
  initialExpiredQuestionIds = [],
  onSubmitted,
}: ExamRunnerProps) {
  const serverOffsetMs = useMemo(() => {
    const srv = new Date(serverNowIso).getTime();
    return Number.isNaN(srv) ? 0 : srv - Date.now();
  }, [serverNowIso]);

  // Merge server-saved answers with any unsynced local pending answers
  const [answers, setAnswers] = useState<Record<string, string | null>>(() => {
    const map: Record<string, string | null> = {};
    for (const r of initialResponses) {
      map[r.question_id] = r.selected_option_id;
    }
    const pending = getPendingResponses(attemptId);
    for (const [qId, item] of Object.entries(pending)) {
      map[qId] = item.selectedOptionId;
    }
    return map;
  });

  const secondsPerQuestion = Number(exam.settings.seconds_per_question ?? 0);
  const isSingleQuestionMode = exam.settings.presentation_mode === 'single_question' || secondsPerQuestion > 0;
  const isSectionMode = !isSingleQuestionMode && exam.settings.presentation_mode === 'section';

  const [expiredQuestionIds, setExpiredQuestionIds] = useState<Set<string>>(
    () => new Set(initialExpiredQuestionIds),
  );
  const expiredRef = useRef<Set<string>>(expiredQuestionIds);
  expiredRef.current = expiredQuestionIds;

  const [remainingSeconds, setRemainingSeconds] = useState(() =>
    computeRemainingSeconds(deadlineAtIso, serverOffsetMs),
  );
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const initialQIdx = useMemo(() => {
    const idx = questions.findIndex((q) => !initialExpiredQuestionIds.includes(q.id));
    return idx >= 0 ? idx : 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [currentSectionIdx, setCurrentSectionIdx] = useState(0);
  const [currentQuestionIdx, setCurrentQuestionIdx] = useState(initialQIdx);
  const [activeQuestionId, setActiveQuestionId] = useState<string | null>(questions[initialQIdx]?.id ?? null);
  const [questionRemainingSeconds, setQuestionRemainingSeconds] = useState<number>(secondsPerQuestion);
  const [warningBanner, setWarningBanner] = useState<string | null>(null);
  const [validationMissingIds, setValidationMissingIds] = useState<Set<string>>(new Set());
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(() =>
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false,
  );
  const fullscreenSupported =
    typeof document !== 'undefined' && typeof document.documentElement.requestFullscreen === 'function';
  const autoSubmitTriggeredRef = useRef(false);

  const sectionGroups = useMemo(() => {
    if (sections.length === 0) {
      return [{ id: 'default', title: '', description: '', questions }];
    }
    const groups = sections
      .map((sec) => ({
        id: sec.id,
        title: sec.title,
        description: sec.description,
        questions: questions.filter((q) => q.section_id === sec.id),
      }))
      .filter((g) => g.questions.length > 0);

    const uncategorized = questions.filter((q) => !q.section_id || !sections.some((s) => s.id === q.section_id));
    if (uncategorized.length > 0) {
      groups.push({ id: 'other', title: 'General Questions', description: '', questions: uncategorized });
    }
    return groups.length > 0 ? groups : [{ id: 'default', title: '', description: '', questions }];
  }, [sections, questions]);

  const flushPendingResponses = useCallback(async () => {
    const pending = Object.values(getPendingResponses(attemptId));
    if (pending.length === 0) return true;
    setSaveStatus('reconnecting');

    const { error } = await invokeEdgeFunction('student-save-answer', {
      headers: { 'x-exam-session': sessionToken },
      body: { responses: pending },
    });

    if (error) {
      if (error.code === 'QUESTION_EXPIRED') {
        clearPendingResponses(attemptId);
        return false;
      }
      if (error.code === 'ATTEMPT_TERMINATED' || error.code === 'ATTEMPT_LOCKED') {
        clearPendingResponses(attemptId);
        onSubmitted({
          attemptStatus: 'SUBMITTED',
          submittedAt: new Date().toISOString(),
          resultsPublished: false,
          result: null,
        });
        return false;
      }
      setSaveStatus(error.status === 0 ? 'offline' : 'error');
      return false;
    }

    clearPendingResponses(
      attemptId,
      pending.map((p) => p.questionId),
    );
    setSaveStatus('saved');
    return true;
  }, [attemptId, sessionToken, onSubmitted]);

  const { flushPendingSecurityEvents } = useExamSecurityMonitor({
    enabled: true,
    attemptId,
    sessionToken,
    startedAtIso,
    currentQuestionId: activeQuestionId,
    fullscreenMode: exam.settings.fullscreen_mode,
    fullscreenPolicy: exam.settings.fullscreen_policy,
    pastePolicy: exam.settings.paste_policy,
    onBreachSubmit: (payload) => {
      clearPendingResponses(attemptId);
      onSubmitted({
        attemptStatus: 'SUBMITTED',
        submittedAt: payload.submittedAt,
        resultsPublished: Boolean(payload.resultsPublished),
        result: payload.result ?? null,
      });
    },
    onWarning: (msg) => {
      setWarningBanner(msg);
      setTimeout(() => setWarningBanner((cur) => (cur === msg ? null : cur)), 6000);
    },
    onNetworkChange: (online) => {
      setIsOnline(online);
      if (online) {
        void flushPendingResponses();
        void flushPendingSecurityEvents();
      } else {
        setSaveStatus('offline');
      }
    },
    onFullscreenChange: setIsFullscreen,
  });

  // Initial sync of any pending local responses on mount (e.g., after page refresh recovery)
  useEffect(() => {
    void flushPendingResponses();
    void flushPendingSecurityEvents();
  }, [flushPendingResponses, flushPendingSecurityEvents]);

  const submitExam = useCallback(
    async (autoSubmit: boolean) => {
      if (submitting) return;
      setSubmitting(true);

      // Flush pending responses first
      await flushPendingResponses();

      const { data, error } = await invokeEdgeFunction<{
        submitted: boolean;
        attemptStatus: 'SUBMITTED' | 'AUTO_SUBMITTED';
        submittedAt: string;
        resultsPublished: boolean;
        result: Record<string, unknown> | null;
      }>('student-submit-exam', {
        headers: { 'x-exam-session': sessionToken },
        body: { autoSubmit },
      });

      setSubmitting(false);
      setConfirmSubmitOpen(false);

      if (error) {
        if (error.code === 'ATTEMPT_TERMINATED' || error.code === 'ATTEMPT_LOCKED') {
          clearPendingResponses(attemptId);
          onSubmitted({
            attemptStatus: 'SUBMITTED',
            submittedAt: new Date().toISOString(),
            resultsPublished: false,
            result: null,
          });
          return;
        }
        if (error.code === 'REQUIRED_QUESTIONS_MISSING' && Array.isArray(error.extra?.missingQuestionIds)) {
          const missing = new Set(error.extra.missingQuestionIds as string[]);
          setValidationMissingIds(missing);
          const firstMissingId = (error.extra.missingQuestionIds as string[])[0];
          const firstMissingIdx = questions.findIndex((q) => q.id === firstMissingId);
          if (firstMissingIdx >= 0) {
            setCurrentQuestionIdx(firstMissingIdx);
            setActiveQuestionId(firstMissingId);
          }
          setTimeout(() => {
            document.getElementById(`question-card-${firstMissingId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }, 60);
          return;
        }
        setWarningBanner(error.message);
        return;
      }

      if (data?.submitted) {
        clearPendingResponses(attemptId);
        onSubmitted({
          attemptStatus: data.attemptStatus,
          submittedAt: data.submittedAt,
          resultsPublished: data.resultsPublished,
          result: data.result,
        });
      }
    },
    [submitting, flushPendingResponses, sessionToken, attemptId, onSubmitted, questions],
  );

  // Server-anchored global countdown timer
  useEffect(() => {
    const id = setInterval(() => {
      const rem = computeRemainingSeconds(deadlineAtIso, serverOffsetMs);
      setRemainingSeconds(rem);
      if (rem <= 0 && !autoSubmitTriggeredRef.current) {
        autoSubmitTriggeredRef.current = true;
        void submitExam(true);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [deadlineAtIso, serverOffsetMs, submitExam]);

  // Per-question countdown timer (e.g. 60 seconds per question)
  useEffect(() => {
    if (secondsPerQuestion <= 0 || questions.length === 0) return;
    const currentQ = questions[currentQuestionIdx];
    if (!currentQ) return;

    const storageKey = `fg_q_deadlines_${attemptId}`;
    const readDeadlines = (): Record<string, number> => {
      try {
        const raw = localStorage.getItem(storageKey);
        return raw ? (JSON.parse(raw) as Record<string, number>) : {};
      } catch {
        return {};
      }
    };
    const writeDeadlines = (map: Record<string, number>) => {
      try {
        localStorage.setItem(storageKey, JSON.stringify(map));
      } catch {
        // Ignore storage errors
      }
    };

    const deadlines = readDeadlines();
    if (!deadlines[currentQ.id]) {
      deadlines[currentQ.id] = Date.now() + secondsPerQuestion * 1000;
      writeDeadlines(deadlines);
    }

    const updateTick = () => {
      if (expiredRef.current.has(currentQ.id)) {
        setQuestionRemainingSeconds(0);
        return;
      }
      const rem = Math.max(0, Math.ceil((deadlines[currentQ.id] - Date.now()) / 1000));
      setQuestionRemainingSeconds(rem);

      if (rem <= 0) {
        setExpiredQuestionIds((prev) => {
          const next = new Set(prev);
          next.add(currentQ.id);
          return next;
        });

        void invokeEdgeFunction('student-save-answer', {
          headers: { 'x-exam-session': sessionToken },
          body: { markExpiredQuestionId: currentQ.id },
        });

        if (currentQuestionIdx < questions.length - 1) {
          const nextIdx = currentQuestionIdx + 1;
          setCurrentQuestionIdx(nextIdx);
          setActiveQuestionId(questions[nextIdx]?.id ?? null);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        } else if (!autoSubmitTriggeredRef.current) {
          autoSubmitTriggeredRef.current = true;
          void submitExam(true);
        }
      }
    };

    updateTick();
    const timerId = setInterval(updateTick, 1000);
    return () => clearInterval(timerId);
  }, [secondsPerQuestion, currentQuestionIdx, questions, attemptId, sessionToken, submitExam]);

  const handleSelectOption = async (questionId: string, optionId: string) => {
    if (expiredRef.current.has(questionId)) {
      return;
    }
    setActiveQuestionId(questionId);
    setAnswers((prev) => ({ ...prev, [questionId]: optionId }));
    setValidationMissingIds((prev) => {
      if (!prev.has(questionId)) return prev;
      const next = new Set(prev);
      next.delete(questionId);
      return next;
    });

    const clientUpdatedAt = new Date().toISOString();
    // Queue locally first so unstable mobile connectivity never drops a click
    enqueuePendingResponse(attemptId, {
      questionId,
      selectedOptionId: optionId,
      clientUpdatedAt,
    });

    if (!isOnline) {
      setSaveStatus('offline');
      return;
    }

    setSaveStatus('saving');
    const { error } = await invokeEdgeFunction('student-save-answer', {
      headers: { 'x-exam-session': sessionToken },
      body: { questionId, selectedOptionId: optionId, clientUpdatedAt },
    });

    if (error) {
      if (error.code === 'QUESTION_EXPIRED') {
        setExpiredQuestionIds((prev) => new Set(prev).add(questionId));
        clearPendingResponses(attemptId, [questionId]);
        return;
      }
      if (error.code === 'ATTEMPT_TERMINATED' || error.code === 'ATTEMPT_LOCKED') {
        clearPendingResponses(attemptId);
        onSubmitted({
          attemptStatus: 'SUBMITTED',
          submittedAt: new Date().toISOString(),
          resultsPublished: false,
          result: null,
        });
        return;
      }
      setSaveStatus(error.status === 0 ? 'offline' : 'error');
      return;
    }

    clearPendingResponses(attemptId, [questionId]);
    // Only display "Answer saved" AFTER server confirms persistence
    setSaveStatus('saved');
  };

  const handleRequestSubmit = () => {
    const missing = questions
      .filter((q) => q.is_required && !answers[q.id] && !expiredRef.current.has(q.id))
      .map((q) => q.id);

    if (missing.length > 0) {
      setValidationMissingIds(new Set(missing));
      setWarningBanner(`Please answer all required questions (${missing.length} remaining).`);
      const firstMissingIdx = questions.findIndex((q) => q.id === missing[0]);
      if (firstMissingIdx >= 0) {
        setCurrentQuestionIdx(firstMissingIdx);
        setActiveQuestionId(missing[0]);
      }
      setTimeout(() => {
        document.getElementById(`question-card-${missing[0]}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);
      return;
    }

    setConfirmSubmitOpen(true);
  };

  const answeredCount = questions.filter((q) => Boolean(answers[q.id])).length;
  const progressPct = questions.length > 0 ? Math.round((answeredCount / questions.length) * 100) : 0;

  const currentSingleQuestion = questions[currentQuestionIdx] ?? null;
  const currentSingleSection = currentSingleQuestion?.section_id
    ? sections.find((s) => s.id === currentSingleQuestion.section_id) ?? null
    : null;

  const visibleGroups = isSingleQuestionMode
    ? currentSingleQuestion
      ? [
          {
            id: currentSingleSection?.id ?? 'single',
            title: currentSingleSection?.title ?? '',
            description: currentSingleSection?.description ?? '',
            questions: [currentSingleQuestion],
          },
        ]
      : []
    : isSectionMode
    ? [sectionGroups[currentSectionIdx]].filter(Boolean)
    : sectionGroups;

  const goToQuestion = (idx: number) => {
    const clamped = Math.max(0, Math.min(questions.length - 1, idx));
    setCurrentQuestionIdx(clamped);
    setActiveQuestionId(questions[clamped]?.id ?? null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const renderSavePill = () => {
    if (!isOnline || saveStatus === 'offline') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-1 text-[11px] font-semibold text-red-800">
          <WifiOff className="h-3 w-3" /> Connection lost
        </span>
      );
    }
    if (saveStatus === 'saving') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-purple-100 px-2.5 py-1 text-[11px] font-semibold text-[#673AB7]">
          <Loader2 className="h-3 w-3 animate-spin" /> Saving answer...
        </span>
      );
    }
    if (saveStatus === 'reconnecting') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
          <Loader2 className="h-3 w-3 animate-spin" /> Reconnecting...
        </span>
      );
    }
    if (saveStatus === 'error') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-900">
          <AlertTriangle className="h-3 w-3" /> Unable to synchronize
        </span>
      );
    }
    if (saveStatus === 'saved') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-semibold text-emerald-800">
          <CheckCircle2 className="h-3 w-3" /> Answer saved
        </span>
      );
    }
    return null;
  };

  return (
    <div className="fg-exam-protected space-y-4 pb-10">
      {/* Sticky Google-Forms-clean Header Bar */}
      <div className="sticky top-0 z-20 -mx-3 sm:mx-0 bg-white/95 backdrop-blur border border-[#DADCE0] sm:rounded-lg px-4 py-3 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[#202124] truncate">{exam.title}</p>
            <p className="text-xs text-[#5F6368] truncate">
              {studentName} · <span className="font-mono">{registrationNumber}</span>
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {renderSavePill()}
            <div
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-mono text-sm font-bold ${
                remainingSeconds <= 120
                  ? 'bg-red-100 text-red-700 animate-pulse'
                  : 'bg-[#F0EBF8] text-[#673AB7]'
              }`}
              aria-label="Remaining examination time"
            >
              <Clock className="h-4 w-4" />
              <span>{formatCountdown(remainingSeconds)}</span>
            </div>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="mt-2.5 flex items-center gap-3">
          <div className="h-2 flex-1 rounded-full bg-[#E8E1F5] overflow-hidden">
            <div
              className="h-full bg-[#673AB7] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <span className="text-xs font-medium text-[#5F6368] shrink-0">
            {answeredCount} of {questions.length} answered
          </span>
        </div>
      </div>

      {exam.settings.fullscreen_mode && fullscreenSupported && !isFullscreen && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 rounded-lg border border-[#673AB7]/40 bg-[#FAF8FE] p-3.5 text-xs sm:text-sm text-[#202124]">
          <span>
            <strong>Fullscreen mode is enabled.</strong> Tap Enter Fullscreen to keep the assessment in fullscreen.
          </span>
          <button
            type="button"
            onClick={async () => {
              try {
                await document.documentElement.requestFullscreen();
                setIsFullscreen(true);
              } catch {
                // Ignore if blocked by browser
              }
            }}
            className="fg-touch-target inline-flex items-center justify-center gap-1.5 rounded-md bg-[#673AB7] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#512DA8] shrink-0"
          >
            <Maximize2 className="h-3.5 w-3.5" /> Enter Fullscreen
          </button>
        </div>
      )}

      {warningBanner && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs sm:text-sm text-amber-900"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
          <span>{warningBanner}</span>
        </div>
      )}

      {/* Title Card */}
      <div className="fg-form-card fg-form-header-accent p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl sm:text-2xl font-normal text-[#202124]">{exam.title}</h1>
          {isSingleQuestionMode && questions.length > 0 && (
            <span className="rounded-full bg-[#F0EBF8] px-3 py-1 text-xs font-semibold text-[#673AB7]">
              Question {currentQuestionIdx + 1} of {questions.length}
            </span>
          )}
        </div>
        {exam.description && <p className="mt-1.5 text-sm text-[#5F6368]">{exam.description}</p>}
        <p className="mt-2 text-xs text-red-600">* Indicates required question</p>

        {isSingleQuestionMode && questions.length > 1 && (
          <div className="mt-3 pt-3 border-t border-[#DADCE0] flex flex-wrap gap-1.5">
            {questions.map((q, idx) => {
              const isCurrent = idx === currentQuestionIdx;
              const isAnswered = Boolean(answers[q.id]);
              const isExpired = expiredQuestionIds.has(q.id);
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => goToQuestion(idx)}
                  className={`h-8 min-w-[32px] px-2 rounded-md text-xs font-semibold border transition-colors ${
                    isCurrent
                      ? 'border-[#673AB7] bg-[#673AB7] text-white'
                      : isExpired && !isAnswered
                      ? 'border-red-200 bg-red-50 text-red-700'
                      : isAnswered
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                      : 'border-[#DADCE0] bg-white text-[#5F6368] hover:bg-gray-50'
                  }`}
                  aria-label={`Go to question ${idx + 1}`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Sections & Question Cards */}
      {visibleGroups.map((group) => (
        <div key={group.id} className="space-y-4">
          {group.title && (
            <div className="fg-form-card overflow-hidden">
              <div className="bg-[#673AB7] px-5 py-2.5 text-sm font-medium text-white">{group.title}</div>
              {group.description && <p className="px-5 py-3 text-xs sm:text-sm text-[#5F6368]">{group.description}</p>}
            </div>
          )}

          {group.questions.map((q) => {
            const globalIndex = questions.findIndex((item) => item.id === q.id);
            const selectedOptId = answers[q.id] ?? null;
            const isMissing = validationMissingIds.has(q.id);
            const isExpired = expiredQuestionIds.has(q.id);

            return (
              <div
                key={q.id}
                id={`question-card-${q.id}`}
                onClick={() => setActiveQuestionId(q.id)}
                className={`fg-form-card p-5 sm:p-6 transition-colors ${
                  isMissing ? 'border-red-500 ring-1 ring-red-400' : ''
                }`}
              >
                {secondsPerQuestion > 0 && isSingleQuestionMode && (
                  <div className="mb-3 space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="text-[#5F6368]">Question Time Limit</span>
                      <span
                        className={`font-mono px-2 py-0.5 rounded ${
                          isExpired || questionRemainingSeconds <= 10
                            ? 'bg-red-100 text-red-700'
                            : 'bg-[#F0EBF8] text-[#673AB7]'
                        }`}
                      >
                        {isExpired ? '00:00 (Expired)' : formatCountdown(questionRemainingSeconds)}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-gray-100 overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${
                          questionRemainingSeconds <= 10 ? 'bg-red-500' : 'bg-[#673AB7]'
                        }`}
                        style={{
                          width: `${Math.max(
                            0,
                            Math.min(100, Math.round((questionRemainingSeconds / secondsPerQuestion) * 100)),
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                <div className="flex items-start justify-between gap-2 mb-3">
                  <p className="text-base font-normal text-[#202124] leading-relaxed">
                    <span className="font-medium text-[#5F6368] mr-1.5">{globalIndex + 1}.</span>
                    {q.question_text}
                    {q.is_required && <span className="text-red-600 ml-1">*</span>}
                  </p>
                  <span className="shrink-0 rounded bg-[#F0EBF8] px-2 py-0.5 text-[11px] font-semibold text-[#673AB7]">
                    {q.marks} pt{Number(q.marks) === 1 ? '' : 's'}
                  </span>
                </div>

                {q.description && <p className="text-xs sm:text-sm text-[#5F6368] mb-3">{q.description}</p>}

                {q.image_url && (
                  <div className="mb-4">
                    <img
                      src={q.image_url}
                      alt={`Question ${globalIndex + 1} visual`}
                      className="max-h-64 w-auto rounded-lg border border-[#DADCE0] object-contain"
                    />
                  </div>
                )}

                <div role="radiogroup" aria-label={`Question ${globalIndex + 1}`} className="space-y-2.5 mt-2">
                  {q.options.map((opt) => {
                    const checked = selectedOptId === opt.id;
                    return (
                      <label
                        key={opt.id}
                        className={`fg-touch-target flex items-center gap-3.5 rounded-lg border px-3.5 py-3 transition-colors ${
                          isExpired ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                        } ${
                          checked
                            ? 'border-[#673AB7] bg-[#F5F0FC]'
                            : 'border-transparent hover:bg-[#FAF9FC]'
                        }`}
                      >
                        <input
                          type="radio"
                          name={`question-${q.id}`}
                          value={opt.id}
                          checked={checked}
                          disabled={isExpired}
                          onChange={() => handleSelectOption(q.id, opt.id)}
                          className="h-5 w-5 shrink-0 accent-[#673AB7] cursor-pointer disabled:cursor-not-allowed"
                        />
                        <span className="text-sm sm:text-[15px] text-[#202124] leading-snug">
                          {opt.option_text}
                        </span>
                      </label>
                    );
                  })}
                </div>

                {isExpired && (
                  <p className="mt-3 text-xs font-semibold text-red-700">
                    {selectedOptId
                      ? 'Time expired — your recorded option is locked.'
                      : 'Time expired — no marks awarded for this question.'}
                  </p>
                )}

                {isMissing && !isExpired && (
                  <p className="mt-3 text-xs font-medium text-red-600">This is a required question.</p>
                )}
              </div>
            );
          })}
        </div>
      ))}

      {/* Navigation / Submit Footer */}
      <div className="fg-safe-bottom flex flex-wrap items-center justify-between gap-3 pt-2">
        {isSingleQuestionMode && currentQuestionIdx > 0 ? (
          <button
            type="button"
            onClick={() => goToQuestion(currentQuestionIdx - 1)}
            className="fg-touch-target inline-flex items-center gap-1.5 rounded-md border border-[#DADCE0] bg-white px-5 py-2.5 text-sm font-medium text-[#673AB7] hover:bg-gray-50"
          >
            <ChevronLeft className="h-4 w-4" /> Previous
          </button>
        ) : isSectionMode && currentSectionIdx > 0 ? (
          <button
            type="button"
            onClick={() => {
              setCurrentSectionIdx((i) => Math.max(0, i - 1));
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="fg-touch-target inline-flex items-center gap-1.5 rounded-md border border-[#DADCE0] bg-white px-5 py-2.5 text-sm font-medium text-[#673AB7] hover:bg-gray-50"
          >
            <ChevronLeft className="h-4 w-4" /> Back
          </button>
        ) : (
          <div />
        )}

        {isSingleQuestionMode && currentQuestionIdx < questions.length - 1 ? (
          <button
            type="button"
            onClick={() => goToQuestion(currentQuestionIdx + 1)}
            className="fg-touch-target inline-flex items-center gap-1.5 rounded-md bg-[#673AB7] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#512DA8] shadow-xs"
          >
            Next Question <ChevronRight className="h-4 w-4" />
          </button>
        ) : isSectionMode && currentSectionIdx < sectionGroups.length - 1 ? (
          <button
            type="button"
            onClick={() => {
              setCurrentSectionIdx((i) => Math.min(sectionGroups.length - 1, i + 1));
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="fg-touch-target inline-flex items-center gap-1.5 rounded-md bg-white border border-[#DADCE0] px-5 py-2.5 text-sm font-medium text-[#673AB7] hover:bg-gray-50 shadow-xs"
          >
            Next <ChevronRight className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            disabled={submitting}
            onClick={handleRequestSubmit}
            className="fg-touch-target inline-flex items-center justify-center gap-2 rounded-md bg-[#673AB7] px-7 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#512DA8] disabled:opacity-60"
          >
            <Send className="h-4 w-4" />
            <span>{submitting ? 'Submitting...' : 'Submit'}</span>
          </button>
        )}
      </div>

      <ConfirmDialog
        open={confirmSubmitOpen}
        title="Submit Examination?"
        description={`You have answered ${answeredCount} of ${questions.length} questions. Once submitted, you cannot change your answers.`}
        confirmLabel="Submit Examination"
        cancelLabel="Review Answers"
        isLoading={submitting}
        onConfirm={() => void submitExam(false)}
        onCancel={() => setConfirmSubmitOpen(false)}
      />
    </div>
  );
}
