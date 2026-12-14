export interface PendingResponseItem {
  questionId: string;
  selectedOptionId: string | null;
  clientUpdatedAt: string;
}

export interface PendingSecurityEventItem {
  eventType: string;
  questionId?: string | null;
  elapsedSeconds?: number | null;
  metadata?: Record<string, unknown>;
  terminate?: boolean;
  terminationReason?: string;
  queuedAt: string;
}

export function computeRemainingSeconds(deadlineIso: string, serverOffsetMs = 0): number {
  const deadlineMs = new Date(deadlineIso).getTime();
  if (Number.isNaN(deadlineMs)) return 0;
  const adjustedNow = Date.now() + serverOffsetMs;
  return Math.max(0, Math.floor((deadlineMs - adjustedNow) / 1000));
}

export function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

export function formatDurationSeconds(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || Number.isNaN(seconds)) return '—';
  const clamped = Math.max(0, Math.round(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  if (mins === 0) return `${secs}s`;
  return `${mins}m ${secs}s`;
}

function responseQueueKey(attemptId: string) {
  return `fg_pending_responses_${attemptId}`;
}

function securityQueueKey(attemptId: string) {
  return `fg_pending_security_${attemptId}`;
}

export function getPendingResponses(attemptId: string): Record<string, PendingResponseItem> {
  try {
    const raw = localStorage.getItem(responseQueueKey(attemptId));
    return raw ? (JSON.parse(raw) as Record<string, PendingResponseItem>) : {};
  } catch {
    return {};
  }
}

export function enqueuePendingResponse(attemptId: string, item: PendingResponseItem): void {
  try {
    const existing = getPendingResponses(attemptId);
    existing[item.questionId] = item;
    localStorage.setItem(responseQueueKey(attemptId), JSON.stringify(existing));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearPendingResponses(attemptId: string, questionIds?: string[]): void {
  try {
    if (!questionIds) {
      localStorage.removeItem(responseQueueKey(attemptId));
      return;
    }
    const existing = getPendingResponses(attemptId);
    for (const qId of questionIds) {
      delete existing[qId];
    }
    if (Object.keys(existing).length === 0) {
      localStorage.removeItem(responseQueueKey(attemptId));
    } else {
      localStorage.setItem(responseQueueKey(attemptId), JSON.stringify(existing));
    }
  } catch {
    // Ignore
  }
}

export function getPendingSecurityEvents(attemptId: string): PendingSecurityEventItem[] {
  try {
    const raw = localStorage.getItem(securityQueueKey(attemptId));
    return raw ? (JSON.parse(raw) as PendingSecurityEventItem[]) : [];
  } catch {
    return [];
  }
}

export function enqueuePendingSecurityEvent(attemptId: string, event: PendingSecurityEventItem): void {
  try {
    const existing = getPendingSecurityEvents(attemptId);
    existing.push(event);
    localStorage.setItem(securityQueueKey(attemptId), JSON.stringify(existing));
  } catch {
    // Ignore
  }
}

export function clearPendingSecurityEvents(attemptId: string): void {
  try {
    localStorage.removeItem(securityQueueKey(attemptId));
  } catch {
    // Ignore
  }
}
