import { useState, type FormEvent } from 'react';
import { ShieldAlert, Clock, FileText, ArrowRight, AlertCircle } from 'lucide-react';
import { buildStudentVerificationSchema } from '../../lib/validation';

export interface PublicExamInfo {
  id: string;
  share_code: string;
  title: string;
  description: string;
  instructions: string;
  status: string;
  duration_minutes: number;
  start_time: string | null;
  end_time: string | null;
  total_questions: number;
  marks_per_question: number;
  negative_marking_enabled: boolean;
  negative_marks_per_question: number;
  is_available: boolean;
  settings: {
    presentation_mode: 'continuous' | 'section' | 'single_question';
    require_email: boolean;
    allowed_email_domains?: string;
    require_access_code: boolean;
    registration_number_pattern: string;
    publish_results_immediately: boolean;
    results_published: boolean;
    fullscreen_mode: boolean;
    fullscreen_policy: 'log_only' | 'warn' | 'terminate';
    paste_policy: 'log_only' | 'block_and_log' | 'terminate';
    zero_score_on_termination: boolean;
    questions_per_attempt?: number | null;
    seconds_per_question?: number | null;
  };
}

interface StudentVerificationProps {
  exam: PublicExamInfo;
  submitting: boolean;
  serverError: string | null;
  onSubmit: (values: {
    fullName: string;
    registrationNumber: string;
    email?: string;
    accessCode?: string;
  }) => Promise<void>;
}

export function StudentVerificationCard({
  exam,
  submitting,
  serverError,
  onSubmit,
}: StudentVerificationProps) {
  const [fullName, setFullName] = useState('');
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [email, setEmail] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    const schema = buildStudentVerificationSchema({
      requireEmail: exam.settings.require_email,
      requireAccessCode: exam.settings.require_access_code,
      registrationNumberPattern: exam.settings.registration_number_pattern,
      allowedEmailDomains: exam.settings.allowed_email_domains,
    });

    const parsed = schema.safeParse({
      fullName,
      registrationNumber,
      email: email || undefined,
      accessCode: accessCode || undefined,
    });

    if (!parsed.success) {
      setValidationError(parsed.error.issues[0]?.message ?? 'Please check your entered details.');
      return;
    }

    await onSubmit(parsed.data);
  };

  const errorToShow = validationError || serverError;

  return (
    <div className="space-y-4">
      {/* Google Forms-style Title Card */}
      <div className="fg-form-card fg-form-header-accent p-5 sm:p-7">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#673AB7] mb-2">
          <span>FormGuard Assessment</span>
        </div>
        <h1 className="text-2xl sm:text-[28px] font-normal text-[#202124] leading-snug">{exam.title}</h1>
        {exam.description && (
          <p className="mt-2.5 text-sm text-[#3C4043] whitespace-pre-line leading-relaxed">{exam.description}</p>
        )}

        <div className="mt-4 flex flex-wrap gap-3 pt-4 border-t border-[#DADCE0] text-xs text-[#5F6368]">
          <span className="inline-flex items-center gap-1.5">
            <FileText className="h-4 w-4 text-[#673AB7]" /> {exam.total_questions} Questions
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-4 w-4 text-[#673AB7]" /> {exam.duration_minutes} Minutes
          </span>
          {exam.negative_marking_enabled && (
            <span className="text-amber-700 font-medium">
              Negative marking: -{exam.negative_marks_per_question} per wrong answer
            </span>
          )}
        </div>
        <p className="mt-3 text-xs text-red-600">* Indicates required question</p>
      </div>

      {/* Monitoring Disclosure Banner */}
      <div className="fg-form-card p-4 sm:p-5 border-l-4 border-l-[#673AB7] bg-[#FAF8FE]">
        <div className="flex items-start gap-3">
          <ShieldAlert className="h-5 w-5 shrink-0 text-[#673AB7] mt-0.5" />
          <div className="text-xs sm:text-sm text-[#3C4043] space-y-1">
            <p className="font-semibold text-[#202124]">Monitored Online Examination Notice</p>
            <p className="leading-relaxed">
              This assessment uses administrator-controlled admission and active browser security monitoring once you
              begin. Switching tabs, hiding the exam page, or attempting to copy or cut content will immediately
              terminate and lock your attempt.
            </p>
          </div>
        </div>
      </div>

      {/* Student Verification Form Card */}
      <form onSubmit={handleSubmit} className="fg-form-card p-5 sm:p-7 space-y-5">
        <h2 className="text-base font-medium text-[#202124]">Student Verification</h2>

        {errorToShow && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
            <span>{errorToShow}</span>
          </div>
        )}

        <div>
          <label htmlFor="student-fullname" className="block text-sm font-medium text-[#202124] mb-1.5">
            Full Name <span className="text-red-600">*</span>
          </label>
          <input
            id="student-fullname"
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Your full name"
            className="fg-touch-target w-full border-b border-[#DADCE0] bg-transparent py-2.5 text-base text-[#202124] placeholder:text-[#80868B] focus:border-b-2 focus:border-[#673AB7] focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="student-regno" className="block text-sm font-medium text-[#202124] mb-1.5">
            Registration Number <span className="text-red-600">*</span>
          </label>
          <input
            id="student-regno"
            type="text"
            required
            value={registrationNumber}
            onChange={(e) => setRegistrationNumber(e.target.value)}
            placeholder="e.g., 24CS001"
            className="fg-touch-target w-full border-b border-[#DADCE0] bg-transparent py-2.5 text-base uppercase text-[#202124] placeholder:text-[#80868B] placeholder:normal-case focus:border-b-2 focus:border-[#673AB7] focus:outline-none"
          />
        </div>

        {exam.settings.require_email && (
          <div>
            <label htmlFor="student-email" className="block text-sm font-medium text-[#202124] mb-1.5">
              College Email Address <span className="text-red-600">*</span>
            </label>
            <input
              id="student-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={
                exam.settings.allowed_email_domains
                  ? `name@${exam.settings.allowed_email_domains.split(',')[0].trim()}`
                  : 'rollno@college.edu'
              }
              className="fg-touch-target w-full border-b border-[#DADCE0] bg-transparent py-2.5 text-base text-[#202124] placeholder:text-[#80868B] focus:border-b-2 focus:border-[#673AB7] focus:outline-none"
            />
            <p className="mt-1 text-xs text-[#5F6368]">
              Use your official college email address (personal emails such as Gmail/Yahoo are not accepted).
            </p>
          </div>
        )}

        {exam.settings.require_access_code && (
          <div>
            <label htmlFor="student-access-code" className="block text-sm font-medium text-[#202124] mb-1.5">
              Examination Access Code <span className="text-red-600">*</span>
            </label>
            <input
              id="student-access-code"
              type="text"
              required
              value={accessCode}
              onChange={(e) => setAccessCode(e.target.value)}
              placeholder="Enter access code provided by invigilator"
              className="fg-touch-target w-full border-b border-[#DADCE0] bg-transparent py-2.5 text-base text-[#202124] placeholder:text-[#80868B] focus:border-b-2 focus:border-[#673AB7] focus:outline-none"
            />
          </div>
        )}

        <div className="pt-2 flex items-center justify-between gap-4">
          <button
            type="submit"
            disabled={submitting}
            className="fg-touch-target inline-flex items-center justify-center gap-2 rounded-md bg-[#673AB7] px-6 py-2.5 text-sm font-medium text-white shadow-xs hover:bg-[#512DA8] disabled:opacity-60 transition-colors"
          >
            <span>{submitting ? 'Submitting...' : 'Submit & Enter Waiting Room'}</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </form>
    </div>
  );
}
