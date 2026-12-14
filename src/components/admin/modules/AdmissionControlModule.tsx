import { useState } from 'react';
import { format } from 'date-fns';
import {
  UserCheck,
  UserX,
  Users,
  Search,
  Ban,
  Lock,
  Smartphone,
  CheckCircle2,
  AlertCircle,
  Trash2,
} from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { ConfirmDialog } from '../../common/ConfirmDialog';
import type {
  AdmissionStatus,
  ExaminationAttempt,
  ExaminationRegistration,
  ExaminationWithSettings,
} from '../../../types/database';

interface AdmissionControlProps {
  selectedExam: ExaminationWithSettings | null;
  registrations: ExaminationRegistration[];
  attempts: ExaminationAttempt[];
  onRefresh: () => Promise<void>;
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'object' && err !== null && 'message' in err) {
    return String((err as { message: unknown }).message);
  }
  return fallback;
}

async function notifyWaitingRoomChannel(registrationId: string, examId: string, status: AdmissionStatus) {
  try {
    const ch1 = supabase.channel(`waiting:${registrationId}`);
    await ch1.send({ type: 'broadcast', event: 'admission_update', payload: { registrationId, status } });
    supabase.removeChannel(ch1);

    const ch2 = supabase.channel(`waiting:exam:${examId}`);
    await ch2.send({ type: 'broadcast', event: 'exam_admission_update', payload: { examId, status } });
    supabase.removeChannel(ch2);
  } catch {
    // Non-blocking realtime signal; waiting room also validates via Edge Function
  }
}

export function AdmissionControlModule({
  selectedExam,
  registrations,
  attempts,
  onRefresh,
}: AdmissionControlProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | AdmissionStatus>('ALL');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ExaminationRegistration | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  if (!selectedExam) {
    return (
      <div className="rounded-xl border border-dashed border-[#DADCE0] bg-white p-10 text-center text-sm text-[#5F6368]">
        Select an examination to manage student admissions.
      </div>
    );
  }

  const examRegs = registrations.filter((r) => r.examination_id === selectedExam.id);
  const waitingRegs = examRegs.filter((r) => r.admission_status === 'WAITING');

  const filtered = examRegs.filter((r) => {
    if (statusFilter !== 'ALL' && r.admission_status !== statusFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      r.registration_number.toLowerCase().includes(q) ||
      r.student_name.toLowerCase().includes(q)
    );
  });

  const handleAdmitOne = async (reg: ExaminationRegistration) => {
    setBusyId(reg.id);
    setBanner(null);
    try {
      const { error } = await supabase.rpc('admin_admit_registration', { p_registration_id: reg.id });
      if (error) throw error;
      await notifyWaitingRoomChannel(reg.id, selectedExam.id, 'APPROVED');
      setBanner({ type: 'success', text: `Admitted ${reg.student_name} (${reg.registration_number}).` });
      await onRefresh();
    } catch (err) {
      setBanner({ type: 'error', text: getErrorMessage(err, 'Admission failed') });
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectOne = async (reg: ExaminationRegistration) => {
    setBusyId(reg.id);
    setBanner(null);
    try {
      const { error } = await supabase.rpc('admin_reject_registration', {
        p_registration_id: reg.id,
        p_reason: 'Rejected by examination administrator',
      });
      if (error) throw error;
      await notifyWaitingRoomChannel(reg.id, selectedExam.id, 'REJECTED');
      setBanner({ type: 'success', text: `Rejected ${reg.student_name}.` });
      await onRefresh();
    } catch (err) {
      setBanner({ type: 'error', text: getErrorMessage(err, 'Rejection failed') });
    } finally {
      setBusyId(null);
    }
  };

  const handleRevokeOne = async (reg: ExaminationRegistration) => {
    setBusyId(reg.id);
    setBanner(null);
    try {
      const { error } = await supabase.rpc('admin_revoke_admission', { p_registration_id: reg.id });
      if (error) throw error;
      await notifyWaitingRoomChannel(reg.id, selectedExam.id, 'REVOKED');
      setBanner({ type: 'success', text: `Revoked unused admission for ${reg.registration_number}.` });
      await onRefresh();
    } catch (err) {
      setBanner({ type: 'error', text: getErrorMessage(err, 'Revocation failed') });
    } finally {
      setBusyId(null);
    }
  };

  const handleAdmitAll = async () => {
    setBulkBusy(true);
    setBanner(null);
    try {
      const { data: count, error } = await supabase.rpc('admin_admit_all_waiting', {
        p_examination_id: selectedExam.id,
      });
      if (error) throw error;
      const ch = supabase.channel(`waiting:exam:${selectedExam.id}`);
      await ch.send({ type: 'broadcast', event: 'exam_admission_update', payload: { examId: selectedExam.id, status: 'APPROVED' } });
      supabase.removeChannel(ch);
      setBanner({ type: 'success', text: `Admitted ${count ?? 0} verified waiting student(s).` });
      await onRefresh();
    } catch (err) {
      setBanner({ type: 'error', text: getErrorMessage(err, 'Bulk admission failed') });
    } finally {
      setBulkBusy(false);
    }
  };

  const handleCloseAdmission = async () => {
    setBulkBusy(true);
    setBanner(null);
    try {
      const { error } = await supabase.rpc('admin_close_admission', { p_examination_id: selectedExam.id });
      if (error) throw error;
      setBanner({ type: 'success', text: 'Admissions closed for this examination.' });
      await onRefresh();
    } catch (err) {
      setBanner({ type: 'error', text: getErrorMessage(err, 'Failed to close admission') });
    } finally {
      setBulkBusy(false);
    }
  };

  const handleDeleteRegistration = async () => {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    setBanner(null);
    try {
      const { error } = await supabase.rpc('admin_delete_registration', {
        p_registration_id: deleteTarget.id,
      });
      if (error) throw error;
      await notifyWaitingRoomChannel(deleteTarget.id, selectedExam.id, 'REVOKED');
      setBanner({
        type: 'success',
        text: `Deleted registration request for ${deleteTarget.student_name} (${deleteTarget.registration_number}).`,
      });
      setDeleteTarget(null);
      await onRefresh();
    } catch (err) {
      setBanner({ type: 'error', text: getErrorMessage(err, 'Failed to delete registration request') });
    } finally {
      setBusyId(null);
    }
  };

  const statusPill = (status: AdmissionStatus) => {
    const cls: Record<AdmissionStatus, string> = {
      WAITING: 'bg-amber-100 text-amber-800',
      APPROVED: 'bg-emerald-100 text-emerald-800',
      REJECTED: 'bg-red-100 text-red-800',
      REVOKED: 'bg-orange-100 text-orange-800',
      EXPIRED: 'bg-gray-200 text-gray-700',
    };
    return (
      <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${cls[status]}`}>
        {status}
      </span>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#202124]">Admission Control — {selectedExam.title}</h2>
          <p className="text-sm text-[#5F6368]">
            {waitingRegs.length} waiting · {examRegs.filter((r) => r.admission_status === 'APPROVED').length} approved ·
            Live Realtime updates enabled
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={bulkBusy || waitingRegs.length === 0}
            onClick={handleAdmitAll}
            className="fg-touch-target inline-flex items-center gap-1.5 rounded-lg bg-[#673AB7] px-4 py-2 text-xs font-semibold text-white hover:bg-[#512DA8] disabled:opacity-50"
          >
            <Users className="h-4 w-4" /> Admit All Waiting ({waitingRegs.length})
          </button>
          <button
            type="button"
            disabled={bulkBusy || selectedExam.status === 'admission_closed'}
            onClick={handleCloseAdmission}
            className="fg-touch-target inline-flex items-center gap-1.5 rounded-lg border border-orange-300 bg-orange-50 px-3.5 py-2 text-xs font-semibold text-orange-800 hover:bg-orange-100 disabled:opacity-50"
          >
            <Lock className="h-4 w-4" /> Close Admission
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`flex items-center gap-2 rounded-lg border p-3 text-sm ${
            banner.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-900'
          }`}
        >
          {banner.type === 'success' ? <CheckCircle2 className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
          <span>{banner.text}</span>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(['ALL', 'WAITING', 'APPROVED', 'REJECTED', 'REVOKED', 'EXPIRED'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                statusFilter === st
                  ? 'bg-[#673AB7] text-white'
                  : 'bg-white border border-[#DADCE0] text-[#3C4043] hover:bg-gray-50'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#5F6368]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search registration no..."
            className="fg-touch-target w-full rounded-lg border border-[#DADCE0] bg-white pl-9 pr-3 py-2 text-sm"
          />
        </div>
      </div>

      {/* Live Queue Table */}
      <div className="overflow-x-auto rounded-xl border border-[#DADCE0] bg-white shadow-xs">
        <table className="min-w-full divide-y divide-[#DADCE0] text-sm">
          <thead className="bg-[#FAF9FC] text-left text-xs font-semibold uppercase tracking-wider text-[#5F6368]">
            <tr>
              <th className="px-4 py-3">Student Name</th>
              <th className="px-4 py-3">Reg. Number</th>
              <th className="px-4 py-3">Registration Time</th>
              <th className="px-4 py-3">Admission Status</th>
              <th className="px-4 py-3">Device / Browser</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#DADCE0]">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-[#5F6368]">
                  No students in this admission view.
                </td>
              </tr>
            ) : (
              filtered.map((reg) => {
                const hasAttempt = attempts.some(
                  (a) => a.registration_id === reg.id && !a.is_reset_archived,
                );
                const busy = busyId === reg.id;
                return (
                  <tr key={reg.id} className="hover:bg-gray-50/70">
                    <td className="px-4 py-3 font-semibold text-[#202124]">{reg.student_name}</td>
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-[#3C4043]">
                      {reg.registration_number}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#5F6368]">
                      {format(new Date(reg.registered_at), 'MMM d, HH:mm:ss')}
                    </td>
                    <td className="px-4 py-3">{statusPill(reg.admission_status)}</td>
                    <td className="px-4 py-3 text-xs text-[#5F6368]">
                      <div className="flex items-center gap-1.5">
                        <Smartphone className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          {reg.device_info ?? 'Unknown'} · {reg.browser_info ?? 'Unknown'}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        {reg.admission_status !== 'APPROVED' && !hasAttempt && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleAdmitOne(reg)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            <UserCheck className="h-3.5 w-3.5" /> Admit
                          </button>
                        )}
                        {reg.admission_status === 'WAITING' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleRejectOne(reg)}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                          >
                            <UserX className="h-3.5 w-3.5" /> Reject
                          </button>
                        )}
                        {reg.admission_status === 'APPROVED' && !hasAttempt && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleRevokeOne(reg)}
                            className="inline-flex items-center gap-1 rounded-lg border border-orange-200 bg-orange-50 px-2.5 py-1.5 text-xs font-semibold text-orange-800 hover:bg-orange-100 disabled:opacity-50"
                          >
                            <Ban className="h-3.5 w-3.5" /> Revoke
                          </button>
                        )}
                        {hasAttempt && (
                          <span className="text-xs font-medium text-[#5F6368] px-2 py-1">Exam Started</span>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setDeleteTarget(reg)}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Registration Request?"
        description={`This permanently deletes the registration request for ${deleteTarget?.student_name ?? ''} (${
          deleteTarget?.registration_number ?? ''
        }) along with any associated attempt/result records for this examination. The student will be able to submit a new registration request afterward.`}
        confirmLabel="Delete Request"
        variant="danger"
        isLoading={Boolean(deleteTarget && busyId === deleteTarget.id)}
        onConfirm={handleDeleteRegistration}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
