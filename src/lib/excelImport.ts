import * as XLSX from 'xlsx';

export interface ImportedQuestionRow {
  rowNumber: number;
  sectionTitle: string;
  questionText: string;
  description: string;
  options: Array<{
    option_label: string;
    option_text: string;
    is_correct: boolean;
  }>;
  marks: number;
  negativeMarks: number;
  isRequired: boolean;
}

export interface QuestionImportError {
  rowNumber: number;
  message: string;
}

export interface QuestionImportResult {
  validRows: ImportedQuestionRow[];
  errors: QuestionImportError[];
}

export function downloadQuestionTemplateXlsx(): void {
  const rows = [
    {
      Section: 'General Aptitude',
      'Question Text': 'Which HTTP status code indicates an unauthorized request?',
      Description: 'Select the most accurate standard HTTP status code.',
      'Option A': '200 OK',
      'Option B': '401 Unauthorized',
      'Option C': '404 Not Found',
      'Option D': '500 Internal Server Error',
      'Option E': '',
      'Correct Option': 'B',
      Marks: 1,
      'Negative Marks': 0.25,
      Required: 'YES',
    },
    {
      Section: 'Data Structures',
      'Question Text': 'What is the average-case time complexity of binary search on a sorted array?',
      Description: '',
      'Option A': 'O(1)',
      'Option B': 'O(log n)',
      'Option C': 'O(n)',
      'Option D': 'O(n log n)',
      'Option E': '',
      'Correct Option': 'B',
      Marks: 2,
      'Negative Marks': 0,
      Required: 'YES',
    },
  ];

  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 20 },
    { wch: 48 },
    { wch: 32 },
    { wch: 24 },
    { wch: 24 },
    { wch: 24 },
    { wch: 24 },
    { wch: 20 },
    { wch: 16 },
    { wch: 10 },
    { wch: 16 },
    { wch: 12 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Questions');
  XLSX.writeFile(wb, 'FormGuard_Question_Import_Template.xlsx');
}

export function parseQuestionImportRows(rawRows: Record<string, unknown>[]): QuestionImportResult {
  const validRows: ImportedQuestionRow[] = [];
  const errors: QuestionImportError[] = [];

  if (rawRows.length === 0) {
    errors.push({ rowNumber: 1, message: 'The uploaded sheet contains no question rows.' });
    return { validRows, errors };
  }

  rawRows.forEach((raw, idx) => {
    const rowNumber = idx + 2; // Excel 1-indexed header at row 1

    const getField = (candidates: string[]): string => {
      for (const key of Object.keys(raw)) {
        const normalized = key.trim().toLowerCase();
        if (candidates.includes(normalized)) {
          return String(raw[key] ?? '').trim();
        }
      }
      return '';
    };

    const sectionTitle = getField(['section', 'section title']);
    const questionText = getField(['question text', 'question', 'prompt']);
    const description = getField(['description', 'hint', 'question description']);

    const optLabels = ['A', 'B', 'C', 'D', 'E', 'F'];
    const optionsRaw: Array<{ label: string; text: string }> = [];
    for (const lbl of optLabels) {
      const txt = getField([`option ${lbl.toLowerCase()}`, `option_${lbl.toLowerCase()}`, lbl.toLowerCase()]);
      if (txt) {
        optionsRaw.push({ label: lbl, text: txt });
      }
    }

    const correctOpt = getField(['correct option', 'correct', 'answer', 'correct_option']).toUpperCase();
    const marksStr = getField(['marks', 'points']);
    const negStr = getField(['negative marks', 'negative_marks', 'negative']);
    const reqStr = getField(['required', 'is_required']).toUpperCase();

    if (!questionText) {
      errors.push({ rowNumber, message: 'Question Text is required.' });
      return;
    }

    if (optionsRaw.length < 2) {
      errors.push({ rowNumber, message: 'At least 2 non-empty answer options (e.g., Option A, Option B) are required.' });
      return;
    }

    if (!correctOpt) {
      errors.push({ rowNumber, message: 'Correct Option (e.g., A, B, C, or D) is required.' });
      return;
    }

    const matchingOpt = optionsRaw.find((o) => o.label === correctOpt);
    if (!matchingOpt) {
      errors.push({
        rowNumber,
        message: `Correct Option '${correctOpt}' does not match any non-empty option (${optionsRaw.map((o) => o.label).join(', ')}).`,
      });
      return;
    }

    const marks = marksStr ? Number(marksStr) : 1;
    if (Number.isNaN(marks) || marks < 0) {
      errors.push({ rowNumber, message: `Marks value '${marksStr}' must be a non-negative number.` });
      return;
    }

    const negativeMarks = negStr ? Number(negStr) : 0;
    if (Number.isNaN(negativeMarks) || negativeMarks < 0) {
      errors.push({ rowNumber, message: `Negative Marks value '${negStr}' must be a non-negative number.` });
      return;
    }

    const isRequired = reqStr ? !['NO', 'FALSE', '0', 'N'].includes(reqStr) : true;

    validRows.push({
      rowNumber,
      sectionTitle,
      questionText,
      description,
      options: optionsRaw.map((o) => ({
        option_label: o.label,
        option_text: o.text,
        is_correct: o.label === correctOpt,
      })),
      marks,
      negativeMarks,
      isRequired,
    });
  });

  return { validRows, errors };
}

export async function parseQuestionImportFile(file: File): Promise<QuestionImportResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    return { validRows: [], errors: [{ rowNumber: 1, message: 'No worksheet found in file.' }] };
  }
  const sheet = workbook.Sheets[firstSheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  return parseQuestionImportRows(rawRows);
}
