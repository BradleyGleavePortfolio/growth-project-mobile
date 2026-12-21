/**
 * MISSED-DAY-CARD-M (row MISSED-DAY-M, frame C2_missed): which day the Train card offers and where Move takes it.
 * Week of Monday 2026-11-23 to Sunday 2026-11-29; "today" is Wednesday 2026-11-25 unless a case says otherwise.
 */
import { nextAssignment } from '../nextAssignment';
import { isMissedThisWeek, missedDayThisWeek, moveDayFor, weekStartOf } from '../missedDay';

const WED = '2026-11-25';
type Row = { id: string; scheduled_for: string; completed_at: string | null; skipped_at: string | null };
const open = (id: string, day: string): Row => ({ id, scheduled_for: day, completed_at: null, skipped_at: null });
const done = (id: string, day: string): Row => ({ ...open(id, day), completed_at: `${day}T18:00:00.000Z` });
const left = (id: string, day: string): Row => ({ ...open(id, day), skipped_at: `${day}T18:00:00.000Z` });

describe('weekStartOf: the Monday of the strip week', () => {
  it.each([
    ['2026-11-23', '2026-11-23'], // Monday
    ['2026-11-25', '2026-11-23'], // Wednesday
    ['2026-11-29', '2026-11-23'], // Sunday
    ['2026-12-01', '2026-11-30'], // Tuesday of the next week
  ])('%s is in the week of %s', (today, monday) => expect(weekStartOf(today)).toBe(monday));
});

describe('missedDayThisWeek: the latest open day this week before today', () => {
  it('picks the latest open day before today (one card at a time)', () => {
    expect(missedDayThisWeek([open('mon', '2026-11-23'), open('tue', '2026-11-24'), open('wed', WED)], WED)?.id).toBe('tue');
  });

  it('skips a day she finished or left, and offers the open one before it', () => {
    expect(missedDayThisWeek([open('mon', '2026-11-23'), done('tue', '2026-11-24')], WED)?.id).toBe('mon');
    expect(missedDayThisWeek([open('mon', '2026-11-23'), left('tue', '2026-11-24')], WED)?.id).toBe('mon');
  });

  it('never offers today, a later day or last week', () => {
    expect(missedDayThisWeek([open('wed', WED), open('thu', '2026-11-26')], WED)).toBeNull();
    expect(missedDayThisWeek([open('lastSun', '2026-11-22')], WED)).toBeNull();
    expect(missedDayThisWeek([open('mon', '2026-11-23')], '2026-11-23')).toBeNull();
    expect(missedDayThisWeek([], WED)).toBeNull();
  });

  it('reads the day the coach set as written (UTC midnight is that day)', () => {
    expect(missedDayThisWeek([open('mon', '2026-11-23T00:00:00.000Z')], WED)?.id).toBe('mon');
  });

  it('is the day Train would feature when nothing is open today or later (so Train never shows it twice)', () => {
    const rows = [open('mon', '2026-11-23'), open('tue-a', '2026-11-24'), open('tue-b', '2026-11-24')];
    expect(missedDayThisWeek(rows, WED)).toBe(nextAssignment(rows, WED));
    expect(missedDayThisWeek(rows, WED)?.id).toBe('tue-b');
  });
});

describe('isMissedThisWeek', () => {
  it('is true only for an open day this week before today', () => {
    expect(isMissedThisWeek(open('mon', '2026-11-23'), WED)).toBe(true);
    expect(isMissedThisWeek(open('wed', WED), WED)).toBe(false);
    expect(isMissedThisWeek(open('lastSun', '2026-11-22'), WED)).toBe(false);
    expect(isMissedThisWeek(done('mon', '2026-11-23'), WED)).toBe(false);
    expect(isMissedThisWeek(left('mon', '2026-11-23'), WED)).toBe(false);
  });
});

describe('moveDayFor: the first day from tomorrow to Sunday with no workout (row REC)', () => {
  it('offers tomorrow when it is free', () => {
    expect(moveDayFor([open('mon', '2026-11-23'), open('wed', WED)], WED)).toBe('2026-11-26');
  });

  it('passes over a day that has a workout of any kind (open, done or left)', () => {
    expect(moveDayFor([open('thu', '2026-11-26')], WED)).toBe('2026-11-27');
    expect(moveDayFor([done('thu', '2026-11-26'), left('fri', '2026-11-27')], WED)).toBe('2026-11-28');
  });

  it('offers nothing when every day to Sunday has a workout, or today is Sunday', () => {
    const full = ['2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29'].map((d, i) => open(`d${i}`, d));
    expect(moveDayFor(full, WED)).toBeNull();
    expect(moveDayFor([], '2026-11-29')).toBeNull();
  });

  it('never offers a day of next week', () => {
    expect(moveDayFor([open('sat', '2026-11-28')], '2026-11-28')).toBe('2026-11-29');
  });
});
