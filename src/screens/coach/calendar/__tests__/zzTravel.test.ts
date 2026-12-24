/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "Europe/London"}
 */
import type { CoachingSession } from '../../../../api/schedulingApi';
import { dayOf, layDay } from '../calendarDay';
import * as old from '../zzOldDay';
import { place } from '../calendarWeek';
import { computeCalendar } from '../../../../testSupport/zzSlots';

const page = (zone: string, end: number, overrides: object[], sessions: [string, number][] = [], on = 14) => {
  const [from, to] = [new Date(2027, 0, 11), new Date(2027, 0, 18)];
  const shown = sessions.map(([at, minutes]) => ({ start_at: new Date(at), end_at: new Date(+new Date(at) + minutes * 60_000) }));
  const windows = [1, 2, 3, 4, 5].map((day_of_week) => ({ day_of_week, start_minute: 540, end_minute: end }));
  const answer = { from: from.toISOString(), to: to.toISOString(), timezone: zone,
    sessions: shown.map((s, i) => ({ id: `s${i}`, client_id: `c${i}`, status: 'scheduled', title: 'Call', client_name: 'Ana', start_at: s.start_at.toISOString(), end_at: s.end_at.toISOString() }) as unknown as CoachingSession),
    ...computeCalendar({ from, to, coachTimezone: zone, windows, overrides: overrides as never, bookings: shown, shown, kinds: [{ id: 'k', duration_minutes: 30 }] }) };
  const now = new Date(2027, 0, 11, 8);
  return [dayOf, old.dayOf].map((f) => { const d = f(answer, place(answer.sessions, now), new Date(2027, 0, on), now);
    return [d.facts.join(', ').replace(/\u00A0/g, ' '), d.off, d.hours && d.hours.map((h) => h / 60), d.hours && layDay(d, 342, 1).fields.map((x) => x.words.join(' ').replace(/\u00A0/g, ' '))]; });
};
const off = (date: string, note: string | null = 'Trip') => ({ date, kind: 'block', start_minute: null, end_minute: null, note });
it('prints', () => {
  const said = {
    'New York until 9 PM, Thu off': page('America/New_York', 1260, [off('2027-01-14')]),
    'New York until 5 PM, Thu off': page('America/New_York', 1020, [off('2027-01-14')]),
    'Los Angeles until 5 PM, Thu off': page('America/Los_Angeles', 1020, [off('2027-01-14')]),
    'London until 9 PM, Thu off': page('Europe/London', 1260, [off('2027-01-14')]),
    'London, Thu off and Fri until 1 PM, the Friday': page('Europe/London', 1020, [off('2027-01-14'), { date: '2027-01-15', kind: 'block', start_minute: 0, end_minute: 780, note: 'Trip' }], [], 15),
    'London, the same, a 10 AM call kept on the Friday': page('Europe/London', 1020, [off('2027-01-14'), { date: '2027-01-15', kind: 'block', start_minute: 0, end_minute: 780, note: 'Trip' }], [['2027-01-15T10:00:00Z', 45]], 15),
    'London, the note of Friday is another one': page('Europe/London', 1020, [off('2027-01-14'), { date: '2027-01-15', kind: 'block', start_minute: 0, end_minute: 780, note: 'Dentist' }], [], 15),
    'London, Friday block 9 AM to 1 PM': page('Europe/London', 1020, [off('2027-01-14'), { date: '2027-01-15', kind: 'block', start_minute: 540, end_minute: 780, note: 'Trip' }], [], 15),
    'London, Thu off, a call kept from midnight to 1 AM': page('Europe/London', 1020, [off('2027-01-14')], [['2027-01-14T00:00:00Z', 60]]),
    'London, Thu off, a call kept at 11 PM to midnight': page('Europe/London', 1020, [off('2027-01-14')], [['2027-01-14T23:00:00Z', 60]]),
    'London, Thu off, a call kept at 10 AM': page('Europe/London', 1020, [off('2027-01-14')], [['2027-01-14T10:00:00Z', 60]]),
    'London, Thu off but put back 10 to 12': page('Europe/London', 1020, [off('2027-01-14'), { date: '2027-01-14', kind: 'extra', start_minute: 600, end_minute: 720 }]),
    'London, Fri from noon to midnight off': page('Europe/London', 1020, [{ date: '2027-01-15', kind: 'block', start_minute: 720, end_minute: 1440, note: 'Trip' }], [], 15),
  };
  for (const [what, [now, was]] of Object.entries(said)) console.log(`ZZTRAVEL ${what}\n  NOW ${JSON.stringify(now)}\n  WAS ${JSON.stringify(was)}`); // eslint-disable-line no-console
});
