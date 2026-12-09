import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { formatDurationMMSS, loadStudentSession } from '../lib/examLogic';
import { exportStudentResultExcel } from '../lib/excel';
import { invokeEdgeFunction } from '../lib/supabase';
import type { ResultRecord } from '../types/database';

interface StudentResultResponse {
  available: boolean;
  isReleased: boolean;
  status: string;
  submittedAt?: string;
  lockReason?: string | null;
  student: {
    full_name: string;
    register_number: string;
    email: string;
    department: string | null;
  };
  exam: {
    code: string;
    title: string;
  } | null;
  result?: ResultRecord;
}

export function ResultScreen() {
  const { id: attemptId } = useParams();
  const location = useLocation();
  const preloaded = (location.state as {
    preloadedResult?: {
      email: string;
      rollNumber: string;
      studentName: string;
      result: ResultRecord;
      lockReason?: string | null;
    };
  } | null)?.preloadedResult;

  const [loading, setLoading] = useState(!preloaded);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<StudentResultResponse | null>(() => {
    if (!preloaded) return null;
    return {
      available: true,
      isReleased: true,
      status: preloaded.result.status,
      submittedAt: preloaded.result.submitted_at,
      lockReason: preloaded.lockReason,
      student: {
        full_name: preloaded.studentName,
        register_number: preloaded.rollNumber,
        email: preloaded.email,
        department: null,
      },
      exam: null,
      result: preloaded.result,
    };
  });

  useEffect(() => {
    if (preloaded) return;
    const session = loadStudentSession();
    if (!session) {
      setError('Examination session token not found.');
      setLoading(false);
      return;
    }

    invokeEdgeFunction<StudentResultResponse>(
      'student-get-result',
      { attemptId: attemptId || session.attempt.id },
      session.sessionToken,
    )
      .then((res) => {
        setData(res);
        setLoading(false);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Unable to fetch examination result.');
        setLoading(false);
      });
  }, [attemptId, preloaded]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-warm-ivory text-deep-teal font-label text-label-lg">
        Retrieving official scorecard...
      </div>
    );
  }

  if (error || !data || !data.result) {
    return (
      <div className="min-h-screen flex flex-col justify-between bg-warm-ivory text-deep-teal">
        <header className="w-full max-w-4xl mx-auto px-4 sm:px-6 pt-6 pb-4 flex items-center justify-between">
          <span className="font-mono text-mono-sm text-deep-teal-muted">
            Hindustan University · Assessment Result
          </span>
          <Link
            to="/admin/login"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-crisp-card/80 border border-deep-teal-border text-deep-teal-muted font-label text-label-md hover:text-deep-teal"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              admin_panel_settings
            </span>
            <span>Admin</span>
          </Link>
        </header>
        <main className="flex-1 flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-xl bg-crisp-card border border-deep-teal-border p-6 text-center flex flex-col gap-4">
            <h1 className="font-headline text-headline-md text-deep-teal">Result Unavailable</h1>
            <p className="font-body text-body-md text-deep-teal-muted">
              {error || 'Official scorecard has not been released yet.'}
            </p>
            <Link
              to="/"
              className="inline-flex justify-center px-5 py-2.5 rounded-md bg-deep-teal text-on-deep-teal font-label text-label-lg"
            >
              Return Home
            </Link>
          </div>
        </main>
      </div>
    );
  }

  const result = data.result;
  const isLocked = result.status === 'Auto-Locked';
  const score = Number(result.marks_obtained ?? 0);
  const totalQuestions = result.total_questions || 10;
  const percentage = Number(result.percentage ?? 0);
  const attempted = result.correct_answers + result.incorrect_answers;
  const unanswered = result.unanswered_questions;
  const timeTaken = formatDurationMMSS(result.time_taken_seconds ?? 0);
  const submittedFormatted = new Date(result.submitted_at).toLocaleString('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div className="min-h-screen flex flex-col justify-between bg-warm-ivory text-deep-teal">
      {/* Header */}
      <header className="w-full max-w-4xl mx-auto px-4 sm:px-6 pt-6 pb-4 flex items-center justify-between gap-3">
        <span className="font-mono text-mono-sm text-deep-teal-muted">
          Hindustan University · Assessment Result
        </span>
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

      {/* Centered Dark-Teal Scorecard */}
      <main className="flex-1 flex items-center justify-center px-4 sm:px-6 py-8">
        <motion.section
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: [0.2, 0, 0, 1] }}
          className="w-full max-w-2xl rounded-xl bg-deep-teal text-on-deep-teal p-6 sm:p-10 shadow-xl border border-deep-teal flex flex-col gap-7"
        >
          {/* Header: Student Email / Roll Number & Submission Status Badge */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-on-deep-teal/15 pb-6">
            <div className="flex flex-col gap-1.5 min-w-0">
              <span className="font-label text-label-md text-on-deep-teal/80">
                Verified Student Email · {data.student.register_number}
              </span>
              <h1 className="font-mono text-mono-sm sm:text-mono-lg text-on-deep-teal truncate">
                {data.student.email}
              </h1>
              <span className="font-mono text-mono-sm text-on-deep-teal/70">
                Submitted: {submittedFormatted}
              </span>
            </div>

            {isLocked ? (
              <span
                role="status"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-error-container text-on-error-container font-label text-label-md shrink-0"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  gpp_bad
                </span>
                <span>Session Locked: Violation Detected</span>
              </span>
            ) : (
              <span
                role="status"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-success-container text-on-success-container font-label text-label-md shrink-0"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  check_circle
                </span>
                <span>Completed</span>
              </span>
            )}
          </div>

          {data.lockReason && (
            <p className="rounded-lg bg-error-container/20 border border-error-container/40 px-4 py-2.5 font-label text-label-md text-error-container">
              {data.lockReason}
            </p>
          )}

          {/* Primary Highlight: Large Final Score & Percentage */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5 p-5 rounded-lg bg-on-deep-teal/10">
              <span className="font-label text-label-md text-on-deep-teal/80">Final Score</span>
              <span className="font-mono text-display-lg-mobile sm:text-display-lg text-on-deep-teal tabular-nums">
                {score} / {totalQuestions}
              </span>
            </div>

            <div className="flex flex-col gap-1.5 p-5 rounded-lg bg-on-deep-teal/10">
              <span className="font-label text-label-md text-on-deep-teal/80">Percentage</span>
              <span className="font-mono text-display-lg-mobile sm:text-display-lg text-on-deep-teal tabular-nums">
                {percentage}%
              </span>
            </div>
          </div>

          {/* Secondary Metrics: Attempted vs. Unanswered & Time Taken */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5 p-4 rounded-lg bg-on-deep-teal/10 min-w-0">
              <span className="font-label text-label-md text-on-deep-teal/80">
                Attempted vs. Unanswered
              </span>
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span className="font-mono text-mono-md text-on-deep-teal tabular-nums">
                  {attempted} Attempted
                </span>
                <span className="font-mono text-mono-sm text-on-deep-teal/80 tabular-nums">
                  · {unanswered} Unanswered
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-1.5 p-4 rounded-lg bg-on-deep-teal/10">
              <span className="font-label text-label-md text-on-deep-teal/80">Time Taken</span>
              <span className="font-mono text-title-lg text-on-deep-teal tabular-nums">
                {timeTaken}
              </span>
            </div>
          </div>

          {/* Warm Ivory Primary Action Button */}
          <div className="pt-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-t border-on-deep-teal/15">
            <motion.button
              whileHover={{ scale: 1.015 }}
              whileTap={{ scale: 0.985 }}
              type="button"
              onClick={() =>
                exportStudentResultExcel({
                  rollNumber: data.student.register_number,
                  email: data.student.email,
                  studentName: data.student.full_name,
                  status: result.status,
                  score,
                  totalQuestions,
                  percentage,
                  attemptedCount: attempted,
                  unansweredCount: unanswered,
                  timeTakenSeconds: result.time_taken_seconds,
                  submittedAt: result.submitted_at,
                })
              }
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-md bg-warm-ivory text-deep-teal font-label text-label-lg transition-colors hover:bg-crisp-card focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-warm-ivory"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                download
              </span>
              <span>Download Result (.xlsx)</span>
            </motion.button>
            <span className="font-label text-label-md text-on-deep-teal/80 text-center sm:text-right">
              Official score record
            </span>
          </div>
        </motion.section>
      </main>
    </div>
  );
}
