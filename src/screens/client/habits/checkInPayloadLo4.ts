/**
 * The body for POST /check-ins. The server DTO accepts exactly these keys and
 * rejects any other (ValidationPipe forbidNonWhitelisted), so a stray field
 * fails the whole save with a 400. Keep this list equal to CreateCheckInDto.
 */
export const CHECK_IN_KEYS = ['date', 'mood', 'energy', 'sleep_hours', 'weight_kg', 'notes'] as const;

/** What a client answered in one check-in; what is not there was not answered (CHECKIN-FINISH-M). */
export interface CheckInAnswers { mood?: number; energy?: number; sleepHours?: number; notes?: string }

/** The answers in a check-in as the server keeps it: a missing one is null there. */
export function savedAnswers(row: unknown): CheckInAnswers {
  const r = (row ?? {}) as { mood?: unknown; energy?: unknown; sleep_hours?: unknown; notes?: unknown };
  const number = (v: unknown) => (v == null ? undefined : Number(v) || undefined);
  return { mood: number(r.mood), energy: number(r.energy), sleepHours: number(r.sleep_hours), notes: r.notes ? String(r.notes) : undefined };
}

/** Only what was answered: the server keeps what is left out as it is stored, and takes a note away on null alone. */
export function buildCheckInPayload({ date, mood, energy, sleepHours, notes }: CheckInAnswers & { date: string }) {
  return {
    date,
    ...(mood != null && { mood }),
    ...(energy != null && { energy }),
    ...(sleepHours != null && { sleep_hours: sleepHours }),
    ...(notes != null && { notes: notes.trim() ? notes : null }),
  };
}
