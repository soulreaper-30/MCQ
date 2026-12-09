import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ASSESSMENT_ID, COURSE_CODE, DEFAULT_MAX_ROSTER_SIZE, TOTAL_QUESTIONS_COUNT } from '../config/exam';
import { useAdminAuth } from '../contexts/AdminAuthContext';
import { recordAdminAudit } from '../lib/adminAudit';
import { formatDurationMMSS } from '../lib/examLogic';
import { exportMasterResultsExcel, type MasterExcelRow } from '../lib/excel';
import { parseBulkRosterInput } from '../lib/roster';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';
import type {
  AppSettings,
  ExamAttempt,
  ResultRecord,
  ResultStatus,
  StudentRosterRecord,
} from '../types/database';
import { ConfirmDialog } from '../components/common/ConfirmDialog';

type AdminTab = 'results' | 'logins';
type StatusFilter = 'all' | 'Completed' | 'Auto-Locked' | 'Not Attempted';

interface DashboardStudentRow {
  id: string;
  email: string;
  rollNumber: string;
  studentName: string;
  accessStatus: 'Allowed' | 'Blocked';
  attemptStatus: ResultStatus;
  attemptId: string | null;
  score: number | null;
  totalQuestions: number;
  percentage: number | null;
  attemptedCount: number | null;
  timeTakenSeconds: number | null;
  submittedAt: string | null;
}

function formatTableTimestamp(iso?: string | null): string {
  if (!iso) return 'Not started';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AdminDashboard() {
  const navigate = useNavigate();
  const { signOut } = useAdminAuth();

  const [roster, setRoster] = useState<StudentRosterRecord[]>([]);
  const [attempts, setAttempts] = useState<ExamAttempt[]>([]);
  const [results, setResults] = useState<ResultRecord[]>([]);
  const [maxRosterCapacity, setMaxRosterCapacity] = useState(DEFAULT_MAX_ROSTER_SIZE);
  const [capacityDraft, setCapacityDraft] = useState(String(DEFAULT_MAX_ROSTER_SIZE));

  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<AdminTab>('results');

  const [resultsSearch, setResultsSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const [loginsSearch, setLoginsSearch] = useState('');
  const [bulkInput, setBulkInput] = useState('');
  const [bulkFeedback, setBulkFeedback] = useState<string | null>(null);
  const [bulkIsError, setBulkIsError] = useState(false);
  const [isSavingBulk, setIsSavingBulk] = useState(false);
  const [confirmReplaceOpen, setConfirmReplaceOpen] = useState(false);

  const loadStudents = useCallback(async () => {
    if (!isSupabaseConfigured()) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const supabase = getSupabaseClient();
      const [rosterRes, attRes, resRes, setRes] = await Promise.all([
        supabase.from('student_roster').select('*').order('email', { ascending: true }),
        supabase
          .from('exam_attempts')
          .select('*')
          .eq('exam_id', ASSESSMENT_ID)
          .order('created_at', { ascending: false }),
        supabase
          .from('result_records')
          .select('*')
          .eq('exam_id', ASSESSMENT_ID)
          .order('submitted_at', { ascending: false }),
        supabase.from('app_settings').select('*').eq('id', 1).maybeSingle(),
      ]);

      setRoster((rosterRes.data as StudentRosterRecord[]) ?? []);
      setAttempts((attRes.data as ExamAttempt[]) ?? []);
      setResults((resRes.data as ResultRecord[]) ?? []);

      if (setRes.data) {
        const cap = (setRes.data as AppSettings).max_roster_capacity || DEFAULT_MAX_ROSTER_SIZE;
        setMaxRosterCapacity(cap);
        setCapacityDraft(String(cap));
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStudents();
  }, [loadStudents]);

  const studentRows = useMemo<DashboardStudentRow[]>(() => {
    const latestAttemptByStudent = new Map<string, ExamAttempt>();
    for (const a of attempts) {
      if (!latestAttemptByStudent.has(a.student_id)) {
        latestAttemptByStudent.set(a.student_id, a);
      }
    }

    const resultByStudent = new Map<string, ResultRecord>();
    for (const r of results) {
      if (!resultByStudent.has(r.student_id)) {
        resultByStudent.set(r.student_id, r);
      }
    }

    return roster.map((s) => {
      const att = latestAttemptByStudent.get(s.id);
      const res = resultByStudent.get(s.id);

      let attemptStatus: ResultStatus = 'Not Attempted';
      if (res) {
        attemptStatus = res.status;
      } else if (att) {
        if (att.status === 'auto_locked') attemptStatus = 'Auto-Locked';
        else if (att.status === 'completed' || att.status === 'expired') attemptStatus = 'Completed';
        else if (att.status === 'in_progress') attemptStatus = 'Pending';
      }

      return {
        id: s.id,
        email: s.email,
        rollNumber: s.register_number,
        studentName: s.full_name,
        accessStatus: s.is_blocked ? 'Blocked' : 'Allowed',
        attemptStatus,
        attemptId: att?.id ?? null,
        score: res ? Number(res.marks_obtained) : null,
        totalQuestions: res ? res.total_questions : TOTAL_QUESTIONS_COUNT,
        percentage: res ? Number(res.percentage) : null,
        attemptedCount: res ? res.correct_answers + res.incorrect_answers : null,
        timeTakenSeconds: res ? res.time_taken_seconds : null,
        submittedAt: res ? res.submitted_at : null,
      };
    });
  }, [attempts, results, roster]);

  const kpis = useMemo(() => {
    const total = studentRows.length;
    const completed = studentRows.filter((s) => s.attemptStatus === 'Completed').length;
    const locked = studentRows.filter((s) => s.attemptStatus === 'Auto-Locked').length;
    const notAttempted = studentRows.filter((s) => s.attemptStatus === 'Not Attempted').length;
    const completionPct = total > 0 ? ((completed / total) * 100).toFixed(1) : '0.0';
    const allowedCount = studentRows.filter((s) => s.accessStatus === 'Allowed').length;
    const blockedCount = total - allowedCount;

    return {
      total,
      submitted: completed,
      completed,
      locked,
      notAttempted,
      pendingOrLocked: notAttempted + locked,
      completionPct,
      allowedCount,
      blockedCount,
    };
  }, [studentRows]);

  const filteredResults = useMemo(() => {
    const q = resultsSearch.trim().toLowerCase();
    return studentRows.filter((s) => {
      const matchesStatus = statusFilter === 'all' || s.attemptStatus === statusFilter;
      const matchesQuery =
        !q ||
        s.email.toLowerCase().includes(q) ||
        s.rollNumber.toLowerCase().includes(q) ||
        (s.studentName || '').toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [studentRows, resultsSearch, statusFilter]);

  const filteredLogins = useMemo(() => {
    const q = loginsSearch.trim().toLowerCase();
    return studentRows.filter((s) => {
      if (!q) return true;
      return (
        s.email.toLowerCase().includes(q) ||
        s.rollNumber.toLowerCase().includes(q) ||
        (s.studentName || '').toLowerCase().includes(q)
      );
    });
  }, [studentRows, loginsSearch]);

  const handleToggleAccess = async (student: DashboardStudentRow) => {
    const supabase = getSupabaseClient();
    const nextBlocked = student.accessStatus === 'Allowed';
    const { error } = await supabase
      .from('student_roster')
      .update({
        is_blocked: nextBlocked,
        block_reason: nextBlocked
          ? 'Access denied: Your login has been marked Blocked by the administrator.'
          : null,
      })
      .eq('id', student.id);

    if (!error) {
      await recordAdminAudit({
        action: nextBlocked ? 'BLOCK_STUDENT' : 'ALLOW_STUDENT',
        entityType: 'student_roster',
        entityId: student.id,
        details: { email: student.email, rollNumber: student.rollNumber },
      });
      await loadStudents();
    }
  };

  const handleResetAttempt = async (student: DashboardStudentRow) => {
    const supabase = getSupabaseClient();
    await supabase
      .from('exam_attempts')
      .delete()
      .eq('student_id', student.id)
      .eq('exam_id', ASSESSMENT_ID);

    await recordAdminAudit({
      action: 'RESET_EXAM_ATTEMPT',
      entityType: 'exam_attempts',
      entityId: student.attemptId,
      details: { studentId: student.id, email: student.email },
    });

    await loadStudents();
  };

  const handleSaveCapacity = async () => {
    const parsed = Number(capacityDraft);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 10000) {
      setBulkIsError(true);
      setBulkFeedback('Max roster capacity must be an integer between 1 and 10000.');
      return;
    }
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('app_settings')
      .update({ max_roster_capacity: parsed })
      .eq('id', 1);

    if (error) {
      setBulkIsError(true);
      setBulkFeedback(`Failed to update capacity: ${error.message}`);
    } else {
      setMaxRosterCapacity(parsed);
      setBulkIsError(false);
      setBulkFeedback(`Maximum roster capacity updated to ${parsed}.`);
      await recordAdminAudit({
        action: 'UPDATE_ROSTER_CAPACITY',
        entityType: 'app_settings',
        entityId: '1',
        details: { max_roster_capacity: parsed },
      });
    }
  };

  const executeBulkUpdate = async (mode: 'merge' | 'replace') => {
    setBulkFeedback(null);
    setBulkIsError(false);

    const { validEntries, invalidEntries, truncatedCount } = parseBulkRosterInput(
      bulkInput,
      maxRosterCapacity,
    );

    if (validEntries.length === 0) {
      setBulkIsError(true);
      setBulkFeedback('No valid emails or roll numbers found in input.');
      return;
    }

    setIsSavingBulk(true);
    try {
      const supabase = getSupabaseClient();

      if (mode === 'replace') {
        const keepEmails = new Set(validEntries.map((v) => v.email));
        const toDeleteIds = roster
          .filter((r) => !keepEmails.has(r.email.toLowerCase()))
          .map((r) => r.id);

        if (toDeleteIds.length > 0) {
          const { error: delErr } = await supabase
            .from('student_roster')
            .delete()
            .in('id', toDeleteIds);
          if (delErr) {
            setBulkIsError(true);
            setBulkFeedback(`Failed to replace roster: ${delErr.message}`);
            return;
          }
        }
      }

      const existingEmailSet = new Set(roster.map((r) => r.email.toLowerCase()));
      const existingRegSet = new Set(roster.map((r) => r.register_number.toUpperCase()));

      const availableSlots =
        mode === 'replace'
          ? maxRosterCapacity
          : Math.max(0, maxRosterCapacity - roster.length);

      const newRecords = validEntries
        .filter((v) => !existingEmailSet.has(v.email) && !existingRegSet.has(v.registerNumber))
        .slice(0, availableSlots)
        .map((v) => ({
          email: v.email,
          register_number: v.registerNumber,
          full_name: '',
          is_eligible: true,
          is_blocked: false,
          is_demo: false,
        }));

      if (newRecords.length > 0) {
        const { error: insErr } = await supabase.from('student_roster').insert(newRecords);
        if (insErr) {
          setBulkIsError(true);
          setBulkFeedback(`Roster update failed: ${insErr.message}`);
          return;
        }
      }

      await recordAdminAudit({
        action: mode === 'replace' ? 'REPLACE_STUDENT_ROSTER' : 'MERGE_STUDENT_ROSTER',
        entityType: 'student_roster',
        details: {
          addedCount: newRecords.length,
          submittedCount: validEntries.length,
          invalidSkipped: invalidEntries.length,
        },
      });

      setBulkInput('');
      setConfirmReplaceOpen(false);
      await loadStudents();

      const skippedParts: string[] = [];
      if (invalidEntries.length > 0) skippedParts.push(`${invalidEntries.length} invalid skipped`);
      if (truncatedCount > 0) skippedParts.push(`${truncatedCount} over capacity (${maxRosterCapacity}) skipped`);
      const suffix = skippedParts.length > 0 ? ` (${skippedParts.join(', ')})` : '';
      setBulkIsError(false);
      setBulkFeedback(
        `Roster synchronized: ${newRecords.length} new student(s) added.${suffix}`,
      );
    } finally {
      setIsSavingBulk(false);
    }
  };

  const handleDownloadMaster = () => {
    const exportRows: MasterExcelRow[] = studentRows.map((s) => ({
      rollNumber: s.rollNumber,
      email: s.email,
      studentName: s.studentName,
      accessStatus: s.accessStatus,
      attemptStatus: s.attemptStatus,
      score: s.score,
      totalQuestions: s.totalQuestions,
      percentage: s.percentage,
      attemptedCount: s.attemptedCount,
      timeTakenSeconds: s.timeTakenSeconds,
      submittedAt: s.submittedAt,
    }));
    exportMasterResultsExcel(exportRows);
  };

  const handleLogout = async () => {
    await signOut();
    navigate('/', { replace: true });
  };

  return (
    <div className="min-h-screen flex flex-col bg-warm-ivory text-deep-teal">
      {/* Top Header */}
      <header className="sticky top-0 z-20 w-full bg-crisp-card border-b border-deep-teal-border">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-md bg-deep-teal text-on-deep-teal flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                admin_panel_settings
              </span>
            </span>
            <div className="flex flex-col">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-headline text-title-lg sm:text-headline-md text-deep-teal">
                  Admin Portal
                </h1>
                <span className="font-mono text-label-sm px-2.5 py-0.5 rounded-full bg-surface-tint border border-deep-teal-border text-deep-teal-muted">
                  {isSupabaseConfigured() ? 'Supabase Synced' : 'Configuration Required'}
                </span>
              </div>
              <span className="font-mono text-mono-sm text-deep-teal-muted">{COURSE_CODE}</span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3 w-full sm:w-auto">
            <motion.button
              whileHover={{ scale: 1.01 }}
              whileTap={{ scale: 0.985 }}
              type="button"
              onClick={handleDownloadMaster}
              disabled={studentRows.length === 0}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 sm:px-5 py-2.5 rounded-md bg-coral-orange text-on-coral-orange font-label text-label-md sm:text-label-lg hover:opacity-90 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                download
              </span>
              <span>Download Master Excel (.xlsx)</span>
            </motion.button>

            <button
              type="button"
              onClick={() => void loadStudents()}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-md bg-crisp-card border border-deep-teal-border text-deep-teal font-label text-label-md hover:bg-surface-tint"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                refresh
              </span>
              <span>Sync</span>
            </button>

            <button
              type="button"
              onClick={() => void handleLogout()}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-md bg-crisp-card border border-deep-teal text-deep-teal font-label text-label-md sm:text-label-lg hover:bg-surface-tint focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                logout
              </span>
              <span>Logout</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 flex flex-col gap-6 sm:gap-8">
        {/* 3 Deep Teal KPI Summary Cards */}
        <section
          aria-label="Assessment Overview"
          className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5 items-stretch"
        >
          <article className="h-full rounded-xl bg-deep-teal text-on-deep-teal p-5 sm:p-6 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-label text-label-md text-on-deep-teal/80">
                Total Logins ({kpis.total})
              </span>
              <span
                className="material-symbols-outlined text-title-lg text-on-deep-teal/80"
                aria-hidden="true"
              >
                groups
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-mono text-display-lg-mobile sm:text-headline-lg text-on-deep-teal tabular-nums">
                {kpis.total}
              </span>
              <span className="font-label text-label-md text-on-deep-teal/80">
                {kpis.allowedCount} Allowed · {kpis.blockedCount} Blocked
              </span>
            </div>
          </article>

          <article className="h-full rounded-xl bg-deep-teal text-on-deep-teal p-5 sm:p-6 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-label text-label-md text-on-deep-teal/80">Submitted</span>
              <span
                className="material-symbols-outlined text-title-lg text-on-deep-teal/80"
                aria-hidden="true"
              >
                task_alt
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-mono text-display-lg-mobile sm:text-headline-lg text-on-deep-teal tabular-nums">
                {kpis.submitted}
              </span>
              <span className="font-label text-label-md text-on-deep-teal/80 tabular-nums">
                {kpis.completionPct}% Completed
              </span>
            </div>
          </article>

          <article className="h-full rounded-xl bg-deep-teal text-on-deep-teal p-5 sm:p-6 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-label text-label-md text-on-deep-teal/80">
                Pending / Locked
              </span>
              <span
                className="material-symbols-outlined text-title-lg text-on-deep-teal/80"
                aria-hidden="true"
              >
                lock_clock
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-mono text-display-lg-mobile sm:text-headline-lg text-on-deep-teal tabular-nums">
                {kpis.pendingOrLocked}
              </span>
              <span className="font-label text-label-md text-on-deep-teal/80 tabular-nums">
                {kpis.notAttempted} Pending · {kpis.locked} Locked
              </span>
            </div>
          </article>
        </section>

        {/* Tab Switcher & Content Card */}
        <section
          aria-label="Cohort Management"
          className="bg-crisp-card border border-deep-teal-border rounded-xl p-4 sm:p-6 flex flex-col gap-6"
        >
          {/* Tab Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-deep-teal-subtle pb-4">
            <div
              role="tablist"
              aria-label="Admin Views"
              className="inline-flex p-1 rounded-lg bg-surface-dim border border-deep-teal-border gap-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'results'}
                onClick={() => setActiveTab('results')}
                className={`px-3.5 sm:px-4 py-2 rounded-md font-label text-label-md transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal ${
                  activeTab === 'results'
                    ? 'bg-deep-teal text-on-deep-teal'
                    : 'bg-surface-dim text-deep-teal hover:bg-surface-tint'
                }`}
              >
                Student Results
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'logins'}
                onClick={() => setActiveTab('logins')}
                className={`px-3.5 sm:px-4 py-2 rounded-md font-label text-label-md transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal ${
                  activeTab === 'logins'
                    ? 'bg-deep-teal text-on-deep-teal'
                    : 'bg-surface-dim text-deep-teal hover:bg-surface-tint'
                }`}
              >
                Manage {kpis.total} Logins
              </button>
            </div>

            <span className="font-mono text-mono-sm text-deep-teal-muted tabular-nums">
              {isLoading
                ? 'Loading records...'
                : activeTab === 'results'
                  ? `Showing ${filteredResults.length} of ${kpis.total} records`
                  : `${kpis.total} / ${maxRosterCapacity} Whitelisted Logins`}
            </span>
          </div>

          <AnimatePresence mode="wait">
            {activeTab === 'results' ? (
              <motion.div
                key="tab-results"
                initial={{ opacity: 0, scale: 0.99 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.99 }}
                transition={{ duration: 0.18 }}
                className="flex flex-col gap-5"
              >
                {/* Search & Filter Toolbar */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <label className="relative flex-1 max-w-md flex items-center">
                    <span
                      aria-hidden="true"
                      className="material-symbols-outlined text-title-md text-deep-teal-muted absolute left-3.5 pointer-events-none"
                    >
                      search
                    </span>
                    <input
                      type="search"
                      value={resultsSearch}
                      onChange={(e) => setResultsSearch(e.target.value)}
                      placeholder="Search roll number, name, or email..."
                      aria-label="Search student results"
                      className="w-full pl-10 pr-4 py-2.5 rounded-md bg-warm-ivory/60 border border-deep-teal-border text-deep-teal font-mono text-mono-sm placeholder:text-deep-teal-muted/70 focus:bg-crisp-card focus:border-deep-teal focus:ring-2 focus:ring-deep-teal/20 focus:outline-none"
                    />
                  </label>

                  <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter by status">
                    {(['all', 'Completed', 'Auto-Locked', 'Not Attempted'] as StatusFilter[]).map(
                      (status) => (
                        <button
                          key={status}
                          type="button"
                          onClick={() => setStatusFilter(status)}
                          className={`px-3.5 py-1.5 rounded-full font-label text-label-md transition-colors ${
                            statusFilter === status
                              ? 'bg-deep-teal text-on-deep-teal'
                              : 'bg-surface-tint border border-deep-teal-border text-deep-teal hover:bg-surface-dim'
                          }`}
                        >
                          {status === 'all' ? 'All' : status}
                        </button>
                      ),
                    )}
                  </div>
                </div>

                {/* Results Table */}
                <div className="w-full overflow-x-auto rounded-lg border border-deep-teal-border">
                  <table className="w-full text-left border-collapse min-w-[920px]">
                    <thead>
                      <tr className="bg-surface-tint border-b border-deep-teal-border">
                        <th className="py-3 px-4 font-label text-label-md text-deep-teal">
                          Roll Number
                        </th>
                        <th className="py-3 px-4 font-label text-label-md text-deep-teal">Email</th>
                        <th className="py-3 px-4 font-label text-label-md text-deep-teal">
                          Status
                        </th>
                        <th className="py-3 px-4 font-label text-label-md text-deep-teal">Score</th>
                        <th className="py-3 px-4 font-label text-label-md text-deep-teal">
                          Percentage
                        </th>
                        <th className="py-3 px-4 font-label text-label-md text-deep-teal">
                          Attempted
                        </th>
                        <th className="py-3 px-4 font-label text-label-md text-deep-teal">
                          Time Taken
                        </th>
                        <th className="py-3 px-4 font-label text-label-md text-deep-teal">
                          Timestamp
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-deep-teal-subtle">
                      {filteredResults.length === 0 ? (
                        <tr>
                          <td
                            colSpan={8}
                            className="py-8 text-center font-body text-body-md text-deep-teal-muted"
                          >
                            No matching student records found.
                          </td>
                        </tr>
                      ) : (
                        filteredResults.map((s) => (
                          <tr
                            key={s.email}
                            className="bg-crisp-card hover:bg-surface-tint/60 transition-colors"
                          >
                            <td className="py-3.5 px-4 font-mono text-mono-sm text-deep-teal font-semibold">
                              {s.rollNumber}
                            </td>
                            <td className="py-3.5 px-4 font-mono text-mono-sm text-deep-teal">
                              {s.email}
                            </td>
                            <td className="py-3.5 px-4">
                              {s.attemptStatus === 'Completed' && (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-md">
                                  Completed
                                </span>
                              )}
                              {s.attemptStatus === 'Auto-Locked' && (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-error-container text-on-error-container font-label text-label-md">
                                  Auto-Locked
                                </span>
                              )}
                              {(s.attemptStatus === 'Not Attempted' ||
                                s.attemptStatus === 'Pending') && (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-dim text-deep-teal font-label text-label-md">
                                  {s.attemptStatus}
                                </span>
                              )}
                            </td>
                            <td className="py-3.5 px-4 font-mono text-mono-sm text-deep-teal tabular-nums">
                              {s.score !== null ? `${s.score} / ${s.totalQuestions}` : '—'}
                            </td>
                            <td className="py-3.5 px-4 font-mono text-mono-sm text-deep-teal tabular-nums">
                              {s.percentage !== null ? `${s.percentage}%` : '—'}
                            </td>
                            <td className="py-3.5 px-4 font-mono text-mono-sm text-deep-teal tabular-nums">
                              {s.attemptedCount !== null ? s.attemptedCount : '—'}
                            </td>
                            <td className="py-3.5 px-4 font-mono text-mono-sm text-deep-teal tabular-nums">
                              {s.timeTakenSeconds !== null
                                ? formatDurationMMSS(s.timeTakenSeconds)
                                : '—'}
                            </td>
                            <td className="py-3.5 px-4 font-mono text-mono-sm text-deep-teal-muted tabular-nums">
                              {formatTableTimestamp(s.submittedAt)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="tab-logins"
                initial={{ opacity: 0, scale: 0.99 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.99 }}
                transition={{ duration: 0.18 }}
                className="flex flex-col gap-6"
              >
                {/* Bulk-Paste Input Box */}
                <div className="rounded-lg bg-surface-tint border border-deep-teal-border p-4 sm:p-5 flex flex-col gap-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-col gap-1">
                      <h2 className="font-title text-title-md text-deep-teal">
                        Bulk-Paste Roll Numbers or Emails (Max {maxRosterCapacity})
                      </h2>
                      <p className="font-body text-body-md text-deep-teal-muted">
                        Paste roll numbers or university emails (line-separated or comma-separated)
                        to add or replace the eligible student roster.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-1.5 mr-2">
                        <label
                          htmlFor="roster-capacity"
                          className="font-label text-label-md text-deep-teal-muted"
                        >
                          Cap:
                        </label>
                        <input
                          id="roster-capacity"
                          type="number"
                          min={1}
                          max={10000}
                          value={capacityDraft}
                          onChange={(e) => setCapacityDraft(e.target.value)}
                          className="w-20 px-2 py-1.5 rounded-md bg-crisp-card border border-deep-teal-border font-mono text-mono-sm text-deep-teal"
                        />
                        <button
                          type="button"
                          onClick={() => void handleSaveCapacity()}
                          className="px-2.5 py-1.5 rounded-md bg-surface-dim border border-deep-teal-border font-label text-label-sm text-deep-teal hover:bg-crisp-card"
                        >
                          Set
                        </button>
                      </div>

                      <button
                        type="button"
                        disabled={isSavingBulk}
                        onClick={() => void executeBulkUpdate('merge')}
                        className="px-4 py-2 rounded-md bg-deep-teal text-on-deep-teal font-label text-label-md hover:opacity-90 disabled:opacity-60"
                      >
                        Add / Merge Emails
                      </button>
                      <button
                        type="button"
                        disabled={isSavingBulk}
                        onClick={() => setConfirmReplaceOpen(true)}
                        className="px-4 py-2 rounded-md bg-crisp-card border border-deep-teal text-deep-teal font-label text-label-md hover:bg-surface-dim disabled:opacity-60"
                      >
                        Replace Roster
                      </button>
                    </div>
                  </div>

                  <textarea
                    rows={3}
                    value={bulkInput}
                    onChange={(e) => setBulkInput(e.target.value)}
                    aria-label="Bulk paste roll numbers"
                    placeholder={`24cu0390001@student.hindustanuniv.ac.in\n24cu0390002@student.hindustanuniv.ac.in\n23cu0390028`}
                    className="w-full p-3.5 rounded-md bg-crisp-card border border-deep-teal-border text-deep-teal font-mono text-mono-sm placeholder:text-deep-teal-muted/60 focus:border-deep-teal focus:ring-2 focus:ring-deep-teal/20 focus:outline-none"
                  />

                  {bulkFeedback && (
                    <p
                      className={`font-label text-label-md ${
                        bulkIsError ? 'text-coral-orange' : 'text-deep-teal'
                      }`}
                    >
                      {bulkFeedback}
                    </p>
                  )}
                </div>

                {/* Searchable Active Logins Roster */}
                <div className="flex flex-col gap-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <label className="relative flex-1 max-w-md flex items-center">
                      <span
                        aria-hidden="true"
                        className="material-symbols-outlined text-title-md text-deep-teal-muted absolute left-3.5 pointer-events-none"
                      >
                        search
                      </span>
                      <input
                        type="search"
                        value={loginsSearch}
                        onChange={(e) => setLoginsSearch(e.target.value)}
                        placeholder="Search student logins..."
                        aria-label="Search student logins"
                        className="w-full pl-10 pr-4 py-2.5 rounded-md bg-warm-ivory/60 border border-deep-teal-border text-deep-teal font-mono text-mono-sm placeholder:text-deep-teal-muted/70 focus:bg-crisp-card focus:border-deep-teal focus:ring-2 focus:ring-deep-teal/20 focus:outline-none"
                      />
                    </label>
                    <span className="font-label text-label-md text-deep-teal-muted tabular-nums">
                      {kpis.total} Total Logins · {kpis.allowedCount} Allowed · {kpis.blockedCount}{' '}
                      Blocked
                    </span>
                  </div>

                  <div className="divide-y divide-deep-teal-subtle rounded-lg border border-deep-teal-border overflow-hidden max-h-[540px] overflow-y-auto">
                    {filteredLogins.map((student) => (
                      <div
                        key={student.id}
                        className="bg-crisp-card p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-surface-tint/50"
                      >
                        <div className="flex flex-col gap-0.5 min-w-0">
                          <span className="font-mono text-mono-sm text-deep-teal truncate">
                            {student.email}
                          </span>
                          <span className="font-label text-label-md text-deep-teal-muted">
                            {student.attemptStatus}
                            {student.score !== null
                              ? ` · Score: ${student.score}/${student.totalQuestions}`
                              : ' · 0 attempts used'}
                          </span>
                        </div>
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            aria-pressed={student.accessStatus === 'Allowed'}
                            onClick={() => void handleToggleAccess(student)}
                            className={`px-3.5 py-1.5 rounded-full font-label text-label-md transition-colors ${
                              student.accessStatus === 'Allowed'
                                ? 'bg-success-container text-on-success-container'
                                : 'bg-error-container text-on-error-container'
                            }`}
                          >
                            {student.accessStatus}
                          </button>

                          <button
                            type="button"
                            disabled={student.attemptStatus === 'Not Attempted'}
                            onClick={() => void handleResetAttempt(student)}
                            className="px-3.5 py-1.5 rounded-md bg-crisp-card border border-deep-teal text-deep-teal font-label text-label-md hover:bg-surface-tint disabled:opacity-45 disabled:cursor-not-allowed"
                          >
                            Reset Attempt
                          </button>
                        </div>
                      </div>
                    ))}
                    {filteredLogins.length === 0 && (
                      <div className="p-8 text-center font-body text-body-md text-deep-teal-muted">
                        No registered student logins match your search.
                      </div>
                    )}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      </main>

      <ConfirmDialog
        open={confirmReplaceOpen}
        title="Replace Student Roster?"
        description="Replacing the roster will remove any existing students not listed in your pasted input (along with their attempts and results). Proceed?"
        confirmLabel="Replace Roster"
        variant="danger"
        loading={isSavingBulk}
        onConfirm={() => void executeBulkUpdate('replace')}
        onCancel={() => setConfirmReplaceOpen(false)}
      />
    </div>
  );
}
