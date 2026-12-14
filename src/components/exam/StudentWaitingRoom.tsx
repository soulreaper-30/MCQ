import { useEffect, useState, useCallback } from 'react';
import { Clock, CheckCircle2, XCircle, Ban, RefreshCw, ArrowRight } from 'lucide-react';
import { invokeEdgeFunction, isSupabaseConfigured, supabase } from '../../lib/supabase';
import type { AdmissionStatus } from '../../types/database';

interface WaitingRoomProps {
  examId: string;
  examTitle: string;
  registrationId: string;
  studentName: string;
  registrationNumber: string;
  waitingToken: string;
  initialStatus: AdmissionStatus;
  onApprovedProceed: () => void;
}

interface WaitingStatusResponse {
  admissionStatus: AdmissionStatus;
  rejectionReason?: string | null;
  authorized: boolean;
  attemptStatus?: string;
  expiresAt?: string | null;
}

export function StudentWaitingRoom({
  examId,
  examTitle,
  registrationId,
  studentName,
  registrationNumber,
  waitingToken,
  initialStatus,
  onApprovedProceed,
}: WaitingRoomProps) {
  const [status, setStatus] = useState<AdmissionStatus>(initialStatus);
  const [rejectionReason, setRejectionReason] = useState<string | null>(null);
  const [authorized, setAuthorized] = useState(initialStatus === 'APPROVED');
  const [checking, setChecking] = useState(false);

  const fetchServerStatus = useCallback(async () => {
    setChecking(true);
    const { data } = await invokeEdgeFunction<WaitingStatusResponse>('student-waiting-status', {
      method: 'POST',
      headers: { 'x-waiting-session': waitingToken },
      body: {},
    });
    setChecking(false);
    if (data) {
      setStatus(data.admissionStatus);
      setRejectionReason(data.rejectionReason ?? null);
      setAuthorized(data.authorized);
    }
  }, [waitingToken]);

  useEffect(() => {
    void fetchServerStatus();
  }, [fetchServerStatus]);

  // Supabase Realtime broadcast subscription + fallback polling
  useEffect(() => {
    if (!isSupabaseConfigured()) return;

    const chReg = supabase
      .channel(`waiting:${registrationId}`)
      .on('broadcast', { event: 'admission_update' }, () => {
        void fetchServerStatus();
      })
      .subscribe();

    const chExam = supabase
      .channel(`waiting:exam:${examId}`)
      .on('broadcast', { event: 'exam_admission_update' }, () => {
        void fetchServerStatus();
      })
      .subscribe();

    const fallbackInterval = setInterval(() => {
      void fetchServerStatus();
    }, 6000);

    return () => {
      clearInterval(fallbackInterval);
      supabase.removeChannel(chReg);
      supabase.removeChannel(chExam);
    };
  }, [examId, registrationId, fetchServerStatus]);

  return (
    <div className="space-y-4">
      <div className="fg-form-card fg-form-header-accent p-5 sm:p-7 space-y-4">
        <h1 className="text-xl sm:text-2xl font-normal text-[#202124]">{examTitle}</h1>
        <p className="text-sm text-[#3C4043] leading-relaxed">
          Your details have been submitted successfully. Please wait for the administrator to approve your entry.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-[#DADCE0] bg-[#FAF9FC] p-4 text-sm">
          <div>
            <p className="text-xs text-[#5F6368]">Student Name</p>
            <p className="font-semibold text-[#202124]">{studentName}</p>
          </div>
          <div>
            <p className="text-xs text-[#5F6368]">Registration Number</p>
            <p className="font-mono font-semibold text-[#202124]">{registrationNumber}</p>
          </div>
          <div>
            <p className="text-xs text-[#5F6368]">Waiting Status</p>
            <p className="font-medium text-[#202124]">
              {status === 'WAITING' ? 'In Queue — Live Connected' : 'Reviewed'}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#5F6368]">Admission Status</p>
            <span
              className={`mt-0.5 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                status === 'APPROVED'
                  ? 'bg-emerald-100 text-emerald-800'
                  : status === 'WAITING'
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-red-100 text-red-800'
              }`}
            >
              {status}
            </span>
          </div>
        </div>

        {/* Status-specific action card */}
        {status === 'WAITING' && (
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4">
            <div className="flex items-center gap-3">
              <Clock className="h-5 w-5 text-amber-600 animate-pulse shrink-0" />
              <div className="text-xs sm:text-sm text-amber-900">
                <p className="font-semibold">Awaiting Administrator Approval</p>
                <p>This screen updates automatically in real time once the invigilator admits you.</p>
              </div>
            </div>
            <button
              type="button"
              onClick={fetchServerStatus}
              disabled={checking}
              className="fg-touch-target inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} /> Check Now
            </button>
          </div>
        )}

        {status === 'APPROVED' && authorized && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 space-y-3">
            <div className="flex items-center gap-2.5 text-emerald-900">
              <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
              <p className="text-sm font-semibold">Admission Approved! You may now review instructions and begin.</p>
            </div>
            <button
              type="button"
              onClick={onApprovedProceed}
              className="fg-touch-target w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-md bg-[#673AB7] px-6 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-[#512DA8]"
            >
              <span>Proceed to Examination Instructions</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        )}

        {status === 'REJECTED' && (
          <div className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900">
            <XCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Entry Request Rejected</p>
              <p className="text-xs mt-1">{rejectionReason || 'Please contact the examination administrator.'}</p>
            </div>
          </div>
        )}

        {(status === 'REVOKED' || status === 'EXPIRED') && (
          <div className="flex items-start gap-3 rounded-lg border border-orange-200 bg-orange-50 p-4 text-sm text-orange-900">
            <Ban className="h-5 w-5 text-orange-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">
                Admission {status === 'REVOKED' ? 'Revoked' : 'Expired'}
              </p>
              <p className="text-xs mt-1">
                Your admission authorization is no longer active. Please contact the examination administrator.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
