/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/New_York"}
 *
 * TIME-PICKERS-M, points 2, 4 and 5, on a phone in New York: its clocks go forward on Mar 14 and back on Nov 7, 2027.
 */
import { groupSlotsByDay } from '../../../../calendar/calendarTime';
import { clientWords, clockWords, columnsFor, dayAloud, dayWords, holdOn, joined, lastDay, momentWords, noneWords, tooNear, wheelsAt, type Held } from '../timeChoice';

const day = (month: number, date: number, hour = 0, minute = 0) => new Date(2027, month - 1, date, hour, minute);
const slots = (from: string, n: number, step = 30) => Array.from({ length: n }, (_, i) => {
  const start = Date.parse(from) + i * step * 60_000;
  return { start_at: new Date(start).toISOString(), end_at: new Date(start + 30 * 60_000).toISOString() };
});
const listed = (from: string, n: number) => groupSlotsByDay(slots(from, n)).map((d) => [d.key, ...d.slots.map((t) => clockWords(t.start_at))]);

it('2, 5: the night the clocks go forward has no hour from 2 to 3; in the night they go back the hour that comes twice is told apart', () => {
  expect(listed('2027-03-14T04:30:00Z', 6)).toEqual([['2027-03-13', '11:30 PM'], ['2027-03-14', '12:00 AM', '12:30 AM', '1:00 AM', '1:30 AM', '3:00 AM']]);
  expect(listed('2027-11-07T03:30:00Z', 9)).toEqual([
    ['2027-11-06', '11:30 PM'], ['2027-11-07', '12:00 AM', '12:30 AM', '1:00 AM EDT', '1:30 AM EDT', '1:00 AM EST', '1:30 AM EST', '2:00 AM', '2:30 AM'],
  ]);
  expect(momentWords('2027-11-07T06:30:00Z', day(11, 5))).toBe('Sun 1:30 AM EST');
});

it.each([
  ['a usual night', day(1, 13, 23, 59), ['2027-01-13', '2027-01-14', '2027-01-15'], ['Today', 'Tomorrow', 'Fri 15']],
  ['the night the clocks go forward', day(3, 13, 23, 30), ['2027-03-13', '2027-03-14', '2027-03-15'], ['Today', 'Tomorrow', 'Mon 15']],
  ['the night they go back', day(11, 7, 0, 5), ['2027-11-07', '2027-11-08', '2027-11-09'], ['Today', 'Tomorrow', 'Tue 9']],
  ['the end of a month', day(2, 28), ['2027-02-28', '2027-03-01', '2027-03-02'], ['Today', 'Tomorrow', 'Tue 2']],
])('2: the words of a day around %s', (_name, now, keys, words) => {
  expect(keys.map((key) => dayWords(key, now))).toEqual(words);
});

it('2: a day is read out in full; a moment has the weekday within six days and the date beyond', () => {
  expect(['2027-01-13', '2027-01-14', '2027-01-15'].map((key) => dayAloud(key, day(1, 13)))).toEqual(['Today, Wednesday, January 13', 'Tomorrow, Thursday, January 14', 'Friday, January 15']);
  expect([day(1, 13, 16), day(1, 19, 10), day(1, 19, 23, 55), day(1, 20, 0), day(1, 12, 10), day(3, 1, 12)].map((d) => momentWords(d.toISOString(), day(1, 13, 9, 41)))).toEqual([
    'Wed 4:00 PM', 'Tue 10:00 AM', 'Tue 11:55 PM', 'Wed, Jan 20, 12:00 AM', 'Tue, Jan 12, 10:00 AM', 'Mon, Mar 1, 12:00 PM',
  ]);
});

it.each([
  ['the same clock', 'America/Toronto', 'Jordan', null], ['no zone', null, 'Jordan', null], ['a zone the phone does not know', 'Mars/Base', 'Jordan', null],
  ['another clock', 'America/Los_Angeles', 'Jordan', '7:00 AM for Jordan'], ['another day', 'Asia/Tokyo', 'Jordan', 'Sat 12:00 AM for Jordan'],
  ['no name', 'Europe/London', ' ', '3:00 PM for your client'], ['5: an hour that comes twice there', 'America/Los_Angeles', 'Jordan', '1:30 AM PST for Jordan', '2027-11-07T09:30:00Z'],
  ['COACH-SESSION-C-M: summer there, winter here', 'Australia/Sydney', 'Jordan', 'Sat 2:00 AM for Jordan'],
  ['COACH-SESSION-C-M: Paris in the week its clocks have turned and these have not', 'Europe/Paris', 'Jordan', '2:00 PM for Jordan', '2026-10-26T13:00:00Z'],
])('2: the client\u2019s clock: %s', (_name, zone, name, words, start = day(1, 15, 10).toISOString()) => {
  expect(clientWords(start, zone, name)).toBe(words);
});

it('2: the wheels stand at a moment that can be picked, in steps of five minutes; nearer than five minutes is too near', () => {
  const now = day(1, 13, 9, 41);
  const at = (start?: Date) => wheelsAt(start?.toISOString(), +now);
  expect([at(), at(day(1, 15, 10)), at(day(1, 15, 10, 7)), at(day(1, 13, 9, 45)), at(day(1, 2, 8))]).toEqual([day(1, 13, 10), day(1, 15, 10), day(1, 15, 10, 10), day(1, 13, 9, 50), day(1, 13, 9, 50)]);
  expect([day(1, 13, 9, 45), day(1, 13, 9, 46)].map((d) => tooNear(d, +now))).toEqual([true, false]);
  expect([joined(day(1, 26), day(1, 15, 7, 5)), joined(day(11, 7), new Date('2027-11-07T06:30:00Z'))]).toEqual([day(1, 26, 7, 5), new Date('2027-11-07T06:30:00Z')]);
  expect([lastDay(now), noneWords(), noneWords(day(1, 18))]).toEqual([new Date(2028, 0, 12), 'No open times in the next 14 days.', 'No open times in the 14 days from Mon, Jan 18.']);
});

it('2: three times side by side, two with large text, then one', () => {
  const across = [1, 1.3, 2].map((text) => [320, 375, 390].map((width) => columnsFor(width, text)));
  expect(across).toEqual([[3, 3, 3], [2, 2, 3], [1, 2, 2]]);
});

it('4: a read leaves the open day and the place of a listed choice; another kind starts again', () => {
  const both = groupSlotsByDay([...slots('2027-01-18T14:00:00Z', 2), ...slots('2027-01-19T14:00:00Z', 2)]);
  let held: Held = { asked: '', day: '', value: null, listed: [] };
  const read = (days: typeof both, asked: string, value: string | null, taken?: string) => { held = holdOn(held, days, asked, value, taken); return [held.day, held.listed]; };
  const start = both[1].slots[1].start_at;
  expect(read(both, 'a', null)).toEqual(['2027-01-18', []]);
  expect(read(both, 'a', start)).toEqual(['2027-01-19', [start]]);
  expect(holdOn(held, both, 'a', start)).toBe(held);
  expect(read(both.slice(0, 1), 'a', start)).toEqual(['2027-01-19', [start]]);
  expect(read(both.slice(0, 1), 'a', null, start)).toEqual(['2027-01-19', [start]]);
  expect(read(both.slice(0, 1), 'b', null, start)).toEqual(['2027-01-18', []]);
});
