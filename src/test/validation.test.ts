import { describe, it, expect } from 'vitest';
import {
  adminLoginSchema,
  buildStudentVerificationSchema,
  examFormSchema,
  markAdjustmentSchema,
  questionFormSchema,
} from '../lib/validation';

describe('Validation Schemas', () => {
  it('validates administrator login credentials', () => {
    expect(adminLoginSchema.safeParse({ email: 'admin@uni.edu', password: 'secret123' }).success).toBe(true);
    expect(adminLoginSchema.safeParse({ email: 'bad-email', password: '123' }).success).toBe(false);
  });

  it('validates student verification with normalized uppercase registration number', () => {
    const schema = buildStudentVerificationSchema({
      requireEmail: true,
      requireAccessCode: true,
      registrationNumberPattern: '^[A-Z0-9]{4,12}$',
    });

    const ok = schema.safeParse({
      fullName: 'Aarav Sharma',
      registrationNumber: '24cs001',
      email: 'aarav@uni.edu',
      accessCode: 'CS2026',
    });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.registrationNumber).toBe('24CS001');
    }

    const badReg = schema.safeParse({
      fullName: 'Aarav Sharma',
      registrationNumber: '12',
      email: 'aarav@uni.edu',
      accessCode: 'CS2026',
    });
    expect(badReg.success).toBe(false);

    const personalEmail = schema.safeParse({
      fullName: 'Aarav Sharma',
      registrationNumber: '24cs001',
      email: 'aarav@gmail.com',
      accessCode: 'CS2026',
    });
    expect(personalEmail.success).toBe(false);
  });

  it('requires at least one correct option in questionFormSchema', () => {
    const bad = questionFormSchema.safeParse({
      question_text: 'What is 2+2?',
      marks: 1,
      negative_marks: 0,
      is_required: true,
      options: [
        { option_label: 'A', option_text: '3', is_correct: false },
        { option_label: 'B', option_text: '4', is_correct: false },
      ],
    });
    expect(bad.success).toBe(false);

    const good = questionFormSchema.safeParse({
      question_text: 'What is 2+2?',
      marks: 1,
      negative_marks: 0,
      is_required: true,
      options: [
        { option_label: 'A', option_text: '3', is_correct: false },
        { option_label: 'B', option_text: '4', is_correct: true },
      ],
    });
    expect(good.success).toBe(true);
  });

  it('validates examination configuration and professor mark adjustments', () => {
    const exam = examFormSchema.safeParse({
      title: 'Midterm Assessment',
      duration_minutes: 45,
      max_capacity: 75,
      marks_per_question: 2,
    });
    expect(exam.success).toBe(true);

    const adj = markAdjustmentSchema.safeParse({ adjustment: 2.5, reason: 'Grace marks for Q4' });
    expect(adj.success).toBe(true);
  });
});
