-- ============================================================================
-- Secure Admin RPC for Force-Locking Active Attempts (with Audit Log)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_force_lock_attempt(
  p_attempt_id uuid,
  p_reason text DEFAULT 'Force-locked by administrator during live monitoring'
)
RETURNS public.result_records
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_email text;
  v_result public.result_records%ROWTYPE;
BEGIN
  IF NOT public.is_admin(v_uid) THEN
    RAISE EXCEPTION 'Unauthorized: administrator role required.';
  END IF;

  SELECT email INTO v_email FROM auth.users WHERE id = v_uid;

  SELECT * INTO v_result
  FROM public.grade_and_finalize_attempt(p_attempt_id, 'auto_locked', p_reason);

  INSERT INTO public.admin_audit_logs (
    admin_user_id,
    admin_email,
    action,
    entity_type,
    entity_id,
    details
  ) VALUES (
    v_uid,
    v_email,
    'FORCE_LOCK_ATTEMPT',
    'exam_attempts',
    p_attempt_id::text,
    jsonb_build_object('reason', p_reason)
  );

  RETURN v_result;
END;
$$;
