import { describe, expect, it } from 'vitest';
import {
  extractRollNumber,
  isValidUniversityEmailFormat,
  parseBulkRosterInput,
} from '../lib/roster';

describe('Roster bulk-paste and email validation', () => {
  it('parses line-separated and comma-separated roll numbers and emails up to maxCapacity', () => {
    const raw = `
      23cu0390028
      24cu0390001@student.hindustanuniv.ac.in, 24cu0390002
      24cu0390001; invalid@@email
    `;
    const parsed = parseBulkRosterInput(raw, 92);

    expect(parsed.validEntries).toHaveLength(3);
    expect(parsed.validEntries[0]).toEqual({
      email: '23cu0390028@student.hindustanuniv.ac.in',
      registerNumber: '23CU0390028',
    });
    expect(parsed.validEntries[2].registerNumber).toBe('24CU0390002');
    expect(parsed.invalidEntries).toEqual(['invalid@@email']);
  });

  it('enforces configurable roster capacity limit', () => {
    const raw = '24cu0390001, 24cu0390002, 24cu0390003';
    const parsed = parseBulkRosterInput(raw, 2);
    expect(parsed.validEntries).toHaveLength(2);
    expect(parsed.truncatedCount).toBe(1);
  });

  it('extracts roll numbers and validates email syntax', () => {
    expect(extractRollNumber('24cu0390015@student.hindustanuniv.ac.in')).toBe('24CU0390015');
    expect(isValidUniversityEmailFormat('24cu0390015@student.hindustanuniv.ac.in')).toBe(true);
    expect(isValidUniversityEmailFormat('not-an-email')).toBe(false);
  });
});
