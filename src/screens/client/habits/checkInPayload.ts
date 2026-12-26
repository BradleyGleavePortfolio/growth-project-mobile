/**
 * The body for POST /check-ins. The server DTO accepts exactly these keys and
 * rejects any other (ValidationPipe forbidNonWhitelisted), so a stray field
 * fails the whole save with a 400. Keep this list equal to CreateCheckInDto.
 */
export const CHECK_IN_KEYS = ['date', 'mood', 'energy', 'sleep_hours', 'weight_kg', 'notes', 'ask'] as const;

/** What a client answered in one check-in; what is not there was not answered (CHECKIN-FINISH-M). */
export interface CheckInAnswers { mood?: number; energy?: number; sleepHours?: number; notes?: string }

/** The answers in a check-in as the server keeps it: a missing one is null there. */
export function savedAnswers(row: unknown): CheckInAnswers {
  const r = (row ?? {}) as { mood?: unknown; energy?: unknown; sleep_hours?: unknown; notes?: unknown };
  const number = (v: unknown) => (v == null ? undefined : Number(v));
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

/** CHECKIN-KEPT-M: a question of the coach's own and its answer; null is no answer, 0 and false are answers. */
export type OwnValue = string | number | boolean | null;
export interface OwnAnswer { id: string; kind: string; text: string; value: OwnValue }
/** What one check-in of the coach asks: which of the daily four, and the coach's own. `date` is the day that holds its answers, `sentAt` when the coach's message went out. */
export interface AskedCheckIn { id: string; ask: string[]; own: OwnAnswer[]; date: string | null; sentAt?: number }
const DRAWN = ['words', 'scale', 'yes_no', 'number'];

const fields = (v: unknown) => (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>;
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.map(fields) : []);
const written = (v: unknown): v is OwnValue => v == null || ['string', 'number', 'boolean'].includes(typeof v);
/** The questions of a list that can be read: what is not a question, or has an answer that is no words or number, is left out. */
const questions = (own: unknown): OwnAnswer[] => list(own).flatMap(({ id, kind, text, value }) => (
  typeof id === 'string' && typeof kind === 'string' && typeof text === 'string' && text && written(value) ? [{ id, kind, text, value: value ?? null }] : []));

/** The answer of GET /check-ins/ask; null when nothing is asked. A question of a kind this app cannot draw is left out. */
export function askedCheckIn(answer: unknown): AskedCheckIn | null {
  const { id, ask, own, date, sent_at } = fields(fields(answer).ask);
  if (typeof id !== 'string') return null;
  return { id, ask: Array.isArray(ask) ? ask.map(String) : [], own: questions(own).filter((q) => DRAWN.includes(q.kind)), date: typeof date === 'string' ? date : null, sentAt: Date.parse(String(sent_at)) };
}

/** The check-ins of the coach that a day's row holds the answers of, in the order they were answered (CheckIn.answers). */
export const answeredAsks = (row: unknown): Array<{ id: string; own: OwnAnswer[] }> =>
  list(fields(fields(row).answers).asks).flatMap(({ id, own }) => (typeof id === 'string' ? [{ id, own: questions(own) }] : []));

/** What stands in a question's field, as the answer it is: words and numbers are text there. Undefined: no number the server keeps. */
export function ownValue(kind: string, typed: OwnValue): OwnValue | undefined {
  if (typeof typed !== 'string') return typed;
  const text = typed.trim();
  if (!text || kind !== 'number') return text || null;
  const number = /^-?(\d+[.,]?\d{0,2}|[.,]\d{1,2})$/.test(text) ? Number(text.replace(',', '.')) + 0 : NaN;
  return Math.abs(number) <= 100_000 ? number : undefined;
}

/** The four a check-in can ask beside the coach's own, as a card names them. */
export const DAILY_ASKS = ['mood', 'energy', 'sleep', 'note'] as const;
export type DailyAsk = (typeof DAILY_ASKS)[number];

const drawn = (own: OwnAnswer[]) => own.filter((q) => DRAWN.includes(q.kind));
/** The check-in of the coach a day was answered for last, one with questions of the coach's own before one without. */
export function answeredLast(row: unknown): string | undefined {
  const all = answeredAsks(row);
  return (all.filter(({ own }) => drawn(own).length).at(-1) ?? all.at(-1))?.id;
}

/**
 * What the page asks: the check-in as it was read, with the answers the day's row holds, which knows a save first; without a
 * read the one of this id that the row holds.
 */
export function askOnPage(read: AskedCheckIn | null, row: unknown, day: string, stands?: string | null): AskedCheckIn | null {
  const kept = answeredAsks(row).find(({ id }) => id === (read ? read.id : stands));
  if (!kept) return read;
  const { id, ask, own } = read ?? { id: kept.id, ask: [], own: drawn(kept.own) };
  return { id, ask, date: day, own: own.map((q) => ({ ...q, value: kept.own.find((a) => a.id === q.id)?.value ?? null })) };
}
