import { beforeEach, describe, expect, it, vi } from 'vitest';

const { writeFileMock } = vi.hoisted(() => ({
  writeFileMock: vi.fn(),
}));

vi.mock('xlsx', async (importOriginal) => {
  const actual = await importOriginal<typeof import('xlsx')>();
  return {
    ...actual,
    writeFile: writeFileMock,
  };
});

import { exportMasterResultsExcel, exportStudentResultExcel } from '../lib/excel';

describe('Excel export utilities', () => {
  beforeEach(() => {
    writeFileMock.mockClear();
  });

  it('generates individual student result workbook with expected columns', () => {
    exportStudentResultExcel({
      rollNumber: '24CU0390001',
      email: '24cu0390001@student.hindustanuniv.ac.in',
      studentName: 'Aarav Sharma',
      status: 'Completed',
      score: 8,
      totalQuestions: 10,
      percentage: 80,
      attemptedCount: 9,
      unansweredCount: 1,
      timeTakenSeconds: 320,
      submittedAt: '2026-12-09T10:00:00.000Z',
    });

    expect(writeFileMock).toHaveBeenCalledTimes(1);
    expect(writeFileMock.mock.calls[0][1]).toBe('24CU0390001_Result.xlsx');
  });

  it('generates master results Excel workbook with Hindustan filename', () => {
    exportMasterResultsExcel([
      {
        rollNumber: '24CU0390001',
        email: '24cu0390001@student.hindustanuniv.ac.in',
        studentName: 'Aarav Sharma',
        accessStatus: 'Allowed',
        attemptStatus: 'Completed',
        score: 9,
        totalQuestions: 10,
        percentage: 90,
        attemptedCount: 10,
        timeTakenSeconds: 410,
        submittedAt: '2026-12-09T10:00:00.000Z',
      },
    ]);

    expect(writeFileMock).toHaveBeenCalledTimes(1);
    expect(writeFileMock.mock.calls[0][1]).toBe('Hindustan_Assessment_Master_Results.xlsx');
  });
});
