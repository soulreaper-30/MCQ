-- ============================================================================
-- Least-Privilege Schema Grants for Supabase Roles (Governed by RLS Policies)
-- Ensures authenticated admins and Edge Functions have table-level SQL
-- privileges while keeping sensitive tables inaccessible to anon/students.
-- ============================================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- Service role (Edge Functions) full privileges
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;

-- Public (anon) only allowed to read non-sensitive active catalog & app settings (filtered by RLS)
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
GRANT SELECT ON public.app_settings, public.examinations TO anon;

-- Authenticated users (admins & proctors; every row gated by public.is_admin() or own-row RLS)
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM authenticated;
GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT ON public.admin_roles TO authenticated;
GRANT SELECT, UPDATE ON public.app_settings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.examinations,
  public.student_roster,
  public.exam_eligibility,
  public.questions,
  public.question_answer_keys
TO authenticated;
GRANT SELECT, UPDATE, DELETE ON
  public.exam_attempts,
  public.result_records
TO authenticated;
GRANT SELECT ON
  public.student_answers,
  public.exam_violations
TO authenticated;
GRANT SELECT, INSERT ON public.admin_audit_logs TO authenticated;

GRANT EXECUTE ON FUNCTION public.is_admin(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_force_lock_attempt(uuid, text) TO authenticated;
