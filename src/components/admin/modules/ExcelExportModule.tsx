import { useState } from 'react';
import { FileSpreadsheet, Download, CheckCircle2 } from 'lucide-react';
import {
  exportFullExamReportXlsx,
  exportSingleWorksheetXlsx,
  type WorksheetKey,
} from '../../../lib/excelExport';
import type {
  ExaminationAttempt,
  ExaminationRegistration,
  ExaminationResult,
  ExaminationWithSettings,
  Question,
  SecurityEvent,
  StudentResponse,
} from '../../../types/database';

interface ExcelExportProps {
  selectedExam: ExaminationWithSettings | null;
  registrations: ExaminationRegistration[];
  attempts: ExaminationAttempt[];
  results: ExaminationResult[];
  questions: Question[];
  responses: StudentResponse[];
  securityEvents: SecurityEvent[];
}

const WORKSHEETS: Array<{ key: WorksheetKey; desc: string }> = [
  { key: 'Student Results', desc: 'Full scores, automated vs professor-adjusted marks, status, and duration.' },
  { key: 'Individual Responses', desc: 'Per-student per-question selected option, correct answer key, and marks awarded.' },
  { key: 'Examination Details', desc: 'Registration, admission, start/end timestamps, device, and browser metadata.' },
  { key: 'Security Activity Logs', desc: 'Tab switches, copy/cut attempts, fullscreen exits, and termination reasons.' },
  { key: 'Question Analysis', desc: 'Total, correct, incorrect, unanswered counts and accuracy percentage.' },
  { key: 'Overall Analytics', desc: 'Participation summary, average/high/low scores, pass rate, and question summary.' },
];

export function ExcelExportModule({
  selectedExam,
  registrations,
  attempts,
  results,
  questions,
  responses,
  securityEvents,
}: ExcelExportProps) {
  const [lastExported, setLastExported] = useState<string | null>(null);

  if (!selectedExam) {
    return (
      <div className="rounded-xl border border-dashed border-[#DADCE0] bg-white p-10 text-center text-sm text-[#5F6368]">
        Select an examination to export its Excel reports.
      </div>
    );
  }

  const dataset = {
    examination: selectedExam,
    passPercentage: Number(selectedExam.examination_settings?.pass_percentage ?? 40),
    registrations: registrations.filter((r) => r.examination_id === selectedExam.id),
    attempts: attempts.filter((a) => a.examination_id === selectedExam.id),
    results: results.filter((r) => r.examination_id === selectedExam.id),
    questions,
    responses,
    securityEvents: securityEvents.filter((s) => s.examination_id === selectedExam.id),
  };

  const handleExportAll = () => {
    const filename = exportFullExamReportXlsx(dataset);
    setLastExported(filename);
  };

  const handleExportOne = (key: WorksheetKey) => {
    const filename = exportSingleWorksheetXlsx(dataset, key);
    setLastExported(filename);
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-[#673AB7]/30 bg-white p-6 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-[#673AB7]" />
            <h2 className="text-lg font-bold text-[#202124]">Excel Export Centre — {selectedExam.title}</h2>
          </div>
          <p className="text-sm text-[#5F6368]">
            Generates a formatted 6-sheet <code className="font-mono text-xs">.xlsx</code> workbook directly from authorized backend records.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportAll}
          className="fg-touch-target inline-flex items-center justify-center gap-2 rounded-lg bg-[#673AB7] px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-[#512DA8]"
        >
          <Download className="h-4 w-4" />
          <span>Export Everything (6-Sheet XLSX)</span>
        </button>
      </div>

      {lastExported && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          <span>
            Downloaded <code className="font-mono text-xs font-semibold">{lastExported}</code>
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {WORKSHEETS.map((ws, idx) => (
          <div key={ws.key} className="rounded-xl border border-[#DADCE0] bg-white p-5 shadow-xs flex flex-col justify-between gap-4">
            <div>
              <span className="inline-block rounded bg-[#F0EBF8] px-2 py-0.5 text-[11px] font-bold text-[#673AB7]">
                SHEET {idx + 1}
              </span>
              <h3 className="mt-2 text-sm font-bold text-[#202124]">{ws.key}</h3>
              <p className="mt-1 text-xs text-[#5F6368] leading-relaxed">{ws.desc}</p>
            </div>
            <button
              type="button"
              onClick={() => handleExportOne(ws.key)}
              className="fg-touch-target inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#DADCE0] px-3 py-2 text-xs font-semibold text-[#3C4043] hover:bg-gray-50"
            >
              <Download className="h-3.5 w-3.5" /> Download Sheet Only
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
