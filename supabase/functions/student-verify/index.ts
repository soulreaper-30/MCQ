import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { createServiceClient, sha256Hex, signStudentToken } from '../_shared/token.ts';

interface VerifyRequest {
  name?: string;
  email: string;
  registerNumber?: string;
  examId?: string;
  otpCode?: string;
  requestOtp?: boolean;
  checkOnly?: boolean;
}

const DEFAULT_EXAM_ID = '11111111-1111-4111-8111-111111111101';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Lightweight per-isolate sliding-window rate limiter for abuse protection
const requestWindows = new Map<string, number[]>();
function isRateLimited(key: string, maxRequests = 30, windowMs = 60_000): boolean {
  const now = Date.now();
  const timestamps = (requestWindows.get(key) ?? []).filter((t) => now - t < windowMs);
  if (timestamps.length >= maxRequests) {
    requestWindows.set(key, timestamps);
    return true;
  }
  timestamps.push(now);
  requestWindows.set(key, timestamps);
  return false;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return errorResponse('Method not allowed', 405, 'METHOD_NOT_ALLOWED');
  }

  try {
    const clientIp =
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      req.headers.get('cf-connecting-ip') ||
      'unknown';

    const body = (await req.json()) as VerifyRequest;
    const email = (body.email ?? '').trim().toLowerCase();
    const derivedRegister = email.split('@')[0]?.trim().toUpperCase() || '';
    const registerNumber = (body.registerNumber ?? derivedRegister).trim().toUpperCase();
    const name = (body.name ?? '').trim();
    const checkOnly = Boolean(body.checkOnly);

    if (!email || !registerNumber) {
      return errorResponse('Please enter your university-issued student email.', 400, 'MISSING_FIELDS');
    }
    if (email.length > 254 || name.length > 120 || registerNumber.length > 40) {
      return errorResponse('Input exceeds maximum allowed length.', 400, 'INPUT_TOO_LONG');
    }
    if (!EMAIL_REGEX.test(email)) {
      return errorResponse('Please enter a valid university email address.', 400, 'INVALID_EMAIL');
    }

    if (isRateLimited(`${clientIp}:${email}`, checkOnly ? 40 : 15, 60_000)) {
      return errorResponse('Too many verification requests. Please wait a moment and try again.', 429, 'RATE_LIMITED');
    }

    const supabase = createServiceClient();

    // 1. Load target examination (explicit ID or active ML101 default)
    let examQuery = supabase.from('examinations').select('*');
    if (body.examId) {
      examQuery = examQuery.eq('id', body.examId.trim());
    } else {
      examQuery = examQuery.eq('is_active', true).order('created_at', { ascending: true }).limit(1);
    }
    const [{ data: exam, error: examErr }, { data: settings }] = await Promise.all([
      examQuery.maybeSingle(),
      supabase.from('app_settings').select('*').eq('id', 1).maybeSingle(),
    ]);

    let targetExam = exam;
    if (examErr || !targetExam) {
      const { data: fallbackExam } = await supabase
        .from('examinations')
        .select('*')
        .eq('id', DEFAULT_EXAM_ID)
        .maybeSingle();
      if (!fallbackExam) {
        return errorResponse('Active assessment configuration could not be found.', 404, 'EXAM_NOT_FOUND');
      }
      targetExam = fallbackExam;
    }
    if (!targetExam.is_active) {
      return errorResponse('This assessment is currently inactive.', 403, 'EXAM_INACTIVE');
    }

    const now = Date.now();
    if (targetExam.starts_at && now < new Date(targetExam.starts_at).getTime()) {
      return errorResponse('This assessment has not started yet.', 403, 'EXAM_NOT_STARTED');
    }
    if (targetExam.ends_at && now > new Date(targetExam.ends_at).getTime()) {
      return errorResponse('The assessment window has closed.', 403, 'EXAM_ENDED');
    }

    // 2. Verify student against registered roster by email
    const { data: student, error: stuErr } = await supabase
      .from('student_roster')
      .select('*')
      .ilike('email', email)
      .maybeSingle();

    if (stuErr || !student) {
      return errorResponse(
        'Access denied: Your roll number is not registered for this assessment.',
        401,
        'UNREGISTERED_STUDENT',
      );
    }

    if (student.is_blocked) {
      return errorResponse(
        student.block_reason || 'Access denied: Your login has been marked Blocked by the administrator.',
        403,
        'STUDENT_BLOCKED',
      );
    }

    if (!student.is_eligible) {
      return errorResponse(
        'Access denied: Your login is currently ineligible for this assessment.',
        403,
        'STUDENT_INELIGIBLE',
      );
    }

    // 3. Check per-exam eligibility list if enabled
    if (targetExam.restrict_to_eligibility_list) {
      const { data: elig } = await supabase
        .from('exam_eligibility')
        .select('is_allowed')
        .eq('exam_id', targetExam.id)
        .eq('student_id', student.id)
        .maybeSingle();

      if (!elig || !elig.is_allowed) {
        return errorResponse(
          'Access denied: Your roll number is not registered for this assessment.',
          403,
          'NOT_IN_EXAM_ROSTER',
        );
      }
    }

    // 4. Inspect existing attempts for (exam_id, student_id)
    const { data: attempts } = await supabase
      .from('exam_attempts')
      .select('*')
      .eq('exam_id', targetExam.id)
      .eq('student_id', student.id)
      .order('attempt_number', { ascending: false });

    const allAttempts = attempts ?? [];
    const activeAttempt = allAttempts.find((a) => a.status === 'pending' || a.status === 'in_progress');
    const finishedAttempt = allAttempts.find((a) =>
      a.status === 'completed' || a.status === 'auto_locked' || a.status === 'expired'
    );
    const finishedCount = allAttempts.filter((a) =>
      a.status === 'completed' || a.status === 'auto_locked' || a.status === 'expired'
    ).length;

    if (!activeAttempt && finishedCount >= targetExam.max_attempts && finishedAttempt) {
      const { data: existingResult } = await supabase
        .from('result_records')
        .select('*')
        .eq('attempt_id', finishedAttempt.id)
        .maybeSingle();

      const msg =
        finishedAttempt.status === 'auto_locked'
          ? 'Access denied: Your previous session was auto-locked due to a lockdown violation. Single-attempt policy applies.'
          : 'Access denied: You have already submitted this assessment. Only one attempt is permitted.';

      return jsonResponse(
        {
          error: msg,
          code: 'ATTEMPT_LIMIT_REACHED',
          completedAttemptId: finishedAttempt.id,
          attemptStatus: existingResult?.status ?? (finishedAttempt.status === 'auto_locked' ? 'Auto-Locked' : 'Completed'),
          existingResult: existingResult
            ? {
                ...existingResult,
                student_roster: {
                  full_name: student.full_name,
                  register_number: student.register_number,
                  email: student.email,
                },
                lockReason: finishedAttempt.lock_reason,
              }
            : null,
        },
        409,
      );
    }

    if (activeAttempt && activeAttempt.status === 'in_progress') {
      return errorResponse(
        'An active assessment session is already in progress for this student. Contact the administrator to reset your attempt if needed.',
        409,
        'DUPLICATE_ACTIVE_ATTEMPT',
      );
    }

    if (checkOnly) {
      return jsonResponse({
        eligible: true,
        student: {
          id: student.id,
          fullName: student.full_name,
          registerNumber: student.register_number,
          email: student.email,
        },
      });
    }

    // Optional Email OTP check if enabled globally or per-exam
    const otpRequired = Boolean(targetExam.require_otp || settings?.require_student_otp);
    if (otpRequired) {
      if (body.requestOtp) {
        const otpCode = String(Math.floor(100000 + Math.random() * 900000));
        const otpHash = await sha256Hex(`${student.id}:${targetExam.id}:${otpCode}`);
        const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

        await supabase.from('student_otps').insert({
          student_id: student.id,
          exam_id: targetExam.id,
          otp_hash: otpHash,
          expires_at: expiresAt,
        });

        await supabase.auth.signInWithOtp({
          email: student.email,
          options: { shouldCreateUser: false },
        }).catch(() => null);

        return jsonResponse({
          otpRequired: true,
          otpSent: true,
          message: `Verification OTP sent to ${student.email}.`,
        });
      }

      if (!body.otpCode) {
        return jsonResponse({
          otpRequired: true,
          otpSent: false,
          message: 'Email OTP verification is required for this assessment.',
        });
      }

      const providedHash = await sha256Hex(`${student.id}:${targetExam.id}:${body.otpCode.trim()}`);
      const { data: otpRow } = await supabase
        .from('student_otps')
        .select('*')
        .eq('student_id', student.id)
        .eq('exam_id', targetExam.id)
        .eq('otp_hash', providedHash)
        .is('consumed_at', null)
        .gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!otpRow) {
        return errorResponse('Invalid or expired OTP verification code.', 401, 'INVALID_OTP');
      }

      await supabase
        .from('student_otps')
        .update({ consumed_at: new Date().toISOString() })
        .eq('id', otpRow.id);
    }

    // Update student name on roster if student entered their name
    const effectiveName = name || student.full_name || registerNumber;
    if (name && name !== student.full_name) {
      await supabase
        .from('student_roster')
        .update({ full_name: name })
        .eq('id', student.id);
    }

    // Create or refresh pending attempt
    const nonce = crypto.randomUUID();
    const tokenHash = await sha256Hex(nonce);
    let targetAttempt = activeAttempt;

    if (!targetAttempt) {
      const nextNumber = (allAttempts[0]?.attempt_number ?? 0) + 1;
      const { data: inserted, error: insErr } = await supabase
        .from('exam_attempts')
        .insert({
          exam_id: targetExam.id,
          student_id: student.id,
          attempt_number: nextNumber,
          status: 'pending',
          session_token_hash: tokenHash,
          user_agent: req.headers.get('user-agent') ?? null,
        })
        .select('*')
        .single();

      if (insErr || !inserted) {
        return errorResponse('Could not initialize examination attempt.', 500, 'ATTEMPT_INIT_FAILED');
      }
      targetAttempt = inserted;
    } else {
      const { data: updated, error: updErr } = await supabase
        .from('exam_attempts')
        .update({ session_token_hash: tokenHash, last_activity_at: new Date().toISOString() })
        .eq('id', targetAttempt.id)
        .select('*')
        .single();
      if (updErr || !updated) {
        return errorResponse('Could not refresh pending examination session.', 500, 'ATTEMPT_REFRESH_FAILED');
      }
      targetAttempt = updated;
    }

    const exp = Date.now() + (targetExam.duration_minutes + 240) * 60 * 1000;
    const sessionToken = await signStudentToken({
      attemptId: targetAttempt.id,
      studentId: student.id,
      examId: targetExam.id,
      nonce,
      exp,
    });

    return jsonResponse({
      sessionToken,
      attempt: {
        id: targetAttempt.id,
        status: targetAttempt.status,
        attemptNumber: targetAttempt.attempt_number,
      },
      student: {
        id: student.id,
        fullName: effectiveName,
        registerNumber: student.register_number,
        email: student.email,
        department: student.department,
      },
      exam: {
        id: targetExam.id,
        code: targetExam.code,
        title: targetExam.title,
        description: targetExam.description,
        instructions: targetExam.instructions,
        totalQuestions: targetExam.total_questions,
        durationMinutes: targetExam.duration_minutes,
        perQuestionSeconds: targetExam.per_question_seconds,
        marksPerQuestion: Number(targetExam.marks_per_question),
        negativeMarks: Number(targetExam.negative_marks),
        fullscreenRequired: targetExam.fullscreen_required,
        tabSwitchWarning: targetExam.tab_switch_warning,
        autoLockOnViolation: targetExam.auto_lock_on_violation,
        warningThreshold: targetExam.warning_threshold,
        maxViolations: targetExam.max_violations,
        autoSubmitOnTimeout: targetExam.auto_submit_on_timeout,
        allowMarkForReview: targetExam.allow_mark_for_review,
        showResultsImmediately: targetExam.show_results_immediately,
      },
    });
  } catch (err) {
    console.error('student-verify error:', err);
    return errorResponse('Internal verification error.', 500, 'SERVER_ERROR');
  }
});
