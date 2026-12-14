import { useState } from 'react';
import { format } from 'date-fns';
import {
  Plus,
  Copy,
  Check,
  Edit3,
  Play,
  Pause,
  Lock,
  Archive,
  Send,
  XCircle,
  ExternalLink,
} from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { examFormSchema } from '../../../lib/validation';
import type { ExamStatus, ExaminationWithSettings } from '../../../types/database';

interface ExamManagementProps {
  examinations: ExaminationWithSettings[];
  selectedExamId: string | null;
  onSelectExam: (examId: string) => void;
  onRefresh: () => Promise<void>;
  adminUserId: string;
}

function toLocalInputValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function ExamManagementModule({
  examinations,
  selectedExamId,
  onSelectExam,
  onRefresh,
  adminUserId,
}: ExamManagementProps) {
  const [editingExam, setEditingExam] = useState<ExaminationWithSettings | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [examStatus, setExamStatus] = useState<ExamStatus>('draft');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [instructions, setInstructions] = useState(
    'Read each question carefully. Tab switching, copy, or cut attempts will immediately terminate your examination.',
  );
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [maxCapacity, setMaxCapacity] = useState(100);
  const [marksPerQuestion, setMarksPerQuestion] = useState(1);
  const [negativeEnabled, setNegativeEnabled] = useState(false);
  const [negativeMarks, setNegativeMarks] = useState(0);
  const [maxAttempts, setMaxAttempts] = useState(1);
  const [accessCode, setAccessCode] = useState('');
  const [isAvailable, setIsAvailable] = useState(true);
  const [randomizeQuestions, setRandomizeQuestions] = useState(false);
  const [randomizeOptions, setRandomizeOptions] = useState(false);
  const [presentationMode, setPresentationMode] = useState<'continuous' | 'section' | 'single_question'>('single_question');
  const [requireEmail, setRequireEmail] = useState(true);
  const [allowedEmailDomains, setAllowedEmailDomains] = useState('');
  const [requireAccessCode, setRequireAccessCode] = useState(false);
  const [regPattern, setRegPattern] = useState('^[A-Za-z0-9/_-]{3,32}$');
  const [publishImmediately, setPublishImmediately] = useState(false);
  const [resultsPublished, setResultsPublished] = useState(false);
  const [passPercentage, setPassPercentage] = useState(40);
  const [fullscreenMode, setFullscreenMode] = useState(false);
  const [fullscreenPolicy, setFullscreenPolicy] = useState<'log_only' | 'warn' | 'terminate'>('log_only');
  const [pastePolicy, setPastePolicy] = useState<'log_only' | 'block_and_log' | 'terminate'>('log_only');
  const [zeroOnTermination, setZeroOnTermination] = useState(true);
  const [admissionExpiryMinutes, setAdmissionExpiryMinutes] = useState(30);
  const [questionsPerAttempt, setQuestionsPerAttempt] = useState<string>('');
  const [secondsPerQuestion, setSecondsPerQuestion] = useState<string>('');

  const openCreateForm = () => {
    setEditingExam(null);
    setExamStatus('draft');
    setTitle('');
    setDescription('');
    setInstructions(
      'Read each question carefully. Do not switch tabs, hide this page, or copy/cut content; violations immediately terminate your attempt.',
    );
    setDurationMinutes(30);
    setStartTime('');
    setEndTime('');
    setMaxCapacity(100);
    setMarksPerQuestion(1);
    setNegativeEnabled(false);
    setNegativeMarks(0);
    setMaxAttempts(1);
    setAccessCode('');
    setIsAvailable(true);
    setRandomizeQuestions(false);
    setRandomizeOptions(false);
    setPresentationMode('single_question');
    setRequireEmail(true);
    setAllowedEmailDomains('');
    setRequireAccessCode(false);
    setRegPattern('^[A-Za-z0-9/_-]{3,32}$');
    setPublishImmediately(false);
    setResultsPublished(false);
    setPassPercentage(40);
    setFullscreenMode(false);
    setFullscreenPolicy('log_only');
    setPastePolicy('log_only');
    setZeroOnTermination(true);
    setAdmissionExpiryMinutes(30);
    setQuestionsPerAttempt('');
    setSecondsPerQuestion('');
    setFormError(null);
    setShowForm(true);
  };

  const openEditForm = (exam: ExaminationWithSettings) => {
    const s = exam.examination_settings;
    setEditingExam(exam);
    setExamStatus(exam.status);
    setTitle(exam.title);
    setDescription(exam.description);
    setInstructions(exam.instructions);
    setDurationMinutes(exam.duration_minutes);
    setStartTime(toLocalInputValue(exam.start_time));
    setEndTime(toLocalInputValue(exam.end_time));
    setMaxCapacity(exam.max_capacity);
    setMarksPerQuestion(Number(exam.marks_per_question));
    setNegativeEnabled(exam.negative_marking_enabled);
    setNegativeMarks(Number(exam.negative_marks_per_question));
    setMaxAttempts(exam.max_attempts_per_student);
    setAccessCode(exam.access_code ?? '');
    setIsAvailable(exam.is_available);
    setRandomizeQuestions(s?.randomize_questions ?? false);
    setRandomizeOptions(s?.randomize_options ?? false);
    setPresentationMode(s?.presentation_mode ?? 'single_question');
    setRequireEmail(s?.require_email ?? true);
    setAllowedEmailDomains(s?.allowed_email_domains ?? '');
    setRequireAccessCode(s?.require_access_code ?? false);
    setRegPattern(s?.registration_number_pattern ?? '^[A-Za-z0-9/_-]{3,32}$');
    setPublishImmediately(s?.publish_results_immediately ?? false);
    setResultsPublished(s?.results_published ?? false);
    setPassPercentage(Number(s?.pass_percentage ?? 40));
    setFullscreenMode(s?.fullscreen_mode ?? false);
    setFullscreenPolicy(s?.fullscreen_policy ?? 'log_only');
    setPastePolicy(s?.paste_policy ?? 'log_only');
    setZeroOnTermination(s?.zero_score_on_termination ?? true);
    setAdmissionExpiryMinutes(s?.admission_expiry_minutes ?? 30);
    setQuestionsPerAttempt(s?.questions_per_attempt ? String(s.questions_per_attempt) : '');
    setSecondsPerQuestion(s?.seconds_per_question ? String(s.seconds_per_question) : '');
    setFormError(null);
    setShowForm(true);
  };

  const handleSaveExam = async (targetStatus?: ExamStatus) => {
    setFormError(null);
    const parsed = examFormSchema.safeParse({
      title,
      description,
      instructions,
      duration_minutes: durationMinutes,
      start_time: startTime ? new Date(startTime).toISOString() : null,
      end_time: endTime ? new Date(endTime).toISOString() : null,
      max_capacity: maxCapacity,
      marks_per_question: marksPerQuestion,
      negative_marking_enabled: negativeEnabled,
      negative_marks_per_question: negativeMarks,
      max_attempts_per_student: maxAttempts,
      access_code: accessCode || null,
      is_available: isAvailable,
      randomize_questions: randomizeQuestions,
      randomize_options: randomizeOptions,
      presentation_mode: presentationMode,
      require_email: requireEmail,
      allowed_email_domains: allowedEmailDomains,
      require_access_code: requireAccessCode,
      registration_number_pattern: regPattern,
      publish_results_immediately: publishImmediately,
      results_published: resultsPublished,
      pass_percentage: passPercentage,
      fullscreen_mode: fullscreenMode,
      fullscreen_policy: fullscreenPolicy,
      paste_policy: pastePolicy,
      zero_score_on_termination: zeroOnTermination,
      admission_expiry_minutes: admissionExpiryMinutes,
      questions_per_attempt: questionsPerAttempt,
      seconds_per_question: secondsPerQuestion,
    });

    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Invalid examination configuration');
      return;
    }

    const v = parsed.data;
    if (v.start_time && v.end_time && new Date(v.end_time) <= new Date(v.start_time)) {
      setFormError('End date and time must be after start date and time.');
      return;
    }

    setSaving(true);
    try {
      const statusToSave = targetStatus ?? examStatus;
      const examPayload = {
        title: v.title,
        description: v.description,
        instructions: v.instructions,
        status: statusToSave,
        duration_minutes: v.duration_minutes,
        start_time: v.start_time,
        end_time: v.end_time,
        max_capacity: v.max_capacity,
        marks_per_question: v.marks_per_question,
        negative_marking_enabled: v.negative_marking_enabled,
        negative_marks_per_question: v.negative_marks_per_question,
        max_attempts_per_student: v.max_attempts_per_student,
        access_code: v.access_code,
        is_available: v.is_available,
        created_by: editingExam?.created_by ?? adminUserId,
      };

      let examId = editingExam?.id;
      if (editingExam) {
        const { error: updErr } = await supabase.from('examinations').update(examPayload).eq('id', editingExam.id);
        if (updErr) throw updErr;
      } else {
        const { data: created, error: insErr } = await supabase
          .from('examinations')
          .insert(examPayload)
          .select('id')
          .single();
        if (insErr || !created) throw insErr ?? new Error('Failed to create examination');
        examId = created.id;
      }

      const settingsPayload = {
        examination_id: examId!,
        randomize_questions: v.randomize_questions,
        randomize_options: v.randomize_options,
        presentation_mode: v.presentation_mode,
        require_email: v.require_email,
        allowed_email_domains: v.allowed_email_domains,
        require_access_code: v.require_access_code,
        registration_number_pattern: v.registration_number_pattern,
        publish_results_immediately: v.publish_results_immediately,
        results_published: v.results_published,
        pass_percentage: v.pass_percentage,
        fullscreen_mode: v.fullscreen_mode,
        fullscreen_policy: v.fullscreen_policy,
        paste_policy: v.paste_policy,
        zero_score_on_termination: v.zero_score_on_termination,
        admission_expiry_minutes: v.admission_expiry_minutes,
        questions_per_attempt: v.questions_per_attempt,
        seconds_per_question: v.seconds_per_question,
      };

      const { error: setErr } = await supabase
        .from('examination_settings')
        .upsert(settingsPayload, { onConflict: 'examination_id' });
      if (setErr) throw setErr;

      await supabase.from('admin_audit_logs').insert({
        admin_user_id: adminUserId,
        action: editingExam ? 'UPDATE_EXAMINATION' : 'CREATE_EXAMINATION',
        target_type: 'examination',
        target_id: examId!,
        examination_id: examId!,
        details: { title: v.title, status: statusToSave },
      });

      onSelectExam(examId!);
      setShowForm(false);
      await onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save examination');
    } finally {
      setSaving(false);
    }
  };

  const updateExamStatus = async (exam: ExaminationWithSettings, status: ExamStatus) => {
    setActionError(null);
    const { error } = await supabase.from('examinations').update({ status }).eq('id', exam.id);
    if (error) {
      setActionError(error.message);
      return;
    }
    await supabase.from('admin_audit_logs').insert({
      admin_user_id: adminUserId,
      action: `SET_EXAM_STATUS_${status.toUpperCase()}`,
      target_type: 'examination',
      target_id: exam.id,
      examination_id: exam.id,
      details: { status },
    });
    await onRefresh();
  };

  const copyShareUrl = async (exam: ExaminationWithSettings) => {
    const url = `${window.location.origin}/exam/${exam.share_code}`;
    await navigator.clipboard.writeText(url);
    setCopiedId(exam.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const statusBadge = (status: ExamStatus) => {
    const map: Record<ExamStatus, string> = {
      draft: 'bg-gray-100 text-gray-700',
      published: 'bg-blue-100 text-blue-800',
      active: 'bg-emerald-100 text-emerald-800',
      paused: 'bg-amber-100 text-amber-800',
      admission_closed: 'bg-orange-100 text-orange-800',
      closed: 'bg-red-100 text-red-800',
      archived: 'bg-slate-200 text-slate-700',
    };
    return (
      <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${map[status]}`}>
        {status.replace(/_/g, ' ').toUpperCase()}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#202124]">Examination Management</h2>
          <p className="text-sm text-[#5F6368]">Create, configure, publish, and manage shareable MCQ examinations.</p>
        </div>
        <button
          type="button"
          onClick={openCreateForm}
          className="fg-touch-target inline-flex items-center justify-center gap-2 rounded-lg bg-[#673AB7] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#512DA8]"
        >
          <Plus className="h-4 w-4" />
          <span>New Examination</span>
        </button>
      </div>

      {actionError && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{actionError}</div>
      )}

      {showForm && (
        <div className="rounded-xl border border-[#673AB7]/30 bg-white p-5 sm:p-6 shadow-sm space-y-5">
          <div className="flex items-center justify-between border-b border-[#DADCE0] pb-3">
            <h3 className="text-base font-bold text-[#202124]">
              {editingExam ? `Edit Examination: ${editingExam.title}` : 'Create New Examination'}
            </h3>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-sm font-medium text-[#5F6368] hover:text-[#202124]"
            >
              Cancel
            </button>
          </div>

          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{formError}</div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-[#3C4043] mb-1">Examination Title *</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., CS301 Mid-Semester Examination"
                className="fg-touch-target w-full rounded-lg border border-[#DADCE0] px-3 py-2 text-sm focus:border-[#673AB7] focus:outline-none"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-[#3C4043] mb-1">Examination Description</label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-lg border border-[#DADCE0] px-3 py-2 text-sm focus:border-[#673AB7] focus:outline-none"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-[#3C4043] mb-1">Student Instructions</label>
              <textarea
                rows={3}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                className="w-full rounded-lg border border-[#DADCE0] px-3 py-2 text-sm focus:border-[#673AB7] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-[#3C4043] mb-1">Duration (minutes)</label>
              <input
                type="number"
                min={1}
                max={600}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="fg-touch-target w-full rounded-lg border border-[#DADCE0] px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-[#3C4043] mb-1">Maximum Student Capacity</label>
              <input
                type="number"
                min={1}
                max={10000}
                value={maxCapacity}
                onChange={(e) => setMaxCapacity(Number(e.target.value))}
                className="fg-touch-target w-full rounded-lg border border-[#DADCE0] px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-[#3C4043] mb-1">Start Date & Time (optional)</label>
              <input
                type="datetime-local"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="fg-touch-target w-full rounded-lg border border-[#DADCE0] px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-[#3C4043] mb-1">End Date & Time (optional)</label>
              <input
                type="datetime-local"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="fg-touch-target w-full rounded-lg border border-[#DADCE0] px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-[#3C4043] mb-1">Default Marks per Question</label>
              <input
                type="number"
                step="0.25"
                min={0}
                value={marksPerQuestion}
                onChange={(e) => setMarksPerQuestion(Number(e.target.value))}
                className="fg-touch-target w-full rounded-lg border border-[#DADCE0] px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-[#3C4043] mb-1">Negative Marks per Incorrect</label>
              <div className="flex items-center gap-3">
                <input
                  type="checkbox"
                  checked={negativeEnabled}
                  onChange={(e) => setNegativeEnabled(e.target.checked)}
                  className="h-4 w-4 accent-[#673AB7]"
                />
                <input
                  type="number"
                  step="0.25"
                  min={0}
                  disabled={!negativeEnabled}
                  value={negativeMarks}
                  onChange={(e) => setNegativeMarks(Number(e.target.value))}
                  className="fg-touch-target w-full rounded-lg border border-[#DADCE0] px-3 py-2 text-sm disabled:bg-gray-100"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-[#3C4043] mb-1">Presentation Mode</label>
              <select
                value={presentationMode}
                onChange={(e) => setPresentationMode(e.target.value as 'continuous' | 'section' | 'single_question')}
                className="fg-touch-target w-full rounded-lg border border-[#DADCE0] px-3 py-2 text-sm bg-white"
              >
                <option value="single_question">One Question Per Page (Default)</option>
                <option value="continuous">Continuous Google Forms Layout</option>
                <option value="section">Section-based Navigation</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-[#3C4043] mb-1">
                Allowed College Email Domains (optional)
              </label>
              <input
                type="text"
                value={allowedEmailDomains}
                onChange={(e) => setAllowedEmailDomains(e.target.value)}
                placeholder="e.g., hindustanuniv.ac.in (blank = block Gmail/Yahoo)"
                className="fg-touch-target w-full rounded-lg border border-[#DADCE0] px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-[#3C4043] mb-1">Max Attempts per Student</label>
              <input
                type="number"
                min={1}
                max={10}
                value={maxAttempts}
                onChange={(e) => setMaxAttempts(Number(e.target.value))}
                className="fg-touch-target w-full rounded-lg border border-[#DADCE0] px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-[#3C4043] mb-1">Fullscreen Policy</label>
              <select
                value={fullscreenPolicy}
                onChange={(e) => setFullscreenPolicy(e.target.value as 'log_only' | 'warn' | 'terminate')}
                className="fg-touch-target w-full rounded-lg border border-[#DADCE0] px-3 py-2 text-sm bg-white"
              >
                <option value="log_only">Log Only</option>
                <option value="warn">Warn Student & Log</option>
                <option value="terminate">Terminate on Exit</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-[#3C4043] mb-1">Paste Enforcement Policy</label>
              <select
                value={pastePolicy}
                onChange={(e) => setPastePolicy(e.target.value as 'log_only' | 'block_and_log' | 'terminate')}
                className="fg-touch-target w-full rounded-lg border border-[#DADCE0] px-3 py-2 text-sm bg-white"
              >
                <option value="log_only">Log Only</option>
                <option value="block_and_log">Block & Log</option>
                <option value="terminate">Terminate on Paste</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-[#3C4043] mb-1">Access Code (if enabled)</label>
              <input
                type="text"
                value={accessCode}
                onChange={(e) => setAccessCode(e.target.value)}
                placeholder="Optional secret exam code"
                className="fg-touch-target w-full rounded-lg border border-[#DADCE0] px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-[#3C4043] mb-1">Pass Percentage (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={passPercentage}
                onChange={(e) => setPassPercentage(Number(e.target.value))}
                className="fg-touch-target w-full rounded-lg border border-[#DADCE0] px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-[#3C4043] mb-1">Admission Token Expiry (min)</label>
              <input
                type="number"
                min={1}
                max={1440}
                value={admissionExpiryMinutes}
                onChange={(e) => setAdmissionExpiryMinutes(Number(e.target.value))}
                className="fg-touch-target w-full rounded-lg border border-[#DADCE0] px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-[#3C4043] mb-1">
                Questions Per Attempt (blank = all)
              </label>
              <input
                type="number"
                min={1}
                max={1000}
                value={questionsPerAttempt}
                onChange={(e) => setQuestionsPerAttempt(e.target.value)}
                placeholder="e.g., 10 (drawn randomly from bank)"
                className="fg-touch-target w-full rounded-lg border border-[#DADCE0] px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-[#3C4043] mb-1">
                Seconds Per Question (blank/0 = no limit)
              </label>
              <input
                type="number"
                min={0}
                max={3600}
                value={secondsPerQuestion}
                onChange={(e) => setSecondsPerQuestion(e.target.value)}
                placeholder="e.g., 60 for 1 min per question"
                className="fg-touch-target w-full rounded-lg border border-[#DADCE0] px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-[#3C4043] mb-1">Registration Number Regex</label>
              <input
                type="text"
                value={regPattern}
                onChange={(e) => setRegPattern(e.target.value)}
                className="fg-touch-target w-full rounded-lg border border-[#DADCE0] px-3 py-2 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-[#3C4043] mb-1">Examination Status</label>
              <select
                value={examStatus}
                onChange={(e) => setExamStatus(e.target.value as ExamStatus)}
                className="fg-touch-target w-full rounded-lg border border-[#DADCE0] px-3 py-2 text-sm bg-white"
              >
                <option value="draft">Draft</option>
                <option value="published">Published</option>
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="admission_closed">Admission Closed</option>
                <option value="closed">Closed</option>
                <option value="archived">Archived</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
            {[
              { label: 'Randomize Question Order', checked: randomizeQuestions, set: setRandomizeQuestions },
              { label: 'Randomize Answer Options', checked: randomizeOptions, set: setRandomizeOptions },
              { label: 'Require Student Email', checked: requireEmail, set: setRequireEmail },
              { label: 'Require Access Code', checked: requireAccessCode, set: setRequireAccessCode },
              { label: 'Optional Fullscreen Mode', checked: fullscreenMode, set: setFullscreenMode },
              { label: 'Zero Score on Termination', checked: zeroOnTermination, set: setZeroOnTermination },
              { label: 'Publish Results Immediately', checked: publishImmediately, set: setPublishImmediately },
              { label: 'Results Published to Students', checked: resultsPublished, set: setResultsPublished },
              { label: 'Examination Available', checked: isAvailable, set: setIsAvailable },
            ].map((toggle) => (
              <label key={toggle.label} className="flex items-center gap-2.5 text-sm text-[#3C4043] cursor-pointer">
                <input
                  type="checkbox"
                  checked={toggle.checked}
                  onChange={(e) => toggle.set(e.target.checked)}
                  className="h-4 w-4 accent-[#673AB7]"
                />
                <span>{toggle.label}</span>
              </label>
            ))}
          </div>

          <div className="flex flex-wrap justify-end gap-2.5 pt-4 border-t border-[#DADCE0]">
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSaveExam('draft')}
              className="fg-touch-target rounded-lg border border-[#DADCE0] bg-white px-4 py-2 text-sm font-medium text-[#3C4043] hover:bg-gray-50 disabled:opacity-60"
            >
              Save as Draft
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSaveExam(editingExam ? editingExam.status : 'published')}
              className="fg-touch-target rounded-lg bg-[#673AB7] px-4 py-2 text-sm font-semibold text-white hover:bg-[#512DA8] disabled:opacity-60"
            >
              {saving ? 'Saving...' : editingExam ? 'Save Changes' : 'Save & Publish'}
            </button>
          </div>
        </div>
      )}

      {/* Examinations List */}
      <div className="grid grid-cols-1 gap-4">
        {examinations.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#DADCE0] bg-white p-10 text-center">
            <p className="text-sm font-medium text-[#5F6368]">No examinations created yet. Click "New Examination" to begin.</p>
          </div>
        ) : (
          examinations.map((exam) => {
            const isSelected = exam.id === selectedExamId;
            const shareUrl = `${window.location.origin}/exam/${exam.share_code}`;
            return (
              <div
                key={exam.id}
                className={`rounded-xl border bg-white p-5 shadow-xs transition-colors ${
                  isSelected ? 'border-[#673AB7] ring-1 ring-[#673AB7]/20' : 'border-[#DADCE0]'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => onSelectExam(exam.id)}
                        className="text-left text-base font-bold text-[#202124] hover:text-[#673AB7]"
                      >
                        {exam.title}
                      </button>
                      {statusBadge(exam.status)}
                      {isSelected && (
                        <span className="rounded bg-[#F0EBF8] px-2 py-0.5 text-[11px] font-semibold text-[#673AB7]">
                          ACTIVE CONTEXT
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#5F6368]">
                      {exam.total_questions} Questions · {exam.duration_minutes} min · Capacity {exam.max_capacity} · Created{' '}
                      {format(new Date(exam.created_at), 'MMM d, yyyy')}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <code className="rounded bg-gray-100 px-2 py-1 text-xs font-mono text-[#3C4043] break-all">
                        {shareUrl}
                      </code>
                      <button
                        type="button"
                        onClick={() => copyShareUrl(exam)}
                        className="inline-flex items-center gap-1 rounded border border-[#DADCE0] px-2.5 py-1 text-xs font-medium text-[#3C4043] hover:bg-gray-50"
                      >
                        {copiedId === exam.id ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                        <span>{copiedId === exam.id ? 'Copied' : 'Copy Link'}</span>
                      </button>
                      <a
                        href={`/exam/${exam.share_code}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded border border-[#DADCE0] px-2.5 py-1 text-xs font-medium text-[#673AB7] hover:bg-[#F0EBF8]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>Open</span>
                      </a>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectExam(exam.id);
                        openEditForm(exam);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#DADCE0] px-3 py-1.5 text-xs font-medium text-[#3C4043] hover:bg-gray-50"
                    >
                      <Edit3 className="h-3.5 w-3.5" /> Edit
                    </button>
                    {exam.status === 'draft' && (
                      <button
                        type="button"
                        onClick={() => updateExamStatus(exam, 'published')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                      >
                        <Send className="h-3.5 w-3.5" /> Publish
                      </button>
                    )}
                    {exam.status !== 'active' && (
                      <button
                        type="button"
                        onClick={() => updateExamStatus(exam, 'active')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                      >
                        <Play className="h-3.5 w-3.5" /> Activate
                      </button>
                    )}
                    {exam.status === 'active' && (
                      <button
                        type="button"
                        onClick={() => updateExamStatus(exam, 'paused')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-700"
                      >
                        <Pause className="h-3.5 w-3.5" /> Pause
                      </button>
                    )}
                    {['published', 'active', 'paused'].includes(exam.status) && (
                      <button
                        type="button"
                        onClick={() => updateExamStatus(exam, 'admission_closed')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-orange-300 bg-orange-50 px-3 py-1.5 text-xs font-medium text-orange-800 hover:bg-orange-100"
                      >
                        <Lock className="h-3.5 w-3.5" /> Close Admission
                      </button>
                    )}
                    {exam.status !== 'closed' && exam.status !== 'archived' && (
                      <button
                        type="button"
                        onClick={() => updateExamStatus(exam, 'closed')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Close
                      </button>
                    )}
                    {exam.status !== 'archived' && (
                      <button
                        type="button"
                        onClick={() => updateExamStatus(exam, 'archived')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#DADCE0] px-3 py-1.5 text-xs font-medium text-[#5F6368] hover:bg-gray-100"
                      >
                        <Archive className="h-3.5 w-3.5" /> Archive
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
