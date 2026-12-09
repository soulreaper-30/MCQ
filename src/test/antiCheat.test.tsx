import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ResultScreen } from '../pages/ResultScreen';
import { QuestionPreviewModal } from '../components/exam/QuestionPreviewModal';
import type { ResultRecord, SanitizedQuestion } from '../types/database';

describe('ResultScreen & QuestionPreviewModal rendering', () => {
  it('renders dark-teal scorecard for Completed and Auto-Locked states', () => {
    const sampleResult: ResultRecord = {
      id: 'res-1',
      attempt_id: 'att-1',
      exam_id: 'ex-1',
      student_id: 'stu-1',
      total_questions: 10,
      correct_answers: 8,
      incorrect_answers: 1,
      unanswered_questions: 1,
      marks_obtained: 8,
      total_marks: 10,
      percentage: 80,
      time_taken_seconds: 245,
      status: 'Auto-Locked',
      is_released: true,
      submitted_at: '2026-12-09T10:00:00.000Z',
      calculated_at: '2026-12-09T10:00:00.000Z',
    };

    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: '/result/att-1',
            state: {
              preloadedResult: {
                email: '24cu0390001@student.hindustanuniv.ac.in',
                rollNumber: '24CU0390001',
                studentName: 'Aarav',
                result: sampleResult,
                lockReason: 'Session Locked: Full-screen mode exited',
              },
            },
          },
        ]}
      >
        <ResultScreen />
      </MemoryRouter>,
    );

    expect(screen.getByText('Session Locked: Violation Detected')).toBeInTheDocument();
    expect(screen.getByText('8 / 10')).toBeInTheDocument();
    expect(screen.getByText('80%')).toBeInTheDocument();
    expect(screen.getByText('9 Attempted')).toBeInTheDocument();
    expect(screen.getByText('04:05')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Download Result/i })).toBeInTheDocument();
  });

  it('renders QuestionPreviewModal with answered, unanswered, and expired counts', () => {
    const questions: SanitizedQuestion[] = Array.from({ length: 10 }, (_, idx) => ({
      id: `q-${idx + 1}`,
      questionText: `Question ${idx + 1}`,
      options: [
        { id: 'A', text: 'Opt A' },
        { id: 'B', text: 'Opt B' },
        { id: 'C', text: 'Opt C' },
        { id: 'D', text: 'Opt D' },
      ],
      marks: 1,
      topic: 'ML',
    }));

    const expired = Array.from({ length: 10 }, (_, idx) => idx === 0);

    render(
      <QuestionPreviewModal
        isOpen={true}
        questions={questions}
        currentIndex={1}
        answers={{
          'q-2': {
            questionId: 'q-2',
            selectedOptionId: 'A',
            isMarkedForReview: false,
            timeSpentSeconds: 10,
            synced: true,
            updatedAt: 1,
          },
        }}
        expiredQuestions={expired}
        onSelectQuestion={() => undefined}
        onClose={() => undefined}
        onSubmitTest={() => undefined}
      />,
    );

    expect(screen.getByText('Question Preview Grid')).toBeInTheDocument();
    expect(screen.getByText('Answered (1)')).toBeInTheDocument();
    expect(screen.getByText('Unanswered (9)')).toBeInTheDocument();
    expect(screen.getByText('Expired (1)')).toBeInTheDocument();
  });
});
