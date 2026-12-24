/** LS seat, attack on the sums: random weeks against an oracle that counts minutes one by one. Never merged. */
import type { AvailabilityOverride, AvailabilityWindow } from '../../../../api/schedulingApi';
import { zoneWord, zonesDiffer, calendarDateInZone } from '../../../../calendar/calendarTime';
import { addDays } from '../../../../utils/date';
import { drawDay, hourLabel, minuteInZone, scaleOf, spokenDay, timeOffValue, TRACK, weekOf } from '../hoursWeek';

let seed = 1188;
const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
const win = (day: number, a: number, b: number) => ({ id: `${day}-${a}-${b}-${rnd(1e6)}`, coach_id: 'c', day_of_week: day, start_minute: a, end_minute: b, session_type_id: null }) as AvailabilityWindow;
const NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const toMinute = (word: string, end: boolean) => {
  const [, h, m, ap] = /^(\d+)(?::(\d\d))? (AM|PM)$/.exec(word)!;
  const min = ((Number(h) % 12) + (ap === 'PM' ? 12 : 0)) * 60 + Number(m ?? 0);
  return end && min === 0 ? 1440 : min;
};
/** A week as a coach can make it on the phone: half hours, up to `most` windows a day, touching, equal and overlapping ones too. */
const phoneWeek = (most: number) => Array.from({ length: 7 }, (_, day) => Array.from({ length: rnd(most + 1) }, () => { const a = rnd(48); return win(day, a * 30, (a + 1 + rnd(48 - a)) * 30); })).flat();

it('800 random weeks: nothing lost, nothing added, the words and the blocks say the same hours', () => {
  let blocks = 0;
  for (let n = 0; n < 800; n += 1) {
    const windows = phoneWeek(1 + (n % 9));
    const week = weekOf(windows);
    const scale = scaleOf(week);
    if (windows.length === 0) { expect(scale).toBeNull(); continue; }
    const { from, to } = scale!;
    const [lo, hi] = [Math.min(...windows.map((w) => w.start_minute)), Math.max(...windows.map((w) => w.end_minute))];
    // whole hours, even, ten or more, inside the day, the middle whole, an hour of air where there is room
    expect([Number.isInteger(from), Number.isInteger(to), (to - from) % 2, to - from >= 10, from >= 0, to <= 24, Number.isInteger((from + to) / 2)]).toEqual([true, true, 0, true, true, true, true]);
    expect(from * 60 <= Math.max(0, lo - 60) && to * 60 >= Math.min(1440, hi + 60)).toBe(true);
    week.forEach((spans, i) => {
      const open = new Array(1440).fill(false);
      for (const w of windows) if (w.day_of_week === (i + 1) % 7) for (let m = w.start_minute; m < w.end_minute; m += 1) open[m] = true;
      const mine = new Array(1440).fill(false);
      for (const s of spans) for (let m = s.start; m < s.end; m += 1) { expect(mine[m]).toBe(false); mine[m] = true; }
      expect(mine).toEqual(open);
      const said = spokenDay(i, spans);
      expect(said.startsWith(`${NAMES[i]}: `) && said.endsWith('.')).toBe(true);
      const heard = new Array(1440).fill(false);
      const body = said.slice(NAMES[i].length + 2, -1);
      if (body !== 'no hours') for (const part of body.split(/, | and /)) { const [a, b] = part.split(' to '); for (let m = toMinute(a, false); m < toMinute(b, true); m += 1) heard[m] = true; }
      expect(heard).toEqual(open);
      const drawn = drawDay(spans, scale!);
      expect(drawn).toHaveLength(spans.length);
      drawn.forEach((b, k) => {
        blocks += 1;
        const [top, end] = [b.top, b.top + b.height];
        expect([top >= -1e-9, end <= TRACK + 1e-9, b.height >= 2 - 1e-9]).toEqual([true, true, true]);
        if (k > 0) expect(top - (drawn[k - 1].top + drawn[k - 1].height)).toBeGreaterThanOrEqual(2 - 1e-9);
        // no edge stands further from its true place than the least height and the least break ask for
        const y = (m: number) => ((m - from * 60) / ((to - from) * 60)) * TRACK;
        expect(Math.abs(top - y(spans[k].start))).toBeLessThanOrEqual(2 + 1e-9);
        expect(Math.abs(end - y(spans[k].end))).toBeLessThanOrEqual(2 + 1e-9);
      });
    });
  }
  expect(blocks).toBeGreaterThan(4000);
});

it('single windows of every start and end the phone can set', () => {
  for (let a = 0; a < 48; a += 1) for (let b = a + 1; b <= 48; b += 1) {
    const week = weekOf([win(3, a * 30, b * 30)]);
    const scale = scaleOf(week)!;
    const [block] = drawDay(week[2], scale);
    expect([week[2].length, block.top >= 0, block.top + block.height <= TRACK + 1e-9, block.height >= 4 - 1e-9]).toEqual([1, true, true, true]);
    expect([(scale.from + scale.to) % 2, scale.to - scale.from >= 10]).toEqual([0, true]);
  }
});

it('REPORT: windows by the minute, as only the server could hold them', () => {
  let out = 0; let days = 0; let worst = 0;
  for (let n = 0; n < 4000; n += 1) {
    const windows = Array.from({ length: 1 + rnd(8) }, () => { const a = rnd(1439); return win(1, a, Math.min(1440, a + 1 + rnd(40))); });
    const week = weekOf(windows); days += 1;
    for (const b of drawDay(week[0], scaleOf(week)!)) if (b.top < -1e-9 || b.top + b.height > TRACK + 1e-9) { out += 1; worst = Math.max(worst, b.top + b.height - TRACK); }
  }
  // eslint-disable-next-line no-console
  console.warn(`minute windows: ${days} days, ${out} blocks out of the track, worst ${worst}`);
});

const off = (date: string, a: number | null, b: number | null, kind = 'block') => ({ id: date, coach_id: 'c', date: `${date}T00:00:00.000Z`, start_minute: a, end_minute: b, kind, note: 'x' }) as AvailabilityOverride;
it('time off around midnight, a Sunday, the change of the clocks and the year', () => {
  expect(timeOffValue([off('2026-12-27', 0, 60)], '2026-12-27', 59)).toBe('Today');
  expect(timeOffValue([off('2026-12-27', 0, 60)], '2026-12-27', 60)).toBeNull();
  expect(timeOffValue([off('2026-12-27', 1380, 1440)], '2026-12-27', 1439)).toBe('Today');
  expect(timeOffValue([off('2027-01-01', null, null)], '2026-12-31', 1439)).toBe('Next: Fri, Jan 1');
  expect(timeOffValue([off('2027-03-14', null, null), off('2027-11-07', null, null)], '2027-03-13', 0)).toBe('Next: Sun, Mar 14');
  expect(timeOffValue([off('2027-11-07', 60, 120)], '2027-11-07', minuteInZone(new Date('2027-11-07T05:30:00Z'), 'America/New_York'))).toBe('Today'); // the first 1:30
  expect(timeOffValue([off('2027-11-07', 60, 120)], '2027-11-07', minuteInZone(new Date('2027-11-07T06:30:00Z'), 'America/New_York'))).toBe('Today'); // the second 1:30
  expect(minuteInZone(new Date('2027-03-14T07:00:00Z'), 'America/New_York')).toBe(180);
  expect([minuteInZone(new Date('2026-12-27T05:00:00Z'), 'America/New_York'), minuteInZone(new Date('2026-12-26T18:15:00Z'), 'Asia/Kathmandu')]).toEqual([0, 0]);
});
it('the 180 days are the page Time off\u2019s for every day of two years', () => {
  for (let i = 0; i < 730; i += 1) {
    const today = new Date(Date.UTC(2026, 11, 24 + i)).toISOString().slice(0, 10);
    const d = new Date(`${today}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 180);
    expect(addDays(today, 180)).toBe(d.toISOString().slice(0, 10));
  }
});
it('REPORT: the word of many zones, winter and summer', () => {
  const zones = ['America/New_York', 'America/Phoenix', 'America/Denver', 'Pacific/Honolulu', 'America/Anchorage', 'Europe/London', 'Europe/Dublin', 'Europe/Lisbon', 'Asia/Dubai', 'Asia/Tokyo', 'Australia/Sydney', 'Pacific/Auckland', 'America/Sao_Paulo', 'America/Indiana/Knox', 'UTC', 'Etc/GMT+5', 'Asia/Kathmandu', 'Africa/Casablanca'];
  // eslint-disable-next-line no-console
  console.warn(zones.map((z) => `${z}: ${zoneWord(new Date('2026-12-23T12:00:00Z'), z)} | ${zoneWord(new Date('2026-07-01T12:00:00Z'), z)}`).join('\n'));
  expect(zonesDiffer(new Date('2026-12-24T12:00:00Z'), 'Australia/Sydney', 'America/Los_Angeles')).toBe(true);
  expect(calendarDateInZone(new Date('2026-12-24T14:00:00Z'), 'Australia/Sydney')).toBe('2026-12-25');
  expect(hourLabel(1439)).toBe('11:59 PM');
});
