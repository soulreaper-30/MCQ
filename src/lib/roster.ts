import { DEFAULT_MAX_ROSTER_SIZE, STUDENT_EMAIL_DOMAIN } from '../config/exam';

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function extractRollNumber(email: string): string {
  const normalized = normalizeEmail(email);
  const local = normalized.split('@')[0] || normalized;
  return local.toUpperCase();
}

export function isValidUniversityEmailFormat(raw: string): boolean {
  const email = normalizeEmail(raw);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/**
 * Parses bulk-pasted emails or roll numbers (newline, comma, whitespace, or semicolon delimited).
 * Normalizes bare roll numbers to `@student.hindustanuniv.ac.in` and caps at configured maxCapacity.
 */
export function parseBulkRosterInput(
  raw: string,
  maxCapacity = DEFAULT_MAX_ROSTER_SIZE,
  defaultDomain = STUDENT_EMAIL_DOMAIN,
): {
  validEntries: Array<{ email: string; registerNumber: string }>;
  invalidEntries: string[];
  truncatedCount: number;
} {
  const tokens = raw
    .split(/[\s,;]+/)
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);

  const seen = new Set<string>();
  const validEntries: Array<{ email: string; registerNumber: string }> = [];
  const invalidEntries: string[] = [];
  let truncatedCount = 0;

  const emailRegex = /^[a-z0-9._-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;
  const rollRegex = /^[a-z0-9._-]+$/i;

  for (const token of tokens) {
    let candidate = token;
    if (!candidate.includes('@') && rollRegex.test(candidate)) {
      candidate = `${candidate}@${defaultDomain}`;
    }

    if (!emailRegex.test(candidate)) {
      invalidEntries.push(token);
      continue;
    }

    if (seen.has(candidate)) continue;
    seen.add(candidate);

    if (validEntries.length >= maxCapacity) {
      truncatedCount += 1;
      continue;
    }

    validEntries.push({
      email: candidate,
      registerNumber: extractRollNumber(candidate),
    });
  }

  return { validEntries, invalidEntries, truncatedCount };
}
