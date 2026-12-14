export type AdminRole = 'super_admin' | 'admin' | 'proctor';

export type ExamStatus =
  | 'draft'
  | 'published'
  | 'active'
  | 'paused'
  | 'admission_closed'
  | 'closed'
  | 'archived';

export type PresentationMode = 'continuous' | 'section' | 'single_question';
export type FullscreenPolicy = 'log_only' | 'warn' | 'terminate';
export type PastePolicy = 'log_only' | 'block_and_log' | 'terminate';
export type AdmissionStatus = 'WAITING' | 'APPROVED' | 'REJECTED' | 'REVOKED' | 'EXPIRED';
export type AttemptStatus = 'IN_PROGRESS' | 'SUBMITTED' | 'AUTO_SUBMITTED' | 'TERMINATED';

export type SecurityEventType =
  | 'TAB_SWITCH'
  | 'PAGE_HIDDEN'
  | 'COPY_ATTEMPT'
  | 'CUT_ATTEMPT'
  | 'PASTE_ATTEMPT'
  | 'RESTRICTED_SHORTCUT'
  | 'FULLSCREEN_EXIT'
  | 'FOCUS_LOST'
  | 'NETWORK_DISCONNECTED'
  | 'NETWORK_RECONNECTED'
  | 'SESSION_EXPIRED'
  | 'EXAM_SUBMITTED'
  | 'EXAM_TERMINATED';

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  role: AdminRole;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Examination {
  id: string;
  share_code: string;
  title: string;
  description: string;
  instructions: string;
  status: ExamStatus;
  duration_minutes: number;
  start_time: string | null;
  end_time: string | null;
  max_capacity: number;
  total_questions: number;
  marks_per_question: number;
  negative_marking_enabled: boolean;
  negative_marks_per_question: number;
  max_attempts_per_student: number;
  access_code: string | null;
  is_available: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ExaminationSettings {
  id: string;
  examination_id: string;
  randomize_questions: boolean;
  randomize_options: boolean;
  presentation_mode: PresentationMode;
  require_email: boolean;
  allowed_email_domains: string;
  require_access_code: boolean;
  registration_number_pattern: string;
  publish_results_immediately: boolean;
  results_published: boolean;
  pass_percentage: number;
  fullscreen_mode: boolean;
  fullscreen_policy: FullscreenPolicy;
  paste_policy: PastePolicy;
  zero_score_on_termination: boolean;
  admission_expiry_minutes: number;
  questions_per_attempt: number | null;
  seconds_per_question: number | null;
  created_at: string;
  updated_at: string;
}

export interface ExaminationWithSettings extends Examination {
  examination_settings?: ExaminationSettings | null;
}

export interface QuestionSection {
  id: string;
  examination_id: string;
  title: string;
  description: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface QuestionOption {
  id: string;
  question_id: string;
  option_label: string;
  option_text: string;
  is_correct: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface SanitizedQuestionOption {
  id: string;
  question_id: string;
  option_label: string;
  option_text: string;
  sort_order: number;
}

export interface Question {
  id: string;
  examination_id: string;
  section_id: string | null;
  question_text: string;
  description: string;
  image_url: string | null;
  marks: number;
  negative_marks: number;
  is_required: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
  question_options?: QuestionOption[];
}

export interface StudentQuestion {
  id: string;
  section_id: string | null;
  question_text: string;
  description: string;
  image_url: string | null;
  marks: number;
  negative_marks: number;
  is_required: boolean;
  sort_order: number;
  options: SanitizedQuestionOption[];
}

export interface Student {
  id: string;
  registration_number: string;
  full_name: string;
  email: string | null;
  last_device_info: string | null;
  last_browser_info: string | null;
  created_at: string;
  updated_at: string;
}

export interface ExaminationRegistration {
  id: string;
  examination_id: string;
  student_id: string;
  registration_number: string;
  student_name: string;
  student_email: string | null;
  admission_status: AdmissionStatus;
  eligibility_reset_count: number;
  device_info: string | null;
  browser_info: string | null;
  user_agent: string | null;
  registered_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
  rejection_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdmissionAuthorization {
  id: string;
  examination_id: string;
  registration_id: string;
  student_id: string;
  status: 'ISSUED' | 'CONSUMED' | 'REVOKED' | 'EXPIRED';
  expires_at: string;
  issued_by: string | null;
  issued_at: string;
  consumed_at: string | null;
  revoked_at: string | null;
}

export interface ExaminationAttempt {
  id: string;
  examination_id: string;
  registration_id: string;
  student_id: string;
  authorization_id: string | null;
  attempt_number: number;
  status: AttemptStatus;
  is_reset_archived: boolean;
  started_at: string;
  deadline_at: string;
  submitted_at: string | null;
  terminated_at: string | null;
  termination_reason: string | null;
  question_order: string[];
  option_orders: Record<string, string[]>;
  expired_question_ids?: string[];
  last_activity_at: string;
  last_saved_at: string | null;
  device_info: string | null;
  browser_info: string | null;
  created_at: string;
  updated_at: string;
}

export interface StudentResponse {
  id: string;
  attempt_id: string;
  examination_id: string;
  student_id: string;
  question_id: string;
  selected_option_id: string | null;
  client_updated_at: string | null;
  saved_at: string;
}

export interface SecurityEvent {
  id: string;
  examination_id: string;
  student_id: string;
  attempt_id: string;
  event_type: SecurityEventType;
  question_id: string | null;
  elapsed_seconds: number | null;
  metadata: Record<string, unknown>;
  enforcement_outcome: 'LOGGED' | 'BLOCKED' | 'WARNED' | 'TERMINATED';
  server_timestamp: string;
  created_at: string;
}

export interface ExaminationResult {
  id: string;
  attempt_id: string;
  examination_id: string;
  student_id: string;
  registration_id: string;
  total_questions: number;
  attempted_questions: number;
  correct_answers: number;
  incorrect_answers: number;
  unanswered_questions: number;
  total_possible_marks: number;
  system_score: number;
  professor_adjusted_marks: number | null;
  adjustment_reason: string | null;
  adjusted_by: string | null;
  adjusted_at: string | null;
  final_marks: number;
  percentage: number;
  attempt_status: 'SUBMITTED' | 'AUTO_SUBMITTED' | 'TERMINATED';
  termination_reason: string | null;
  evaluated_at: string;
  created_at: string;
  updated_at: string;
}

export interface AdminAuditLog {
  id: string;
  admin_user_id: string | null;
  admin_email: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  examination_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}
