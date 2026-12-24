/** LO attack: a few thousand random weeks against sums of my own. */
import type { AvailabilityWindow } from '../../../../api/schedulingApi';
import { drawDay, hourLabel, scaleOf, spokenDay, TRACK, weekOf } from '../hoursWeek';

let seed = 1188;
const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
const label = (m: number) => { const h = Math.floor(m / 60) % 24; const r = m % 60; return `${((h + 11) % 12) + 1}${r ? `:${r < 10 ? '0' : ''}${r}` : ''} ${h < 12 ? 'AM' : 'PM'}`; };
const NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** My own merge: a day as minutes that are open or not. */
function open(windows: AvailabilityWindow[], day: number): [number, number][] {
  const on = new Array<boolean>(1441).fill(false);
  windows.filter((w) => w.day_of_week === (day === 6 ? 0 : day + 1)).forEach((w) => { for (let m = w.start_minute; m < w.end_minute; m += 1) on[m] = true; });
  const out: [number, number][] = [];
  for (let m = 0; m <= 1440; m += 1) { if (on[m] && !on[m - 1]) out.push([m, m]); if (on[m]) out[out.length - 1][1] = m + 1; }
  return out;
}
const weeks = (step: number, most: number) => Array.from({ length: 1000 }, () => Array.from({ length: rnd(most) }, (_x, i) => {
  const start = rnd(1440 / step); const end = start + 1 + rnd(1440 / step - start);
  return { id: String(i), day_of_week: rnd(7), start_minute: start * step, end_minute: end * step } as AvailabilityWindow;
}));

it.each([[30, 14], [30, 60], [15, 40]])('1000 random weeks in steps of %i, up to %i windows', (step, most) => {
  let counted = 0;
  for (const windows of weeks(step, most)) {
    const week = weekOf(windows);
    const scale = scaleOf(week);
    if (windows.length === 0) { expect(scale).toBeNull(); continue; }
    const { from, to } = scale!;
    const hours = to - from;
    expect([Number.isInteger((from + to) / 2), hours >= 10, from >= 0, to <= 24]).toEqual([true, true, true, true]);
    for (let day = 0; day < 7; day += 1) {
      const mine = open(windows, day);
      expect(week[day].map((s) => [s.start, s.end])).toEqual(mine);
      expect(spokenDay(day, week[day])).toBe(`${NAMES[day]}: ${mine.length ? mine.map(([a, b]) => `${label(a)} to ${label(b)}`).join(', ').replace(/, ([^,]*)$/, ' and $1') : 'no hours'}.`);
      const blocks = drawDay(week[day], scale!);
      expect(blocks).toHaveLength(mine.length);
      const y = (m: number) => ((m / 60 - from) / hours) * TRACK;
      blocks.forEach((b, i) => {
        counted += 1;
        const info = JSON.stringify({ day, i, b, mine, scale });
        if (b.top < -1e-9 || b.top + b.height > TRACK + 1e-9 || b.height < 1) throw new Error(`outside ${info}`);
        if (i > 0 && b.top - (blocks[i - 1].top + blocks[i - 1].height) < 2 - 1e-9 && step === 30) throw new Error(`no break ${info}`);
        if (i > 0 && b.top < blocks[i - 1].top + blocks[i - 1].height) throw new Error(`overlap ${info}`);
        // Where it stands is where the hours are, to 4 points.
        if (Math.abs(b.top - y(mine[i][0])) > 4 || Math.abs(b.top + b.height - y(mine[i][1])) > 4) throw new Error(`elsewhere ${info}`);
      });
    }
  }
  expect(counted).toBeGreaterThan(2000);
});

it('six weeks as a coach would say them', () => {
  const w = (d: number, a: number, b: number) => ({ id: `${d}${a}`, day_of_week: d, start_minute: a * 60, end_minute: b * 60 }) as AvailabilityWindow;
  const six = [
    [1, 2, 3, 4, 5].map((d) => w(d, 9, 17)), [w(1, 9, 12), w(1, 13, 17), w(3, 9, 12), w(3, 12.5, 17)], [w(6, 5, 24), w(0, 0, 24)],
    [w(3, 12, 12.5)], [w(2, 9, 12), w(2, 9, 12)], [w(1, 6, 7), w(1, 8, 9), w(1, 23, 24), w(5, 22, 24), w(0, 0, 1)],
  ];
  for (const windows of six) {
    const week = weekOf(windows); const s = scaleOf(week)!;
    console.log('LOWEEK', JSON.stringify({ times: [s.from, (s.from + s.to) / 2, s.to].map((x) => hourLabel(x * 60)), blocks: week.map((d) => drawDay(d, s).map((b) => [Math.round(b.top), Math.round(b.height)])), said: week.map((d, i) => spokenDay(i, d)) }));
  }
  expect(six).toHaveLength(6);
});
