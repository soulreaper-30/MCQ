import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ASSESSMENT_ID,
  ASSESSMENT_TITLE,
  PER_QUESTION_SECONDS,
  TOTAL_QUESTIONS_COUNT,
  TOTAL_TIME_SECONDS,
  UNIVERSITY_LABEL,
} from '../config/exam';
import { saveStudentSession } from '../lib/examLogic';
import { isValidUniversityEmailFormat, normalizeEmail } from '../lib/roster';
import { invokeEdgeFunction, isSupabaseConfigured } from '../lib/supabase';
import type { ResultRecord, VerifiedStudentSession } from '../types/database';
import { SupabaseConfigAlert } from '../components/common/SupabaseConfigAlert';

interface VerifyCheckResponse {
  eligible?: boolean;
}

export function StartWindow() {
  const navigate = useNavigate();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [existingLockedResult, setExistingLockedResult] = useState<{
    attemptId: string;
    email: string;
    rollNumber: string;
    studentName: string;
    result: ResultRecord;
    lockReason?: string | null;
  } | null>(null);
  const [isEmailEligible, setIsEmailEligible] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [isStarting, setIsStarting] = useState(false);

  const totalMinutes = Math.round(TOTAL_TIME_SECONDS / 60);

  // Live eligibility validation against Supabase student_roster & exam_attempts via Edge Function
  useEffect(() => {
    const normalized = normalizeEmail(email);
    if (!normalized || !normalized.includes('@')) {
      setIsEmailEligible(false);
      setErrorMessage(null);
      setExistingLockedResult(null);
      return;
    }

    if (!isValidUniversityEmailFormat(normalized)) {
      setIsEmailEligible(false);
      setExistingLockedResult(null);
      setErrorMessage('Please enter a valid university email address.');
      return;
    }

    if (!isSupabaseConfigured()) {
      setIsEmailEligible(false);
      return;
    }

    let cancelled = false;
    const debounce = window.setTimeout(() => {
      setIsChecking(true);
      invokeEdgeFunction<VerifyCheckResponse>('student-verify', {
        email: normalized,
        name: fullName.trim() || undefined,
        examId: ASSESSMENT_ID,
        checkOnly: true,
      })
        .then((res) => {
          if (cancelled) return;
          setIsChecking(false);
          if (res.eligible) {
            setErrorMessage(null);
            setExistingLockedResult(null);
            setIsEmailEligible(true);
          } else {
            setIsEmailEligible(false);
          }
        })
        .catch((err) => {
          if (cancelled) return;
          setIsChecking(false);
          setIsEmailEligible(false);

          const typed = err as Error & {
            code?: string;
            payload?: {
              completedAttemptId?: string;
              existingResult?: ResultRecord & {
                student_roster?: { full_name: string; register_number: string; email: string };
                lockReason?: string | null;
              };
            };
          };

          if (typed.code === 'ATTEMPT_LIMIT_REACHED' && typed.payload?.existingResult) {
            const r = typed.payload.existingResult;
            setExistingLockedResult({
              attemptId: typed.payload.completedAttemptId || r.attempt_id,
              email: r.student_roster?.email ?? normalized,
              rollNumber:
                r.student_roster?.register_number ??
                normalized.split('@')[0]?.toUpperCase() ??
                normalized,
              studentName: r.student_roster?.full_name ?? fullName.trim(),
              result: r,
              lockReason: r.lockReason,
            });
          } else {
            setExistingLockedResult(null);
          }

          setErrorMessage(
            typed.message || 'Access denied: Your roll number is not registered for this assessment.',
          );
        });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(debounce);
    };
  }, [email, fullName]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const normalized = normalizeEmail(email);
    const trimmedName = fullName.trim();

    if (!normalized) {
      setErrorMessage('Please enter your university-issued student email.');
      return;
    }

    if (!isValidUniversityEmailFormat(normalized)) {
      setIsEmailEligible(false);
      setErrorMessage('Please enter a valid university email address.');
      return;
    }

    setIsStarting(true);
    try {
      // Request mandatory fullscreen inside user gesture (with 300ms timeout fallback)
      try {
        if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
          await Promise.race([
            document.documentElement.requestFullscreen().catch(() => undefined),
            new Promise<void>((resolve) => window.setTimeout(resolve, 300)),
          ]);
        }
      } catch {
        // Proceed cleanly into locked 100dvh viewport fallback
      }

      const verified = await invokeEdgeFunction<VerifiedStudentSession>('student-verify', {
        email: normalized,
        name: trimmedName || undefined,
        examId: ASSESSMENT_ID,
      });

      saveStudentSession(verified);

      await invokeEdgeFunction(
        'student-start-exam',
        { acknowledged: true },
        verified.sessionToken,
      );

      navigate(`/exam/${verified.exam.id}`);
    } catch (err) {
      if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen().catch(() => undefined);
      }
      setErrorMessage(err instanceof Error ? err.message : 'Unable to start assessment.');
    } finally {
      setIsStarting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-between relative overflow-x-hidden bg-warm-ivory text-deep-teal">
      {/* Top Editorial Header */}
      <header className="w-full max-w-4xl mx-auto px-4 sm:px-6 pt-6 pb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-md bg-deep-teal text-on-deep-teal flex items-center justify-center">
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              school
            </span>
          </span>
          <span className="font-mono text-mono-sm text-deep-teal-muted hidden sm:inline">
            {UNIVERSITY_LABEL}
          </span>
        </div>

        <Link
          to="/admin/login"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-crisp-card/80 border border-deep-teal-border text-deep-teal-muted font-label text-label-md transition-colors hover:text-deep-teal hover:bg-crisp-card focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            admin_panel_settings
          </span>
          <span>Admin</span>
        </Link>
      </header>

      {/* Main Hero Section */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 sm:px-6 py-8 sm:py-12 gap-6">
        <div className="w-full max-w-2xl">
          <SupabaseConfigAlert />
        </div>

        <div className="relative w-full max-w-2xl">
          {/* Soft Coral Orange Radial Ambient Glow Behind Hero Card */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-6 sm:-inset-10 rounded-full opacity-50 blur-3xl"
            style={{
              background:
                'radial-gradient(circle at 50% 45%, #EC6745 0%, rgba(236, 103, 69, 0.25) 45%, rgba(243, 236, 233, 0) 75%)',
            }}
          />

          {/* Crisp Elevated Hero Card */}
          <motion.article
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, ease: [0.2, 0, 0, 1] }}
            className="relative z-10 w-full bg-crisp-card border border-deep-teal-border rounded-xl p-6 sm:p-10 shadow-sm flex flex-col gap-6 sm:gap-8"
          >
            {/* Headline + Subtitle */}
            <div className="flex flex-col gap-3">
              <h1 className="font-display text-display-lg-mobile md:text-display-lg text-deep-teal text-balance">
                Machine Learning <em className="italic text-coral-orange-ink">Foundations</em>{' '}
                Assessment
              </h1>
              <p className="font-body text-body-md sm:text-body-lg text-deep-teal-muted max-w-prose text-pretty">
                Complete all {TOTAL_QUESTIONS_COUNT} multiple-choice questions within the allotted{' '}
                {totalMinutes} minutes. Each question has an independent {PER_QUESTION_SECONDS}
                -second timer and advances automatically when time expires.
              </p>
            </div>

            {/* 3 Metric Pills */}
            <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
              <span
                role="status"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-surface-tint border border-deep-teal-border text-deep-teal font-label text-label-md"
              >
                <span className="material-symbols-outlined text-title-md text-deep-teal" aria-hidden="true">
                  quiz
                </span>
                <span className="tabular-nums">{TOTAL_QUESTIONS_COUNT} Questions</span>
              </span>

              <span
                role="status"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-surface-tint border border-deep-teal-border text-deep-teal font-label text-label-md"
              >
                <span className="material-symbols-outlined text-title-md text-deep-teal" aria-hidden="true">
                  hourglass_top
                </span>
                <span className="tabular-nums">{PER_QUESTION_SECONDS} Seconds Per Question</span>
              </span>

              <span
                role="status"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-surface-tint border border-deep-teal-border text-deep-teal font-label text-label-md"
              >
                <span className="material-symbols-outlined text-title-md text-deep-teal" aria-hidden="true">
                  timer
                </span>
                <span className="tabular-nums">{totalMinutes} Minutes Total Duration</span>
              </span>
            </div>

            {/* Deep Teal Tab-Switch Lockdown Banner */}
            <div
              role="note"
              className="w-full rounded-lg bg-deep-teal text-on-deep-teal p-4 sm:p-5 flex items-start gap-3.5"
            >
              <span
                className="material-symbols-outlined text-title-lg text-on-deep-teal shrink-0 mt-0.5"
                aria-hidden="true"
              >
                lock
              </span>
              <div className="flex flex-col gap-1.5">
                <span className="font-label text-label-lg text-on-deep-teal">
                  Browser-Level Full-Screen &amp; Tab-Switch Lockdown
                </span>
                <p className="font-body text-body-md text-on-deep-teal/90 text-pretty">
                  Clicking Start enters mandatory full-screen mode (or locked viewport). Browser-level
                  monitoring records and locks attempts on full-screen exit, tab/window switching,
                  split-screen resizing, or copy/paste actions.
                </p>
                <p className="font-label text-label-md text-coral-glow text-pretty">
                  Enable Do Not Disturb (DND) before starting. Leaving the browser tab will lock and
                  submit your assessment.
                </p>
              </div>
            </div>

            {/* Student Name, Email Verification & Primary CTA Form */}
            <form className="flex flex-col gap-5" onSubmit={handleSubmit} noValidate>
              <label className="flex flex-col gap-2 w-full">
                <span className="font-label text-label-md text-deep-teal">Full Name</span>
                <div className="relative flex items-center">
                  <span
                    aria-hidden="true"
                    className="material-symbols-outlined text-title-lg text-deep-teal-muted absolute left-3.5 pointer-events-none"
                  >
                    person
                  </span>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Enter your full name"
                    autoComplete="name"
                    className="w-full pl-11 pr-4 py-3.5 rounded-md bg-warm-ivory/60 border border-deep-teal-border text-deep-teal font-body text-body-md placeholder:text-deep-teal-muted/70 focus:bg-crisp-card focus:border-deep-teal focus:ring-2 focus:ring-deep-teal/20 focus:outline-none"
                  />
                </div>
              </label>

              <label className="flex flex-col gap-2 w-full">
                <span className="font-label text-label-md text-deep-teal">
                  University Email Address
                </span>
                <div className="relative flex items-center">
                  <span
                    aria-hidden="true"
                    className="material-symbols-outlined text-title-lg text-deep-teal-muted absolute left-3.5 pointer-events-none"
                  >
                    mail
                  </span>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (errorMessage) {
                        setErrorMessage(null);
                        setExistingLockedResult(null);
                      }
                    }}
                    placeholder="24cu0390001@student.hindustanuniv.ac.in"
                    inputMode="email"
                    aria-describedby="email-hint"
                    className="w-full pl-11 pr-4 py-3.5 rounded-md bg-warm-ivory/60 border border-deep-teal-border text-deep-teal font-mono text-mono-md placeholder:text-deep-teal-muted/70 focus:bg-crisp-card focus:border-deep-teal focus:ring-2 focus:ring-deep-teal/20 focus:outline-none"
                  />
                </div>
                <span id="email-hint" className="font-body text-body-md text-deep-teal-muted">
                  Enter your university-issued address ({ASSESSMENT_TITLE}).
                </span>
              </label>

              {/* Inline Coral Orange Error Alert */}
              <AnimatePresence mode="wait">
                {errorMessage && (
                  <motion.div
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.16 }}
                    role="alert"
                    className="rounded-md bg-coral-tint border border-coral-orange p-3.5 flex flex-col gap-2"
                  >
                    <div className="flex items-start gap-2.5 text-coral-orange">
                      <span
                        className="material-symbols-outlined text-title-md shrink-0 mt-0.5"
                        aria-hidden="true"
                      >
                        error
                      </span>
                      <p className="font-label text-label-md text-coral-orange leading-snug">
                        {errorMessage}
                      </p>
                    </div>
                    {existingLockedResult && (
                      <div className="pl-7">
                        <button
                          type="button"
                          onClick={() =>
                            navigate(`/result/${existingLockedResult.attemptId}`, {
                              state: { preloadedResult: existingLockedResult },
                            })
                          }
                          className="font-label text-label-md text-deep-teal underline underline-offset-2 hover:text-coral-orange-ink"
                        >
                          View your official result summary →
                        </button>
                      </div>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pt-1">
                <motion.button
                  whileHover={isEmailEligible && !isStarting ? { scale: 1.01 } : undefined}
                  whileTap={isEmailEligible && !isStarting ? { scale: 0.98 } : undefined}
                  type="submit"
                  disabled={!isEmailEligible || isChecking || isStarting}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-md bg-coral-orange text-on-coral-orange font-label text-label-lg transition-opacity hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal"
                >
                  <span>
                    {isStarting
                      ? 'Starting Assessment...'
                      : isChecking
                        ? 'Verifying Eligibility...'
                        : 'Start Assessment'}
                  </span>
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    arrow_forward
                  </span>
                </motion.button>
                <span className="font-label text-label-md text-deep-teal-muted text-center sm:text-right">
                  Single attempt · Auto-saves every answer
                </span>
              </div>
            </form>
          </motion.article>
        </div>
      </main>

      {/* Minimal Footer */}
      <footer className="w-full max-w-4xl mx-auto px-4 sm:px-6 py-5 flex flex-wrap items-center justify-between gap-2 border-t border-deep-teal-border/60">
        <span className="font-label text-label-md text-deep-teal-muted">
          Academic Integrity Verified
        </span>
        <span className="font-mono text-mono-sm text-deep-teal-muted">
          Whitelisted Roster Enforced
        </span>
      </footer>
    </div>
  );
}
