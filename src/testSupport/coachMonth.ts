/** COACH-MONTH-M: the coach's January 2027 of drawing 42 in the shape of the server's answer, and the month's plain functions in the zone a test file stands in. */
import type { CoachMonth, CoachMonthSession } from '../api/schedulingApi';
import { dayWords, firstDay, gridOf, monthAt, monthDays, monthLine } from '../screens/coach/calendar/calendarMonth';
import { dayAt, sameDay } from '../screens/coach/calendar/calendarWeek';
import { NOW, jan, weekOf } from './coachDay';

export const row = (id: string, start: Date, minutes = 30, over: Partial<CoachMonthSession> = {}): CoachMonthSession => ({
  id, client_id: 'client-Ben Ford', client_name: 'Ben Ford', start_at: start.toISOString(), end_at: new Date(+start + minutes * 60_000).toISOString(),
  status: 'scheduled', name: 'Check-in call', meeting_link_status: 'ready', repeats: false, ...over,
});
/** How many sessions each day of the drawing holds; the 13th and the 14th are those of the drawings of the tab Day. */
const HELD = [0, 1, 0, 3, 4, 3, 5, 2, 1, 0, 3, 4, 0, 0, 3, 1, 0, 3, 5, 4, 6, 0, 1, 0, 3, 4, 3, 6, 3, 2, 0];
const HOURS = [[8, 0], [9, 30], [11, 0], [13, 0], [14, 30], [16, 0]];
const january = (): CoachMonthSession[] => [
  ...HELD.flatMap((many, i) => HOURS.slice(0, many).map(([hour, minute], n) => {
    const start = new Date(2027, 0, i + 1, hour, minute);
    return row(`jan-${i + 1}-${n}`, start, 30, { status: start > NOW ? 'scheduled' : i + 1 === 12 && !n ? 'no_show' : 'completed' });
  })),
  ...weekOf(jan('11')).sessions.filter((s) => [13, 14].includes(new Date(s.start_at).getDate()))
    .map((s) => row(s.id, new Date(s.start_at), (+new Date(s.end_at) - +new Date(s.start_at)) / 60_000, { client_id: s.client_id, client_name: s.client_name, status: s.status, name: s.title, meeting_link_status: s.meeting_link_status })),
  row('tara', jan('20 17:00'), 60, { client_name: 'Tara Bell', name: 'Strength session', status: 'requested' }),
];
const OTHERS = [
  row('dec', new Date(2026, 11, 30, 9), 30, { status: 'completed' }), row('feb-3', new Date(2027, 1, 3, 9)), row('feb-3b', new Date(2027, 1, 3, 11)),
  row('feb-10', new Date(2027, 1, 10, 9)), row('next-year', new Date(2028, 0, 5, 9)),
];
/** What the server says of the days from `from` to `to`. */
export const monthOf = (from: Date, to: Date): Pick<CoachMonth, 'sessions' | 'days_off'> => ({
  sessions: [...january(), ...OTHERS].filter((s) => new Date(s.end_at) > from && new Date(s.start_at) < to).sort((a, b) => a.start_at.localeCompare(b.start_at)),
  days_off: [{ date: '2027-01-22', note: 'Family' }, { date: '2027-01-24', note: null }].filter(({ date }) => new Date(`${date}T12:00`) > from && new Date(`${date}T12:00`) < to),
});
export const answer = (over: Partial<CoachMonth>): CoachMonth => ({ from: '', to: '', timezone: 'UTC', generated_at: '', sessions: [], days_off: [], ...over });

/** The grid and what it counts on a phone in `zone`; `changes`: the days its clocks change, `coachDay`: the day here that is the 14th of a coach in Kiritimati. */
export function monthIn(zone: string, minutesToUtc: number, coachDay: number, changes: Date[]) {
  describe(`the month of a phone in ${zone}`, () => {
    const now = jan('13 9:41');
    it('stands in that zone', () => expect(now.getTimezoneOffset()).toBe(minutesToUtc));

    it.each([
      ['January 2027', new Date(2027, 0, 1), 5, new Date(2026, 11, 28), new Date(2027, 0, 31)], ['February 2027, from a Monday', new Date(2027, 1, 1), 4, new Date(2027, 1, 1), new Date(2027, 1, 28)],
      ['August 2027, from a Sunday', new Date(2027, 7, 1), 6, new Date(2027, 6, 26), new Date(2027, 8, 5)], ...changes.map((day) => [day.toDateString(), monthAt(day), 0, null, null] as const),
    ] as const)('2: the grid of %s: whole weeks from Monday, each day once and at its midnight', (_name, first, rows, from, to) => {
      const grid = gridOf(first);
      if (rows) expect([grid.length / 7, grid[0], grid[grid.length - 1]]).toEqual([rows, from, to]);
      expect(grid.map((d) => d.getDay())).toEqual(grid.map((_d, i) => (i + 1) % 7));
      grid.forEach((d, i) => expect([d.getHours(), d.getMinutes(), +d === +dayAt(grid[0], i)]).toEqual([0, 0, true]));
      expect(new Set(grid.map((d) => d.toDateString())).size).toBe(grid.length);
      expect(grid.filter((d) => d.getMonth() === first.getMonth())).toHaveLength(dayAt(monthAt(first, 1), -1).getDate());
    });

    it('3, 4: a session counts on the day it begins, the first and the last minute of a month in it; a request, a cancelled one and a time that is none do not count', () => {
      const all = answer({ sessions: [
        row('before', new Date(2026, 11, 31, 23, 59)), row('first', new Date(2027, 0, 1, 0, 0)), row('last', new Date(2027, 0, 31, 23, 59)), row('after', new Date(2027, 1, 1, 0, 0)), row('over', jan('13 23:30'), 60),
        row('done', jan('4 9:00'), 30, { status: 'completed' }), row('missed', jan('4 10:00'), 30, { status: 'no_show' }), row('stands', jan('4 11:00')), row('waits', jan('14 9:00'), 30, { status: 'pending_provider' }),
        row('asks', jan('4 12:00'), 30, { status: 'requested' }), row('gone', jan('4 13:00'), 30, { status: 'canceled' }), row('later', jan('4 14:00'), 30, { status: 'moved_by_owls' as never }), { ...row('none', now), start_at: 'soon' },
      ] });
      const days = monthDays(all, new Date(2027, 0, 1), now);
      const of = (d: Date) => days.find((one) => sameDay(one.date, d))!;
      expect([1, 4, 13, 14, 31].map((d) => [d, of(jan(`${d}`)).sessions, of(jan(`${d}`)).requests])).toEqual([[1, 1, 0], [4, 3, 1], [13, 1, 0], [14, 1, 0], [31, 1, 0]]);
      expect(monthLine(days).replace(/\u00A0/g, ' ')).toBe('7 sessions \u00B7 1 request'); // neither the 31st of December nor the 1st of February, which the grid holds
      expect(monthLine(monthDays(all, new Date(2027, 2, 1), now))).toBe('No sessions');
    });

    it('5: the first day of a month with a session, else the 1st', () => {
      const of = (sessions: CoachMonthSession[]) => firstDay(monthDays(answer({ sessions }), new Date(2027, 1, 1), now)).toDateString();
      expect(of([row('jan', jan('31 9:00')), row('asks', new Date(2027, 1, 4, 9), 30, { status: 'requested' }), row('b', new Date(2027, 1, 9, 9)), row('a', new Date(2027, 1, 8, 9))])).toBe('Mon Feb 08 2027');
      expect(of([row('jan', jan('31 9:00'))])).toBe('Mon Feb 01 2027');
    });

    it.each([['UTC', 14], ['Pacific/Kiritimati', coachDay]])('8: the 14th off of a coach in %s is one and the same day here', (timezone, here) => {
      const days = monthDays(answer({ timezone, days_off: [{ date: '2027-01-14', note: ' Family ' }] }), new Date(2027, 0, 1), now);
      expect(days.filter((d) => d.off).map((d) => [d.date.getDate(), d.off])).toEqual([[here, { note: 'Family' }]]);
      expect(dayWords(days.find((d) => d.off)!, now, true)).toMatch(/^\w+, January \d+(, today)?, day off$/);
    });
  });
}
