/**
 * The first and the last day of a challenge, the same on every phone (CHALLENGE-DAY-LOG-M).
 *
 * The server keeps two moments and no time zone: a challenge opens at `starts_at` and is over at `ends_at`, which are 0:00 on
 * the first day and 0:00 after the last on the clock of the coach who set it. So the day is read from the moment itself. When
 * it is 0:00 on this phone too, it is this phone's day. Else a midnight that falls between 0:00 and 10:00 in London's winter
 * time was one of London or west of it, down to Honolulu, and is of that same day; a later one was east of London, up to
 * Auckland in summer, and is of the next. Only the few places further out (Kiritimati, American Samoa) are read a day off
 * from afar. A moment that is midnight nowhere (the coach ended it in the middle of a day) is of this phone's own day.
 *
 * A day here is a Date at 0:00 of the phone's calendar, as the coach's form has it.
 */
const MINUTE = 60_000;
const QUARTER = 15 * MINUTE; // every time zone is a number of quarter hours from London
const TO_THE_NEXT_DAY = 14 * 60 * MINUTE - MINUTE; // carries what is later than 10:00 over midnight

const dayAt = (at: number): Date => {
  const d = new Date(at);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
};

/** The day that began at this moment where it was 0:00; null when it was 0:00 nowhere. The last second before counts as it. */
function dayBegunAt(at: number): Date | null {
  const midnight = Math.ceil(at / QUARTER) * QUARTER;
  if (midnight - at > 1000) return null;
  const here = new Date(midnight);
  if (here.getHours() === 0 && here.getMinutes() === 0) return dayAt(midnight);
  const there = new Date(midnight + TO_THE_NEXT_DAY);
  return new Date(
    there.getUTCFullYear(),
    there.getUTCMonth(),
    there.getUTCDate(),
  );
}

export const firstDayOf = (startsAt: string): Date =>
  dayBegunAt(Date.parse(startsAt)) ?? dayAt(Date.parse(startsAt));

/** An end at midnight belongs to the day before. */
export function lastDayOf(endsAt: string): Date {
  const next = dayBegunAt(Date.parse(endsAt));
  return next
    ? new Date(next.getFullYear(), next.getMonth(), next.getDate() - 1)
    : dayAt(Date.parse(endsAt) - 1);
}
