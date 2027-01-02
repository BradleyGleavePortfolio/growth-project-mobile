/**
 * PACKAGE-DAYS-M: when a piece of a package goes out, in words, and the order of its days. Everything is read from what is
 * saved. Day 1 is the calendar day the client joins, so Day N is offset_days N - 1; the hour of a message or a check-in
 * (`at`, 'HH:MM') is the client's own. A text may go out some minutes after the client joined instead (`after_minutes`, MSG-TIME-M):
 * then it has no day and no hour. Nothing here knows a zone but this phone's, for the day of a date.
 */
import type { CadenceKind, PackageContent } from '../../../../api/packageContentsApi';

/** What the coach picks. 'after_join' is saved as 'relative_to_purchase' with `after_minutes`, a day as the same with `offset_days`. */
export type TimeKind = CadenceKind | 'after_join';
export const TIMES: { label: string; value: TimeKind }[] = [
  { label: 'Right away', value: 'immediate' },
  { label: 'After they join', value: 'after_join' },
  { label: 'On a day', value: 'relative_to_purchase' },
  { label: 'On a date', value: 'fixed_calendar' },
  { label: 'On completion', value: 'on_completion' },
  { label: 'On milestone', value: 'on_milestone' },
];

type Planned = Pick<PackageContent, 'asset_type' | 'cadence_kind' | 'cadence_payload'>;

/** A message or a check-in: words that go into the chat, at an hour. */
export const isText = (piece: Pick<PackageContent, 'asset_type'>) => piece.asset_type === 'auto_message';

/** The hour of a text that names none, as the server reads it. */
export const NINE = '09:00';
const HOUR = /^([01]\d|2[0-3]):([0-5]\d)$/;
export function minutesOf(at: unknown): number {
  const [, hour, minute] = (typeof at === 'string' && HOUR.exec(at)) || ['', 9, 0];
  return Number(hour) * 60 + Number(minute);
}
/** 9 AM, 6:30 PM, 12 PM, 12 AM: the one way an hour is written. */
export function hourOf(at: unknown): string {
  const all = minutesOf(at);
  const [hour, minute] = [Math.floor(all / 60), all % 60];
  return `${hour % 12 || 12}${minute ? `:${String(minute).padStart(2, '0')}` : ''} ${hour < 12 ? 'AM' : 'PM'}`;
}

/** The minutes of a text that counts from the join; null for every other piece. */
export function minutesAfter({ cadence_kind, cadence_payload }: Pick<Planned, 'cadence_kind' | 'cadence_payload'>): number | null {
  const after = cadence_payload?.after_minutes;
  return cadence_kind === 'relative_to_purchase' && typeof after === 'number' ? after : null;
}
/** 15 minutes, 1 hour, 2 hours 30 minutes. */
export function howLong(minutes: number): string {
  const count = (n: number, one: string) => (n ? [`${n} ${one}${n === 1 ? '' : 's'}`] : []);
  return [...count(Math.floor(minutes / 60), 'hour'), ...count(minutes % 60, 'minute')].join(' ');
}
const afterJoin = (minutes: number) => `${howLong(minutes)} after they join`;

/** Nine in the morning of a day, on this phone. */
export const nineOn = (day: Date) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), 9);
export const dayName = (iso: string, year?: 'numeric') =>
  new Date(iso).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year });

/** 'Day 3' or a picked date; null for a piece without a day. */
function dayOf({ cadence_kind, cadence_payload }: Planned, year?: 'numeric'): string | null {
  const { offset_days: offset, release_at: date } = cadence_payload ?? {};
  if (cadence_kind === 'relative_to_purchase' && typeof offset === 'number') return `Day ${offset + 1}`;
  if (cadence_kind === 'fixed_calendar' && typeof date === 'string' && !Number.isNaN(Date.parse(date))) return dayName(date, year);
  return null;
}

/** When a piece goes out, for its row in the list. */
export function timeOf(piece: Planned): string {
  const after = minutesAfter(piece);
  if (after !== null) return afterJoin(after);
  const day = dayOf(piece, 'numeric');
  if (!day) return TIMES.find((time) => time.value === piece.cadence_kind)?.label ?? piece.cadence_kind;
  return isText(piece) ? `${day} at ${hourOf(piece.cadence_payload.at)}` : day;
}

/** What will happen, in one sentence, from exactly what is saved. Null where the form says it in another way. */
export function sentenceOf(piece: Planned): string | null {
  if (piece.cadence_kind === 'immediate') return 'As soon as the client joins.';
  const after = minutesAfter(piece);
  if (after !== null) return `${afterJoin(after)}.`;
  const day = dayOf(piece);
  if (day && isText(piece)) return `On ${day} at ${hourOf(piece.cadence_payload.at)}, each client's time.`;
  return day && piece.cadence_kind === 'relative_to_purchase' ? `On ${day}, from the start of the day.` : null;
}

/** From 9 PM on and before 8 AM the coach is told that the phone rings at that hour too (QUIET-PICK). */
export function quietLine(at: unknown): string | null {
  const minutes = minutesOf(at);
  return minutes >= 21 * 60 || minutes < 8 * 60 ? `The phone rings at ${hourOf(at)} too, unless the client picked quiet hours.` : null;
}

/** A text sent by hand to those who have the package: the picked day, at its own hour. One without an hour waits for none today. */
export function handLine(piece: Planned, day: Date, now = new Date()): string {
  const at = piece.cadence_payload?.at;
  const gone = piece.cadence_kind === 'immediate' || minutesAfter(piece) !== null || minutesOf(at) <= now.getHours() * 60 + now.getMinutes();
  return gone && day.toDateString() === now.toDateString() ? 'Goes out now.' : `Goes out at ${hourOf(at)}, each client's time.`;
}

/**
 * The pieces in the order of their days, for the eye only: Right away, the minutes after the join, Day 1, 2, 3 ..., then the dates, then the rest. In a
 * day by hour, what is no text first. An On completion piece stays under the one before it, the one it waits for. The
 * server's order stays the order of everything else.
 */
export function inOrderOfDays<T extends Planned>(pieces: T[]): T[] {
  const groups: T[][] = [];
  for (const piece of pieces) {
    if (piece.cadence_kind === 'on_completion' && groups.length) groups[groups.length - 1].push(piece);
    else groups.push([piece]);
  }
  const placeOf = ([first]: T[]): number[] => {
    if (first.cadence_kind === 'immediate') return [0, 0];
    const after = minutesAfter(first);
    if (after !== null) return [0, after];
    if (!dayOf(first)) return [3];
    const { offset_days: offset, release_at: date, at } = first.cadence_payload;
    const hour = isText(first) ? 1 + minutesOf(at) : 0;
    return first.cadence_kind === 'fixed_calendar' ? [2, new Date(String(date)).setHours(0, 0, 0, 0), hour] : [1, Number(offset), hour];
  };
  return groups
    .map((group) => ({ group, place: placeOf(group) }))
    .sort((a, b) => a.place.map((n, i) => n - (b.place[i] ?? 0)).find((n) => n !== 0) ?? 0)
    .flatMap(({ group }) => group);
}
