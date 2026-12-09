import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { SanitizedQuestion } from '../../types/database';
import type { LocalAnswerState } from '../../lib/examLogic';

interface QuestionPreviewModalProps {
  isOpen: boolean;
  questions: SanitizedQuestion[];
  currentIndex: number;
  answers: Record<string, LocalAnswerState>;
  expiredQuestions: boolean[];
  onSelectQuestion: (index: number) => void;
  onClose: () => void;
  onSubmitTest: () => void;
}

export const QuestionPreviewModal: React.FC<QuestionPreviewModalProps> = ({
  isOpen,
  questions,
  currentIndex,
  answers,
  expiredQuestions,
  onSelectQuestion,
  onClose,
  onSubmitTest,
}) => {
  const answeredCount = questions.filter((q) => Boolean(answers[q.id]?.selectedOptionId)).length;
  const expiredCount = expiredQuestions.filter(Boolean).length;
  const unansweredCount = questions.length - answeredCount;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-40 bg-scrim/45 flex items-center justify-center p-4 sm:p-6 select-none exam-no-select"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 6 }}
            transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="preview-modal-title"
            aria-describedby="preview-modal-desc"
            className="w-full max-w-lg bg-crisp-card border border-deep-teal-border rounded-xl p-5 sm:p-7 shadow-xl flex flex-col gap-6"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <header className="flex items-start justify-between gap-4 border-b border-deep-teal-subtle pb-4">
              <div className="flex flex-col gap-1">
                <h2
                  id="preview-modal-title"
                  className="font-headline text-title-lg sm:text-headline-md text-deep-teal"
                >
                  Question Preview Grid
                </h2>
                <p id="preview-modal-desc" className="font-body text-body-md text-deep-teal-muted">
                  Jump to any question before submitting. Expired questions open in read-only mode.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close dialog"
                className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-surface-tint border border-deep-teal-border text-deep-teal shrink-0 transition-colors hover:bg-surface-dim focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-teal"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  close
                </span>
              </button>
            </header>

            {/* Numbered Pills 1-10 Grid */}
            <div className="grid grid-cols-5 gap-3" role="list" aria-label="Questions 1 to 10">
              {questions.map((q, idx) => {
                const isAnswered = Boolean(answers[q.id]?.selectedOptionId);
                const isExpired = Boolean(expiredQuestions[idx]);
                const isCurrent = idx === currentIndex;

                let pillClass =
                  'bg-crisp-card border border-deep-teal text-deep-teal hover:bg-surface-tint';
                let stateText = 'Unanswered';

                if (isExpired) {
                  pillClass =
                    'bg-error-container text-on-error-container border border-error/40 hover:opacity-90';
                  stateText = isAnswered ? 'Expired (Answered)' : 'Expired';
                } else if (isAnswered) {
                  pillClass = 'bg-deep-teal text-on-deep-teal hover:opacity-90';
                  stateText = 'Answered';
                }

                if (isCurrent) {
                  pillClass += ' border-2 border-coral-orange ring-2 ring-coral-glow';
                }

                return (
                  <motion.button
                    key={q.id}
                    whileHover={{ scale: 1.04 }}
                    whileTap={{ scale: 0.96 }}
                    type="button"
                    role="listitem"
                    aria-label={`Question ${idx + 1}: ${stateText}${isCurrent ? ', Current' : ''}`}
                    onClick={() => {
                      onSelectQuestion(idx);
                      onClose();
                    }}
                    className={`h-12 rounded-full font-mono text-mono-md tabular-nums flex items-center justify-center transition-colors ${pillClass}`}
                  >
                    <span>{idx + 1}</span>
                  </motion.button>
                );
              })}
            </div>

            {/* Status Legend */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-lg bg-surface-tint border border-deep-teal-subtle">
              <div className="flex items-center gap-2">
                <span className="w-3.5 h-3.5 rounded-full bg-deep-teal inline-block" />
                <span className="font-label text-label-md text-deep-teal tabular-nums">
                  Answered ({answeredCount})
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-3.5 h-3.5 rounded-full bg-crisp-card border border-deep-teal inline-block" />
                <span className="font-label text-label-md text-deep-teal tabular-nums">
                  Unanswered ({unansweredCount})
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-3.5 h-3.5 rounded-full bg-error-container border border-error/40 inline-block" />
                <span className="font-label text-label-md text-deep-teal tabular-nums">
                  Expired ({expiredCount})
                </span>
              </div>
            </div>

            {/* Modal Footer Actions */}
            <footer className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-3 pt-2 border-t border-deep-teal-subtle">
              <button
                type="button"
                onClick={onClose}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-md bg-crisp-card border border-deep-teal text-deep-teal font-label text-label-lg hover:bg-surface-tint"
              >
                <span>Resume Test</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSubmitTest();
                }}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-md bg-coral-orange text-on-coral-orange font-label text-label-lg hover:opacity-90"
              >
                <span>Submit Test</span>
              </button>
            </footer>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
