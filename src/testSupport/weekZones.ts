/** The same week in the zone a test file stands in: its edges, its days and its two weeks with another clock. */
import type { CoachingSession } from '../api/schedulingApi';
import { dayAt, mondayOf, numbersOf, ofToday, ofWeek, place, weekDays, weekRange } from '../screens/coach/calendar/calendarWeek';

const HOUR = 3_600_000;
const session = (id: string, start: Date, end: Date): CoachingSession =>
  ({ id, client_id: id, status: 'scheduled', title: 'Check-in call', start_at: start.toISOString(), end_at: end.toISOString() }) as CoachingSession;

export function weekIn(zone: string, minutesToUtc: number, clockChange: { day: Date; hours: number }[]) {
  describe(`the week of a phone in ${zone}`, () => {
    it('stands in that zone', () => expect(new Date(2026, 9, 14).getTimezoneOffset()).toBe(minutesToUtc));

    it.each([[12, 0, 0], [14, 9, 41], [18, 23, 59]])('Oct %i, %i:%i lies in Oct 12 to 18', (day, hour, minute) => {
      const monday = mondayOf(new Date(2026, 9, day, hour, minute));
      expect(monday).toEqual(new Date(2026, 9, 12));
      expect(weekRange(monday)).toBe('Oct 12 to 18');
    });

    it('the first minute of Monday is in it, the last one of Sunday too, and the ones beside them are not', () => {
      const monday = new Date(2026, 9, 12);
      const at = (id: string, ...when: [number, number, number]) => session(id, new Date(2026, 9, ...when), new Date(2026, 9, when[0], when[1], when[2] + 30));
      const all = place([at('before', 11, 23, 59), at('first', 12, 0, 0), at('last', 18, 23, 59), at('after', 19, 0, 0)], new Date(2026, 9, 5));
      expect(ofWeek(all, monday).map((p) => p.s.id)).toEqual(['first', 'last']);
      expect(weekDays(ofWeek(all, monday), monday, new Date(2026, 9, 14)).map((d) => d.label)).toEqual([
        'Mon 12: 1 session', 'Tue 13: no sessions', 'Wed 14: no sessions', 'Thu 15: no sessions', 'Fri 16: no sessions', 'Sat 17: no sessions', 'Sun 18: 1 session',
      ]);
    });

    it('a session over midnight counts on the day it began, and stands first in the new day while it is under way', () => {
      const over = session('over', new Date(2026, 9, 11, 23, 30), new Date(2026, 9, 12, 0, 30));
      const next = session('next', new Date(2026, 9, 12, 9, 0), new Date(2026, 9, 12, 10, 0));
      const at = (minute: number) => place([next, over], new Date(2026, 9, 12, 0, minute));
      expect(ofToday(at(10), new Date(2026, 9, 12, 0, 10)).map((p) => [p.s.id, p.is])).toEqual([['over', 'now'], ['next', 'coming']]);
      expect(numbersOf(ofWeek(at(10), new Date(2026, 9, 12))).all).toBe(1);
      expect(ofToday(at(31), new Date(2026, 9, 12, 0, 31)).map((p) => p.s.id)).toEqual(['next']);
    });

    it.each(clockChange.map(({ day, hours }) => [day.toDateString(), day, hours] as const))('the week of %s is as long as its clocks make it, with seven days', (_name, day, hours) => {
      const monday = mondayOf(day);
      const next = dayAt(monday, 7);
      expect((+next - +monday) / HOUR).toBe(hours);
      expect([monday, next].map((d) => [d.getDay(), d.getHours(), d.getMinutes()])).toEqual([[1, 0, 0], [1, 0, 0]]);
      const days = weekDays([], monday, day).map((d) => d.date);
      expect(days.map((d) => d.getDay())).toEqual([1, 2, 3, 4, 5, 6, 0]);
      expect(new Set(days.map((d) => d.toDateString())).size).toBe(7);
    });
  });
}
