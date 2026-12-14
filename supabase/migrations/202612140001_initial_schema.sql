-- FormGuard: Normalized PostgreSQL Schema (14 Core Tables)
-- Run in Supabase SQL Editor or via `supabase db push`

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Shared updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- 1. profiles (Administrator & Proctor accounts linked to auth.users)
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('super_admin', 'admin', 'proctor')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. examinations
CREATE TABLE public.examinations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  share_code TEXT NOT NULL UNIQUE DEFAULT encode(gen_random_bytes(6), 'hex'),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  instructions TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (
    status IN ('draft', 'published', 'active', 'paused', 'admission_closed', 'closed', 'archived')
  ),
  duration_minutes INTEGER NOT NULL DEFAULT 30 CHECK (duration_minutes > 0 AND duration_minutes <= 600),
  start_time TIMESTAMPTZ,
  end_time TIMESTAMPTZ,
  max_capacity INTEGER NOT NULL DEFAULT 100 CHECK (max_capacity > 0 AND max_capacity <= 10000),
  total_questions INTEGER NOT NULL DEFAULT 0 CHECK (total_questions >= 0),
  marks_per_question NUMERIC(8,2) NOT NULL DEFAULT 1.00 CHECK (marks_per_question >= 0),
  negative_marking_enabled BOOLEAN NOT NULL DEFAULT false,
  negative_marks_per_question NUMERIC(8,2) NOT NULL DEFAULT 0.00 CHECK (negative_marks_per_question >= 0),
  max_attempts_per_student INTEGER NOT NULL DEFAULT 1 CHECK (max_attempts_per_student >= 1),
  access_code TEXT,
  is_available BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_exam_window CHECK (end_time IS NULL OR start_time IS NULL OR end_time > start_time)
);

CREATE INDEX idx_examinations_status ON public.examinations(status);
CREATE INDEX idx_examinations_share_code ON public.examinations(share_code);

CREATE TRIGGER trg_examinations_updated_at
  BEFORE UPDATE ON public.examinations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. examination_settings
CREATE TABLE public.examination_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  examination_id UUID NOT NULL UNIQUE REFERENCES public.examinations(id) ON DELETE CASCADE,
  randomize_questions BOOLEAN NOT NULL DEFAULT false,
  randomize_options BOOLEAN NOT NULL DEFAULT false,
  presentation_mode TEXT NOT NULL DEFAULT 'single_question' CHECK (presentation_mode IN ('continuous', 'section', 'single_question')),
  require_email BOOLEAN NOT NULL DEFAULT true,
  allowed_email_domains TEXT NOT NULL DEFAULT '',
  require_access_code BOOLEAN NOT NULL DEFAULT false,
  registration_number_pattern TEXT NOT NULL DEFAULT '^[A-Za-z0-9/_-]{3,32}$',
  publish_results_immediately BOOLEAN NOT NULL DEFAULT false,
  results_published BOOLEAN NOT NULL DEFAULT false,
  pass_percentage NUMERIC(5,2) NOT NULL DEFAULT 40.00 CHECK (pass_percentage >= 0 AND pass_percentage <= 100),
  fullscreen_mode BOOLEAN NOT NULL DEFAULT false,
  fullscreen_policy TEXT NOT NULL DEFAULT 'log_only' CHECK (fullscreen_policy IN ('log_only', 'warn', 'terminate')),
  paste_policy TEXT NOT NULL DEFAULT 'log_only' CHECK (paste_policy IN ('log_only', 'block_and_log', 'terminate')),
  zero_score_on_termination BOOLEAN NOT NULL DEFAULT true,
  admission_expiry_minutes INTEGER NOT NULL DEFAULT 30 CHECK (admission_expiry_minutes >= 1 AND admission_expiry_minutes <= 1440),
  questions_per_attempt INTEGER CHECK (questions_per_attempt IS NULL OR questions_per_attempt >= 1),
  seconds_per_question INTEGER CHECK (seconds_per_question IS NULL OR seconds_per_question >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_examination_settings_updated_at
  BEFORE UPDATE ON public.examination_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. question_sections
CREATE TABLE public.question_sections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  examination_id UUID NOT NULL REFERENCES public.examinations(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_question_sections_exam ON public.question_sections(examination_id, sort_order);

CREATE TRIGGER trg_question_sections_updated_at
  BEFORE UPDATE ON public.question_sections
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5. questions
CREATE TABLE public.questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  examination_id UUID NOT NULL REFERENCES public.examinations(id) ON DELETE CASCADE,
  section_id UUID REFERENCES public.question_sections(id) ON DELETE SET NULL,
  question_text TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  image_url TEXT,
  marks NUMERIC(8,2) NOT NULL DEFAULT 1.00 CHECK (marks >= 0),
  negative_marks NUMERIC(8,2) NOT NULL DEFAULT 0.00 CHECK (negative_marks >= 0),
  is_required BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_questions_exam_order ON public.questions(examination_id, sort_order);
CREATE INDEX idx_questions_section ON public.questions(section_id);

CREATE TRIGGER trg_questions_updated_at
  BEFORE UPDATE ON public.questions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 6. question_options (Correct answer key column is_correct MUST NEVER be exposed to students)
CREATE TABLE public.question_options (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  option_label TEXT NOT NULL DEFAULT 'A',
  option_text TEXT NOT NULL,
  is_correct BOOLEAN NOT NULL DEFAULT false,
  sort_order INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_question_options_question ON public.question_options(question_id, sort_order);

CREATE TRIGGER trg_question_options_updated_at
  BEFORE UPDATE ON public.question_options
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 7. students
CREATE TABLE public.students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_number TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  email TEXT,
  last_device_info TEXT,
  last_browser_info TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_students_reg_number ON public.students(registration_number);

CREATE TRIGGER trg_students_updated_at
  BEFORE UPDATE ON public.students
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 8. examination_registrations
CREATE TABLE public.examination_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  examination_id UUID NOT NULL REFERENCES public.examinations(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  registration_number TEXT NOT NULL,
  student_name TEXT NOT NULL,
  student_email TEXT,
  admission_status TEXT NOT NULL DEFAULT 'WAITING' CHECK (
    admission_status IN ('WAITING', 'APPROVED', 'REJECTED', 'REVOKED', 'EXPIRED')
  ),
  eligibility_reset_count INTEGER NOT NULL DEFAULT 0,
  device_info TEXT,
  browser_info TEXT,
  user_agent TEXT,
  registered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at TIMESTAMPTZ,
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  rejection_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uniq_exam_student_registration UNIQUE (examination_id, student_id),
  CONSTRAINT uniq_exam_reg_number UNIQUE (examination_id, registration_number)
);

CREATE INDEX idx_exam_regs_exam_status ON public.examination_registrations(examination_id, admission_status);
CREATE INDEX idx_exam_regs_reg_num ON public.examination_registrations(registration_number);

CREATE TRIGGER trg_examination_registrations_updated_at
  BEFORE UPDATE ON public.examination_registrations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 9. admission_authorizations (Expiring, single-use admission tokens)
CREATE TABLE public.admission_authorizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  examination_id UUID NOT NULL REFERENCES public.examinations(id) ON DELETE CASCADE,
  registration_id UUID NOT NULL REFERENCES public.examination_registrations(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'ISSUED' CHECK (
    status IN ('ISSUED', 'CONSUMED', 'REVOKED', 'EXPIRED')
  ),
  expires_at TIMESTAMPTZ NOT NULL,
  issued_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  consumed_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_admission_auth_reg ON public.admission_authorizations(registration_id, status);
CREATE UNIQUE INDEX uniq_active_issued_auth_per_reg
  ON public.admission_authorizations(registration_id)
  WHERE status = 'ISSUED';

CREATE TRIGGER trg_admission_authorizations_updated_at
  BEFORE UPDATE ON public.admission_authorizations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 10. examination_attempts
CREATE TABLE public.examination_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  examination_id UUID NOT NULL REFERENCES public.examinations(id) ON DELETE CASCADE,
  registration_id UUID NOT NULL REFERENCES public.examination_registrations(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  authorization_id UUID REFERENCES public.admission_authorizations(id) ON DELETE SET NULL,
  attempt_number INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'IN_PROGRESS' CHECK (
    status IN ('IN_PROGRESS', 'SUBMITTED', 'AUTO_SUBMITTED', 'TERMINATED')
  ),
  is_reset_archived BOOLEAN NOT NULL DEFAULT false,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deadline_at TIMESTAMPTZ NOT NULL,
  submitted_at TIMESTAMPTZ,
  terminated_at TIMESTAMPTZ,
  termination_reason TEXT,
  question_order JSONB NOT NULL DEFAULT '[]'::jsonb,
  option_orders JSONB NOT NULL DEFAULT '{}'::jsonb,
  expired_question_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  session_nonce_hash TEXT NOT NULL,
  last_activity_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_saved_at TIMESTAMPTZ,
  device_info TEXT,
  browser_info TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enforce that a registration cannot have duplicate active/completed/terminated attempts unless admin archived/reset
CREATE UNIQUE INDEX uniq_active_attempt_per_registration
  ON public.examination_attempts(examination_id, registration_id)
  WHERE is_reset_archived = false;

CREATE INDEX idx_exam_attempts_exam_status ON public.examination_attempts(examination_id, status);
CREATE INDEX idx_exam_attempts_student ON public.examination_attempts(student_id);

CREATE TRIGGER trg_examination_attempts_updated_at
  BEFORE UPDATE ON public.examination_attempts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 11. student_responses
CREATE TABLE public.student_responses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id UUID NOT NULL REFERENCES public.examination_attempts(id) ON DELETE CASCADE,
  examination_id UUID NOT NULL REFERENCES public.examinations(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  selected_option_id UUID REFERENCES public.question_options(id) ON DELETE SET NULL,
  client_updated_at TIMESTAMPTZ,
  saved_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uniq_attempt_question_response UNIQUE (attempt_id, question_id)
);

CREATE INDEX idx_student_responses_attempt ON public.student_responses(attempt_id);
CREATE INDEX idx_student_responses_exam ON public.student_responses(examination_id);

CREATE TRIGGER trg_student_responses_updated_at
  BEFORE UPDATE ON public.student_responses
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 12. security_events
CREATE TABLE public.security_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  examination_id UUID NOT NULL REFERENCES public.examinations(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  attempt_id UUID NOT NULL REFERENCES public.examination_attempts(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (
    event_type IN (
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
      'EXAM_TERMINATED'
    )
  ),
  question_id UUID REFERENCES public.questions(id) ON DELETE SET NULL,
  elapsed_seconds INTEGER,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  enforcement_outcome TEXT NOT NULL DEFAULT 'LOGGED' CHECK (
    enforcement_outcome IN ('LOGGED', 'BLOCKED', 'WARNED', 'TERMINATED')
  ),
  server_timestamp TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_security_events_exam_ts ON public.security_events(examination_id, server_timestamp DESC);
CREATE INDEX idx_security_events_attempt ON public.security_events(attempt_id, server_timestamp DESC);

-- 13. examination_results
CREATE TABLE public.examination_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id UUID NOT NULL UNIQUE REFERENCES public.examination_attempts(id) ON DELETE CASCADE,
  examination_id UUID NOT NULL REFERENCES public.examinations(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  registration_id UUID NOT NULL REFERENCES public.examination_registrations(id) ON DELETE CASCADE,
  total_questions INTEGER NOT NULL DEFAULT 0,
  attempted_questions INTEGER NOT NULL DEFAULT 0,
  correct_answers INTEGER NOT NULL DEFAULT 0,
  incorrect_answers INTEGER NOT NULL DEFAULT 0,
  unanswered_questions INTEGER NOT NULL DEFAULT 0,
  total_possible_marks NUMERIC(8,2) NOT NULL DEFAULT 0.00,
  system_score NUMERIC(8,2) NOT NULL DEFAULT 0.00,
  professor_adjusted_marks NUMERIC(8,2),
  adjustment_reason TEXT,
  adjusted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  adjusted_at TIMESTAMPTZ,
  final_marks NUMERIC(8,2) NOT NULL DEFAULT 0.00,
  percentage NUMERIC(6,2) NOT NULL DEFAULT 0.00,
  attempt_status TEXT NOT NULL CHECK (
    attempt_status IN ('SUBMITTED', 'AUTO_SUBMITTED', 'TERMINATED')
  ),
  termination_reason TEXT,
  evaluated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_exam_results_exam ON public.examination_results(examination_id);
CREATE INDEX idx_exam_results_student ON public.examination_results(student_id);

CREATE TRIGGER trg_examination_results_updated_at
  BEFORE UPDATE ON public.examination_results
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 14. admin_audit_logs
CREATE TABLE public.admin_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  admin_email TEXT,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  examination_id UUID REFERENCES public.examinations(id) ON DELETE SET NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_admin_audit_logs_created ON public.admin_audit_logs(created_at DESC);
CREATE INDEX idx_admin_audit_logs_exam ON public.admin_audit_logs(examination_id, created_at DESC);
