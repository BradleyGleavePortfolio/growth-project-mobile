/** COACH-HOURS-CHART-M: the sums behind the chart of Your hours. The numbers are minutes of the coach's own day. */
import type { AvailabilityOverride, AvailabilityWindow } from '../../../../api/schedulingApi';
import { zoneWord } from '../../../../calendar/calendarTime';
import { drawDay, hourLabel, minuteInZone, scaleOf, spokenDay, timeOffValue, weekOf } from '../hoursWeek';

const [MON, SAT, SUN] = [1, 6, 0]; // the server's numbers: 0 is Sunday
const h = (hours: number) => hours * 60;
const win = (day_of_week: number, from: number, to: number, session_type_id: string | null = null) =>
  ({ id: `${day_of_week}-${from}`, coach_id: 'c', day_of_week, start_minute: h(from), end_minute: h(to), session_type_id }) as AvailabilityWindow;
const off = (date: string, from: number | null = null, to: number | null = null, kind = 'block') =>
  ({ id: date, coach_id: 'c', date: `${date}T00:00:00.000Z`, start_minute: from === null ? null : h(from), end_minute: to === null ? null : h(to), kind, note: 'Dentist' }) as AvailabilityOverride;
const WED = '2026-12-23';
const span = (from: number, to: number) => ({ start: h(from), end: h(to) });

describe('the scale', () => {
  const scale = (from: number, to: number) => { const s = scaleOf(weekOf([win(MON, from, to)]))!; return [s.from, (s.from + s.to) / 2, s.to].map((x) => hourLabel(x * 60)); };
  it.each([
    ['9 to 5', 9, 17, ['8 AM', '1 PM', '6 PM']], ['9 to 12', 9, 12, ['6 AM', '11 AM', '4 PM']], ['5 AM to midnight', 5, 24, ['4 AM', '2 PM', '12 AM']],
    ['the full day', 0, 24, ['12 AM', '12 PM', '12 AM']], ['one half hour', 12, 12.5, ['8 AM', '1 PM', '6 PM']], ['half hours', 8.5, 17.5, ['7 AM', '1 PM', '7 PM']],
    ['the first half hour', 0, 0.5, ['12 AM', '5 AM', '10 AM']], ['the last half hour', 23.5, 24, ['2 PM', '7 PM', '12 AM']], ['almost a day', 2, 24, ['12 AM', '12 PM', '12 AM']],
  ])('%s', (_name, from, to, labels) => expect(scale(from, to)).toEqual(labels));
  it('counts every day, and has no hours to show without a window', () => {
    expect(scaleOf(weekOf([win(MON, 9, 12), win(SAT, 15, 20)]))).toEqual({ from: 8, to: 22 });
    expect(scaleOf(weekOf([]))).toBeNull();
  });
  it('writes an hour as the page does', () => expect([0, 510, 720, 750, 780, 1440].map(hourLabel)).toEqual(['12 AM', '8:30 AM', '12 PM', '12:30 PM', '1 PM', '12 AM']));
});

describe('the days', () => {
  it('begin with Monday and end with Sunday', () => expect(weekOf([win(SUN, 9, 10), win(MON, 11, 12)]).map((day) => day.length)).toEqual([1, 0, 0, 0, 0, 0, 1]));
  it.each([['touch', [9, 12], [12, 15], 9, 15], ['overlap', [9, 13], [12, 15], 9, 15], ['are equal', [9, 12], [9, 12], 9, 12], ['lie in each other', [9, 17], [10, 11], 9, 17]] as const)(
    'two windows that %s are one block, in any order and for any kind of appointment', (_name, a, b, from, to) => {
      expect(weekOf([win(MON, b[0], b[1], 'st-1'), win(MON, a[0], a[1])])[0]).toEqual([span(from, to)]);
    });
  it('a break of 30 minutes stays a break', () => expect(weekOf([win(MON, 12.5, 17), win(MON, 9, 12)])[0]).toEqual([span(9, 12), span(12.5, 17)]));
});

describe('a block in its track of 96', () => {
  const round = (x: number) => Math.round(x * 100) / 100;
  const at = (hours: { start: number; end: number }[], scale: { from: number; to: number }) => drawDay(hours, scale).map((b) => [round(b.top), round(b.height)]);
  it('stands from its start to its end', () => expect(at([span(9, 12), span(13, 17)], { from: 8, to: 18 })).toEqual([[9.6, 28.8], [48, 38.4]]));
  it.each([
    ['a half hour in a full day is 4 high', [span(12, 12.5)], [[48, 4]]],
    ['at the end of a day it grows upward, never out of the track', [span(23.5, 24)], [[92, 4]]],
    ['a break wins over it and stays 2 high', [span(0, 0.5), span(1, 1.5)], [[0, 2], [4, 4]]],
    ['also at the end of a day', [span(22.5, 23), span(23.5, 24)], [[88, 4], [94, 2]]],
    ['a break of five minutes is 2 high too', [span(9, 12), { start: 725, end: 900 }], [[36, 10.33], [48.33, 11.67]]],
  ])('%s', (_name, hours, blocks) => expect(at(hours, { from: 0, to: 24 })).toEqual(blocks));
});

it('what a screen reader hears of a day', () => {
  expect([spokenDay(0, [span(9, 17)]), spokenDay(1, [span(9, 12), span(13, 17)]), spokenDay(2, [span(6, 7), span(8.5, 9), span(23, 24)]), spokenDay(5, [])]).toEqual([
    'Monday: 9 AM to 5 PM.', 'Tuesday: 9 AM to 12 PM and 1 PM to 5 PM.', 'Wednesday: 6 AM to 7 AM, 8:30 AM to 9 AM and 11 PM to 12 AM.', 'Saturday: no hours.']);
});

describe('the value of the row Time off', () => {
  it.each([
    ['none', [], null], ['a full day today', [off(WED)], 'Today'], ['later today', [off(WED, 17, 18)], 'Today'], ['now', [off(WED, 9, 18)], 'Today'],
    ['a part of today that is over', [off(WED, 8, 10)], null], ['the next one, whatever the order', [off('2027-01-04'), off('2026-12-24'), off(WED, 8, 10)], 'Next: Thu, Dec 24'],
    ['hours that were added', [off('2026-12-24', 9, 10, 'extra')], null],
  ])('%s', (_name, list, value) => expect(timeOffValue(list, WED, h(10))).toBe(value));
  it('counts the minute in the zone of the coach', () => {
    expect(['America/New_York', 'Asia/Kolkata', 'America/Los_Angeles'].map((zone) => minuteInZone(new Date('2026-12-24T05:10:00Z'), zone))).toEqual([10, 640, 1270]);
  });
});

it('the word of a zone, in winter and in summer', () => {
  const [winter, summer] = [new Date('2026-12-23T12:00:00Z'), new Date('2026-07-01T12:00:00Z')];
  expect([zoneWord(winter, 'America/New_York'), zoneWord(summer, 'America/New_York'), zoneWord(summer, 'Europe/Paris'), zoneWord(winter, 'Asia/Kolkata')]).toEqual(['Eastern', 'Eastern', 'Central European', 'India']);
  expect([zoneWord(winter, 'Europe/London'), zoneWord(winter, 'Etc/UTC')]).toEqual(['GMT', 'UTC']);
});
