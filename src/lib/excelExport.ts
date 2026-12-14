import { format } from 'date-fns';
import * as XLSX from 'xlsx';
import type {
  Examination,
  ExaminationAttempt,
  ExaminationRegistration,
  ExaminationResult,
  Question,
  SecurityEvent,
  StudentResponse,
} from '../types/database';
import { computeQuestionAnalysis, computeOverallAnalytics } from './analytics';
import { formatDurationSeconds } from './examEngine';

export interface FullReportDataset {
  examination: Examination;
  passPercentage: number;
  registrations: ExaminationRegistration[];
  attempts: ExaminationAttempt[];
  results: ExaminationResult[];
  questions: Question[];
  responses: StudentResponse[];
  securityEvents: SecurityEvent[];
}

function fmtTimestamp(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return format(d, 'yyyy-MM-dd HH:mm:ss');
}

function sanitizeFileSegment(value: string): string {
  return value
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 50) || 'Examination';
}

function applySheetFormatting(ws: XLSX.WorkSheet, colWidths: number[], rowCount: number) {
  ws['!cols'] = colWidths.map((wch) => ({ wch }));
  const lastCol = XLSX.utils.encode_col(Math.max(0, colWidths.length - 1));
  const lastRow = Math.max(1, rowCount + 1);
  ws['!autofilter'] = { ref: `A1:${lastCol}${lastRow}` };
  // Freeze header row metadata (supported by Excel / SheetJS consumers)
  ws['!views'] = [{ state: 'frozen', ySplit: 1 }];
}

export function buildStudentResultsRows(data: FullReportDataset) {
  const regById = new Map(data.registrations.map((r) => [r.id, r]));
  const attemptByReg = new Map(data.attempts.filter((a) => !a.is_reset_archived).map((a) => [a.registration_id, a]));
  const resultByAttempt = new Map(data.results.map((r) => [r.attempt_id, r]));

  return data.registrations.map((reg) => {
    const attempt = attemptByReg.get(reg.id);
    const result = attempt ? resultByAttempt.get(attempt.id) : undefined;
    const durationSec =
      attempt && (attempt.submitted_at || attempt.terminated_at)
        ? Math.round(
            (new Date(attempt.submitted_at || attempt.terminated_at || attempt.started_at).getTime() -
              new Date(attempt.started_at).getTime()) /
              1000,
          )
        : null;

    const rReg = regById.get(reg.id) ?? reg;
    return {
      'Student ID': rReg.student_id,
      'Full Name': rReg.student_name,
      'Registration Number': rReg.registration_number,
      Email: rReg.student_email ?? '',
      'Examination ID': data.examination.id,
      'Attempted Questions': result?.attempted_questions ?? 0,
      'Correct Answers': result?.correct_answers ?? 0,
      'Incorrect Answers': result?.incorrect_answers ?? 0,
      'Unanswered Questions': result?.unanswered_questions ?? data.questions.length,
      'Total Marks': result?.total_possible_marks ?? 0,
      'Automated Score': result?.system_score ?? 0,
      'Professor-Adjusted Marks': result?.professor_adjusted_marks ?? '',
      'Final Marks': result?.final_marks ?? 0,
      Percentage: result ? Number(result.percentage.toFixed(2)) : 0,
      'Attempt Status': attempt?.status ?? rReg.admission_status,
      'Termination Reason': attempt?.termination_reason ?? '',
      'Start Time': fmtTimestamp(attempt?.started_at),
      'Submission Time': fmtTimestamp(attempt?.submitted_at ?? attempt?.terminated_at),
      Duration: formatDurationSeconds(durationSec),
    };
  });
}

export function buildIndividualResponsesRows(data: FullReportDataset) {
  const attemptById = new Map(data.attempts.map((a) => [a.id, a]));
  const regById = new Map(data.registrations.map((r) => [r.id, r]));
  const questionById = new Map(data.questions.map((q) => [q.id, q]));

  const rows: Record<string, unknown>[] = [];
  for (const resp of data.responses) {
    const attempt = attemptById.get(resp.attempt_id);
    if (!attempt || attempt.is_reset_archived) continue;
    const reg = regById.get(attempt.registration_id);
    const question = questionById.get(resp.question_id);
    if (!question) continue;

    const options = question.question_options ?? [];
    const selectedOpt = options.find((o) => o.id === resp.selected_option_id);
    const correctOpt = options.find((o) => o.is_correct);

    let answerStatus = 'Unanswered';
    let marksAwarded = 0;
    if (selectedOpt) {
      if (correctOpt && selectedOpt.id === correctOpt.id) {
        answerStatus = 'Correct';
        marksAwarded = Number(question.marks);
      } else {
        answerStatus = 'Incorrect';
        marksAwarded = data.examination.negative_marking_enabled ? -Number(question.negative_marks) : 0;
      }
    }

    rows.push({
      'Student Name': reg?.student_name ?? '',
      'Registration Number': reg?.registration_number ?? '',
      'Question ID': question.id,
      'Question Text': question.question_text,
      'Selected Option': selectedOpt ? `${selectedOpt.option_label}. ${selectedOpt.option_text}` : '',
      'Correct Option': correctOpt ? `${correctOpt.option_label}. ${correctOpt.option_text}` : '',
      'Answer Status': answerStatus,
      'Marks Awarded': marksAwarded,
      'Question Timestamp': fmtTimestamp(resp.saved_at),
    });
  }
  return rows;
}

export function buildExaminationDetailsRows(data: FullReportDataset) {
  const attemptByReg = new Map(data.attempts.filter((a) => !a.is_reset_archived).map((a) => [a.registration_id, a]));

  return data.registrations.map((reg) => {
    const attempt = attemptByReg.get(reg.id);
    const endTime = attempt?.submitted_at ?? attempt?.terminated_at ?? attempt?.deadline_at ?? null;
    const durationSec =
      attempt && (attempt.submitted_at || attempt.terminated_at)
        ? Math.round(
            (new Date(attempt.submitted_at || attempt.terminated_at || attempt.started_at).getTime() -
              new Date(attempt.started_at).getTime()) /
              1000,
          )
        : null;

    return {
      'Student ID': reg.student_id,
      'Full Name': reg.student_name,
      'Registration Number': reg.registration_number,
      Email: reg.student_email ?? '',
      'Registration Timestamp': fmtTimestamp(reg.registered_at),
      'Admission Timestamp': fmtTimestamp(reg.reviewed_at),
      'Examination Start Time': fmtTimestamp(attempt?.started_at),
      'Examination End Time': fmtTimestamp(endTime),
      'Submission Time': fmtTimestamp(attempt?.submitted_at ?? attempt?.terminated_at),
      'Total Duration': formatDurationSeconds(durationSec),
      'Device Information': attempt?.device_info ?? reg.device_info ?? '',
      'Browser Information': attempt?.browser_info ?? reg.browser_info ?? '',
      'Attempt Status': attempt?.status ?? reg.admission_status,
    };
  });
}

export function buildSecurityLogsRows(data: FullReportDataset) {
  const regByStudent = new Map(data.registrations.map((r) => [r.student_id, r]));
  const attemptById = new Map(data.attempts.map((a) => [a.id, a]));

  return data.securityEvents.map((ev) => {
    const reg = regByStudent.get(ev.student_id);
    const attempt = attemptById.get(ev.attempt_id);
    return {
      'Student Name': reg?.student_name ?? '',
      'Registration Number': reg?.registration_number ?? '',
      'Event Type': ev.event_type,
      'Question Identifier': ev.question_id ?? '',
      'Event Timestamp': fmtTimestamp(ev.server_timestamp),
      'Termination Status': attempt?.status === 'TERMINATED' ? 'TERMINATED' : 'ACTIVE/COMPLETED',
      'Violation Reason': attempt?.termination_reason ?? String(ev.metadata?.reason ?? ''),
      'Enforcement Outcome': ev.enforcement_outcome,
    };
  });
}

export function buildQuestionAnalysisRows(data: FullReportDataset) {
  const analysis = computeQuestionAnalysis(data.questions, data.attempts, data.responses);
  return analysis.map((q) => ({
    'Question ID': q.questionId,
    'Question Text': q.questionText,
    'Total Responses': q.totalResponses,
    'Correct Responses': q.correctResponses,
    'Incorrect Responses': q.incorrectResponses,
    'Unanswered Responses': q.unansweredResponses,
    'Accuracy Percentage': Number(q.accuracyPercentage.toFixed(2)),
  }));
}

export function buildOverallAnalyticsRows(data: FullReportDataset) {
  const overall = computeOverallAnalytics(data);
  const qAnalysis = computeQuestionAnalysis(data.questions, data.attempts, data.responses);

  const summaryRows: Array<{ Metric: string; Value: string | number }> = [
    { Metric: 'Examination Title', Value: data.examination.title },
    { Metric: 'Examination ID', Value: data.examination.id },
    { Metric: 'Total Registered Students', Value: overall.totalRegistered },
    { Metric: 'Total Admitted Students', Value: overall.totalAdmitted },
    { Metric: 'Total Participants (Started Attempt)', Value: overall.totalParticipants },
    { Metric: 'Total Completed Attempts', Value: overall.totalCompleted },
    { Metric: 'Total Terminated Attempts', Value: overall.totalTerminated },
    { Metric: 'Average Score', Value: Number(overall.averageScore.toFixed(2)) },
    { Metric: 'Highest Score', Value: Number(overall.highestScore.toFixed(2)) },
    { Metric: 'Lowest Score', Value: Number(overall.lowestScore.toFixed(2)) },
    { Metric: `Pass Percentage (>= ${data.passPercentage}%)`, Value: Number(overall.passPercentageRate.toFixed(2)) },
    { Metric: '--- Question-wise Performance Summary ---', Value: '' },
    ...qAnalysis.map((q, idx) => ({
      Metric: `Q${idx + 1}: ${q.questionText.slice(0, 80)}`,
      Value: `${q.accuracyPercentage.toFixed(1)}% accuracy (${q.correctResponses}/${q.totalResponses} correct)`,
    })),
  ];

  return summaryRows;
}

export type WorksheetKey =
  | 'Student Results'
  | 'Individual Responses'
  | 'Examination Details'
  | 'Security Activity Logs'
  | 'Question Analysis'
  | 'Overall Analytics';

export function buildReportWorkbook(data: FullReportDataset): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();

  const sheet1Rows = buildStudentResultsRows(data);
  const ws1 = XLSX.utils.json_to_sheet(
    sheet1Rows.length
      ? sheet1Rows
      : [
          {
            'Student ID': '',
            'Full Name': '',
            'Registration Number': '',
            Email: '',
            'Examination ID': data.examination.id,
            'Attempted Questions': 0,
            'Correct Answers': 0,
            'Incorrect Answers': 0,
            'Unanswered Questions': 0,
            'Total Marks': 0,
            'Automated Score': 0,
            'Professor-Adjusted Marks': '',
            'Final Marks': 0,
            Percentage: 0,
            'Attempt Status': '',
            'Termination Reason': '',
            'Start Time': '',
            'Submission Time': '',
            Duration: '',
          },
        ],
  );
  applySheetFormatting(ws1, [36, 24, 20, 28, 36, 18, 16, 18, 20, 14, 16, 24, 14, 14, 18, 30, 20, 20, 14], sheet1Rows.length);
  XLSX.utils.book_append_sheet(wb, ws1, 'Student Results');

  const sheet2Rows = buildIndividualResponsesRows(data);
  const ws2 = XLSX.utils.json_to_sheet(
    sheet2Rows.length
      ? sheet2Rows
      : [
          {
            'Student Name': '',
            'Registration Number': '',
            'Question ID': '',
            'Question Text': '',
            'Selected Option': '',
            'Correct Option': '',
            'Answer Status': '',
            'Marks Awarded': 0,
            'Question Timestamp': '',
          },
        ],
  );
  applySheetFormatting(ws2, [24, 20, 36, 48, 28, 28, 16, 14, 20], sheet2Rows.length);
  XLSX.utils.book_append_sheet(wb, ws2, 'Individual Responses');

  const sheet3Rows = buildExaminationDetailsRows(data);
  const ws3 = XLSX.utils.json_to_sheet(
    sheet3Rows.length
      ? sheet3Rows
      : [
          {
            'Student ID': '',
            'Full Name': '',
            'Registration Number': '',
            Email: '',
            'Registration Timestamp': '',
            'Admission Timestamp': '',
            'Examination Start Time': '',
            'Examination End Time': '',
            'Submission Time': '',
            'Total Duration': '',
            'Device Information': '',
            'Browser Information': '',
            'Attempt Status': '',
          },
        ],
  );
  applySheetFormatting(ws3, [36, 24, 20, 28, 20, 20, 20, 20, 20, 14, 20, 20, 18], sheet3Rows.length);
  XLSX.utils.book_append_sheet(wb, ws3, 'Examination Details');

  const sheet4Rows = buildSecurityLogsRows(data);
  const ws4 = XLSX.utils.json_to_sheet(
    sheet4Rows.length
      ? sheet4Rows
      : [
          {
            'Student Name': '',
            'Registration Number': '',
            'Event Type': '',
            'Question Identifier': '',
            'Event Timestamp': '',
            'Termination Status': '',
            'Violation Reason': '',
            'Enforcement Outcome': '',
          },
        ],
  );
  applySheetFormatting(ws4, [24, 20, 24, 36, 20, 20, 34, 20], sheet4Rows.length);
  XLSX.utils.book_append_sheet(wb, ws4, 'Security Activity Logs');

  const sheet5Rows = buildQuestionAnalysisRows(data);
  const ws5 = XLSX.utils.json_to_sheet(
    sheet5Rows.length
      ? sheet5Rows
      : [
          {
            'Question ID': '',
            'Question Text': '',
            'Total Responses': 0,
            'Correct Responses': 0,
            'Incorrect Responses': 0,
            'Unanswered Responses': 0,
            'Accuracy Percentage': 0,
          },
        ],
  );
  applySheetFormatting(ws5, [36, 52, 16, 18, 18, 20, 20], sheet5Rows.length);
  XLSX.utils.book_append_sheet(wb, ws5, 'Question Analysis');

  const sheet6Rows = buildOverallAnalyticsRows(data);
  const ws6 = XLSX.utils.json_to_sheet(sheet6Rows);
  applySheetFormatting(ws6, [52, 32], sheet6Rows.length);
  XLSX.utils.book_append_sheet(wb, ws6, 'Overall Analytics');

  return wb;
}

export function generateExamReportFilename(examTitle: string, date = new Date()): string {
  const safeName = sanitizeFileSegment(examTitle);
  const datePart = format(date, 'yyyy-MM-dd');
  return `FormGuard_Examination_Report_${safeName}_${datePart}.xlsx`;
}

export function exportFullExamReportXlsx(data: FullReportDataset): string {
  const wb = buildReportWorkbook(data);
  const filename = generateExamReportFilename(data.examination.title);
  XLSX.writeFile(wb, filename);
  return filename;
}

export function exportSingleWorksheetXlsx(data: FullReportDataset, sheetName: WorksheetKey): string {
  const fullWb = buildReportWorkbook(data);
  const singleWb = XLSX.utils.book_new();
  const ws = fullWb.Sheets[sheetName];
  if (ws) {
    XLSX.utils.book_append_sheet(singleWb, ws, sheetName);
  }
  const safeSheet = sanitizeFileSegment(sheetName);
  const safeExam = sanitizeFileSegment(data.examination.title);
  const datePart = format(new Date(), 'yyyy-MM-dd');
  const filename = `FormGuard_${safeSheet}_${safeExam}_${datePart}.xlsx`;
  XLSX.writeFile(singleWb, filename);
  return filename;
}
