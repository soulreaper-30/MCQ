import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { createServiceClient, cryptoShuffle, sha256Hex, signToken, verifyToken } from '../_shared/token.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return errorResponse('Method not allowed', 405, 'METHOD_NOT_ALLOWED');
  }

  try {
    const waitingToken = req.headers.get('x-waiting-session') ?? '';
    const waiting = await verifyToken(waitingToken, 'waiting');
    if (!waiting) {
      return errorResponse('Unauthorized: Valid waiting room verification required.', 401, 'UNAUTHORIZED');
    }

    const body = await req.json().catch(() => ({}));
    const deviceInfo = body.deviceInfo ? String(body.deviceInfo).slice(0, 200) : null;
    const browserInfo = body.browserInfo ? String(body.browserInfo).slice(0, 200) : null;

    const supabase = createServiceClient();

    const { data: exam, error: examErr } = await supabase
      .from('examinations')
      .select('*')
      .eq('id', waiting.examId)
      .single();

    if (examErr || !exam) {
      return errorResponse('Examination not found.', 404, 'EXAM_NOT_FOUND');
    }

    if (!exam.is_available || !['published', 'active', 'admission_closed'].includes(exam.status)) {
      return errorResponse('This examination is currently closed or paused.', 403, 'EXAM_NOT_ACTIVE');
    }

    const { data: settings } = await supabase
      .from('examination_settings')
      .select('*')
      .eq('examination_id', exam.id)
      .maybeSingle();

    const { data: reg, error: regErr } = await supabase
      .from('examination_registrations')
      .select('*')
      .eq('id', waiting.registrationId)
      .single();

    if (regErr || !reg) {
      return errorResponse('Registration not found.', 404, 'REGISTRATION_NOT_FOUND');
    }

    // Check if an un-archived attempt already exists (recovery vs locked)
    let { data: attempt } = await supabase
      .from('examination_attempts')
      .select('*')
      .eq('registration_id', reg.id)
      .eq('is_reset_archived', false)
      .maybeSingle();

    if (attempt) {
      if (attempt.status === 'TERMINATED') {
        return errorResponse(
          'Your examination has been terminated and locked.',
          403,
          'ATTEMPT_TERMINATED',
          { terminationReason: attempt.termination_reason },
        );
      }
      if (attempt.status === 'SUBMITTED' || attempt.status === 'AUTO_SUBMITTED') {
        return errorResponse('You have already submitted this examination.', 409, 'ALREADY_SUBMITTED');
      }
    } else {
      // Must have APPROVED registration and valid non-expired ISSUED single-use authorization
      if (reg.admission_status !== 'APPROVED') {
        return errorResponse(
          'Administrator approval is required before starting this examination.',
          403,
          'ADMISSION_NOT_APPROVED',
        );
      }

      const { data: authRow } = await supabase
        .from('admission_authorizations')
        .select('*')
        .eq('registration_id', reg.id)
        .eq('status', 'ISSUED')
        .order('issued_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!authRow) {
        return errorResponse('No valid single-use admission authorization found.', 403, 'NO_AUTHORIZATION');
      }

      if (new Date(authRow.expires_at).getTime() <= Date.now()) {
        await supabase.from('admission_authorizations').update({ status: 'EXPIRED' }).eq('id', authRow.id);
        await supabase.from('examination_registrations').update({ admission_status: 'EXPIRED' }).eq('id', reg.id);
        return errorResponse('Your admission authorization has expired. Contact the administrator.', 403, 'AUTHORIZATION_EXPIRED');
      }

      // Atomically consume single-use authorization
      const { data: consumedAuth, error: consumeErr } = await supabase
        .from('admission_authorizations')
        .update({ status: 'CONSUMED', consumed_at: new Date().toISOString() })
        .eq('id', authRow.id)
        .eq('status', 'ISSUED')
        .select('id')
        .single();

      if (consumeErr || !consumedAuth) {
        return errorResponse('Admission authorization was already used or revoked.', 409, 'AUTHORIZATION_CONSUMED');
      }

      // Load questions & options to compute randomized order
      const { data: rawQuestions } = await supabase
        .from('questions')
        .select('id, section_id, sort_order')
        .eq('examination_id', exam.id)
        .order('sort_order', { ascending: true });

      const drawLimit =
        settings?.questions_per_attempt && settings.questions_per_attempt > 0
          ? settings.questions_per_attempt
          : null;

      const baseQuestions = rawQuestions ?? [];
      const orderedQs =
        drawLimit && drawLimit < baseQuestions.length
          ? cryptoShuffle(baseQuestions).slice(0, drawLimit)
          : settings?.randomize_questions
          ? cryptoShuffle(baseQuestions)
          : baseQuestions;

      const qIds = orderedQs.map((q) => q.id);
      const { data: rawOptions } = qIds.length
        ? await supabase
            .from('question_options')
            .select('id, question_id, sort_order')
            .in('question_id', qIds)
            .order('sort_order', { ascending: true })
        : { data: [] };

      const optionOrders: Record<string, string[]> = {};
      for (const qId of qIds) {
        const opts = (rawOptions ?? []).filter((o) => o.question_id === qId);
        const arranged = settings?.randomize_options ? cryptoShuffle(opts) : opts;
        optionOrders[qId] = arranged.map((o) => o.id);
      }

      const startedAt = new Date();
      let deadlineMs = startedAt.getTime() + exam.duration_minutes * 60 * 1000;
      if (exam.end_time) {
        deadlineMs = Math.min(deadlineMs, new Date(exam.end_time).getTime());
      }
      const deadlineAt = new Date(deadlineMs);

      const nonce = crypto.randomUUID();
      const nonceHash = await sha256Hex(nonce);

      const { count: archivedCount } = await supabase
        .from('examination_attempts')
        .select('id', { count: 'exact', head: true })
        .eq('registration_id', reg.id);

      const { data: createdAttempt, error: createErr } = await supabase
        .from('examination_attempts')
        .insert({
          examination_id: exam.id,
          registration_id: reg.id,
          student_id: reg.student_id,
          authorization_id: consumedAuth.id,
          attempt_number: (archivedCount ?? 0) + 1,
          status: 'IN_PROGRESS',
          started_at: startedAt.toISOString(),
          deadline_at: deadlineAt.toISOString(),
          question_order: qIds,
          option_orders: optionOrders,
          session_nonce_hash: nonceHash,
          device_info: deviceInfo ?? reg.device_info,
          browser_info: browserInfo ?? reg.browser_info,
        })
        .select('*')
        .single();

      if (createErr || !createdAttempt) {
        return errorResponse('Unable to initialize examination attempt.', 500, 'ATTEMPT_CREATE_FAILED');
      }
      attempt = createdAttempt;
    }

    // Issue fresh exam session token bound to attempt
    const newNonce = crypto.randomUUID();
    await supabase
      .from('examination_attempts')
      .update({
        session_nonce_hash: await sha256Hex(newNonce),
        last_activity_at: new Date().toISOString(),
      })
      .eq('id', attempt.id);

    const sessionToken = await signToken({
      kind: 'exam',
      attemptId: attempt.id,
      registrationId: reg.id,
      studentId: reg.student_id,
      examId: exam.id,
      nonce: newNonce,
      exp: new Date(attempt.deadline_at).getTime() + 1000 * 60 * 15,
    });

    // Fetch sections, sanitized questions, sanitized options (NO is_correct!), and saved responses
    const { data: sections } = await supabase
      .from('question_sections')
      .select('id, title, description, sort_order')
      .eq('examination_id', exam.id)
      .order('sort_order', { ascending: true });

    const { data: questions } = await supabase
      .from('questions')
      .select('id, section_id, question_text, description, image_url, marks, negative_marks, is_required, sort_order')
      .eq('examination_id', exam.id);

    const qIds = (questions ?? []).map((q) => q.id);
    const { data: options } = qIds.length
      ? await supabase
          .from('question_options')
          .select('id, question_id, option_label, option_text, sort_order')
          .in('question_id', qIds)
      : { data: [] };

    const { data: savedResponses } = await supabase
      .from('student_responses')
      .select('question_id, selected_option_id, saved_at')
      .eq('attempt_id', attempt.id);

    // Arrange questions & options according to attempt's stored randomization
    const qMap = new Map((questions ?? []).map((q) => [q.id, q]));
    const optMap = new Map((options ?? []).map((o) => [o.id, o]));
    const storedQOrder = Array.isArray(attempt.question_order) ? (attempt.question_order as string[]) : qIds;
    const storedOptOrders = (attempt.option_orders ?? {}) as Record<string, string[]>;

    const arrangedQuestions = storedQOrder
      .map((id) => qMap.get(id))
      .filter((q): q is NonNullable<typeof q> => Boolean(q))
      .map((q) => {
        const orderIds = storedOptOrders[q.id] ?? [];
        const qOpts = orderIds.length
          ? orderIds.map((oid) => optMap.get(oid)).filter((o): o is NonNullable<typeof o> => Boolean(o))
          : (options ?? []).filter((o) => o.question_id === q.id);
        return {
          ...q,
          options: qOpts,
        };
      });

    return jsonResponse({
      sessionToken,
      attempt: {
        id: attempt.id,
        status: attempt.status,
        started_at: attempt.started_at,
        deadline_at: attempt.deadline_at,
        attempt_number: attempt.attempt_number,
        expired_question_ids: Array.isArray(attempt.expired_question_ids) ? attempt.expired_question_ids : [],
      },
      student: {
        id: reg.student_id,
        full_name: reg.student_name,
        registration_number: reg.registration_number,
        email: reg.student_email,
      },
      examination: {
        id: exam.id,
        title: exam.title,
        description: exam.description,
        instructions: exam.instructions,
        duration_minutes: exam.duration_minutes,
        settings,
      },
      sections: sections ?? [],
      questions: arrangedQuestions,
      savedResponses: savedResponses ?? [],
      serverNow: new Date().toISOString(),
    });
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : 'Unexpected server error', 500, 'INTERNAL_ERROR');
  }
});
