import { z } from 'zod';

export const studentLoginSchema = z.object({
  name: z.string().trim().min(2, 'Enter your full name as registered'),
  email: z.string().trim().email('Enter a valid university email address'),
  registerNumber: z
    .string()
    .trim()
    .min(3, 'Enter your register or roll number')
    .max(32, 'Register number is too long'),
  examId: z.string().uuid('Please select an active examination'),
  otpCode: z.string().trim().optional(),
});

export const adminLoginSchema = z.object({
  email: z.string().trim().email('Enter a valid administrator email'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

export const studentRecordSchema = z.object({
  full_name: z.string().trim().min(2, 'Student name is required'),
  register_number: z.string().trim().min(3, 'Register number is required').max(32),
  email: z.string().trim().email('Valid university email is required'),
  department: z.string().trim().optional(),
  is_eligible: z.boolean(),
  is_blocked: z.boolean(),
  block_reason: z.string().trim().optional(),
});

export const examinationSchema = z.object({
  code: z.string().trim().min(2, 'Exam code is required').max(32),
  title: z.string().trim().min(3, 'Examination title is required'),
  description: z.string().trim().optional(),
  instructions: z.string().trim().optional(),
  department: z.string().trim().optional(),
  total_questions: z.coerce.number().int().min(1).max(500),
  duration_minutes: z.coerce.number().int().min(1).max(600),
  per_question_seconds: z.coerce.number().int().min(0).max(3600),
  marks_per_question: z.coerce.number().positive(),
  negative_marks: z.coerce.number().min(0),
  max_attempts: z.coerce.number().int().min(1).max(10),
  is_active: z.boolean(),
  starts_at: z.string().nullable().optional(),
  ends_at: z.string().nullable().optional(),
  fullscreen_required: z.boolean(),
  tab_switch_warning: z.boolean(),
  auto_lock_on_violation: z.boolean(),
  warning_threshold: z.coerce.number().int().min(1).max(20),
  max_violations: z.coerce.number().int().min(1).max(50),
  auto_submit_on_timeout: z.boolean(),
  auto_lock_result_policy: z.enum(['grade_submitted', 'zero_score', 'hold_for_review']),
  randomize_questions: z.boolean(),
  randomize_options: z.boolean(),
  allow_mark_for_review: z.boolean(),
  show_results_immediately: z.boolean(),
  results_released: z.boolean(),
  require_otp: z.boolean(),
  restrict_to_eligibility_list: z.boolean(),
});

export const questionSchema = z.object({
  exam_id: z.string().uuid('Select an examination'),
  question_text: z.string().trim().min(5, 'Question prompt must be at least 5 characters'),
  optionA: z.string().trim().min(1, 'Option A is required'),
  optionB: z.string().trim().min(1, 'Option B is required'),
  optionC: z.string().trim().min(1, 'Option C is required'),
  optionD: z.string().trim().min(1, 'Option D is required'),
  correct_option_id: z.enum(['a', 'b', 'c', 'd']),
  marks: z.coerce.number().positive(),
  topic: z.string().trim().optional(),
  difficulty: z.enum(['easy', 'medium', 'hard']),
  explanation: z.string().trim().optional(),
  is_active: z.boolean(),
});

export const appSettingsSchema = z.object({
  institution_name: z.string().trim().min(2, 'Institution name is required'),
  portal_title: z.string().trim().min(2, 'Portal title is required'),
  max_roster_capacity: z.coerce.number().int().min(1).max(10000),
  require_student_otp: z.boolean(),
  default_duration_minutes: z.coerce.number().int().min(1).max(600),
  default_per_question_seconds: z.coerce.number().int().min(0).max(3600),
  default_marks_per_question: z.coerce.number().positive(),
  default_negative_marks: z.coerce.number().min(0),
  default_warning_threshold: z.coerce.number().int().min(1).max(20),
  default_max_violations: z.coerce.number().int().min(1).max(50),
});
