/**
 * Locale-aware date bucketing for the user's current timezone.
 *
 * Returns a `YYYY-MM-DD` string that reflects the calendar day in the
 * device's local timezone — *not* UTC. This is the only correct way to
 * group "what day is it for the user right now" once you stop assuming
 * everyone lives at UTC+0.
 *
 * Why this exists:
 *   `new Date().toISOString().split('T')[0]` returns the UTC calendar day.
 *   A user in Sydney (UTC+10/+11) opening the app at 09:00 local on Mar 5
 *   gets `2026-03-04` from the UTC string — the previous day. That breaks
 *   streak math, weekly bucketing, "today's macros" lookups, and any other
 *   per-day key derived from `Date`. See audit P0-3 / P0-4.
 *
 * PHONE-ONLY: the three numbers are read out of the US date ("05/21/2026"), not taken from `en-CA`. A phone formats with the
 * locale data of its own system, and with CLDR 42 (ICU 72) `en-CA` writes 05/21/2026 too, no `YYYY-MM-DD`.
 */
import { generateIdempotencyKey } from './idempotency';

const DAY_NUMBERS = { year: 'numeric', month: '2-digit', day: '2-digit' } as const;
const bucketFormatterCache = new Map<string, Intl.DateTimeFormat>();
function bucketFormatterFor(timeZone: string): Intl.DateTimeFormat {
  let f = bucketFormatterCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { ...DAY_NUMBERS, timeZone });
    bucketFormatterCache.set(timeZone, f);
  }
  return f;
}

/**
 * FR-916 F4: with no zone given, the phone's zone is read at each call, not once at startup, so a phone
 * moved to another time zone while the app is open buckets "today" in the new zone.
 */
export function bucketDateLocal(date: Date = new Date(), timeZone?: string): string {
  const zone = timeZone || new Intl.DateTimeFormat().resolvedOptions().timeZone;
  const fmt = zone
    ? bucketFormatterFor(zone)
    : new Intl.DateTimeFormat('en-US', DAY_NUMBERS);
  const [month, day, year] = fmt.format(date).split('/');
  return `${year}-${month}-${day}`;
}

/**
 * Local-timezone "today" as `YYYY-MM-DD`. Backed by {@link bucketDateLocal}
 * so write-time and read-time always agree on what "today" means for the
 * user — even on the user's side of the international date line.
 */
export function getTodayString(): string {
  return bucketDateLocal();
}

/**
 * How a date is read in the United States, month first (US-UNITS-M). Each form stands here once; a page takes the one
 * whose length it needs. With no zone the day is the phone's.
 */
const DATE_FORMS = {
  short: { month: 'short', day: 'numeric' }, // Oct 14
  shortDay: { weekday: 'short', month: 'short', day: 'numeric' }, // Wed, Oct 14
  long: { month: 'long', day: 'numeric' }, // October 14
  longDay: { weekday: 'long', month: 'long', day: 'numeric' }, // Wednesday, October 14
  full: { month: 'long', day: 'numeric', year: 'numeric' }, // October 14, 2026
} as const;

export function dateText(at: Date | number, form: keyof typeof DATE_FORMS, timeZone?: string): string {
  return new Date(at).toLocaleDateString('en-US', { ...DATE_FORMS[form], ...(timeZone ? { timeZone } : null) });
}

/** "9:05 AM". Newer phones put a narrow space before AM; this one is always a plain space. */
export function timeText(at: Date | number): string {
  return new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\u202f/g, ' ');
}

/** "October 14 at 9:05 AM". */
export function dateTimeText(at: Date | number): string {
  return `${dateText(at, 'long')} at ${timeText(at)}`;
}

/** A plain day, "2026-10-14", as "Wednesday, October 14", or in another of the forms: no zone moves it. */
export function formatDate(dateStr: string, form: keyof typeof DATE_FORMS = 'longDay'): string {
  return dateText(new Date(dateStr + 'T00:00:00'), form);
}

/** A date as a person types it, "10/05/2026" or "10/5/2026", to the day that is sent, "2026-10-05"; null while it is no real date. */
export function typedDateToIso(text: string): string | null {
  const [, m, d, y] = /^(\d\d?)\/(\d\d?)\/(\d{4})$/.exec(text) ?? [];
  if (!y) return null;
  const iso = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  const at = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  return at.toISOString().slice(0, 10) === iso ? iso : null;
}

/** The other way, for a box that opens with a saved day: "2026-10-05" (a time after it is left out) to "10/05/2026". */
export function isoToTypedDate(iso: string): string {
  const [, y, m, d] = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso) ?? [];
  return y ? `${m}/${d}/${y}` : '';
}

/** The slash after the second digit of a month or a day, when nothing stands behind it. */
const withSlash = (box: string) => (/^(\d\d|\d\d?\/\d\d)$/.test(box) ? `${box}/` : box);

/** One key at the end of the box. A slash after one digit puts a 0 before it; a year has four digits; no other sign goes in. */
function keyAtEnd(box: string, key: string): string {
  if (/\d/.test(key)) return /^\d\d?\/\d\d?\/\d{4}$/.test(box) ? box : withSlash(withSlash(box) + key);
  if (!/[/.-]/.test(key)) return box;
  return withSlash(box).replace(/^(\d\d?\/)?(\d)$/, (_all, month = '', digit) => `${month}0${digit}/`);
}

/**
 * What the box of a typed date shows after a key or a paste: the slashes come by themselves while it is typed from the end,
 * and a whole date that is pasted stands in the form of the box. Whatever else changes, in the middle or by a paste of a
 * part, stays as the keyboard put it: an answer of our own would move the cursor and fill the box, and the next digit would
 * make another date. `next` is the text the keyboard made of `prev`.
 */
export function typeDate(next: string, prev = ''): string {
  // A slash that came by itself takes its digit with it, else the keyboard could not get past it.
  if (next.length < prev.length && withSlash(next) === prev) return next.slice(0, -1);
  // A key at the end; a phone that is a key ahead of the box has not seen its slashes yet.
  const before = next.slice(0, -1);
  const typed = [...before].reduce(keyAtEnd, '');
  if (before === prev || (/\d$/.test(next) && typed === prev)) return keyAtEnd(/\D/.test(before) ? prev : typed, next.slice(-1));
  // What was put in, between the letters that stood there before.
  let start = 0;
  while (start < next.length && next[start] === prev[start]) start += 1;
  let end = next.length;
  for (let old = prev.length; end > start && old > start && next[end - 1] === prev[old - 1]; old -= 1) end -= 1;
  const put = next.slice(start, end);
  // One sign put back where a slash was taken away is that slash, no pasted date: a 0 of our own would fill the box.
  if (/^[/.-]$/.test(put)) return `${next.slice(0, start)}/${next.slice(end)}`;
  // A whole date, with signs or without any; what follows it, a time, is left out.
  const [, m, d, y] = /^\s*(\d\d?)[/.-](\d\d?)[/.-](\d{4})(?!\d)/.exec(next.replace(/^(\d\d)(\d\d)(?=\d{4})/, '$1/$2/')) ?? [];
  const pasted = /\D/.test(put) || (put.length > 1 && !next.includes('/'));
  return y && pasted ? `${m.padStart(2, '0')}/${d.padStart(2, '0')}/${y}` : next;
}

export function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

// Local row identifier (SQLite primary keys for offline-only rows).
// R19: even where collision is the only risk, prefer a cryptographically
// secure source over Math.random so the grep gate stays clean and any
// future security-relevant caller does not accidentally inherit a weak
// generator. Delegates to generateIdempotencyKey() which uses
// crypto.getRandomValues via the react-native-get-random-values polyfill
// (imported at index.ts boot) — no Math.random fallback at any layer.
export function generateId(): string {
  const uuid = generateIdempotencyKey();
  // Preserve the historical "<timestamp><short-rand>" shape that DB
  // primary keys are prefixed with elsewhere in the codebase.
  return Date.now().toString(36) + uuid.replace(/-/g, '').slice(0, 8);
}

/** Counted on the calendar alone: a phone that changed its time zone with the app open may still keep the old one for `Date`. */
export function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Calendar days from one moment to another on this phone, not spans of 24 hours: last night is 1 day ago at breakfast. */
export function calendarDaysBetween(from: Date, to: Date): number {
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000;
  return day(to) - day(from);
}

/**
 * Monday-anchored week start in the user's local timezone, as `YYYY-MM-DD`.
 * Anchors via the bucketed local day so the math stays correct across DST
 * transitions and never produces an "off-by-one Sunday evening" bucket
 * for users east of UTC. See audit P0-4.
 *
 * @param offset Number of weeks to shift (negative = past, positive = future).
 * @param timeZone Optional override for tests; production uses the device tz.
 */
export function getLocalWeekStart(offset = 0, timeZone?: string): string {
  // Anchor the "what day is it" question in the user's local calendar by
  // parsing the bucketed YYYY-MM-DD back into a date. This sidesteps the
  // DST off-by-one that bites `today.getDay()` when the JS runtime's
  // timezone drift puts a local Sunday evening into UTC's Monday.
  const todayBucket = bucketDateLocal(new Date(), timeZone);
  const anchor = new Date(`${todayBucket}T00:00:00Z`);
  const day = anchor.getUTCDay(); // 0 = Sunday … 6 = Saturday
  const daysToMonday = day === 0 ? -6 : 1 - day;
  anchor.setUTCDate(anchor.getUTCDate() + daysToMonday + offset * 7);
  // Format directly from the UTC anchor — we want the Y-M-D string
  // without re-applying a tz shift.
  const y = anchor.getUTCFullYear();
  const m = String(anchor.getUTCMonth() + 1).padStart(2, '0');
  const d = String(anchor.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
