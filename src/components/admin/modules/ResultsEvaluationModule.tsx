import { useState } from 'react';
import { format } from 'date-fns';
import { Search, SlidersHorizontal, Eye, EyeOff, Edit3, X } from 'lucide-react';
import { computeOverallAnalytics, computeQuestionAnalysis } from '../../../lib/analytics';
import { supabase } from '../../../lib/supabase';
import { markAdjustmentSchema } from '../../../lib/validation';
import type {
  ExaminationAttempt,
  ExaminationRegistration,
  ExaminationResult,
  ExaminationWithSettings,
  Question,
  SecurityEvent,
  StudentResponse,
} from '../../../types/database';

interface ResultsEvaluationProps {
  selectedExam: ExaminationWithSettings | null;
  registrations: ExaminationRegistration[];
  attempts: ExaminationAttempt[];
  results: ExaminationResult[];
  questions: Question[];
  responses: StudentResponse[];
  securityEvents: SecurityEvent[];
  onRefresh: () => Promise<void>;
}

export function ResultsEvaluationModule({
  selectedExam,
  registrations,
  attempts,
  results,
  questions,
  responses,
  securityEvents,
  onRefresh,
}: ResultsEvaluationProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'SUBMITTED' | 'AUTO_SUBMITTED' | 'TERMINATED'>('ALL');
  const [minPct, setMinPct] = useState('');
  const [maxPct, setMaxPct] = useState('');
  const [violationOnly, setViolationOnly] = useState(false);

  const [adjustingResult, setAdjustingResult] = useState<ExaminationResult | null>(null);
  const [adjustmentValue, setAdjustmentValue] = useState('0');
  const [adjustmentReason, setAdjustmentReason] = useState('');
  const [adjustError, setAdjustError] = useState<string | null>(null);
  const [savingAdj, setSavingAdj] = useState(false);

  if (!selectedExam) {
    return (
      <div className="rounded-xl border border-dashed border-[#DADCE0] bg-white p-10 text-center text-sm text-[#5F6368]">
        Select an examination to view evaluation results and analytics.
      </div>
    );
  }

  const examRegs = registrations.filter((r) => r.examination_id === selectedExam.id);
  const examAttempts = attempts.filter((a) => a.examination_id === selectedExam.id);
  const examResults = results.filter((r) => r.examination_id === selectedExam.id);
  const passPct = Number(selectedExam.examination_settings?.pass_percentage ?? 40);

  const overall = computeOverallAnalytics({
    passPercentage: passPct,
    registrations: examRegs,
    attempts: examAttempts,
    results: examResults,
  });

  const qAnalysis = computeQuestionAnalysis(questions, examAttempts, responses);

  const filteredResults = examResults.filter((res) => {
    if (statusFilter !== 'ALL' && res.attempt_status !== statusFilter) return false;
    if (minPct !== '' && Number(res.percentage) < Number(minPct)) return false;
    if (maxPct !== '' && Number(res.percentage) > Number(maxPct)) return false;

    const hasViolation =
      res.attempt_status === 'TERMINATED' ||
      securityEvents.some(
        (ev) =>
          ev.attempt_id === res.attempt_id &&
          !['EXAM_SUBMITTED', 'NETWORK_RECONNECTED'].includes(ev.event_type),
      );
    if (violationOnly && !hasViolation) return false;

    const reg = examRegs.find((r) => r.id === res.registration_id);
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      (reg?.registration_number ?? '').toLowerCase().includes(q) ||
      (reg?.student_name ?? '').toLowerCase().includes(q)
    );
  });

  const togglePublishResults = async () => {
    const nextVal = !(selectedExam.examination_settings?.results_published ?? false);
    await supabase
      .from('examination_settings')
      .update({ results_published: nextVal })
      .eq('examination_id', selectedExam.id);
    await onRefresh();
  };

  const openAdjustModal = (res: ExaminationResult) => {
    setAdjustingResult(res);
    setAdjustmentValue(String(res.professor_adjusted_marks ?? 0));
    setAdjustmentReason(res.adjustment_reason ?? '');
    setAdjustError(null);
  };

  const handleSaveAdjustment = async () => {
    if (!adjustingResult) return;
    setAdjustError(null);
    const parsed = markAdjustmentSchema.safeParse({
      adjustment: adjustmentValue,
      reason: adjustmentReason,
    });
    if (!parsed.success) {
      setAdjustError(parsed.error.issues[0]?.message ?? 'Invalid mark adjustment');
      return;
    }

    setSavingAdj(true);
    try {
      const { error } = await supabase.rpc('admin_adjust_marks', {
        p_result_id: adjustingResult.id,
        p_adjustment: parsed.data.adjustment,
        p_reason: parsed.data.reason,
      });
      if (error) throw error;
      setAdjustingResult(null);
      await onRefresh();
    } catch (err) {
      setAdjustError(err instanceof Error ? err.message : 'Unable to save adjustment');
    } finally {
      setSavingAdj(false);
    }
  };

  const isPublished = Boolean(selectedExam.examination_settings?.results_published);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#202124]">Results & Evaluation — {selectedExam.title}</h2>
          <p className="text-sm text-[#5F6368]">
            Automated MCQ scoring, professor mark adjustments (preserving automated score), and question analytics.
          </p>
        </div>
        <button
          type="button"
          onClick={togglePublishResults}
          className={`fg-touch-target inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold ${
            isPublished
              ? 'bg-emerald-600 text-white hover:bg-emerald-700'
              : 'border border-[#DADCE0] bg-white text-[#3C4043] hover:bg-gray-50'
          }`}
        >
          {isPublished ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
          <span>{isPublished ? 'Results Published to Students' : 'Publish Results to Students'}</span>
        </button>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
        {[
          { label: 'Average Score', value: overall.averageScore.toFixed(2) },
          { label: 'Highest Score', value: overall.highestScore.toFixed(2) },
          { label: 'Lowest Score', value: overall.lowestScore.toFixed(2) },
          { label: 'Completion Rate', value: `${overall.completionPercentage.toFixed(1)}%` },
          { label: 'Pass Rate', value: `${overall.passPercentageRate.toFixed(1)}%` },
          { label: 'Terminated', value: overall.totalTerminated },
        ].map((card) => (
          <div key={card.label} className="rounded-xl border border-[#DADCE0] bg-white p-3.5 shadow-xs">
            <p className="text-xs text-[#5F6368]">{card.label}</p>
            <p className="mt-1 text-xl font-bold text-[#202124]">{card.value}</p>
          </div>
        ))}
      </div>

      {/* Search & Filters */}
      <div className="rounded-xl border border-[#DADCE0] bg-white p-4 shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-center">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#5F6368]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Name or reg no..."
            className="fg-touch-target w-full rounded-lg border border-[#DADCE0] pl-9 pr-3 py-2 text-sm"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
          className="fg-touch-target rounded-lg border border-[#DADCE0] px-3 py-2 text-sm bg-white"
        >
          <option value="ALL">All Statuses</option>
          <option value="SUBMITTED">Submitted</option>
          <option value="AUTO_SUBMITTED">Auto-Submitted</option>
          <option value="TERMINATED">Terminated</option>
        </select>
        <input
          type="number"
          value={minPct}
          onChange={(e) => setMinPct(e.target.value)}
          placeholder="Min %"
          className="fg-touch-target rounded-lg border border-[#DADCE0] px-3 py-2 text-sm"
        />
        <input
          type="number"
          value={maxPct}
          onChange={(e) => setMaxPct(e.target.value)}
          placeholder="Max %"
          className="fg-touch-target rounded-lg border border-[#DADCE0] px-3 py-2 text-sm"
        />
        <label className="flex items-center gap-2 text-xs font-medium text-[#3C4043] cursor-pointer">
          <input
            type="checkbox"
            checked={violationOnly}
            onChange={(e) => setViolationOnly(e.target.checked)}
            className="h-4 w-4 accent-[#673AB7]"
          />
          <SlidersHorizontal className="h-3.5 w-3.5" /> Security violations only
        </label>
      </div>

      {/* Results Table */}
      <div className="overflow-x-auto rounded-xl border border-[#DADCE0] bg-white shadow-xs">
        <table className="min-w-full divide-y divide-[#DADCE0] text-sm">
          <thead className="bg-[#FAF9FC] text-left text-xs font-semibold uppercase text-[#5F6368]">
            <tr>
              <th className="px-4 py-3">Student</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Correct / Wrong / Unans</th>
              <th className="px-4 py-3">System Score</th>
              <th className="px-4 py-3">Prof. Adjustment</th>
              <th className="px-4 py-3">Final Marks</th>
              <th className="px-4 py-3">%</th>
              <th className="px-4 py-3 text-right">Adjust</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#DADCE0]">
            {filteredResults.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-[#5F6368]">
                  No evaluation results match your filters.
                </td>
              </tr>
            ) : (
              filteredResults.map((res) => {
                const reg = examRegs.find((r) => r.id === res.registration_id);
                return (
                  <tr key={res.id} className="hover:bg-gray-50/70">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#202124]">{reg?.student_name ?? 'Student'}</p>
                      <p className="text-xs font-mono text-[#5F6368]">{reg?.registration_number}</p>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          res.attempt_status === 'TERMINATED'
                            ? 'bg-red-100 text-red-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {res.attempt_status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-[#3C4043]">
                      {res.correct_answers} / {res.incorrect_answers} / {res.unanswered_questions}
                    </td>
                    <td className="px-4 py-3 font-semibold text-[#3C4043]">
                      {Number(res.system_score).toFixed(2)} / {Number(res.total_possible_marks).toFixed(2)}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#5F6368]">
                      {res.professor_adjusted_marks !== null
                        ? `${Number(res.professor_adjusted_marks) >= 0 ? '+' : ''}${Number(
                            res.professor_adjusted_marks,
                          ).toFixed(2)}`
                        : '—'}
                    </td>
                    <td className="px-4 py-3 font-bold text-[#673AB7]">{Number(res.final_marks).toFixed(2)}</td>
                    <td className="px-4 py-3 font-semibold text-[#202124]">{Number(res.percentage).toFixed(1)}%</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openAdjustModal(res)}
                        className="inline-flex items-center gap-1 rounded border border-[#DADCE0] px-2.5 py-1 text-xs font-medium text-[#3C4043] hover:bg-gray-50"
                      >
                        <Edit3 className="h-3.5 w-3.5" /> Adjust
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Question-wise Analytics */}
      <div className="overflow-x-auto rounded-xl border border-[#DADCE0] bg-white shadow-xs">
        <div className="border-b border-[#DADCE0] px-4 py-3">
          <h3 className="text-sm font-semibold text-[#202124]">Question-wise Accuracy & Distractor Analysis</h3>
        </div>
        <table className="min-w-full divide-y divide-[#DADCE0] text-sm">
          <thead className="bg-[#FAF9FC] text-left text-xs font-semibold uppercase text-[#5F6368]">
            <tr>
              <th className="px-4 py-2.5">Question</th>
              <th className="px-4 py-2.5">Correct</th>
              <th className="px-4 py-2.5">Incorrect</th>
              <th className="px-4 py-2.5">Unanswered</th>
              <th className="px-4 py-2.5">Accuracy</th>
              <th className="px-4 py-2.5">Top Incorrect Choice</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#DADCE0]">
            {qAnalysis.map((qa, idx) => (
              <tr key={qa.questionId}>
                <td className="px-4 py-3 text-xs font-medium text-[#202124] max-w-md">
                  Q{idx + 1}. {qa.questionText}
                </td>
                <td className="px-4 py-3 text-xs font-semibold text-emerald-700">{qa.correctResponses}</td>
                <td className="px-4 py-3 text-xs font-semibold text-red-700">{qa.incorrectResponses}</td>
                <td className="px-4 py-3 text-xs text-[#5F6368]">{qa.unansweredResponses}</td>
                <td className="px-4 py-3 text-xs font-bold text-[#202124]">{qa.accuracyPercentage.toFixed(1)}%</td>
                <td className="px-4 py-3 text-xs text-[#5F6368]">{qa.mostFrequentIncorrectOption ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Professor Mark Adjustment Modal */}
      {adjustingResult && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl border border-[#DADCE0] space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#202124]">Professor Mark Adjustment</h3>
              <button
                type="button"
                onClick={() => setAdjustingResult(null)}
                className="rounded p-1 text-[#5F6368] hover:bg-gray-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-[#5F6368]">
              Automated MCQ Score: <strong>{Number(adjustingResult.system_score).toFixed(2)}</strong> (never overwritten).
              Evaluated {format(new Date(adjustingResult.evaluated_at), 'MMM d, HH:mm')}.
            </p>
            {adjustError && (
              <div className="rounded bg-red-50 p-2.5 text-xs text-red-800 border border-red-200">{adjustError}</div>
            )}
            <div>
              <label className="block text-xs font-semibold text-[#3C4043] mb-1">
                Adjustment Offset (e.g. +2 or -1)
              </label>
              <input
                type="number"
                step="0.25"
                value={adjustmentValue}
                onChange={(e) => setAdjustmentValue(e.target.value)}
                className="fg-touch-target w-full rounded-lg border border-[#DADCE0] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#3C4043] mb-1">Reason for Adjustment *</label>
              <textarea
                rows={2}
                value={adjustmentReason}
                onChange={(e) => setAdjustmentReason(e.target.value)}
                placeholder="e.g., Grace marks awarded for ambiguous Q4 wording"
                className="w-full rounded-lg border border-[#DADCE0] px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdjustingResult(null)}
                className="rounded-lg border border-[#DADCE0] px-4 py-2 text-xs font-medium text-[#3C4043]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingAdj}
                onClick={handleSaveAdjustment}
                className="rounded-lg bg-[#673AB7] px-4 py-2 text-xs font-semibold text-white hover:bg-[#512DA8] disabled:opacity-50"
              >
                {savingAdj ? 'Saving...' : 'Save Adjustment'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
