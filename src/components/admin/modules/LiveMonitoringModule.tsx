import { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { Activity, Eye, ShieldAlert, Clock, CheckCircle2, X, RotateCcw } from 'lucide-react';
import { computeRemainingSeconds, formatCountdown } from '../../../lib/examEngine';
import { supabase } from '../../../lib/supabase';
import type {
  ExaminationAttempt,
  ExaminationRegistration,
  ExaminationWithSettings,
  Question,
  SecurityEvent,
  StudentResponse,
} from '../../../types/database';

interface LiveMonitoringProps {
  selectedExam: ExaminationWithSettings | null;
  registrations: ExaminationRegistration[];
  attempts: ExaminationAttempt[];
  questions: Question[];
  responses: StudentResponse[];
  securityEvents: SecurityEvent[];
  onRefresh: () => Promise<void>;
}

export function LiveMonitoringModule({
  selectedExam,
  registrations,
  attempts,
  questions,
  responses,
  securityEvents,
  onRefresh,
}: LiveMonitoringProps) {
  const [inspectAttemptId, setInspectAttemptId] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [resetting, setResetting] = useState(false);

  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, []);

  if (!selectedExam) {
    return (
      <div className="rounded-xl border border-dashed border-[#DADCE0] bg-white p-10 text-center text-sm text-[#5F6368]">
        Select an examination to monitor live student attempts.
      </div>
    );
  }

  const examRegs = registrations.filter((r) => r.examination_id === selectedExam.id);
  const examAttempts = attempts.filter((a) => a.examination_id === selectedExam.id && !a.is_reset_archived);
  const examEvents = securityEvents.filter((ev) => ev.examination_id === selectedExam.id).slice(0, 40);

  const waitingCount = examRegs.filter((r) => r.admission_status === 'WAITING').length;
  const approvedCount = examRegs.filter((r) => r.admission_status === 'APPROVED').length;
  const activeCount = examAttempts.filter((a) => a.status === 'IN_PROGRESS').length;
  const completedCount = examAttempts.filter((a) => a.status === 'SUBMITTED' || a.status === 'AUTO_SUBMITTED').length;
  const terminatedCount = examAttempts.filter((a) => a.status === 'TERMINATED').length;

  const inspectedAttempt = examAttempts.find((a) => a.id === inspectAttemptId) ?? null;
  const inspectedReg = inspectedAttempt
    ? examRegs.find((r) => r.id === inspectedAttempt.registration_id) ?? null
    : null;
  const inspectedResponses = inspectedAttempt
    ? responses.filter((r) => r.attempt_id === inspectedAttempt.id && r.selected_option_id !== null)
    : [];
  const inspectedEvents = inspectedAttempt
    ? securityEvents.filter((ev) => ev.attempt_id === inspectedAttempt.id)
    : [];

  const handleResetAttempt = async (regId: string) => {
    setResetting(true);
    try {
      await supabase.rpc('admin_reset_attempt', {
        p_registration_id: regId,
        p_reason: 'Administrator reset from live monitoring console',
      });
      setInspectAttemptId(null);
      await onRefresh();
    } finally {
      setResetting(false);
    }
  };

  void tick;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-bold text-[#202124]">Live Examination Monitoring — {selectedExam.title}</h2>
        <p className="text-sm text-[#5F6368]">
          Real-time attempt progress and security events (answer keys are never exposed in monitoring views).
        </p>
      </div>

      {/* Live Status Counters */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: 'Waiting', count: waitingCount, cls: 'bg-amber-50 text-amber-800 border-amber-200' },
          { label: 'Approved', count: approvedCount, cls: 'bg-blue-50 text-blue-800 border-blue-200' },
          { label: 'Active Now', count: activeCount, cls: 'bg-purple-50 text-[#673AB7] border-purple-200' },
          { label: 'Completed', count: completedCount, cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
          { label: 'Terminated', count: terminatedCount, cls: 'bg-red-50 text-red-800 border-red-200' },
        ].map((item) => (
          <div key={item.label} className={`rounded-xl border p-4 ${item.cls}`}>
            <p className="text-xs font-semibold uppercase tracking-wide">{item.label}</p>
            <p className="mt-1 text-2xl font-bold">{item.count}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Live Attempts Table */}
        <div className="lg:col-span-2 overflow-x-auto rounded-xl border border-[#DADCE0] bg-white shadow-xs">
          <div className="border-b border-[#DADCE0] px-4 py-3 flex items-center gap-2">
            <Activity className="h-4 w-4 text-[#673AB7]" />
            <h3 className="text-sm font-semibold text-[#202124]">Live Student Attempts</h3>
          </div>
          <table className="min-w-full divide-y divide-[#DADCE0] text-sm">
            <thead className="bg-[#FAF9FC] text-left text-xs font-semibold uppercase text-[#5F6368]">
              <tr>
                <th className="px-4 py-2.5">Student</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Progress</th>
                <th className="px-4 py-2.5">Remaining</th>
                <th className="px-4 py-2.5 text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DADCE0]">
              {examAttempts.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-[#5F6368]">
                    No active or completed attempts yet.
                  </td>
                </tr>
              ) : (
                examAttempts.map((att) => {
                  const reg = examRegs.find((r) => r.id === att.registration_id);
                  const ansCount = responses.filter(
                    (r) => r.attempt_id === att.id && r.selected_option_id !== null,
                  ).length;
                  const remaining =
                    att.status === 'IN_PROGRESS' ? computeRemainingSeconds(att.deadline_at) : 0;

                  return (
                    <tr key={att.id} className="hover:bg-gray-50/70">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#202124]">{reg?.student_name ?? 'Student'}</p>
                        <p className="text-xs font-mono text-[#5F6368]">{reg?.registration_number}</p>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            att.status === 'IN_PROGRESS'
                              ? 'bg-purple-100 text-[#673AB7]'
                              : att.status === 'TERMINATED'
                              ? 'bg-red-100 text-red-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {att.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-[#3C4043]">
                        {ansCount} / {questions.length}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-[#3C4043]">
                        {att.status === 'IN_PROGRESS' ? formatCountdown(remaining) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setInspectAttemptId(att.id)}
                          className="inline-flex items-center gap-1 rounded border border-[#DADCE0] px-2.5 py-1 text-xs font-medium text-[#3C4043] hover:bg-gray-50"
                        >
                          <Eye className="h-3.5 w-3.5" /> View
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Live Security Events Feed */}
        <div className="rounded-xl border border-[#DADCE0] bg-white shadow-xs flex flex-col">
          <div className="border-b border-[#DADCE0] px-4 py-3 flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-red-600" />
            <h3 className="text-sm font-semibold text-[#202124]">Live Security Feed</h3>
          </div>
          <div className="divide-y divide-[#DADCE0] max-h-[420px] overflow-y-auto">
            {examEvents.length === 0 ? (
              <p className="p-6 text-center text-xs text-[#5F6368]">No security events recorded.</p>
            ) : (
              examEvents.map((ev) => {
                const reg = examRegs.find((r) => r.student_id === ev.student_id);
                return (
                  <div key={ev.id} className="p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-semibold ${
                          ev.enforcement_outcome === 'TERMINATED' ? 'text-red-700' : 'text-[#202124]'
                        }`}
                      >
                        {ev.event_type}
                      </span>
                      <span className="text-[#5F6368]">
                        {format(new Date(ev.server_timestamp), 'HH:mm:ss')}
                      </span>
                    </div>
                    <p className="text-[#5F6368]">
                      {reg?.student_name ?? 'Student'} ({reg?.registration_number ?? ev.student_id.slice(0, 8)}) ·{' '}
                      {ev.enforcement_outcome}
                    </p>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Individual Student Attempt Inspector Modal */}
      {inspectedAttempt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl border border-[#DADCE0] space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-bold text-[#202124]">
                  {inspectedReg?.student_name ?? 'Student Attempt'}
                </h3>
                <p className="text-xs font-mono text-[#5F6368]">{inspectedReg?.registration_number}</p>
              </div>
              <button
                type="button"
                onClick={() => setInspectAttemptId(null)}
                className="rounded p-1 text-[#5F6368] hover:bg-gray-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg bg-[#FAF9FC] p-3 border border-[#DADCE0]">
                <span className="text-[#5F6368]">Current Status</span>
                <p className="mt-1 font-bold text-[#202124]">{inspectedAttempt.status}</p>
              </div>
              <div className="rounded-lg bg-[#FAF9FC] p-3 border border-[#DADCE0]">
                <span className="text-[#5F6368]">Answer Progress</span>
                <p className="mt-1 font-bold text-[#202124]">
                  {inspectedResponses.length} / {questions.length} answered
                </p>
              </div>
              <div className="rounded-lg bg-[#FAF9FC] p-3 border border-[#DADCE0]">
                <span className="text-[#5F6368] flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" /> Start Time
                </span>
                <p className="mt-1 font-semibold text-[#202124]">
                  {format(new Date(inspectedAttempt.started_at), 'HH:mm:ss')}
                </p>
              </div>
              <div className="rounded-lg bg-[#FAF9FC] p-3 border border-[#DADCE0]">
                <span className="text-[#5F6368] flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Last Saved Answer
                </span>
                <p className="mt-1 font-semibold text-[#202124]">
                  {inspectedAttempt.last_saved_at
                    ? format(new Date(inspectedAttempt.last_saved_at), 'HH:mm:ss')
                    : 'None yet'}
                </p>
              </div>
            </div>

            {inspectedAttempt.termination_reason && (
              <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                <strong>Termination Reason:</strong> {inspectedAttempt.termination_reason}
              </div>
            )}

            <div>
              <h4 className="text-xs font-semibold uppercase text-[#5F6368] mb-2">
                Security Events ({inspectedEvents.length})
              </h4>
              <div className="max-h-40 overflow-y-auto divide-y divide-[#DADCE0] rounded-lg border border-[#DADCE0]">
                {inspectedEvents.length === 0 ? (
                  <p className="p-3 text-xs text-[#5F6368]">No security events for this attempt.</p>
                ) : (
                  inspectedEvents.map((ev) => (
                    <div key={ev.id} className="px-3 py-2 text-xs flex justify-between">
                      <span className="font-medium text-[#202124]">{ev.event_type}</span>
                      <span className="text-[#5F6368]">
                        {format(new Date(ev.server_timestamp), 'HH:mm:ss')} · {ev.enforcement_outcome}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {inspectedReg && inspectedAttempt.status === 'TERMINATED' && (
              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  disabled={resetting}
                  onClick={() => handleResetAttempt(inspectedReg.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#673AB7] px-4 py-2 text-xs font-semibold text-white hover:bg-[#512DA8] disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {resetting ? 'Resetting...' : 'Reset Attempt & Preserve Audit History'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
