/** COACH-DAY-M: the coach's days of the drawing 42b, in the shape of the server's answer, for the tests of the tab Day. */
import type { CalendarStretch, CoachCalendar, CoachingSession } from '../api/schedulingApi';
import { dayOf } from '../screens/coach/calendar/calendarDay';
import { place } from '../screens/coach/calendar/calendarWeek';

export const LINK = { video_url: 'https://meet.example.com/a', meeting_link_status: 'ready' as const };
/** A moment of January 2027, "13 9:30": Wednesday the 13th. "14" is its midnight. */
export const jan = (at: string) => { const [day, hour = 0, minute = 0] = at.split(/[ :]/).map(Number); return new Date(2027, 0, day, hour, minute); };
export const NOW = jan('13 9:41');
export const one = (name: string | null, kind: string, from: string, to: string, over: Partial<CoachingSession> = {}): CoachingSession => ({
  id: (name ?? 'none').split(' ')[0].toLowerCase(), client_id: `client-${name}`, coach_id: 'coach-1', status: 'scheduled', title: kind, session_type: { name: kind },
  client_name: name, start_at: jan(from).toISOString(), end_at: jan(to).toISOString(), video_url: null, meeting_link_status: 'pending', ...over,
}) as CoachingSession;
export const asks = (by: string) => ({ status: 'requested' as const, request_expires_at: jan(by).toISOString() });

/** "outside 0:00 9:00, open 9:00 17:00" on a day; a kind that takes a note gives it after "=". */
export const lies = (day: number, line: string): CalendarStretch[] => line.split(', ').map((piece) => {
  const [what, note = null] = piece.split('=');
  const [kind, from, to] = what.split(' ');
  return { kind: { outside: 'outside_hours', off: 'time_off', held: 'not_bookable' }[kind] ?? kind, start_at: jan(`${day} ${from}`).toISOString(), end_at: jan(`${day} ${to}`).toISOString(), note };
});
const NINE_TO_FIVE = (day: number) => lies(day, 'outside 0:00 9:00, open 9:00 17:00, outside 17:00 24:00');

/** The weeks of Jan 11 and Jan 18 2027, as the drawing has them, with a day of every kind. */
export function weekOf(monday: Date): { sessions: CoachingSession[]; stretches: CalendarStretch[]; full_days: CoachCalendar['full_days'] } {
  if (+monday === +jan('11')) {
    return {
      sessions: [
        one('Pat Moss', 'Check-in call', '11 9:00', '11 9:30', { status: 'completed' }), one('Max Hill', 'Form review', '12 9:00', '12 9:30', { status: 'no_show' }),
        one('Ana Reyes', 'Check-in call', '13 9:00', '13 9:30', LINK), one('Maya Lind', 'Form review', '13 10:00', '13 10:45', LINK),
        one('Jordan Fox', 'Strength session', '13 13:00', '13 14:00'), one('Nina Ortiz', 'Check-in call', '13 15:30', '13 16:00', asks('13 14:30')),
        one('Ben Ford', 'Strength session', '14 8:00', '14 9:00', LINK), one('Eve Cole', 'Check-in call', '14 9:30', '14 10:00'), one('Gus Webb', 'Form review', '14 11:00', '14 11:45', LINK),
        one('Ivy Stone', 'Strength session', '14 13:00', '14 14:00', LINK), one('Leo Park', 'Check-in call', '14 14:30', '14 15:00', LINK), one('Ruth Hall', 'Form review', '14 16:00', '14 16:45', LINK),
        one('Sol Diaz', 'Strength session', '15 9:00', '15 10:00', LINK),
      ],
      stretches: [
        ...NINE_TO_FIVE(11).slice(0, 1), ...lies(11, 'open 9:30 17:00, outside 17:00 24:00'),
        ...lies(13, 'outside 0:00 9:00, break 9:30 10:00, break 10:45 11:00, open 11:00 12:00, outside 12:00 13:00, break 14:00 14:15, open 14:15 15:15, break 15:15 15:30, break 16:00 16:15, open 16:15 17:00, outside 17:00 24:00'),
        ...lies(14, 'outside 0:00 8:00, break 9:00 9:30, held 10:00 11:00, held 11:45 12:00, outside 12:00 13:00, break 14:00 14:30, held 15:00 16:00, held 16:45 17:00, outside 17:00 24:00'),
        ...lies(15, 'outside 0:00 9:00, open 10:00 17:00, outside 17:00 24:00'), ...lies(16, 'open 9:00 12:00'), ...lies(17, 'outside 0:00 24:00'),
      ],
      full_days: [{ date: '2027-01-14', taken: 7, max: 6 }],
    };
  }
  if (+monday !== +jan('18')) return { sessions: [], stretches: [0, 1, 2, 3, 4].flatMap((n) => NINE_TO_FIVE(Math.round((+monday - +jan('1')) / 86_400_000) + 1 + n)), full_days: [] };
  return {
    sessions: [
      one('Omar Said', 'Strength session', '20 9:00', '20 10:00', LINK), one('Kim West', 'Check-in call', '20 10:30', '20 10:45', LINK), one('Leo Park', 'Check-in call', '20 10:45', '20 11:00', LINK),
      one('Maya Lind', 'Form review', '20 13:00', '20 13:45', LINK), one('Tara Bell', 'Strength session', '20 14:00', '20 15:00', asks('14 16:00')), one('Jo Li', 'Form review', '23 10:00', '23 11:00', LINK),
    ],
    stretches: [
      ...NINE_TO_FIVE(18), ...NINE_TO_FIVE(19),
      ...lies(20, 'outside 0:00 9:00, break 10:00 10:30, break 11:00 11:15, off 11:15 12:00=Dentist, outside 12:00 13:00, break 13:45 14:00, break 15:00 15:15, open 15:15 17:00, outside 17:00 24:00'),
      ...NINE_TO_FIVE(21), ...lies(22, 'off 0:00 24:00=Family'), ...lies(23, 'off 0:00 10:00=Family, off 11:00 24:00=Family'), ...lies(24, 'outside 0:00 24:00'),
    ],
    full_days: [],
  };
}

const at = (day: Date, hour: number, minute = 0) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute);
/** One day in the zone a test file stands in: whose day off and whose full day it is, and the days the clocks change. */
export function dayIn(zone: string, minutesToUtc: number, coachAhead: string, changes: { day: Date; hours: number }[]) {
  describe(`a day of a phone in ${zone}`, () => {
    it('stands in that zone', () => expect(jan('13').getTimezoneOffset()).toBe(minutesToUtc));

    it.each([['UTC', '2027-01-14T00:00:00Z', '14'], ['Pacific/Kiritimati', '2027-01-13T10:00:00Z', coachAhead]])('12: the 14th of a coach in %s, off or full, is one and the same day here', (timezone, from, here) => {
      const off = [{ kind: 'time_off', start_at: from, end_at: new Date(+new Date(from) + 86_400_000).toISOString(), note: null }];
      const days = ['12', '13', '14', '15'].map((d) => [d, dayOf({ sessions: [], stretches: off, timezone }, [], jan(d), jan('12 8:00')), dayOf({ sessions: [], stretches: [], timezone, full_days: [{ date: '2027-01-14', taken: 1, max: 1 }] }, [], jan(d), jan('12 8:00'))] as const);
      expect([days.filter(([, one]) => one.off).map(([d]) => d), days.filter(([, , two]) => two.full).map(([d]) => d)]).toEqual([[here], [here]]);
    });

    it.each(changes.map(({ day, hours }) => [day.toDateString(), day, hours] as const))('6: %s: a block begins at its clock time and is as high as it is long, the open time is real', (_name, day, hours) => {
      const s = (id: string, start: Date, minutes: number) => ({ ...one(id, 'Call', '1', '1'), start_at: start.toISOString(), end_at: new Date(+start + minutes * 60_000).toISOString() });
      const sessions = [s('early', at(day, 1, 30), 60), s('late', at(day, 9), 45)];
      const open = [{ kind: 'open', start_at: day.toISOString(), end_at: at(day, 24).toISOString(), note: null }];
      const d = dayOf({ sessions, stretches: open, timezone: zone }, place(sessions, at(day, -1)), day, at(day, -1));
      expect(d.blocks.map((b) => [b.from, b.to])).toEqual([[90, 150], [540, 585]]);
      expect([d.hours, d.facts[1]]).toEqual([[0, 1440], `${hours}\u00A0h\u00A0open`]);
    });
  });
}
