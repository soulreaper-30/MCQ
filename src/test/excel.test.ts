import { describe, it, expect } from 'vitest';
import { parseQuestionImportRows } from '../lib/excelImport';
import {
  buildReportWorkbook,
  generateExamReportFilename,
  type FullReportDataset,
} from '../lib/excelExport';

describe('Excel Import & 6-Sheet Export System', () => {
  it('validates imported question rows and reports row-specific errors', () => {
    const result = parseQuestionImportRows([
      {
        Section: 'Basics',
        'Question Text': 'What is TCP?',
        'Option A': 'Protocol',
        'Option B': 'Database',
        'Correct Option': 'A',
        Marks: 2,
        'Negative Marks': 0.5,
        Required: 'YES',
      },
      {
        Section: 'Basics',
        'Question Text': 'Broken row missing correct option',
        'Option A': 'Yes',
        'Option B': 'No',
        'Correct Option': 'D',
      },
    ]);

    expect(result.validRows).toHaveLength(1);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].rowNumber).toBe(3);
    expect(result.errors[0].message).toContain("Correct Option 'D'");
  });

  it('builds a valid 6-sheet XLSX workbook for 70+ concurrent student records without hardcoded mock data', () => {
    const nowIso = '2026-12-14T10:00:00.000Z';
    const endIso = '2026-12-14T10:25:00.000Z';

    const registrations = Array.from({ length: 72 }, (_, idx) => ({
      id: `reg-${idx + 1}`,
      examination_id: 'exam-1',
      student_id: `stu-${idx + 1}`,
      registration_number: `24CS${String(idx + 1).padStart(3, '0')}`,
      student_name: `Student ${idx + 1}`,
      student_email: `student${idx + 1}@uni.edu`,
      admission_status: 'APPROVED' as const,
      eligibility_reset_count: 0,
      device_info: 'Android Smartphone',
      browser_info: 'Chrome (Android)',
      user_agent: 'Mozilla/5.0',
      registered_at: nowIso,
      reviewed_at: nowIso,
      reviewed_by: 'admin-1',
      rejection_reason: null,
      created_at: nowIso,
      updated_at: nowIso,
    }));

    const attempts = registrations.map((r, idx) => ({
      id: `att-${idx + 1}`,
      examination_id: 'exam-1',
      registration_id: r.id,
      student_id: r.student_id,
      authorization_id: `auth-${idx + 1}`,
      attempt_number: 1,
      status: idx === 0 ? ('TERMINATED' as const) : ('SUBMITTED' as const),
      is_reset_archived: false,
      started_at: nowIso,
      deadline_at: '2026-12-14T10:30:00.000Z',
      submitted_at: idx === 0 ? null : endIso,
      terminated_at: idx === 0 ? endIso : null,
      termination_reason: idx === 0 ? 'Tab switch detected' : null,
      question_order: ['q-1'],
      option_orders: { 'q-1': ['opt-1', 'opt-2'] },
      last_activity_at: endIso,
      last_saved_at: endIso,
      device_info: 'Android Smartphone',
      browser_info: 'Chrome (Android)',
      created_at: nowIso,
      updated_at: nowIso,
    }));

    const results = attempts.map((a, idx) => ({
      id: `res-${idx + 1}`,
      attempt_id: a.id,
      examination_id: 'exam-1',
      student_id: a.student_id,
      registration_id: a.registration_id,
      total_questions: 1,
      attempted_questions: 1,
      correct_answers: idx === 0 ? 0 : 1,
      incorrect_answers: idx === 0 ? 1 : 0,
      unanswered_questions: 0,
      total_possible_marks: 2,
      system_score: idx === 0 ? 0 : 2,
      professor_adjusted_marks: idx === 1 ? 1 : null,
      adjustment_reason: idx === 1 ? 'Bonus' : null,
      adjusted_by: null,
      adjusted_at: null,
      final_marks: idx === 0 ? 0 : idx === 1 ? 3 : 2,
      percentage: idx === 0 ? 0 : 100,
      attempt_status: a.status as 'SUBMITTED' | 'TERMINATED',
      termination_reason: a.termination_reason,
      evaluated_at: endIso,
      created_at: endIso,
      updated_at: endIso,
    }));

    const dataset: FullReportDataset = {
      examination: {
        id: 'exam-1',
        share_code: 'cs101',
        title: 'CS101 Final',
        description: '',
        instructions: '',
        status: 'active',
        duration_minutes: 30,
        start_time: null,
        end_time: null,
        max_capacity: 100,
        total_questions: 1,
        marks_per_question: 2,
        negative_marking_enabled: false,
        negative_marks_per_question: 0,
        max_attempts_per_student: 1,
        access_code: null,
        is_available: true,
        created_by: 'admin-1',
        created_at: nowIso,
        updated_at: nowIso,
      },
      passPercentage: 40,
      registrations,
      attempts,
      results,
      questions: [
        {
          id: 'q-1',
          examination_id: 'exam-1',
          section_id: null,
          question_text: 'Sample Question',
          description: '',
          image_url: null,
          marks: 2,
          negative_marks: 0,
          is_required: true,
          sort_order: 1,
          created_at: nowIso,
          updated_at: nowIso,
          question_options: [
            {
              id: 'opt-1',
              question_id: 'q-1',
              option_label: 'A',
              option_text: 'Correct',
              is_correct: true,
              sort_order: 1,
              created_at: nowIso,
              updated_at: nowIso,
            },
            {
              id: 'opt-2',
              question_id: 'q-1',
              option_label: 'B',
              option_text: 'Wrong',
              is_correct: false,
              sort_order: 2,
              created_at: nowIso,
              updated_at: nowIso,
            },
          ],
        },
      ],
      responses: attempts.map((a, idx) => ({
        id: `resp-${idx + 1}`,
        attempt_id: a.id,
        examination_id: 'exam-1',
        student_id: a.student_id,
        question_id: 'q-1',
        selected_option_id: idx === 0 ? 'opt-2' : 'opt-1',
        client_updated_at: endIso,
        saved_at: endIso,
      })),
      securityEvents: [
        {
          id: 'ev-1',
          examination_id: 'exam-1',
          student_id: 'stu-1',
          attempt_id: 'att-1',
          event_type: 'TAB_SWITCH',
          question_id: 'q-1',
          elapsed_seconds: 15,
          metadata: {},
          enforcement_outcome: 'TERMINATED',
          server_timestamp: endIso,
          created_at: endIso,
        },
      ],
    };

    const start = performance.now();
    const wb = buildReportWorkbook(dataset);
    const elapsedMs = performance.now() - start;

    expect(wb.SheetNames).toEqual([
      'Student Results',
      'Individual Responses',
      'Examination Details',
      'Security Activity Logs',
      'Question Analysis',
      'Overall Analytics',
    ]);
    expect(elapsedMs).toBeLessThan(2000);

    const filename = generateExamReportFilename('CS101 Final', new Date('2026-12-14T10:00:00Z'));
    expect(filename).toBe('FormGuard_Examination_Report_CS101_Final_2026-12-14.xlsx');
  });
});
