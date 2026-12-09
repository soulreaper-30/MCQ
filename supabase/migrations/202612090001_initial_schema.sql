-- ============================================================================
-- Online Examination Management System — Initial PostgreSQL Schema
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Profiles (authenticated administrative/proctor users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  full_name text NOT NULL DEFAULT 'Administrator',
  department text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Admin Roles (Role-Based Access Control)
CREATE TABLE IF NOT EXISTS public.admin_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'admin' CHECK (role IN ('super_admin', 'admin', 'proctor')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Application-wide Settings (Singleton row id = 1)
CREATE TABLE IF NOT EXISTS public.app_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  institution_name text NOT NULL DEFAULT 'Hindustan Institute of Technology & Science',
  portal_title text NOT NULL DEFAULT 'University Online Examination Portal',
  max_roster_capacity integer NOT NULL DEFAULT 92 CHECK (max_roster_capacity > 0),
  require_student_otp boolean NOT NULL DEFAULT false,
  default_duration_minutes integer NOT NULL DEFAULT 10 CHECK (default_duration_minutes > 0),
  default_per_question_seconds integer NOT NULL DEFAULT 60 CHECK (default_per_question_seconds >= 0),
  default_marks_per_question numeric(6,2) NOT NULL DEFAULT 1.00 CHECK (default_marks_per_question > 0),
  default_negative_marks numeric(6,2) NOT NULL DEFAULT 0.00 CHECK (default_negative_marks >= 0),
  default_warning_threshold integer NOT NULL DEFAULT 2 CHECK (default_warning_threshold >= 1),
  default_max_violations integer NOT NULL DEFAULT 3 CHECK (default_max_violations >= 1),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Student Roster
CREATE TABLE IF NOT EXISTS public.student_roster (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  register_number text NOT NULL,
  full_name text NOT NULL,
  email text NOT NULL,
  department text,
  is_eligible boolean NOT NULL DEFAULT true,
  is_blocked boolean NOT NULL DEFAULT false,
  block_reason text,
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_student_roster_register_number
  ON public.student_roster (upper(trim(register_number)));

CREATE UNIQUE INDEX IF NOT EXISTS uq_student_roster_email
  ON public.student_roster (lower(trim(email)));

CREATE INDEX IF NOT EXISTS idx_student_roster_department
  ON public.student_roster (department);

-- 4. Examinations
CREATE TABLE IF NOT EXISTS public.examinations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  instructions text NOT NULL DEFAULT '',
  department text,
  total_questions integer NOT NULL DEFAULT 10 CHECK (total_questions >= 1),
  duration_minutes integer NOT NULL DEFAULT 10 CHECK (duration_minutes >= 1),
  per_question_seconds integer NOT NULL DEFAULT 60 CHECK (per_question_seconds >= 0),
  marks_per_question numeric(6,2) NOT NULL DEFAULT 1.00 CHECK (marks_per_question > 0),
  negative_marks numeric(6,2) NOT NULL DEFAULT 0.00 CHECK (negative_marks >= 0),
  max_attempts integer NOT NULL DEFAULT 1 CHECK (max_attempts >= 1),
  is_active boolean NOT NULL DEFAULT false,
  starts_at timestamptz,
  ends_at timestamptz,
  fullscreen_required boolean NOT NULL DEFAULT true,
  tab_switch_warning boolean NOT NULL DEFAULT true,
  auto_lock_on_violation boolean NOT NULL DEFAULT true,
  warning_threshold integer NOT NULL DEFAULT 2 CHECK (warning_threshold >= 1),
  max_violations integer NOT NULL DEFAULT 3 CHECK (max_violations >= 1),
  auto_submit_on_timeout boolean NOT NULL DEFAULT true,
  auto_lock_result_policy text NOT NULL DEFAULT 'grade_submitted'
    CHECK (auto_lock_result_policy IN ('grade_submitted', 'zero_score', 'hold_for_review')),
  randomize_questions boolean NOT NULL DEFAULT true,
  randomize_options boolean NOT NULL DEFAULT true,
  allow_mark_for_review boolean NOT NULL DEFAULT true,
  show_results_immediately boolean NOT NULL DEFAULT true,
  results_released boolean NOT NULL DEFAULT false,
  require_otp boolean NOT NULL DEFAULT false,
  restrict_to_eligibility_list boolean NOT NULL DEFAULT false,
  is_demo boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_exam_schedule CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS idx_examinations_active ON public.examinations (is_active);

-- Per-examination student eligibility mapping
CREATE TABLE IF NOT EXISTS public.exam_eligibility (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id uuid NOT NULL REFERENCES public.examinations(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.student_roster(id) ON DELETE CASCADE,
  is_allowed boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (exam_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_exam_eligibility_exam ON public.exam_eligibility (exam_id);
CREATE INDEX IF NOT EXISTS idx_exam_eligibility_student ON public.exam_eligibility (student_id);

-- 5. Questions (Answer keys are isolated in question_answer_keys — never stored here)
CREATE TABLE IF NOT EXISTS public.questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id uuid NOT NULL REFERENCES public.examinations(id) ON DELETE CASCADE,
  question_text text NOT NULL,
  options jsonb NOT NULL,
  marks numeric(6,2) NOT NULL DEFAULT 1.00 CHECK (marks > 0),
  topic text,
  difficulty text NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy', 'medium', 'hard')),
  is_active boolean NOT NULL DEFAULT true,
  display_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_questions_options_array CHECK (
    jsonb_typeof(options) = 'array' AND jsonb_array_length(options) >= 4
  )
);

CREATE INDEX IF NOT EXISTS idx_questions_exam_active ON public.questions (exam_id, is_active, display_order);

-- Isolated Server-Side / Admin-Only Answer Keys
CREATE TABLE IF NOT EXISTS public.question_answer_keys (
  question_id uuid PRIMARY KEY REFERENCES public.questions(id) ON DELETE CASCADE,
  correct_option_id text NOT NULL,
  explanation text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 6. Exam Attempts
CREATE TABLE IF NOT EXISTS public.exam_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id uuid NOT NULL REFERENCES public.examinations(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.student_roster(id) ON DELETE CASCADE,
  attempt_number integer NOT NULL DEFAULT 1 CHECK (attempt_number >= 1),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'in_progress', 'completed', 'auto_locked', 'expired')),
  session_token_hash text,
  question_order jsonb NOT NULL DEFAULT '[]'::jsonb,
  option_order jsonb NOT NULL DEFAULT '{}'::jsonb,
  current_question_index integer NOT NULL DEFAULT 0,
  started_at timestamptz,
  server_deadline_at timestamptz,
  question_started_at timestamptz,
  submitted_at timestamptz,
  last_activity_at timestamptz NOT NULL DEFAULT now(),
  violation_count integer NOT NULL DEFAULT 0 CHECK (violation_count >= 0),
  lock_reason text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Prevent duplicate active attempts per student & examination
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_exam_attempt
  ON public.exam_attempts (exam_id, student_id)
  WHERE status IN ('pending', 'in_progress');

CREATE INDEX IF NOT EXISTS idx_exam_attempts_exam_status ON public.exam_attempts (exam_id, status);
CREATE INDEX IF NOT EXISTS idx_exam_attempts_student ON public.exam_attempts (student_id);

-- 7. Student Answers
CREATE TABLE IF NOT EXISTS public.student_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id uuid NOT NULL REFERENCES public.exam_attempts(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  selected_option_id text,
  is_marked_for_review boolean NOT NULL DEFAULT false,
  time_spent_seconds integer NOT NULL DEFAULT 0 CHECK (time_spent_seconds >= 0),
  answered_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (attempt_id, question_id)
);

CREATE INDEX IF NOT EXISTS idx_student_answers_attempt ON public.student_answers (attempt_id);

-- 8. Exam Violations
CREATE TABLE IF NOT EXISTS public.exam_violations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id uuid NOT NULL REFERENCES public.exam_attempts(id) ON DELETE CASCADE,
  exam_id uuid NOT NULL REFERENCES public.examinations(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.student_roster(id) ON DELETE CASCADE,
  violation_type text NOT NULL CHECK (
    violation_type IN (
      'tab_switch',
      'visibility_hidden',
      'window_blur',
      'window_focus_restored',
      'fullscreen_exit',
      'copy',
      'paste',
      'cut',
      'context_menu',
      'text_select',
      'restricted_shortcut',
      'page_reload'
    )
  ),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  violation_number integer NOT NULL CHECK (violation_number >= 1),
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_exam_violations_attempt ON public.exam_violations (attempt_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_exam_violations_exam ON public.exam_violations (exam_id);

-- 9. Result Records
CREATE TABLE IF NOT EXISTS public.result_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id uuid NOT NULL UNIQUE REFERENCES public.exam_attempts(id) ON DELETE CASCADE,
  exam_id uuid NOT NULL REFERENCES public.examinations(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.student_roster(id) ON DELETE CASCADE,
  total_questions integer NOT NULL CHECK (total_questions >= 0),
  correct_answers integer NOT NULL CHECK (correct_answers >= 0),
  incorrect_answers integer NOT NULL CHECK (incorrect_answers >= 0),
  unanswered_questions integer NOT NULL CHECK (unanswered_questions >= 0),
  marks_obtained numeric(8,2) NOT NULL,
  total_marks numeric(8,2) NOT NULL CHECK (total_marks >= 0),
  percentage numeric(5,2) NOT NULL,
  time_taken_seconds integer NOT NULL DEFAULT 0 CHECK (time_taken_seconds >= 0),
  status text NOT NULL CHECK (status IN ('Completed', 'Auto-Locked', 'Pending', 'Not Attempted')),
  is_released boolean NOT NULL DEFAULT true,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  calculated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_result_records_exam ON public.result_records (exam_id);
CREATE INDEX IF NOT EXISTS idx_result_records_student ON public.result_records (student_id);

-- 10. Admin Audit Logs (Append-only administrative accountability)
CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  admin_email text,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created ON public.admin_audit_logs (created_at DESC);

-- Server-side Student OTPs (service_role only)
CREATE TABLE IF NOT EXISTS public.student_otps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.student_roster(id) ON DELETE CASCADE,
  exam_id uuid NOT NULL REFERENCES public.examinations(id) ON DELETE CASCADE,
  otp_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Automatic updated_at trigger helper
CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_updated ON public.profiles;
CREATE TRIGGER trg_profiles_updated BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_admin_roles_updated ON public.admin_roles;
CREATE TRIGGER trg_admin_roles_updated BEFORE UPDATE ON public.admin_roles
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_app_settings_updated ON public.app_settings;
CREATE TRIGGER trg_app_settings_updated BEFORE UPDATE ON public.app_settings
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_student_roster_updated ON public.student_roster;
CREATE TRIGGER trg_student_roster_updated BEFORE UPDATE ON public.student_roster
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_examinations_updated ON public.examinations;
CREATE TRIGGER trg_examinations_updated BEFORE UPDATE ON public.examinations
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_questions_updated ON public.questions;
CREATE TRIGGER trg_questions_updated BEFORE UPDATE ON public.questions
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_question_keys_updated ON public.question_answer_keys;
CREATE TRIGGER trg_question_keys_updated BEFORE UPDATE ON public.question_answer_keys
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_exam_attempts_updated ON public.exam_attempts;
CREATE TRIGGER trg_exam_attempts_updated BEFORE UPDATE ON public.exam_attempts
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_student_answers_updated ON public.student_answers;
CREATE TRIGGER trg_student_answers_updated BEFORE UPDATE ON public.student_answers
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
