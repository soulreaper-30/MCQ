import { describe, expect, it } from 'vitest';
import {
  adminLoginSchema,
  examinationSchema,
  questionSchema,
  studentLoginSchema,
} from '../lib/validation';

describe('Zod validation schemas', () => {
  it('validates student login inputs', () => {
    const good = studentLoginSchema.safeParse({
      name: 'Aarav Sharma',
      email: 'aarav@student.edu',
      registerNumber: '21113001',
      examId: '11111111-1111-4111-8111-111111111101',
    });
    expect(good.success).toBe(true);

    const bad = studentLoginSchema.safeParse({
      name: 'A',
      email: 'bad-email',
      registerNumber: '1',
      examId: 'not-a-uuid',
    });
    expect(bad.success).toBe(false);
  });

  it('validates admin login credentials shape', () => {
    expect(
      adminLoginSchema.safeParse({ email: 'admin@uni.edu', password: 'secretPassword123' }).success,
    ).toBe(true);
    expect(adminLoginSchema.safeParse({ email: 'bad', password: '123' }).success).toBe(false);
  });

  it('validates examination configuration bounds', () => {
    const valid = examinationSchema.safeParse({
      code: 'CS101',
      title: 'Machine Learning Assessment',
      total_questions: 10,
      duration_minutes: 10,
      per_question_seconds: 60,
      marks_per_question: 1,
      negative_marks: 0,
      max_attempts: 1,
      is_active: true,
      fullscreen_required: true,
      tab_switch_warning: true,
      auto_lock_on_violation: true,
      warning_threshold: 2,
      max_violations: 3,
      auto_submit_on_timeout: true,
      auto_lock_result_policy: 'grade_submitted',
      randomize_questions: true,
      randomize_options: true,
      allow_mark_for_review: true,
      show_results_immediately: true,
      results_released: true,
      require_otp: false,
      restrict_to_eligibility_list: false,
    });
    expect(valid.success).toBe(true);
  });

  it('validates question schema requires all 4 options and valid correct option', () => {
    const res = questionSchema.safeParse({
      exam_id: '11111111-1111-4111-8111-111111111101',
      question_text: 'Which regularization uses L1 norm?',
      optionA: 'Ridge',
      optionB: 'Lasso',
      optionC: 'PCA',
      optionD: 'SVM',
      correct_option_id: 'b',
      marks: 1,
      difficulty: 'medium',
      is_active: true,
    });
    expect(res.success).toBe(true);
  });
});
