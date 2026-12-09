export type AttemptStatus = 'pending' | 'in_progress' | 'completed' | 'auto_locked' | 'expired';
export type ResultStatus = 'Completed' | 'Auto-Locked' | 'Pending' | 'Not Attempted';
export type AutoLockResultPolicy = 'grade_submitted' | 'zero_score' | 'hold_for_review';
export type ViolationType =
  | 'tab_switch'
  | 'visibility_hidden'
  | 'window_blur'
  | 'window_focus_restored'
  | 'fullscreen_exit'
  | 'copy'
  | 'paste'
  | 'cut'
  | 'context_menu'
  | 'text_select'
  | 'restricted_shortcut'
  | 'page_reload';

export interface AppSettings {
  id: number;
  institution_name: string;
  portal_title: string;
  max_roster_capacity: number;
  require_student_otp: boolean;
  default_duration_minutes: number;
  default_per_question_seconds: number;
  default_marks_per_question: number;
  default_negative_marks: number;
  default_warning_threshold: number;
  default_max_violations: number;
  updated_at: string;
}

export interface StudentRosterRecord {
  id: string;
  register_number: string;
  full_name: string;
  email: string;
  department: string | null;
  is_eligible: boolean;
  is_blocked: boolean;
  block_reason: string | null;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
}

export interface Examination {
  id: string;
  code: string;
  title: string;
  description: string;
  instructions: string;
  department: string | null;
  total_questions: number;
  duration_minutes: number;
  per_question_seconds: number;
  marks_per_question: number;
  negative_marks: number;
  max_attempts: number;
  is_active: boolean;
  starts_at: string | null;
  ends_at: string | null;
  fullscreen_required: boolean;
  tab_switch_warning: boolean;
  auto_lock_on_violation: boolean;
  warning_threshold: number;
  max_violations: number;
  auto_submit_on_timeout: boolean;
  auto_lock_result_policy: AutoLockResultPolicy;
  randomize_questions: boolean;
  randomize_options: boolean;
  allow_mark_for_review: boolean;
  show_results_immediately: boolean;
  results_released: boolean;
  require_otp: boolean;
  restrict_to_eligibility_list: boolean;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
}

export interface QuestionOption {
  id: string;
  text: string;
}

export interface SanitizedQuestion {
  id: string;
  questionText: string;
  options: QuestionOption[];
  marks: number;
  topic: string | null;
}

export interface AdminQuestion {
  id: string;
  exam_id: string;
  question_text: string;
  options: QuestionOption[];
  marks: number;
  topic: string | null;
  difficulty: 'easy' | 'medium' | 'hard';
  is_active: boolean;
  display_order: number;
  created_at: string;
  updated_at: string;
  question_answer_keys?: {
    correct_option_id: string;
    explanation: string | null;
  } | null;
}

export interface ExamAttempt {
  id: string;
  exam_id: string;
  student_id: string;
  attempt_number: number;
  status: AttemptStatus;
  question_order: string[];
  option_order: Record<string, string[]>;
  current_question_index: number;
  started_at: string | null;
  server_deadline_at: string | null;
  question_started_at: string | null;
  submitted_at: string | null;
  last_activity_at: string;
  violation_count: number;
  lock_reason: string | null;
  created_at: string;
  student_roster?: StudentRosterRecord;
  examinations?: Examination;
}

export interface ExamViolation {
  id: string;
  attempt_id: string;
  exam_id: string;
  student_id: string;
  violation_type: ViolationType;
  details: Record<string, unknown>;
  violation_number: number;
  occurred_at: string;
}

export interface ResultRecord {
  id: string;
  attempt_id: string;
  exam_id: string;
  student_id: string;
  total_questions: number;
  correct_answers: number;
  incorrect_answers: number;
  unanswered_questions: number;
  marks_obtained: number;
  total_marks: number;
  percentage: number;
  time_taken_seconds: number;
  status: ResultStatus;
  is_released: boolean;
  submitted_at: string;
  calculated_at: string;
  student_roster?: StudentRosterRecord;
  examinations?: Pick<Examination, 'id' | 'code' | 'title' | 'department'>;
}

export interface AdminAuditLog {
  id: string;
  admin_user_id: string | null;
  admin_email: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export interface VerifiedStudentSession {
  sessionToken: string;
  attempt: {
    id: string;
    status: AttemptStatus;
    attemptNumber: number;
  };
  student: {
    id: string;
    fullName: string;
    registerNumber: string;
    email: string;
    department: string | null;
  };
  exam: {
    id: string;
    code: string;
    title: string;
    description: string;
    instructions: string;
    totalQuestions: number;
    durationMinutes: number;
    perQuestionSeconds: number;
    marksPerQuestion: number;
    negativeMarks: number;
    fullscreenRequired: boolean;
    tabSwitchWarning: boolean;
    autoLockOnViolation: boolean;
    warningThreshold: number;
    maxViolations: number;
    autoSubmitOnTimeout: boolean;
    allowMarkForReview: boolean;
    showResultsImmediately: boolean;
  };
}
