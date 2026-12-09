-- ============================================================================
-- Row Level Security Policies, Guardrails, and Atomic Grading Functions
-- ============================================================================

-- Helper: Check if current authenticated user is an active administrator
CREATE OR REPLACE FUNCTION public.is_admin(check_user_id uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_roles ar
    WHERE ar.user_id = check_user_id
      AND ar.is_active = true
      AND ar.role IN ('super_admin', 'admin', 'proctor')
  );
$$;

-- Helper: Auto-create profile when a new auth user signs up (optional convenience)
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(COALESCE(NEW.email, 'Admin'), '@', 1))
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- Guardrail: Prevent anyone (even admins via client) from altering graded scores/answers
CREATE OR REPLACE FUNCTION public.protect_result_record_integrity()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  -- Allow service_role (Edge Functions / internal SQL functions) to write/recalculate
  IF current_setting('role', true) = 'service_role' OR current_user = 'postgres' THEN
    RETURN NEW;
  END IF;

  -- Authenticated admins may only toggle result release status
  IF NEW.total_questions <> OLD.total_questions
     OR NEW.correct_answers <> OLD.correct_answers
     OR NEW.incorrect_answers <> OLD.incorrect_answers
     OR NEW.unanswered_questions <> OLD.unanswered_questions
     OR NEW.marks_obtained <> OLD.marks_obtained
     OR NEW.total_marks <> OLD.total_marks
     OR NEW.percentage <> OLD.percentage
     OR NEW.time_taken_seconds <> OLD.time_taken_seconds
     OR NEW.status <> OLD.status THEN
    RAISE EXCEPTION 'Direct modification of calculated exam scores is forbidden.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_result_integrity ON public.result_records;
CREATE TRIGGER trg_protect_result_integrity
  BEFORE UPDATE ON public.result_records
  FOR EACH ROW EXECUTE FUNCTION public.protect_result_record_integrity();

-- Atomic Server-Side Grading & Submission Function
CREATE OR REPLACE FUNCTION public.grade_and_finalize_attempt(
  p_attempt_id uuid,
  p_final_status text,
  p_lock_reason text DEFAULT NULL
)
RETURNS public.result_records
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_attempt public.exam_attempts%ROWTYPE;
  v_exam public.examinations%ROWTYPE;
  v_result public.result_records%ROWTYPE;
  v_total_questions integer := 0;
  v_correct integer := 0;
  v_incorrect integer := 0;
  v_unanswered integer := 0;
  v_marks_obtained numeric(8,2) := 0;
  v_total_marks numeric(8,2) := 0;
  v_percentage numeric(5,2) := 0;
  v_time_taken integer := 0;
  v_result_status text;
  v_is_released boolean := true;
  v_submitted_at timestamptz := now();
  v_question_ids uuid[];
BEGIN
  IF p_final_status NOT IN ('completed', 'auto_locked', 'expired') THEN
    RAISE EXCEPTION 'Invalid final attempt status: %', p_final_status;
  END IF;

  -- Row lock to guarantee atomic single finalization
  SELECT * INTO v_attempt
  FROM public.exam_attempts
  WHERE id = p_attempt_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Exam attempt % not found', p_attempt_id;
  END IF;

  -- If already finalized, return existing result idempotently
  IF v_attempt.status IN ('completed', 'auto_locked', 'expired') THEN
    SELECT * INTO v_result FROM public.result_records WHERE attempt_id = p_attempt_id;
    IF FOUND THEN
      RETURN v_result;
    END IF;
  END IF;

  SELECT * INTO v_exam FROM public.examinations WHERE id = v_attempt.exam_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Examination % not found', v_attempt.exam_id;
  END IF;

  -- Extract ordered question IDs assigned to this attempt
  SELECT ARRAY(
    SELECT (elem)::uuid
    FROM jsonb_array_elements_text(v_attempt.question_order) AS elem
  ) INTO v_question_ids;

  v_total_questions := COALESCE(array_length(v_question_ids, 1), 0);

  IF v_total_questions > 0 THEN
    SELECT
      COALESCE(SUM(COALESCE(q.marks, v_exam.marks_per_question)), 0),
      COALESCE(COUNT(*) FILTER (
        WHERE sa.selected_option_id IS NOT NULL
          AND sa.selected_option_id = qk.correct_option_id
      ), 0),
      COALESCE(COUNT(*) FILTER (
        WHERE sa.selected_option_id IS NOT NULL
          AND sa.selected_option_id <> qk.correct_option_id
      ), 0),
      COALESCE(COUNT(*) FILTER (
        WHERE sa.selected_option_id IS NULL
      ), 0),
      COALESCE(SUM(
        CASE
          WHEN sa.selected_option_id IS NOT NULL AND sa.selected_option_id = qk.correct_option_id
            THEN COALESCE(q.marks, v_exam.marks_per_question)
          WHEN sa.selected_option_id IS NOT NULL AND sa.selected_option_id <> qk.correct_option_id
            THEN -COALESCE(v_exam.negative_marks, 0)
          ELSE 0
        END
      ), 0)
    INTO v_total_marks, v_correct, v_incorrect, v_unanswered, v_marks_obtained
    FROM unnest(v_question_ids) AS qid
    JOIN public.questions q ON q.id = qid
    LEFT JOIN public.question_answer_keys qk ON qk.question_id = q.id
    LEFT JOIN public.student_answers sa
      ON sa.attempt_id = p_attempt_id AND sa.question_id = q.id;
  END IF;

  -- Handle auto-lock policy overrides
  IF p_final_status = 'auto_locked' THEN
    v_result_status := 'Auto-Locked';
    IF v_exam.auto_lock_result_policy = 'zero_score' THEN
      v_marks_obtained := 0;
    ELSIF v_exam.auto_lock_result_policy = 'hold_for_review' THEN
      v_result_status := 'Pending';
      v_is_released := false;
    END IF;
  ELSE
    v_result_status := 'Completed';
  END IF;

  -- Floor marks at 0 only if negative marking shouldn't produce negative total? Keep exact or floor at 0:
  IF v_marks_obtained < 0 THEN
    v_marks_obtained := 0;
  END IF;

  IF v_total_marks > 0 THEN
    v_percentage := ROUND((v_marks_obtained / v_total_marks) * 100.0, 2);
  ELSE
    v_percentage := 0;
  END IF;

  IF v_result_status <> 'Pending' THEN
    v_is_released := (v_exam.show_results_immediately OR v_exam.results_released);
  END IF;

  IF v_attempt.started_at IS NOT NULL THEN
    v_time_taken := GREATEST(0, EXTRACT(EPOCH FROM (v_submitted_at - v_attempt.started_at))::integer);
  END IF;

  UPDATE public.exam_attempts
  SET
    status = p_final_status,
    submitted_at = v_submitted_at,
    last_activity_at = v_submitted_at,
    lock_reason = COALESCE(p_lock_reason, lock_reason)
  WHERE id = p_attempt_id;

  INSERT INTO public.result_records (
    attempt_id,
    exam_id,
    student_id,
    total_questions,
    correct_answers,
    incorrect_answers,
    unanswered_questions,
    marks_obtained,
    total_marks,
    percentage,
    time_taken_seconds,
    status,
    is_released,
    submitted_at,
    calculated_at
  ) VALUES (
    p_attempt_id,
    v_attempt.exam_id,
    v_attempt.student_id,
    v_total_questions,
    v_correct,
    v_incorrect,
    v_unanswered,
    v_marks_obtained,
    v_total_marks,
    v_percentage,
    v_time_taken,
    v_result_status,
    v_is_released,
    v_submitted_at,
    v_submitted_at
  )
  ON CONFLICT (attempt_id) DO NOTHING
  RETURNING * INTO v_result;

  IF NOT FOUND THEN
    SELECT * INTO v_result FROM public.result_records WHERE attempt_id = p_attempt_id;
  END IF;

  RETURN v_result;
END;
$$;

-- ============================================================================
-- Enable Row Level Security on ALL Tables
-- ============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_roster ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.examinations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_eligibility ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_answer_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_violations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.result_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_otps ENABLE ROW LEVEL SECURITY;

-- Profiles: own profile or admin
CREATE POLICY "profiles_select_own_or_admin" ON public.profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.is_admin());

CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- Admin roles: users can check their own role; super_admin/admin can view
CREATE POLICY "admin_roles_select_own_or_admin" ON public.admin_roles
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());

-- App settings: public read of portal branding/defaults; admin write
CREATE POLICY "app_settings_public_read" ON public.app_settings
  FOR SELECT TO anon, authenticated
  USING (true);

CREATE POLICY "app_settings_admin_update" ON public.app_settings
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Examinations: public can list active examinations (no answers exist on this table); admins full access
CREATE POLICY "examinations_public_read_active" ON public.examinations
  FOR SELECT TO anon, authenticated
  USING (is_active = true OR public.is_admin());

CREATE POLICY "examinations_admin_insert" ON public.examinations
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "examinations_admin_update" ON public.examinations
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "examinations_admin_delete" ON public.examinations
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- Student roster: strictly admin-only (student verification runs via Edge Function with service_role)
CREATE POLICY "student_roster_admin_all" ON public.student_roster
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Exam eligibility: strictly admin-only
CREATE POLICY "exam_eligibility_admin_all" ON public.exam_eligibility
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Questions: strictly admin-only direct access (students fetch sanitized questions via Edge Function)
CREATE POLICY "questions_admin_all" ON public.questions
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Question Answer Keys: strictly admin-only
CREATE POLICY "question_answer_keys_admin_all" ON public.question_answer_keys
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Exam Attempts: admin can view and delete (reset) only; student access via Edge Functions
CREATE POLICY "exam_attempts_admin_select" ON public.exam_attempts
  FOR SELECT TO authenticated
  USING (public.is_admin());

CREATE POLICY "exam_attempts_admin_update_lock" ON public.exam_attempts
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "exam_attempts_admin_delete" ON public.exam_attempts
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- Student Answers: admin read-only (NO direct admin update/insert so marks/answers cannot be altered)
CREATE POLICY "student_answers_admin_select" ON public.student_answers
  FOR SELECT TO authenticated
  USING (public.is_admin());

-- Exam Violations: admin read-only
CREATE POLICY "exam_violations_admin_select" ON public.exam_violations
  FOR SELECT TO authenticated
  USING (public.is_admin());

-- Result Records: admin read, delete (via reset), and release toggle (protected by trigger)
CREATE POLICY "result_records_admin_select" ON public.result_records
  FOR SELECT TO authenticated
  USING (public.is_admin());

CREATE POLICY "result_records_admin_update_release" ON public.result_records
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "result_records_admin_delete" ON public.result_records
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- Admin Audit Logs: admin read and insert (append-only; no update or delete)
CREATE POLICY "admin_audit_logs_admin_select" ON public.admin_audit_logs
  FOR SELECT TO authenticated
  USING (public.is_admin());

CREATE POLICY "admin_audit_logs_admin_insert" ON public.admin_audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

-- Student OTPs: zero client policies (service_role only)
CREATE POLICY "student_otps_deny_all" ON public.student_otps
  FOR ALL TO anon, authenticated
  USING (false)
  WITH CHECK (false);
