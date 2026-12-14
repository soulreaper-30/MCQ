import { ShieldAlert, PlayCircle, Clock, FileCheck2 } from 'lucide-react';
import type { PublicExamInfo } from './StudentVerificationCard';

interface InstructionsProps {
  exam: PublicExamInfo;
  studentName: string;
  registrationNumber: string;
  starting: boolean;
  error: string | null;
  onStartExam: () => void;
}

export function StudentInstructionsCard({
  exam,
  studentName,
  registrationNumber,
  starting,
  error,
  onStartExam,
}: InstructionsProps) {
  return (
    <div className="space-y-4">
      <div className="fg-form-card fg-form-header-accent p-5 sm:p-7 space-y-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#673AB7]">Examination Instructions</p>
          <h1 className="mt-1 text-2xl font-normal text-[#202124]">{exam.title}</h1>
          <p className="mt-1 text-xs text-[#5F6368]">
            Candidate: <strong>{studentName}</strong> ({registrationNumber})
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="rounded-lg border border-[#DADCE0] bg-[#FAF9FC] p-3">
            <span className="text-[#5F6368] flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-[#673AB7]" /> Duration
            </span>
            <p className="mt-1 text-sm font-bold text-[#202124]">{exam.duration_minutes} Minutes</p>
          </div>
          <div className="rounded-lg border border-[#DADCE0] bg-[#FAF9FC] p-3">
            <span className="text-[#5F6368] flex items-center gap-1.5">
              <FileCheck2 className="h-3.5 w-3.5 text-[#673AB7]" /> Questions
            </span>
            <p className="mt-1 text-sm font-bold text-[#202124]">{exam.total_questions} MCQs</p>
          </div>
          <div className="rounded-lg border border-[#DADCE0] bg-[#FAF9FC] p-3">
            <span className="text-[#5F6368]">Marking Scheme</span>
            <p className="mt-1 text-sm font-bold text-[#202124]">
              +{exam.marks_per_question} / {exam.negative_marking_enabled ? `-${exam.negative_marks_per_question}` : '0'}
            </p>
          </div>
        </div>

        {exam.instructions && (
          <div className="rounded-lg border border-[#DADCE0] bg-white p-4 text-sm text-[#3C4043] whitespace-pre-line leading-relaxed">
            {exam.instructions}
          </div>
        )}

        <div className="rounded-lg border border-red-200 bg-red-50/70 p-4 space-y-2">
          <div className="flex items-center gap-2 text-red-900 font-semibold text-sm">
            <ShieldAlert className="h-4 w-4 text-red-600 shrink-0" />
            <span>Security & Automatic Termination Policy</span>
          </div>
          <ul className="list-disc pl-5 text-xs text-red-900 space-y-1">
            <li>
              <strong>First detected tab switch or hidden page event</strong> immediately terminates and locks your
              attempt{exam.settings.zero_score_on_termination ? ' with a score of zero' : ''}.
            </li>
            <li>
              <strong>Copy and cut activities</strong> on examination content are detected and trigger immediate
              termination (zero marks).
            </li>
            <li>
              <strong>Leaving window focus more than 3 times</strong> automatically terminates your attempt with zero
              marks.
            </li>
            {exam.settings.fullscreen_mode && (
              <li>
                <strong>Fullscreen mode is enabled</strong> (policy:{' '}
                {exam.settings.fullscreen_policy.replace(/_/g, ' ')}).
              </li>
            )}
            <li>Answers autosave continuously; you can submit once required questions are completed.</li>
          </ul>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>
        )}

        <button
          type="button"
          disabled={starting}
          onClick={onStartExam}
          className="fg-touch-target w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-md bg-[#673AB7] px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-[#512DA8] disabled:opacity-60"
        >
          <PlayCircle className="h-4 w-4" />
          <span>{starting ? 'Initializing Attempt...' : 'Start Examination'}</span>
        </button>
      </div>
    </div>
  );
}
