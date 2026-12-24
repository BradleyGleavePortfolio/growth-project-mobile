import { fuzz, answerOf } from '../../../../testSupport/attackFuzz';
import { dayOf } from '../calendarDay';
import { place, dayAt } from '../calendarWeek';
jest.setTimeout(600_000);
it('fuzz: the phone in the zone of the hours', () => {
  const { seen, report } = fuzz('UTC', ['UTC'], [new Date(2027, 0, 11), new Date(2027, 2, 8)], 1500, 5);
  expect({ seen, report }).toEqual({ seen: 10500, report: {} });
});
it('Thursday a full day off, Friday off from 00:00 to 13:00, as the Time off page takes it: Friday is no day off', () => {
  const monday = new Date(2027, 0, 11);
  const nine = [1, 2, 3, 4, 5].map((day_of_week) => ({ day_of_week, start_minute: 540, end_minute: 1020 }));
  const a = answerOf(monday, 'UTC', nine, [{ date: '2027-01-14', kind: 'holiday', start_minute: null, end_minute: null, note: null }, { date: '2027-01-15', kind: 'block', start_minute: 0, end_minute: 780, note: null }], []);
  const d = dayOf(a, place([], monday), dayAt(monday, 4), monday);
  expect([a.stretches.filter((s) => s.kind === 'time_off'), d.facts.map((f) => f.replace(/\u00A0/g, ' ')), !!d.off]).toEqual(['?', ['No sessions', '4 h open'], false]);
});
