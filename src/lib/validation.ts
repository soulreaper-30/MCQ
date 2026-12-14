import { z } from 'zod';

export const adminLoginSchema = z.object({
  email: z.string().trim().email('Enter a valid administrator email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

export const adminResetPasswordSchema = z.object({
  email: z.string().trim().email('Enter a valid administrator email address'),
});

export const examFormSchema = z.object({
  title: z.string().trim().min(3, 'Examination title must be at least 3 characters').max(200),
  description: z.string().max(2000).default(''),
  instructions: z.string().max(5000).default(''),
  duration_minutes: z.coerce.number().int().min(1, 'Duration must be at least 1 minute').max(600),
  start_time: z.string().optional().nullable(),
  end_time: z.string().optional().nullable(),
  max_capacity: z.coerce.number().int().min(1).max(10000),
  marks_per_question: z.coerce.number().min(0).max(1000),
  negative_marking_enabled: z.boolean().default(false),
  negative_marks_per_question: z.coerce.number().min(0).max(1000).default(0),
  max_attempts_per_student: z.coerce.number().int().min(1).max(10).default(1),
  access_code: z.string().max(50).optional().nullable(),
  is_available: z.boolean().default(true),
  randomize_questions: z.boolean().default(false),
  randomize_options: z.boolean().default(false),
  presentation_mode: z.enum(['continuous', 'section', 'single_question']).default('single_question'),
  require_email: z.boolean().default(true),
  allowed_email_domains: z.string().max(500).default(''),
  require_access_code: z.boolean().default(false),
  registration_number_pattern: z.string().min(1).default('^[A-Za-z0-9/_-]{3,32}$'),
  publish_results_immediately: z.boolean().default(false),
  results_published: z.boolean().default(false),
  pass_percentage: z.coerce.number().min(0).max(100).default(40),
  fullscreen_mode: z.boolean().default(false),
  fullscreen_policy: z.enum(['log_only', 'warn', 'terminate']).default('log_only'),
  paste_policy: z.enum(['log_only', 'block_and_log', 'terminate']).default('log_only'),
  zero_score_on_termination: z.boolean().default(true),
  admission_expiry_minutes: z.coerce.number().int().min(1).max(1440).default(30),
  questions_per_attempt: z.union([z.coerce.number().int().min(1).max(1000), z.literal(''), z.null()]).optional().transform((v) => (v === '' || v === undefined ? null : v)),
  seconds_per_question: z.union([z.coerce.number().int().min(0).max(3600), z.literal(''), z.null()]).optional().transform((v) => (v === '' || v === undefined || v === 0 ? null : v)),
});

export type ExamFormValues = z.infer<typeof examFormSchema>;

export const questionFormSchema = z.object({
  section_id: z.string().nullable().optional(),
  question_text: z.string().trim().min(2, 'Question text is required'),
  description: z.string().default(''),
  image_url: z.string().nullable().optional(),
  marks: z.coerce.number().min(0),
  negative_marks: z.coerce.number().min(0).default(0),
  is_required: z.boolean().default(true),
  options: z
    .array(
      z.object({
        id: z.string().optional(),
        option_label: z.string().min(1),
        option_text: z.string().trim().min(1, 'Option text cannot be empty'),
        is_correct: z.boolean(),
      }),
    )
    .min(2, 'At least 2 options are required')
    .refine((opts) => opts.some((o) => o.is_correct), {
      message: 'Select at least one correct option',
    }),
});

export type QuestionFormValues = z.infer<typeof questionFormSchema>;

const FREE_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'yahoo.co.in',
  'yahoo.in',
  'hotmail.com',
  'outlook.com',
  'live.com',
  'msn.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'aol.com',
  'proton.me',
  'protonmail.com',
  'zoho.com',
  'ymail.com',
  'rediffmail.com',
  'gmx.com',
  'mail.com',
]);

export function isValidCollegeEmail(email: string, allowedDomainsCsv?: string): boolean {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return false;
  const domain = email.split('@')[1]?.toLowerCase() ?? '';
  if (!domain) return false;

  const allowed = (allowedDomainsCsv ?? '')
    .split(',')
    .map((d) => d.trim().toLowerCase().replace(/^@/, ''))
    .filter(Boolean);

  if (allowed.length > 0) {
    return allowed.some((d) => domain === d || domain.endsWith(`.${d}`));
  }

  return !FREE_EMAIL_DOMAINS.has(domain);
}

export function buildStudentVerificationSchema(options: {
  requireEmail: boolean;
  requireAccessCode: boolean;
  registrationNumberPattern: string;
  allowedEmailDomains?: string;
}) {
  let regRegex: RegExp;
  try {
    regRegex = new RegExp(options.registrationNumberPattern || '^[A-Za-z0-9/_-]{3,32}$');
  } catch {
    regRegex = /^[A-Za-z0-9/_-]{3,32}$/;
  }

  return z.object({
    fullName: z.string().trim().min(2, 'Full name is required').max(120),
    registrationNumber: z
      .string()
      .trim()
      .transform((v) => v.toUpperCase())
      .refine((v) => regRegex.test(v), {
        message: 'Registration number format is invalid (check letters, digits, or length)',
      }),
    email: options.requireEmail
      ? z
          .string()
          .trim()
          .email('A valid college email address is required')
          .refine((val) => isValidCollegeEmail(val, options.allowedEmailDomains), {
            message:
              'Please enter your official college email address (personal emails like Gmail/Yahoo are not allowed)',
          })
      : z.string().trim().email('Enter a valid email').or(z.literal('')).optional(),
    accessCode: options.requireAccessCode
      ? z.string().trim().min(1, 'Examination access code is required')
      : z.string().optional(),
  });
}

export const markAdjustmentSchema = z.object({
  adjustment: z.coerce.number().min(-1000).max(1000),
  reason: z.string().trim().min(3, 'Provide a brief reason for mark adjustment').max(500),
});
