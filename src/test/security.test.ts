import { describe, expect, it } from 'vitest';

const srcModules = import.meta.glob(
  ['../**/*.ts', '../**/*.tsx', '!../test/**'],
  { query: '?raw', import: 'default', eager: true },
) as Record<string, string>;

describe('Frontend security invariants', () => {
  it('never embeds service_role keys or hardcoded admin passwords in src/', () => {
    const entries = Object.entries(srcModules);
    expect(entries.length).toBeGreaterThan(8);

    for (const [_filePath, content] of entries) {
      expect(content).not.toMatch(/SUPABASE_SERVICE_ROLE_KEY/i);
      expect(content).not.toMatch(/leodasmama|admin123|password123|supersecret/i);
    }
  });

  it('never exposes question_answer_keys or correctOption in student-facing code', () => {
    const studentFiles = Object.entries(srcModules).filter(
      ([p]) =>
        p.includes('StartWindow') ||
        p.includes('ActiveTestWindow') ||
        p.includes('ResultScreen') ||
        p.includes('QuestionPreviewModal'),
    );
    expect(studentFiles.length).toBe(4);

    for (const [_filePath, content] of studentFiles) {
      expect(content).not.toMatch(/question_answer_keys/);
      expect(content).not.toMatch(/correct_option_id/);
      expect(content).not.toMatch(/correctOption/);
    }
  });
});
