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
 * Uses `Intl.DateTimeFormat('en-CA', ...)` because `en-CA` natively formats
 * as `YYYY-MM-DD`, sidestepping locale-specific separators and any DST
 * gotchas that `setDate()` arithmetic introduces.
 */
import { generateIdempotencyKey } from './idempotency';

const bucketFormatterCache = new Map<string, Intl.DateTimeFormat>();
function bucketFormatterFor(timeZone: string): Intl.DateTimeFormat {
  let f = bucketFormatterCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      timeZone,
    });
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
    : new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' });
  return fmt.format(date);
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

/** "October 14 at 9:05 AM". Newer phones put a narrow space before AM; this one is always a plain space. */
export function dateTimeText(at: Date | number): string {
  const clock = new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return `${dateText(at, 'long')} at ${clock.replace(/\u202f/g, ' ')}`;
}

/** A plain day, "2026-10-14", as "Wednesday, October 14": no zone moves it. */
export function formatDate(dateStr: string): string {
  return dateText(new Date(dateStr + 'T00:00:00'), 'longDay');
}

/** A date as a person types it, "10/05/2026", to the day that is sent, "2026-10-05"; null while it is no real date. */
export function typedDateToIso(text: string): string | null {
  const [, m, d, y] = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text) ?? [];
  if (!y) return null;
  const iso = `${y}-${m}-${d}`;
  const at = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  return at.toISOString().slice(0, 10) === iso ? iso : null;
}

/** The other way, for a box that opens with a saved day: "2026-10-05" (a time after it is left out) to "10/05/2026". */
export function isoToTypedDate(iso: string): string {
  const [, y, m, d] = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso) ?? [];
  return y ? `${m}/${d}/${y}` : '';
}

/**
 * What the box of a typed date shows after a key: the slashes come by themselves after the second and the fourth digit,
 * and a slash after one digit puts a 0 before it. `next` is the text the keyboard made of `prev`.
 */
export function typeDate(next: string, prev = ''): string {
  // Taken away: a slash that came by itself takes its digit with it, else the keyboard could not get past it.
  if (prev === `${next}/`) return next.slice(0, -1);
  if (next.length < prev.length) {
    let same = 0;
    while (same < next.length && next[same] === prev[same]) same += 1;
    // Only something taken out, also from the middle: the other digits stay where they are.
    if (prev.endsWith(next.slice(same))) return next;
  }
  const parts = next.split(/[/.-]+/).map((part) => part.replace(/\D/g, ''));
  let box = '';
  for (let i = 0; i < 2; i += 1) {
    let part = parts[i] ?? '';
    if (part.length > 2) {
      parts[i + 1] = part.slice(2) + (parts[i + 1] ?? '');
      part = part.slice(0, 2);
    }
    if (part.length === 1 && parts.length > i + 1) part = `0${part}`;
    if (part.length < 2) return box + part;
    box += `${part}/`;
  }
  return box + (parts[2] ?? '').slice(0, 4);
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

export function addDays(dateStr: string, days: number): string {
  const date = new Date(dateStr + 'T00:00:00');
  date.setDate(date.getDate() + days);
  return bucketDateLocal(date);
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
