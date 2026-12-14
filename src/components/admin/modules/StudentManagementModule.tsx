import { useState } from 'react';
import { format } from 'date-fns';
import { Search, RotateCcw, Trash2 } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { ConfirmDialog } from '../../common/ConfirmDialog';
import type {
  ExaminationAttempt,
  ExaminationRegistration,
  ExaminationWithSettings,
} from '../../../types/database';

interface StudentManagementProps {
  selectedExam: ExaminationWithSettings | null;
  registrations: ExaminationRegistration[];
  attempts: ExaminationAttempt[];
  onRefresh: () => Promise<void>;
}

export function StudentManagementModule({
  selectedExam,
  registrations,
  attempts,
  onRefresh,
}: StudentManagementProps) {
  const [search, setSearch] = useState('');
  const [resetTarget, setResetTarget] = useState<ExaminationRegistration | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ExaminationRegistration | null>(null);
  const resetReason = 'Genuine device/network interruption verified by administrator';
  const [processing, setProcessing] = useState(false);

  const examRegs = selectedExam
    ? registrations.filter((r) => r.examination_id === selectedExam.id)
    : registrations;

  const filtered = examRegs.filter((r) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      r.registration_number.toLowerCase().includes(q) ||
      r.student_name.toLowerCase().includes(q) ||
      (r.student_email ?? '').toLowerCase().includes(q)
    );
  });

  const handleResetEligibility = async () => {
    if (!resetTarget) return;
    setProcessing(true);
    try {
      const { error } = await supabase.rpc('admin_reset_attempt', {
        p_registration_id: resetTarget.id,
        p_reason: resetReason,
      });
      if (error) throw error;
      setResetTarget(null);
      await onRefresh();
    } finally {
      setProcessing(false);
    }
  };

  const handleDeleteRegistration = async () => {
    if (!deleteTarget) return;
    setProcessing(true);
    try {
      const { error } = await supabase.rpc('admin_delete_registration', {
        p_registration_id: deleteTarget.id,
      });
      if (error) throw error;
      setDeleteTarget(null);
      await onRefresh();
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#202124]">Student Management</h2>
          <p className="text-sm text-[#5F6368]">
            Manage verified student registrations and authorized eligibility resets (audit history is always preserved).
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#5F6368]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, reg no, or email..."
            className="fg-touch-target w-full rounded-lg border border-[#DADCE0] bg-white pl-9 pr-3 py-2 text-sm"
          />
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-[#DADCE0] bg-white shadow-xs">
        <table className="min-w-full divide-y divide-[#DADCE0] text-sm">
          <thead className="bg-[#FAF9FC] text-left text-xs font-semibold uppercase tracking-wider text-[#5F6368]">
            <tr>
              <th className="px-4 py-3">Student</th>
              <th className="px-4 py-3">Reg. Number</th>
              <th className="px-4 py-3">Admission</th>
              <th className="px-4 py-3">Attempt Status</th>
              <th className="px-4 py-3">Resets</th>
              <th className="px-4 py-3">Registered</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#DADCE0]">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-[#5F6368]">
                  No student records match your search.
                </td>
              </tr>
            ) : (
              filtered.map((reg) => {
                const activeAttempt = attempts.find(
                  (a) => a.registration_id === reg.id && !a.is_reset_archived,
                );
                return (
                  <tr key={reg.id} className="hover:bg-gray-50/70">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#202124]">{reg.student_name}</p>
                      <p className="text-xs text-[#5F6368]">{reg.student_email ?? 'No email'}</p>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-[#3C4043]">
                      {reg.registration_number}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-semibold text-[#3C4043]">
                        {reg.admission_status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-xs font-medium text-[#3C4043]">
                        {activeAttempt ? activeAttempt.status : 'Not Started'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#5F6368]">{reg.eligibility_reset_count}</td>
                    <td className="px-4 py-3 text-xs text-[#5F6368]">
                      {format(new Date(reg.registered_at), 'MMM d, HH:mm')}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setResetTarget(reg)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#DADCE0] px-2.5 py-1.5 text-xs font-medium text-[#3C4043] hover:bg-gray-100"
                        >
                          <RotateCcw className="h-3.5 w-3.5" /> Reset Eligibility
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(reg)}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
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
        open={Boolean(resetTarget)}
        title="Reset Student Eligibility?"
        description={`This archives the previous attempt for ${resetTarget?.student_name ?? ''} (${
          resetTarget?.registration_number ?? ''
        }) while preserving all original audit logs and security events, and returns the student to WAITING status. Reason: "${resetReason}"`}
        confirmLabel="Confirm Reset"
        variant="danger"
        isLoading={processing}
        onConfirm={handleResetEligibility}
        onCancel={() => setResetTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Registration Request?"
        description={`This permanently deletes the registration request for ${deleteTarget?.student_name ?? ''} (${
          deleteTarget?.registration_number ?? ''
        }) and any associated attempt records for this examination.`}
        confirmLabel="Delete Request"
        variant="danger"
        isLoading={processing}
        onConfirm={handleDeleteRegistration}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
