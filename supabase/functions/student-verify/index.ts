import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { createServiceClient, signToken } from '../_shared/token.ts';

const FREE_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'yahoo.co.in',
  'yahoo.in',
  'hotmail.com',
  'outlook.com',
  'live.com',
  'msn.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'aol.com',
  'proton.me',
  'protonmail.com',
  'zoho.com',
  'ymail.com',
  'rediffmail.com',
  'gmx.com',
  'mail.com',
]);

function isCollegeEmailValid(email: string, allowedDomainsCsv?: string | null): boolean {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return false;
  const domain = email.split('@')[1]?.toLowerCase() ?? '';
  if (!domain) return false;

  const allowed = (allowedDomainsCsv ?? '')
    .split(',')
    .map((d) => d.trim().toLowerCase().replace(/^@/, ''))
    .filter(Boolean);

  if (allowed.length > 0) {
    return allowed.some((d) => domain === d || domain.endsWith(`.${d}`));
  }

  return !FREE_EMAIL_DOMAINS.has(domain);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return errorResponse('Method not allowed', 405, 'METHOD_NOT_ALLOWED');
  }

  try {
    const body = await req.json();
    const examIdentifier = String(body.examId ?? '').trim();
    const fullName = String(body.fullName ?? '').trim();
    const registrationNumber = String(body.registrationNumber ?? '').trim().toUpperCase();
    const email = body.email ? String(body.email).trim().toLowerCase() : null;
    const accessCode = body.accessCode ? String(body.accessCode).trim() : null;
    const deviceInfo = body.deviceInfo ? String(body.deviceInfo).slice(0, 200) : null;
    const browserInfo = body.browserInfo ? String(body.browserInfo).slice(0, 200) : null;
    const userAgent = req.headers.get('user-agent')?.slice(0, 300) ?? null;

    if (!examIdentifier || !fullName || !registrationNumber) {
      return errorResponse('Full name and registration number are required.', 400, 'VALIDATION_ERROR');
    }

    const supabase = createServiceClient();
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(examIdentifier);

    const { data: exam, error: examErr } = isUuid
      ? await supabase.from('examinations').select('*').eq('id', examIdentifier).maybeSingle()
      : await supabase.from('examinations').select('*').eq('share_code', examIdentifier).maybeSingle();

    if (examErr || !exam) {
      return errorResponse('Examination not found.', 404, 'EXAM_NOT_FOUND');
    }

    const { data: settings } = await supabase
      .from('examination_settings')
      .select('*')
      .eq('examination_id', exam.id)
      .maybeSingle();

    if (!exam.is_available || !['published', 'active'].includes(exam.status)) {
      if (exam.status === 'admission_closed') {
        return errorResponse('Admissions are closed for this examination.', 403, 'ADMISSION_CLOSED');
      }
      return errorResponse('This examination is not currently accepting registrations.', 403, 'EXAM_UNAVAILABLE');
    }

    const now = Date.now();
    if (exam.start_time && now < new Date(exam.start_time).getTime()) {
      return errorResponse('This examination has not started yet.', 403, 'EXAM_NOT_STARTED');
    }
    if (exam.end_time && now > new Date(exam.end_time).getTime()) {
      return errorResponse('This examination window has ended.', 403, 'EXAM_ENDED');
    }

    const pattern = settings?.registration_number_pattern ?? '^[A-Za-z0-9/_-]{3,32}$';
    const regex = new RegExp(pattern);
    if (!regex.test(registrationNumber)) {
      return errorResponse('Registration number format is invalid.', 400, 'INVALID_REG_FORMAT');
    }

    if (settings?.require_email) {
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return errorResponse('A valid college email address is required for this examination.', 400, 'INVALID_EMAIL');
      }
      if (!isCollegeEmailValid(email, settings.allowed_email_domains)) {
        return errorResponse(
          'Please enter your official college email address (personal email providers like Gmail/Yahoo are not permitted).',
          400,
          'NON_COLLEGE_EMAIL',
        );
      }
    }

    if (settings?.require_access_code) {
      if (!accessCode || accessCode !== (exam.access_code ?? '')) {
        return errorResponse('Invalid examination access code.', 403, 'INVALID_ACCESS_CODE');
      }
    }

    // Check existing registration for this examination
    const { data: existingReg } = await supabase
      .from('examination_registrations')
      .select('*')
      .eq('examination_id', exam.id)
      .eq('registration_number', registrationNumber)
      .maybeSingle();

    if (existingReg) {
      // Check if an un-archived attempt exists for this registration
      const { data: existingAttempt } = await supabase
        .from('examination_attempts')
        .select('id, status, termination_reason, submitted_at, terminated_at, deadline_at')
        .eq('registration_id', existingReg.id)
        .eq('is_reset_archived', false)
        .maybeSingle();

      if (existingAttempt) {
        if (existingAttempt.status === 'TERMINATED') {
          return errorResponse(
            'Your attempt has been locked due to a security violation. Please contact the examination administrator.',
            403,
            'ATTEMPT_TERMINATED',
            { attemptId: existingAttempt.id, status: 'TERMINATED' },
          );
        }

        if (existingAttempt.status === 'SUBMITTED' || existingAttempt.status === 'AUTO_SUBMITTED') {
          const waitingToken = await signToken({
            kind: 'waiting',
            registrationId: existingReg.id,
            studentId: existingReg.student_id,
            examId: exam.id,
            exp: Date.now() + 1000 * 60 * 60 * 6,
          });
          return jsonResponse({
            flowState: 'ALREADY_COMPLETED',
            registration: existingReg,
            attemptId: existingAttempt.id,
            attemptStatus: existingAttempt.status,
            waitingToken,
          });
        }

        if (existingAttempt.status === 'IN_PROGRESS') {
          // Allow session recovery of the existing IN_PROGRESS attempt (never create a duplicate)
          const waitingToken = await signToken({
            kind: 'waiting',
            registrationId: existingReg.id,
            studentId: existingReg.student_id,
            examId: exam.id,
            exp: Date.now() + 1000 * 60 * 60 * 6,
          });
          return jsonResponse({
            flowState: 'RECOVER_ATTEMPT',
            registration: existingReg,
            attemptId: existingAttempt.id,
            waitingToken,
          });
        }
      }

      if (existingReg.admission_status === 'REJECTED') {
        return errorResponse(
          existingReg.rejection_reason || 'Your entry request was rejected by the administrator.',
          403,
          'ADMISSION_REJECTED',
        );
      }
      if (existingReg.admission_status === 'REVOKED') {
        return errorResponse('Your admission authorization was revoked by the administrator.', 403, 'ADMISSION_REVOKED');
      }

      // Existing registration still WAITING or APPROVED without attempt -> resume waiting room cleanly
      const waitingToken = await signToken({
        kind: 'waiting',
        registrationId: existingReg.id,
        studentId: existingReg.student_id,
        examId: exam.id,
        exp: Date.now() + 1000 * 60 * 60 * 6,
      });

      return jsonResponse({
        flowState: 'WAITING_ROOM',
        registration: existingReg,
        waitingToken,
      });
    }

    // Enforce max_capacity for new registrations
    const { count: currentRegCount } = await supabase
      .from('examination_registrations')
      .select('id', { count: 'exact', head: true })
      .eq('examination_id', exam.id)
      .neq('admission_status', 'REJECTED');

    if ((currentRegCount ?? 0) >= exam.max_capacity) {
      return errorResponse('Maximum student capacity has been reached for this examination.', 403, 'CAPACITY_REACHED');
    }

    // Upsert student record by normalized registration_number
    const { data: student, error: studentErr } = await supabase
      .from('students')
      .upsert(
        {
          registration_number: registrationNumber,
          full_name: fullName,
          email,
          last_device_info: deviceInfo,
          last_browser_info: browserInfo,
        },
        { onConflict: 'registration_number' },
      )
      .select('*')
      .single();

    if (studentErr || !student) {
      return errorResponse('Unable to register student profile.', 500, 'STUDENT_UPSERT_FAILED');
    }

    const { data: registration, error: regErr } = await supabase
      .from('examination_registrations')
      .insert({
        examination_id: exam.id,
        student_id: student.id,
        registration_number: registrationNumber,
        student_name: fullName,
        student_email: email,
        admission_status: 'WAITING',
        device_info: deviceInfo,
        browser_info: browserInfo,
        user_agent: userAgent,
      })
      .select('*')
      .single();

    if (regErr || !registration) {
      return errorResponse('Duplicate registration or database error.', 409, 'DUPLICATE_REGISTRATION');
    }

    const waitingToken = await signToken({
      kind: 'waiting',
      registrationId: registration.id,
      studentId: student.id,
      examId: exam.id,
      exp: Date.now() + 1000 * 60 * 60 * 6,
    });

    return jsonResponse({
      flowState: 'WAITING_ROOM',
      registration,
      waitingToken,
    });
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : 'Unexpected server error', 500, 'INTERNAL_ERROR');
  }
});
