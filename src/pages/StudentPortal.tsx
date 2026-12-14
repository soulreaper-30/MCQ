import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { AlertCircle, ShieldCheck } from 'lucide-react';
import { SupabaseConfigAlert } from '../components/common/SupabaseConfigAlert';
import { StudentCompletionScreen } from '../components/exam/StudentCompletionScreen';
import { StudentExamRunner } from '../components/exam/StudentExamRunner';
import { StudentInstructionsCard } from '../components/exam/StudentInstructionsCard';
import { StudentVerificationCard, type PublicExamInfo } from '../components/exam/StudentVerificationCard';
import { StudentWaitingRoom } from '../components/exam/StudentWaitingRoom';
import { detectDeviceAndBrowser } from '../lib/deviceInfo';
import { invokeEdgeFunction } from '../lib/supabase';
import type { AdmissionStatus, QuestionSection, StudentQuestion } from '../types/database';

type StudentStage = 'loading' | 'error' | 'verify' | 'waiting' | 'instructions' | 'exam' | 'completed' | 'terminated';

interface StoredWaitingContext {
  waitingToken: string;
  registrationId: string;
  studentName: string;
  registrationNumber: string;
  admissionStatus: AdmissionStatus;
}

export function StudentPortal() {
  const { examId = '' } = useParams<{ examId: string }>();

  const [stage, setStage] = useState<StudentStage>('loading');
  const [exam, setExam] = useState<PublicExamInfo | null>(null);
  const [fatalError, setFatalError] = useState<string | null>(null);

  const [waitingCtx, setWaitingCtx] = useState<StoredWaitingContext | null>(null);
  const [verifySubmitting, setVerifySubmitting] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const [startingExam, setStartingExam] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  const [activeExamData, setActiveExamData] = useState<{
    sessionToken: string;
    attemptId: string;
    startedAtIso: string;
    deadlineAtIso: string;
    serverNowIso: string;
    sections: QuestionSection[];
    questions: StudentQuestion[];
    savedResponses: Array<{ question_id: string; selected_option_id: string | null }>;
    expiredQuestionIds: string[];
  } | null>(null);

  const [completionData, setCompletionData] = useState<{
    mode: 'SUBMITTED' | 'AUTO_SUBMITTED' | 'TERMINATED';
    submittedAt?: string | null;
    resultsPublished?: boolean;
    result?: Record<string, unknown> | null;
  } | null>(null);

  const storageKey = `fg_student_ctx_${examId}`;

  const restoreSessionFromWaitingToken = useCallback(
    async (ctx: StoredWaitingContext) => {
      const { data: statusData } = await invokeEdgeFunction<{
        admissionStatus: AdmissionStatus;
        attemptStatus?: string;
        authorized: boolean;
      }>('student-waiting-status', {
        headers: { 'x-waiting-session': ctx.waitingToken },
        body: {},
      });

      if (!statusData) {
        sessionStorage.removeItem(storageKey);
        setStage('verify');
        return;
      }

      if (statusData.attemptStatus === 'SUBMITTED' || statusData.attemptStatus === 'AUTO_SUBMITTED' || statusData.attemptStatus === 'TERMINATED') {
        const { data: resData } = await invokeEdgeFunction<{
          attempt: { status: 'SUBMITTED' | 'AUTO_SUBMITTED' | 'TERMINATED'; submitted_at: string | null };
          resultsPublished: boolean;
          result: Record<string, unknown> | null;
        }>('student-get-result', {
          headers: { 'x-waiting-session': ctx.waitingToken },
          body: {},
        });
        setCompletionData({
          mode: resData?.attempt.status === 'AUTO_SUBMITTED' ? 'AUTO_SUBMITTED' : 'SUBMITTED',
          submittedAt: resData?.attempt.submitted_at ?? null,
          resultsPublished: resData?.resultsPublished ?? false,
          result: resData?.result ?? null,
        });
        setStage('completed');
        return;
      }

      if (statusData.attemptStatus === 'IN_PROGRESS') {
        // Recover active attempt seamlessly
        const { deviceInfo, browserInfo } = detectDeviceAndBrowser();
        const { data: startData, error } = await invokeEdgeFunction<{
          sessionToken: string;
          attempt: { id: string; started_at: string; deadline_at: string; expired_question_ids?: string[] };
          sections: QuestionSection[];
          questions: StudentQuestion[];
          savedResponses: Array<{ question_id: string; selected_option_id: string | null }>;
          serverNow: string;
        }>('student-start-exam', {
          headers: { 'x-waiting-session': ctx.waitingToken },
          body: { deviceInfo, browserInfo },
        });

        if (startData) {
          setActiveExamData({
            sessionToken: startData.sessionToken,
            attemptId: startData.attempt.id,
            startedAtIso: startData.attempt.started_at,
            deadlineAtIso: startData.attempt.deadline_at,
            serverNowIso: startData.serverNow,
            sections: startData.sections,
            questions: startData.questions,
            savedResponses: startData.savedResponses,
            expiredQuestionIds: startData.attempt.expired_question_ids ?? [],
          });
          setStage('exam');
          return;
        }
        if (error?.code === 'ATTEMPT_TERMINATED' || error?.code === 'ALREADY_SUBMITTED') {
          setCompletionData({ mode: 'SUBMITTED' });
          setStage('completed');
          return;
        }
      }

      setWaitingCtx({ ...ctx, admissionStatus: statusData.admissionStatus });
      setStage('waiting');
    },
    [storageKey],
  );

  useEffect(() => {
    let mounted = true;
    async function init() {
      if (!examId) {
        setFatalError('Invalid examination link.');
        setStage('error');
        return;
      }

      const { data, error } = await invokeEdgeFunction<{ examination: PublicExamInfo }>('student-exam-info', {
        method: 'GET',
        query: { examId },
      });

      if (!mounted) return;
      if (error || !data?.examination) {
        setFatalError(error?.message ?? 'Examination not found.');
        setStage('error');
        return;
      }

      setExam(data.examination);

      // Check existing student session in sessionStorage
      try {
        const raw = sessionStorage.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as StoredWaitingContext;
          setWaitingCtx(parsed);
          await restoreSessionFromWaitingToken(parsed);
          return;
        }
      } catch {
        sessionStorage.removeItem(storageKey);
      }

      setStage('verify');
    }

    void init();
    return () => {
      mounted = false;
    };
  }, [examId, storageKey, restoreSessionFromWaitingToken]);

  const handleVerifySubmit = async (values: {
    fullName: string;
    registrationNumber: string;
    email?: string;
    accessCode?: string;
  }) => {
    if (!exam) return;
    setVerifySubmitting(true);
    setVerifyError(null);

    const { deviceInfo, browserInfo } = detectDeviceAndBrowser();
    const { data, error } = await invokeEdgeFunction<{
      flowState: 'WAITING_ROOM' | 'RECOVER_ATTEMPT' | 'ALREADY_COMPLETED';
      registration: {
        id: string;
        student_name: string;
        registration_number: string;
        admission_status: AdmissionStatus;
      };
      attemptStatus?: 'SUBMITTED' | 'AUTO_SUBMITTED';
      waitingToken: string;
    }>('student-verify', {
      body: {
        examId: exam.id,
        fullName: values.fullName,
        registrationNumber: values.registrationNumber,
        email: values.email,
        accessCode: values.accessCode,
        deviceInfo,
        browserInfo,
      },
    });

    setVerifySubmitting(false);

    if (error) {
      if (error.code === 'ATTEMPT_TERMINATED') {
        setWaitingCtx({
          waitingToken: '',
          registrationId: '',
          studentName: values.fullName,
          registrationNumber: values.registrationNumber,
          admissionStatus: 'APPROVED',
        });
        setCompletionData({ mode: 'SUBMITTED' });
        setStage('completed');
        return;
      }
      setVerifyError(error.message);
      return;
    }

    if (!data) return;

    const ctx: StoredWaitingContext = {
      waitingToken: data.waitingToken,
      registrationId: data.registration.id,
      studentName: data.registration.student_name,
      registrationNumber: data.registration.registration_number,
      admissionStatus: data.registration.admission_status,
    };
    setWaitingCtx(ctx);
    sessionStorage.setItem(storageKey, JSON.stringify(ctx));

    if (data.flowState === 'ALREADY_COMPLETED' || data.flowState === 'RECOVER_ATTEMPT') {
      await restoreSessionFromWaitingToken(ctx);
      return;
    }

    setStage('waiting');
  };

  const handleStartExam = async () => {
    if (!exam || !waitingCtx) return;
    setStartingExam(true);
    setStartError(null);

    if (exam.settings.fullscreen_mode && document.documentElement.requestFullscreen) {
      try {
        await document.documentElement.requestFullscreen();
      } catch {
        // Mobile Safari or blocked gesture — continue cleanly without crashing
      }
    }

    const { deviceInfo, browserInfo } = detectDeviceAndBrowser();
    const { data, error } = await invokeEdgeFunction<{
      sessionToken: string;
      attempt: { id: string; started_at: string; deadline_at: string; expired_question_ids?: string[] };
      sections: QuestionSection[];
      questions: StudentQuestion[];
      savedResponses: Array<{ question_id: string; selected_option_id: string | null }>;
      serverNow: string;
    }>('student-start-exam', {
      headers: { 'x-waiting-session': waitingCtx.waitingToken },
      body: { deviceInfo, browserInfo },
    });

    setStartingExam(false);

    if (error) {
      if (error.code === 'ATTEMPT_TERMINATED' || error.code === 'ALREADY_SUBMITTED') {
        setCompletionData({ mode: 'SUBMITTED' });
        setStage('completed');
        return;
      }
      setStartError(error.message);
      return;
    }

    if (data) {
      setActiveExamData({
        sessionToken: data.sessionToken,
        attemptId: data.attempt.id,
        startedAtIso: data.attempt.started_at,
        deadlineAtIso: data.attempt.deadline_at,
        serverNowIso: data.serverNow,
        sections: data.sections,
        questions: data.questions,
        savedResponses: data.savedResponses,
        expiredQuestionIds: data.attempt.expired_question_ids ?? [],
      });
      setStage('exam');
    }
  };

  return (
    <div className="fg-form-canvas px-3 sm:px-6 py-4 sm:py-8">
      <SupabaseConfigAlert />

      <div className="mx-auto w-full max-w-[720px]">
        {stage === 'loading' && (
          <div className="fg-form-card p-10 text-center space-y-3">
            <div className="mx-auto h-8 w-8 rounded-full border-3 border-[#673AB7] border-t-transparent animate-spin" />
            <p className="text-sm text-[#5F6368]">Loading examination...</p>
          </div>
        )}

        {stage === 'error' && (
          <div className="fg-form-card fg-form-header-accent p-6 sm:p-8 flex items-start gap-3">
            <AlertCircle className="h-6 w-6 text-red-600 shrink-0 mt-0.5" />
            <div>
              <h1 className="text-lg font-semibold text-[#202124]">Examination Unavailable</h1>
              <p className="mt-1 text-sm text-[#5F6368]">{fatalError}</p>
            </div>
          </div>
        )}

        {stage === 'verify' && exam && (
          <StudentVerificationCard
            exam={exam}
            submitting={verifySubmitting}
            serverError={verifyError}
            onSubmit={handleVerifySubmit}
          />
        )}

        {stage === 'waiting' && exam && waitingCtx && (
          <StudentWaitingRoom
            examId={exam.id}
            examTitle={exam.title}
            registrationId={waitingCtx.registrationId}
            studentName={waitingCtx.studentName}
            registrationNumber={waitingCtx.registrationNumber}
            waitingToken={waitingCtx.waitingToken}
            initialStatus={waitingCtx.admissionStatus}
            onApprovedProceed={() => setStage('instructions')}
          />
        )}

        {stage === 'instructions' && exam && waitingCtx && (
          <StudentInstructionsCard
            exam={exam}
            studentName={waitingCtx.studentName}
            registrationNumber={waitingCtx.registrationNumber}
            starting={startingExam}
            error={startError}
            onStartExam={handleStartExam}
          />
        )}

        {stage === 'exam' && exam && waitingCtx && activeExamData && (
          <StudentExamRunner
            exam={exam}
            attemptId={activeExamData.attemptId}
            sessionToken={activeExamData.sessionToken}
            startedAtIso={activeExamData.startedAtIso}
            deadlineAtIso={activeExamData.deadlineAtIso}
            serverNowIso={activeExamData.serverNowIso}
            studentName={waitingCtx.studentName}
            registrationNumber={waitingCtx.registrationNumber}
            sections={activeExamData.sections}
            questions={activeExamData.questions}
            initialResponses={activeExamData.savedResponses}
            initialExpiredQuestionIds={activeExamData.expiredQuestionIds}
            onSubmitted={(payload) => {
              setCompletionData({
                mode: payload.attemptStatus,
                submittedAt: payload.submittedAt,
                resultsPublished: payload.resultsPublished,
                result: payload.result,
              });
              setStage('completed');
            }}
          />
        )}

        {(stage === 'completed' || stage === 'terminated') && exam && completionData && (
          <StudentCompletionScreen
            mode={completionData.mode}
            examTitle={exam.title}
            studentName={waitingCtx?.studentName ?? 'Candidate'}
            registrationNumber={waitingCtx?.registrationNumber ?? '—'}
            submittedAt={completionData.submittedAt}
            resultsPublished={completionData.resultsPublished}
            result={completionData.result}
          />
        )}

        <footer className="mt-6 text-center text-xs text-[#5F6368] flex items-center justify-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5 text-[#673AB7]" />
          <span>Powered by FormGuard Secure Examination Engine</span>
        </footer>
      </div>
    </div>
  );
}
