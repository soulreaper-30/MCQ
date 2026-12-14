-- FormGuard: Row Level Security (RLS), Authorization Helpers, Privileged RPCs, and Realtime Configuration

-- 1. Admin authorization helper functions
CREATE OR REPLACE FUNCTION public.is_active_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND is_active = true
      AND role IN ('super_admin', 'admin', 'proctor')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_full_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND is_active = true
      AND role IN ('super_admin', 'admin')
  );
$$;

-- 2. Enable RLS on all 14 tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.examinations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.examination_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.examination_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admission_authorizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.examination_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.examination_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;

-- 3. Policies: Active Admins only for sensitive/privileged tables
-- Profiles: users can view their own profile; active admins can view all profiles; super_admin/admin manage
CREATE POLICY "profiles_self_or_admin_select" ON public.profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.is_active_admin());

CREATE POLICY "profiles_admin_all" ON public.profiles
  FOR ALL TO authenticated
  USING (public.is_full_admin())
  WITH CHECK (public.is_full_admin());

-- Examinations & settings: Admins full access; public students read via Edge Functions (or published exam metadata only)
CREATE POLICY "examinations_admin_all" ON public.examinations
  FOR ALL TO authenticated
  USING (public.is_active_admin())
  WITH CHECK (public.is_full_admin());

CREATE POLICY "examination_settings_admin_all" ON public.examination_settings
  FOR ALL TO authenticated
  USING (public.is_active_admin())
  WITH CHECK (public.is_full_admin());

-- Questions & sections & options: STRICTLY admin-only (prevents answer key exposure)
CREATE POLICY "question_sections_admin_all" ON public.question_sections
  FOR ALL TO authenticated
  USING (public.is_active_admin())
  WITH CHECK (public.is_full_admin());

CREATE POLICY "questions_admin_all" ON public.questions
  FOR ALL TO authenticated
  USING (public.is_active_admin())
  WITH CHECK (public.is_full_admin());

CREATE POLICY "question_options_admin_all" ON public.question_options
  FOR ALL TO authenticated
  USING (public.is_active_admin())
  WITH CHECK (public.is_full_admin());

-- Students, registrations, authorizations, attempts, responses, security events, results, audit logs:
-- Students NEVER query these directly via anon key; all student actions go through authenticated/signed Edge Functions.
CREATE POLICY "students_admin_all" ON public.students
  FOR ALL TO authenticated
  USING (public.is_active_admin())
  WITH CHECK (public.is_full_admin());

CREATE POLICY "registrations_admin_all" ON public.examination_registrations
  FOR ALL TO authenticated
  USING (public.is_active_admin())
  WITH CHECK (public.is_active_admin());

CREATE POLICY "authorizations_admin_all" ON public.admission_authorizations
  FOR ALL TO authenticated
  USING (public.is_active_admin())
  WITH CHECK (public.is_active_admin());

CREATE POLICY "attempts_admin_all" ON public.examination_attempts
  FOR ALL TO authenticated
  USING (public.is_active_admin())
  WITH CHECK (public.is_active_admin());

CREATE POLICY "responses_admin_all" ON public.student_responses
  FOR ALL TO authenticated
  USING (public.is_active_admin())
  WITH CHECK (public.is_full_admin());

CREATE POLICY "security_events_admin_all" ON public.security_events
  FOR ALL TO authenticated
  USING (public.is_active_admin())
  WITH CHECK (public.is_active_admin());

CREATE POLICY "results_admin_all" ON public.examination_results
  FOR ALL TO authenticated
  USING (public.is_active_admin())
  WITH CHECK (public.is_full_admin());

CREATE POLICY "audit_logs_admin_select" ON public.admin_audit_logs
  FOR SELECT TO authenticated
  USING (public.is_active_admin());

CREATE POLICY "audit_logs_admin_insert" ON public.admin_audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (public.is_active_admin());

-- 4. Application Settings table / Storage bucket for Question Images
INSERT INTO storage.buckets (id, name, public)
VALUES ('question-images', 'question-images', true)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "question_images_public_read" ON storage.objects
  FOR SELECT TO public
  USING (bucket_id = 'question-images');

CREATE POLICY "question_images_admin_upload" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'question-images' AND public.is_full_admin());

CREATE POLICY "question_images_admin_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'question-images' AND public.is_full_admin());

-- 5. Privileged Admin RPCs (Server-side validated admission, revocation, reset, scoring adjustment)

CREATE OR REPLACE FUNCTION public.admin_admit_registration(p_registration_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_reg RECORD;
  v_settings RECORD;
  v_exam RECORD;
  v_raw_token TEXT;
  v_token_hash TEXT;
  v_expires_at TIMESTAMPTZ;
  v_auth_id UUID;
BEGIN
  IF NOT public.is_active_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Active administrator role required';
  END IF;

  SELECT * INTO v_reg
  FROM public.examination_registrations
  WHERE id = p_registration_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Registration not found';
  END IF;

  SELECT * INTO v_exam FROM public.examinations WHERE id = v_reg.examination_id;
  IF v_exam.status IN ('admission_closed', 'closed', 'archived') THEN
    RAISE EXCEPTION 'Admissions are closed for this examination';
  END IF;

  SELECT * INTO v_settings FROM public.examination_settings WHERE examination_id = v_reg.examination_id;
  v_expires_at := now() + make_interval(mins => COALESCE(v_settings.admission_expiry_minutes, 30));

  -- Revoke any prior unused ISSUED authorizations for this registration
  UPDATE public.admission_authorizations
  SET status = 'REVOKED', revoked_at = now()
  WHERE registration_id = v_reg.id AND status = 'ISSUED';

  v_raw_token := encode(gen_random_bytes(24), 'hex');
  v_token_hash := encode(digest(v_raw_token, 'sha256'), 'hex');

  INSERT INTO public.admission_authorizations (
    examination_id, registration_id, student_id, token_hash, status, expires_at, issued_by
  )
  VALUES (
    v_reg.examination_id, v_reg.id, v_reg.student_id, v_token_hash, 'ISSUED', v_expires_at, auth.uid()
  )
  RETURNING id INTO v_auth_id;

  UPDATE public.examination_registrations
  SET admission_status = 'APPROVED',
      reviewed_at = now(),
      reviewed_by = auth.uid(),
      rejection_reason = NULL
  WHERE id = v_reg.id;

  INSERT INTO public.admin_audit_logs (admin_user_id, action, target_type, target_id, examination_id, details)
  VALUES (
    auth.uid(),
    'ADMIT_STUDENT',
    'examination_registration',
    v_reg.id::text,
    v_reg.examination_id,
    jsonb_build_object('registration_number', v_reg.registration_number, 'authorization_id', v_auth_id, 'expires_at', v_expires_at)
  );

  RETURN jsonb_build_object('registration_id', v_reg.id, 'authorization_id', v_auth_id, 'expires_at', v_expires_at);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_admit_all_waiting(p_examination_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reg RECORD;
  v_count INTEGER := 0;
BEGIN
  IF NOT public.is_active_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Active administrator role required';
  END IF;

  FOR v_reg IN
    SELECT id FROM public.examination_registrations
    WHERE examination_id = p_examination_id
      AND admission_status = 'WAITING'
    ORDER BY registered_at ASC
  LOOP
    PERFORM public.admin_admit_registration(v_reg.id);
    v_count := v_count + 1;
  END LOOP;

  INSERT INTO public.admin_audit_logs (admin_user_id, action, target_type, target_id, examination_id, details)
  VALUES (
    auth.uid(),
    'ADMIT_ALL_WAITING',
    'examination',
    p_examination_id::text,
    p_examination_id,
    jsonb_build_object('admitted_count', v_count)
  );

  RETURN v_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reject_registration(p_registration_id UUID, p_reason TEXT DEFAULT 'Rejected by administrator')
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reg RECORD;
BEGIN
  IF NOT public.is_active_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Active administrator role required';
  END IF;

  SELECT * INTO v_reg FROM public.examination_registrations WHERE id = p_registration_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Registration not found';
  END IF;

  UPDATE public.admission_authorizations
  SET status = 'REVOKED', revoked_at = now()
  WHERE registration_id = p_registration_id AND status = 'ISSUED';

  UPDATE public.examination_registrations
  SET admission_status = 'REJECTED',
      reviewed_at = now(),
      reviewed_by = auth.uid(),
      rejection_reason = p_reason
  WHERE id = p_registration_id;

  INSERT INTO public.admin_audit_logs (admin_user_id, action, target_type, target_id, examination_id, details)
  VALUES (
    auth.uid(),
    'REJECT_STUDENT',
    'examination_registration',
    p_registration_id::text,
    v_reg.examination_id,
    jsonb_build_object('registration_number', v_reg.registration_number, 'reason', p_reason)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_revoke_admission(p_registration_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reg RECORD;
  v_has_active_attempt BOOLEAN;
BEGIN
  IF NOT public.is_active_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Active administrator role required';
  END IF;

  SELECT * INTO v_reg FROM public.examination_registrations WHERE id = p_registration_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Registration not found';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.examination_attempts
    WHERE registration_id = p_registration_id AND is_reset_archived = false
  ) INTO v_has_active_attempt;

  IF v_has_active_attempt THEN
    RAISE EXCEPTION 'Cannot revoke unused admission: student has already started an attempt';
  END IF;

  UPDATE public.admission_authorizations
  SET status = 'REVOKED', revoked_at = now()
  WHERE registration_id = p_registration_id AND status = 'ISSUED';

  UPDATE public.examination_registrations
  SET admission_status = 'REVOKED',
      reviewed_at = now(),
      reviewed_by = auth.uid()
  WHERE id = p_registration_id;

  INSERT INTO public.admin_audit_logs (admin_user_id, action, target_type, target_id, examination_id, details)
  VALUES (
    auth.uid(),
    'REVOKE_ADMISSION',
    'examination_registration',
    p_registration_id::text,
    v_reg.examination_id,
    jsonb_build_object('registration_number', v_reg.registration_number)
  );

  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_close_admission(p_examination_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_active_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  UPDATE public.examinations
  SET status = 'admission_closed'
  WHERE id = p_examination_id;

  INSERT INTO public.admin_audit_logs (admin_user_id, action, target_type, target_id, examination_id, details)
  VALUES (auth.uid(), 'CLOSE_ADMISSION', 'examination', p_examination_id::text, p_examination_id, '{}'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reset_attempt(p_registration_id UUID, p_reason TEXT DEFAULT 'Genuine technical interruption approved by admin')
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reg RECORD;
BEGIN
  IF NOT public.is_full_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Full administrator role required to reset attempts';
  END IF;

  SELECT * INTO v_reg FROM public.examination_registrations WHERE id = p_registration_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Registration not found';
  END IF;

  -- Preserve original attempt, responses, results, and security events by marking is_reset_archived = true
  UPDATE public.examination_attempts
  SET is_reset_archived = true
  WHERE registration_id = p_registration_id AND is_reset_archived = false;

  UPDATE public.admission_authorizations
  SET status = 'REVOKED', revoked_at = now()
  WHERE registration_id = p_registration_id AND status = 'ISSUED';

  UPDATE public.examination_registrations
  SET admission_status = 'WAITING',
      eligibility_reset_count = eligibility_reset_count + 1,
      reviewed_at = now(),
      reviewed_by = auth.uid(),
      rejection_reason = NULL
  WHERE id = p_registration_id;

  INSERT INTO public.admin_audit_logs (admin_user_id, action, target_type, target_id, examination_id, details)
  VALUES (
    auth.uid(),
    'RESET_STUDENT_ELIGIBILITY',
    'examination_registration',
    p_registration_id::text,
    v_reg.examination_id,
    jsonb_build_object('registration_number', v_reg.registration_number, 'reason', p_reason)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_adjust_marks(
  p_result_id UUID,
  p_adjustment NUMERIC,
  p_reason TEXT
)
RETURNS public.examination_results
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_res public.examination_results;
  v_new_final NUMERIC(8,2);
  v_new_pct NUMERIC(6,2);
BEGIN
  IF NOT public.is_full_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Full administrator role required';
  END IF;

  SELECT * INTO v_res FROM public.examination_results WHERE id = p_result_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Result record not found';
  END IF;

  -- Preserve system_score intact; store separate professor_adjusted_marks and final_marks
  v_new_final := GREATEST(0, ROUND(v_res.system_score + COALESCE(p_adjustment, 0), 2));
  IF v_res.total_possible_marks > 0 THEN
    v_new_pct := ROUND((v_new_final / v_res.total_possible_marks) * 100.0, 2);
  ELSE
    v_new_pct := 0;
  END IF;

  UPDATE public.examination_results
  SET professor_adjusted_marks = p_adjustment,
      adjustment_reason = p_reason,
      adjusted_by = auth.uid(),
      adjusted_at = now(),
      final_marks = v_new_final,
      percentage = v_new_pct
  WHERE id = p_result_id
  RETURNING * INTO v_res;

  INSERT INTO public.admin_audit_logs (admin_user_id, action, target_type, target_id, examination_id, details)
  VALUES (
    auth.uid(),
    'ADJUST_MARKS',
    'examination_result',
    p_result_id::text,
    v_res.examination_id,
    jsonb_build_object(
      'system_score', v_res.system_score,
      'professor_adjusted_marks', p_adjustment,
      'final_marks', v_new_final,
      'reason', p_reason
    )
  );

  RETURN v_res;
END;
$$;

-- Sync total_questions counter on examinations automatically
CREATE OR REPLACE FUNCTION public.sync_exam_question_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_exam_id UUID;
BEGIN
  v_exam_id := COALESCE(NEW.examination_id, OLD.examination_id);
  UPDATE public.examinations
  SET total_questions = (
    SELECT COUNT(*)::int FROM public.questions WHERE examination_id = v_exam_id
  )
  WHERE id = v_exam_id;
  RETURN NULL;
END;
$$;

CREATE TRIGGER trg_questions_count_sync
  AFTER INSERT OR DELETE ON public.questions
  FOR EACH ROW EXECUTE FUNCTION public.sync_exam_question_count();

CREATE OR REPLACE FUNCTION public.admin_delete_registration(p_registration_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_reg RECORD;
BEGIN
  IF NOT public.is_active_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Active administrator role required';
  END IF;

  SELECT * INTO v_reg
  FROM public.examination_registrations
  WHERE id = p_registration_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Registration not found';
  END IF;

  INSERT INTO public.admin_audit_logs (admin_user_id, action, target_type, target_id, examination_id, details)
  VALUES (
    auth.uid(),
    'DELETE_REGISTRATION',
    'examination_registration',
    p_registration_id::text,
    v_reg.examination_id,
    jsonb_build_object(
      'registration_number', v_reg.registration_number,
      'student_name', v_reg.student_name,
      'admission_status', v_reg.admission_status
    )
  );

  DELETE FROM public.examination_registrations WHERE id = p_registration_id;
END;
$$;

-- 6. Grants
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_active_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_full_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_admit_registration(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_admit_all_waiting(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_reject_registration(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_revoke_admission(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_close_admission(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_reset_attempt(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_adjust_marks(UUID, NUMERIC, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_registration(UUID) TO authenticated;

-- 7. Enable Realtime on live monitoring tables
ALTER PUBLICATION supabase_realtime ADD TABLE public.examination_registrations;
ALTER PUBLICATION supabase_realtime ADD TABLE public.examination_attempts;
ALTER PUBLICATION supabase_realtime ADD TABLE public.security_events;
ALTER PUBLICATION supabase_realtime ADD TABLE public.examination_results;
