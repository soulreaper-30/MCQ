import { CheckCircle2, ShieldX, Lock } from 'lucide-react';

interface CompletionScreenProps {
  mode: 'SUBMITTED' | 'AUTO_SUBMITTED' | 'TERMINATED';
  examTitle: string;
  studentName: string;
  registrationNumber: string;
  submittedAt?: string | null;
  resultsPublished?: boolean;
  result?: Record<string, unknown> | null;
}

export function StudentCompletionScreen({
  mode,
  examTitle,
  studentName,
  registrationNumber,
  submittedAt,
  resultsPublished,
  result,
}: CompletionScreenProps) {
  if (mode === 'TERMINATED') {
    return (
      <div className="fg-form-card border-t-[10px] border-t-red-600 p-6 sm:p-8 space-y-5">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-600">
            <ShieldX className="h-6 w-6" />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl sm:text-2xl font-semibold text-[#202124]">
              Your examination has been terminated.
            </h1>
            <p className="text-sm font-medium text-red-700">Reason: Examination security violation.</p>
            <p className="text-sm text-[#5F6368]">
              Your attempt has been locked. Please contact the examination administrator.
            </p>
          </div>
        </div>

        <div className="rounded-lg border border-[#DADCE0] bg-[#FAF9FC] p-4 text-xs sm:text-sm space-y-1">
          <p>
            <span className="text-[#5F6368]">Examination:</span> <strong>{examTitle}</strong>
          </p>
          <p>
            <span className="text-[#5F6368]">Student:</span> <strong>{studentName}</strong> ({registrationNumber})
          </p>
          <p className="flex items-center gap-1.5 text-red-700 font-medium pt-1">
            <Lock className="h-3.5 w-3.5" /> Attempt Locked
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="fg-form-card fg-form-header-accent p-6 sm:p-8 space-y-5">
      <div className="flex items-start gap-3.5">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
          <CheckCircle2 className="h-6 w-6" />
        </div>
        <div>
          <h1 className="text-xl sm:text-2xl font-normal text-[#202124]">{examTitle}</h1>
          <p className="mt-1 text-sm text-[#3C4043]">
            {mode === 'AUTO_SUBMITTED'
              ? 'Time expired and your recorded responses were automatically submitted.'
              : 'Your response has been recorded successfully.'}
          </p>
          {submittedAt && (
            <p className="mt-1 text-xs text-[#5F6368]">
              Recorded at {new Date(submittedAt).toLocaleString()}
            </p>
          )}
        </div>
      </div>

      <div className="rounded-lg border border-[#DADCE0] bg-[#FAF9FC] p-4 text-sm space-y-1">
        <p>
          <span className="text-[#5F6368]">Candidate:</span> <strong>{studentName}</strong>
        </p>
        <p>
          <span className="text-[#5F6368]">Registration Number:</span>{' '}
          <strong className="font-mono">{registrationNumber}</strong>
        </p>
      </div>

      {resultsPublished && result ? (
        <div className="rounded-lg border border-[#673AB7]/30 bg-[#FAF8FE] p-5 space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#673AB7]">Published Score Summary</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
            <div className="rounded-lg bg-white border border-[#DADCE0] p-3">
              <p className="text-xs text-[#5F6368]">Final Marks</p>
              <p className="text-lg font-bold text-[#673AB7]">
                {String(result.final_marks ?? 0)} / {String(result.total_possible_marks ?? 0)}
              </p>
            </div>
            <div className="rounded-lg bg-white border border-[#DADCE0] p-3">
              <p className="text-xs text-[#5F6368]">Percentage</p>
              <p className="text-lg font-bold text-[#202124]">{String(result.percentage ?? 0)}%</p>
            </div>
            <div className="rounded-lg bg-white border border-[#DADCE0] p-3">
              <p className="text-xs text-[#5F6368]">Correct</p>
              <p className="text-lg font-bold text-emerald-700">{String(result.correct_answers ?? 0)}</p>
            </div>
            <div className="rounded-lg bg-white border border-[#DADCE0] p-3">
              <p className="text-xs text-[#5F6368]">Unanswered</p>
              <p className="text-lg font-bold text-[#5F6368]">{String(result.unanswered_questions ?? 0)}</p>
            </div>
          </div>
        </div>
      ) : (
        <p className="text-xs text-[#5F6368]">
          Your responses are securely stored. Results will be shared by your examination administrator.
        </p>
      )}
    </div>
  );
}
