import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { scoreAttemptAndPersist } from '../_shared/scoring.ts';
import { createServiceClient, verifyToken } from '../_shared/token.ts';

const ALLOWED_EVENTS = new Set([
  'TAB_SWITCH',
  'PAGE_HIDDEN',
  'COPY_ATTEMPT',
  'CUT_ATTEMPT',
  'PASTE_ATTEMPT',
  'RESTRICTED_SHORTCUT',
  'FULLSCREEN_EXIT',
  'FOCUS_LOST',
  'NETWORK_DISCONNECTED',
  'NETWORK_RECONNECTED',
  'SESSION_EXPIRED',
  'EXAM_SUBMITTED',
  'EXAM_TERMINATED',
]);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return errorResponse('Method not allowed', 405, 'METHOD_NOT_ALLOWED');
  }

  try {
    const token = req.headers.get('x-exam-session') ?? '';
    const session = await verifyToken(token, 'exam');
    if (!session) {
      return errorResponse('Invalid or expired examination session.', 401, 'INVALID_SESSION');
    }

    const body = await req.json();
    const events: Array<{
      eventType: string;
      questionId?: string | null;
      elapsedSeconds?: number | null;
      metadata?: Record<string, unknown>;
      terminate?: boolean;
      terminationReason?: string;
    }> = Array.isArray(body.events) ? body.events : [body];

    const supabase = createServiceClient();

    const { data: attempt, error: attemptErr } = await supabase
      .from('examination_attempts')
      .select('*')
      .eq('id', session.attemptId)
      .single();

    if (attemptErr || !attempt) {
      return errorResponse('Attempt not found.', 404, 'ATTEMPT_NOT_FOUND');
    }

    const { data: settings } = await supabase
      .from('examination_settings')
      .select('fullscreen_policy, paste_policy, zero_score_on_termination, publish_results_immediately, results_published')
      .eq('examination_id', attempt.examination_id)
      .maybeSingle();

    const serverTimestamp = new Date().toISOString();
    let shouldTerminate = false;
    let terminationReason = 'Examination security violation.';

    const eventRows = [];
    for (const ev of events) {
      if (!ALLOWED_EVENTS.has(ev.eventType)) continue;

      let outcome: 'LOGGED' | 'BLOCKED' | 'WARNED' | 'TERMINATED' = 'LOGGED';

      if (ev.eventType === 'TAB_SWITCH' || ev.eventType === 'PAGE_HIDDEN') {
        shouldTerminate = true;
        outcome = 'TERMINATED';
        terminationReason = ev.terminationReason || 'Tab switch / hidden page detected.';
      } else if (ev.eventType === 'COPY_ATTEMPT') {
        shouldTerminate = true;
        outcome = 'TERMINATED';
        terminationReason = ev.terminationReason || 'Copy attempt detected.';
      } else if (ev.eventType === 'CUT_ATTEMPT') {
        shouldTerminate = true;
        outcome = 'TERMINATED';
        terminationReason = ev.terminationReason || 'Cut attempt detected.';
      } else if (ev.eventType === 'PASTE_ATTEMPT') {
        const policy = settings?.paste_policy ?? 'log_only';
        if (policy === 'terminate') {
          shouldTerminate = true;
          outcome = 'TERMINATED';
          terminationReason = 'Paste attempt violated examination policy.';
        } else if (policy === 'block_and_log') {
          outcome = 'BLOCKED';
        }
      } else if (ev.eventType === 'FULLSCREEN_EXIT') {
        const policy = settings?.fullscreen_policy ?? 'log_only';
        if (policy === 'terminate') {
          shouldTerminate = true;
          outcome = 'TERMINATED';
          terminationReason = 'Exited mandatory fullscreen examination mode.';
        } else if (policy === 'warn') {
          outcome = 'WARNED';
        }
      } else if (ev.eventType === 'RESTRICTED_SHORTCUT') {
        outcome = 'BLOCKED';
      } else if (ev.eventType === 'FOCUS_LOST') {
        outcome = 'WARNED';
      }

      if (ev.terminate) {
        shouldTerminate = true;
        outcome = 'TERMINATED';
        if (ev.terminationReason) terminationReason = ev.terminationReason;
      }

      eventRows.push({
        examination_id: attempt.examination_id,
        student_id: attempt.student_id,
        attempt_id: attempt.id,
        event_type: ev.eventType,
        question_id: ev.questionId ?? null,
        elapsed_seconds: typeof ev.elapsedSeconds === 'number' ? Math.max(0, Math.floor(ev.elapsedSeconds)) : null,
        metadata: ev.metadata ?? {},
        enforcement_outcome: outcome,
        server_timestamp: serverTimestamp,
      });
    }

    if (eventRows.length > 0) {
      await supabase.from('security_events').insert(eventRows);
    }

    let focusLostCount: number | null = null;
    if (eventRows.some((r) => r.event_type === 'FOCUS_LOST')) {
      const { count } = await supabase
        .from('security_events')
        .select('id', { count: 'exact', head: true })
        .eq('attempt_id', attempt.id)
        .eq('event_type', 'FOCUS_LOST');
      focusLostCount = count ?? 0;

      if (focusLostCount > 3) {
        shouldTerminate = true;
        terminationReason = 'Examination security violation (window focus lost more than 3 times).';
      }
    }

    const showScore = Boolean(settings?.publish_results_immediately || settings?.results_published);

    // Idempotent check: if attempt is already submitted/locked, return submitted confirmation
    if (attempt.status !== 'IN_PROGRESS') {
      const { data: existingResult } = await supabase
        .from('examination_results')
        .select('*')
        .eq('attempt_id', attempt.id)
        .maybeSingle();

      return jsonResponse({
        breachSubmitted: true,
        terminated: false,
        alreadySubmitted: true,
        submittedAt: attempt.submitted_at ?? attempt.terminated_at ?? serverTimestamp,
        resultsPublished: showScore,
        result: showScore ? existingResult : null,
        focusLostCount,
        serverTimestamp,
      });
    }

    if (shouldTerminate && attempt.status === 'IN_PROGRESS') {
      const { data: lockedAttempt } = await supabase
        .from('examination_attempts')
        .update({
          status: 'SUBMITTED',
          submitted_at: serverTimestamp,
          terminated_at: null,
          termination_reason: terminationReason,
        })
        .eq('id', attempt.id)
        .eq('status', 'IN_PROGRESS')
        .select('*')
        .maybeSingle();

      let resultRow = null;
      if (lockedAttempt) {
        await supabase.from('security_events').insert({
          examination_id: attempt.examination_id,
          student_id: attempt.student_id,
          attempt_id: attempt.id,
          event_type: 'EXAM_SUBMITTED',
          metadata: { breachAutoSubmitted: true, reason: terminationReason },
          enforcement_outcome: 'TERMINATED',
          server_timestamp: serverTimestamp,
        });

        resultRow = await scoreAttemptAndPersist(supabase, {
          attemptId: attempt.id,
          examinationId: attempt.examination_id,
          studentId: attempt.student_id,
          registrationId: attempt.registration_id,
          attemptStatus: 'SUBMITTED',
          terminationReason,
          zeroScoreOnTermination: true,
          forceZeroScore: true,
        });
      }

      return jsonResponse({
        breachSubmitted: true,
        terminated: false,
        alreadySubmitted: false,
        submittedAt: serverTimestamp,
        resultsPublished: showScore,
        result: showScore ? resultRow : null,
        focusLostCount,
        serverTimestamp,
      });
    }

    return jsonResponse({
      breachSubmitted: false,
      terminated: false,
      loggedCount: eventRows.length,
      focusLostCount,
      serverTimestamp,
    });
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : 'Unexpected server error', 500, 'INTERNAL_ERROR');
  }
});
