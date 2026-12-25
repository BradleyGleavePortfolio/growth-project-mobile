/** COACH-HOURS-PICK-M, points 2 and 4: the sums and the words of a picked hour and a picked day, on this phone's clock. */
jest.mock('../pickHours', () => jest.requireActual('../zz_m07_pickHours'));
import { toIsoDate } from '../../../../api/programsApi';
import { zoneLine } from '../../../../calendar/calendarTime';
import * as api from '../../../../api/schedulingApi';
import type { CoachingSession } from '../../../../api/schedulingApi';
import { aroundDay, dayWord, describeOverride, fromWheels, nextWindow, standingWords, stillStanding, timeCode, timeWord, toCalendar, toWheels, withStart, wrong } from '../pickHours';

const h = (hour: number, minute = 0) => hour * 60 + minute;

describe('2: an hour on the coach\u2019s wall', () => {
  it('2: every minute of the day goes to the wheels and comes back as it was; midnight is 0 as a start and 1440 as an end', () => {
    for (let minute = 0; minute < 1440; minute++) {
      const at = toWheels(minute);
      expect([at.getHours() * 60 + at.getMinutes(), fromWheels(at, 'start')]).toEqual([minute, minute]);
      expect(fromWheels(at, 'end')).toBe(minute || 1440);
    }
    expect(toWheels(1440)).toEqual(new Date(2000, 0, 1, 0, 0));
    expect([fromWheels(toWheels(1440), 'end'), fromWheels(toWheels(1440), 'start')]).toEqual([1440, 0]);
  });

  it('2: the word of an hour always has its minutes, and the server reads the end of the day as 24:00', () => {
    expect([0, 540, 547, 720, 750, 1435, 1440].map(timeWord)).toEqual(['12:00 AM', '9:00 AM', '9:07 AM', '12:00 PM', '12:30 PM', '11:55 PM', '12:00 AM']);
    expect([0, 540, 547, 1435, 1440].map(timeCode)).toEqual(['00:00', '09:00', '09:07', '23:55', '24:00']);
  });

  it('2: a start at or after the end takes the end along with the same length, never past midnight', () => {
    const was = { start: h(9), end: h(10) };
    expect([withStart(was, h(13)), withStart(was, h(10)), withStart(was, h(9, 55)), withStart(was, h(5))]).toEqual([
      { start: h(13), end: h(14) }, { start: h(10), end: h(11) }, { start: h(9, 55), end: h(10) }, { start: h(5), end: h(10) }]);
    expect([withStart({ start: h(9), end: h(17) }, h(20)), withStart(was, h(23, 55))]).toEqual([{ start: h(20), end: 1440 }, { start: h(23, 55), end: 1440 }]);
  });

  it('2: the wheels turn from 9 AM over 5 PM to 5 AM and back: the end is back as soon as the start is', () => {
    const was = { start: h(9), end: h(17) };
    const turns = [h(12), h(17), h(21), h(5), h(17), h(9)].map((start) => withStart(was, start));
    expect(turns.map((w) => w.end)).toEqual([h(17), 1440, 1440, h(17), 1440, h(17)]);
    expect(turns.some(wrong)).toBe(false);
  });

  it('2: an end at or before its start is wrong, and a new start does not hide it', () => {
    expect([{ start: 540, end: 540 }, { start: 540, end: 480 }, { start: 540, end: 545 }].map(wrong)).toEqual([true, true, false]);
    expect(withStart({ start: 540, end: 480 }, 600)).toEqual({ start: 600, end: 480 });
    expect(withStart({ start: 540, end: 480 }, 420)).toEqual({ start: 420, end: 480 });
  });
});

it('3: Add window: a working day, then an hour one hour after the last end while that is over by midnight', () => {
  expect(nextWindow([])).toEqual({ start: h(9), end: h(17) });
  expect(nextWindow([{ start: h(13), end: h(17) }, { start: h(9), end: h(12) }])).toEqual({ start: h(18), end: h(19) });
  expect(nextWindow([{ start: h(9), end: h(22) }])).toEqual({ start: h(23), end: 1440 });
  expect(nextWindow([{ start: h(9), end: h(22, 5) }])).toEqual({ start: h(9), end: h(10) });
  expect(nextWindow([{ start: h(9), end: 1440 }])).toEqual({ start: h(9), end: h(10) });
});

describe('2: a day', () => {
  it('2: every day of two years goes to the calendar and comes back, the nights the clocks change included', () => {
    for (let day = Date.UTC(2027, 0, 1); day < Date.UTC(2029, 0, 1); day += 86_400_000) {
      const date = new Date(day).toISOString().slice(0, 10);
      expect(toIsoDate(toCalendar(date))).toBe(date);
    }
  });

  it('2: its word, with the year when it is more than half a year away', () => {
    expect(dayWord('2026-12-23', '2026-12-23')).toBe('Wed, Dec 23');
    expect([dayWord('2027-06-21', '2026-12-23'), dayWord('2027-06-22', '2026-12-23'), dayWord('2027-12-24', '2026-12-23')]).toEqual(['Mon, Jun 21', 'Tue, Jun 22, 2027', 'Fri, Dec 24, 2027']);
  });

  it('4: a day off, a part of a day and extra hours read the same way', () => {
    const off = (kind: 'holiday' | 'block' | 'extra', start_minute: number | null, end_minute: number | null, date = '2027-01-01T00:00:00.000Z') => describeOverride({ date, kind, start_minute, end_minute }, '2026-12-25');
    expect([off('holiday', null, null), off('block', 780, 900), off('extra', 480, 1440), off('block', 0, 1440)]).toEqual([
      'Fri, Jan 1, full day off', 'Fri, Jan 1, off 1:00 PM to 3:00 PM', 'Fri, Jan 1, extra hours 8:00 AM to 12:00 AM', 'Fri, Jan 1, off 12:00 AM to 12:00 AM']);
  });
});

describe('4: sessions that stand on a new day off', () => {
  const NY = 'America/New_York';
  const NOW = new Date('2026-12-20T12:00:00Z');
  const s = (start: string, end: string, status: CoachingSession['status'] = 'scheduled') => ({ start_at: `${start}Z`, end_at: `${end}Z`, status }) as CoachingSession;
  const count = (list: CoachingSession[], start: number | null = null, end: number | null = null, date = '2026-12-25', now = NOW, zone = NY) =>
    stillStanding(list, { date, kind: start === null ? 'holiday' : 'block', start_minute: start, end_minute: end }, zone, now);
  const DAY = [ // Dec 25 in New York is 05:00Z to 05:00Z
    s('2026-12-25T14:00:00', '2026-12-25T15:00:00'), s('2026-12-25T18:00:00', '2026-12-25T19:00:00', 'requested'), s('2026-12-26T04:30:00', '2026-12-26T05:30:00', 'pending_provider')];

  it('4: those of that day in the coach\u2019s zone, one over midnight on both of its days, the days beside it and the closed ones not', () => {
    expect(count(DAY)).toBe(3);
    expect(count(DAY, null, null, '2026-12-26')).toBe(1);
    expect(count([s('2026-12-25T04:00:00', '2026-12-25T05:00:00'), s('2026-12-26T05:00:00', '2026-12-26T06:00:00'), ...(['declined', 'canceled', 'no_show', 'completed', 'expired'] as const).map((x) => s('2026-12-25T14:00:00', '2026-12-25T15:00:00', x))])).toBe(0);
    expect(count(Array.from({ length: 12 }, () => DAY[0]))).toBe(12);
  });
  it('4: of a part of a day only those that overlap it; one that ends as it begins does not', () => {
    expect([count(DAY, h(9, 30), h(13)), count(DAY, h(10), h(13)), count(DAY, h(14), h(15)), count(DAY, h(23), 1440)]).toEqual([1, 0, 0, 1]);
  });
  it('4: a session that is over can be neither moved nor cancelled, so it is not counted', () => {
    expect(count(DAY, null, null, '2026-12-25', new Date('2026-12-25T15:00:00Z'))).toBe(2);
  });
  it('4: a coach far from UTC, and the days the clocks change', () => {
    expect(count([s('2026-12-24T10:00:00', '2026-12-24T11:00:00')], null, null, '2026-12-25', NOW, 'Pacific/Kiritimati')).toBe(1);
    expect([count([s('2027-03-14T14:00:00', '2027-03-14T15:00:00')], h(10), h(11), '2027-03-14'), count([s('2027-11-07T14:00:00', '2027-11-07T15:00:00')], h(9), h(10), '2027-11-07')]).toEqual([1, 1]);
  });
  it('4: the calendar is asked for a stretch that holds the day in every zone, within the 8 days the server allows', () => {
    const [from, to] = aroundDay('2026-12-25').map((at) => Date.parse(at));
    for (const minutes of [-12 * 60, 14 * 60]) expect([from <= Date.UTC(2026, 11, 25) - minutes * 60_000, to >= Date.UTC(2026, 11, 26) - minutes * 60_000]).toEqual([true, true]);
    expect(to - from).toBeLessThan(8 * 86_400_000);
  });
  it('4: the four sentences, and none for none', () => {
    expect([standingWords(0, true), standingWords(1, true), standingWords(3, true), standingWords(1, false), standingWords(12, false)]).toEqual(['',
      ' 1\u00A0session still stands that day. Move or cancel it in Calendar.', ' 3\u00A0sessions still stand that day. Move or cancel them in Calendar.',
      ' 1\u00A0session still stands in that time. Move or cancel it in Calendar.', ' 12\u00A0sessions still stand in that time. Move or cancel them in Calendar.']);
  });
});

describe('5: the line of the zone', () => {
  const now = new Date('2026-12-23T17:00:00Z');
  const line = (coach: string, phone: string) => { const zone = jest.spyOn(api, 'resolveClientTimezone').mockReturnValue(phone); try { return zoneLine(now, coach); } finally { zone.mockRestore(); } };
  it.each([
    ['America/New_York', 'America/New_York', 'In your time, Eastern (New York)'], ['America/New_York', 'America/Toronto', 'In your time, Eastern (New York)'],
    ['America/New_York', 'Australia/Sydney', 'Coach calendar time zone: Eastern (New York).'], ['Etc/UTC', 'Etc/UTC', 'In your time, UTC'], ['Etc/UTC', 'America/New_York', 'Coach calendar time zone: UTC.'],
  ])('5: a coach in %s on a phone in %s', (coach, phone, said) => expect(line(coach, phone)).toBe(said));
});
