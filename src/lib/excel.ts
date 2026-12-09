import * as XLSX from 'xlsx';
import { formatDurationMMSS } from './examLogic';

export interface MasterExcelRow {
  rollNumber: string;
  email: string;
  studentName: string;
  accessStatus: string;
  attemptStatus: string;
  score: number | null;
  totalQuestions: number;
  percentage: number | null;
  attemptedCount: number | null;
  timeTakenSeconds: number | null;
  submittedAt: string | null;
}

export interface StudentResultExportInput {
  rollNumber: string;
  email: string;
  studentName?: string;
  status: string;
  score: number;
  totalQuestions: number;
  percentage: number;
  attemptedCount: number;
  unansweredCount: number;
  timeTakenSeconds: number;
  submittedAt: string;
}

function formatExportTimestamp(iso?: string | null): string {
  if (!iso) return 'Not started';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function exportStudentResultExcel(record: StudentResultExportInput): void {
  const statusLabel =
    record.status === 'Auto-Locked'
      ? 'Session Locked: Violation Detected'
      : record.status;

  const summaryRows = [
    {
      'Roll Number': record.rollNumber,
      'Student Email': record.email,
      'Student Name': record.studentName || '—',
      Status: statusLabel,
      'Final Score': `${record.score} / ${record.totalQuestions}`,
      Percentage: `${record.percentage}%`,
      Attempted: record.attemptedCount,
      Unanswered: record.unansweredCount,
      'Time Taken': formatDurationMMSS(record.timeTakenSeconds),
      'Submitted At': formatExportTimestamp(record.submittedAt),
    },
  ];

  const worksheet = XLSX.utils.json_to_sheet(summaryRows);
  worksheet['!cols'] = [
    { wch: 16 },
    { wch: 40 },
    { wch: 24 },
    { wch: 34 },
    { wch: 14 },
    { wch: 12 },
    { wch: 12 },
    { wch: 12 },
    { wch: 12 },
    { wch: 22 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Result Summary');
  const safeRoll = record.rollNumber.replace(/[^a-zA-Z0-9_-]/g, '_');
  XLSX.writeFile(workbook, `${safeRoll}_Result.xlsx`);
}

export function exportMasterResultsExcel(rowsData: MasterExcelRow[]): void {
  const rows = rowsData.map((s) => ({
    'Roll Number': s.rollNumber,
    Email: s.email,
    'Student Name': s.studentName || '—',
    'Access State': s.accessStatus,
    Status: s.attemptStatus,
    Score: s.score !== null ? `${s.score} / ${s.totalQuestions}` : '—',
    Percentage: s.percentage !== null ? `${s.percentage}%` : '—',
    'Attempted Count': s.attemptedCount !== null ? s.attemptedCount : '—',
    'Time Taken': s.timeTakenSeconds !== null ? formatDurationMMSS(s.timeTakenSeconds) : '—',
    Timestamp: formatExportTimestamp(s.submittedAt),
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  worksheet['!cols'] = [
    { wch: 16 },
    { wch: 40 },
    { wch: 22 },
    { wch: 14 },
    { wch: 16 },
    { wch: 12 },
    { wch: 12 },
    { wch: 16 },
    { wch: 12 },
    { wch: 22 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Master Results');
  XLSX.writeFile(workbook, 'Hindustan_Assessment_Master_Results.xlsx');
}
