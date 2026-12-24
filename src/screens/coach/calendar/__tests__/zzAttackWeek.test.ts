
import type { AvailabilityOverride, AvailabilityWindow } from '../../../../api/schedulingApi';
import { calendarDateInZone } from '../../../../calendar/calendarTime';
import { cutThisWeek, dateAfter, drawDay, hourLabel, offLine, scaleOf, spokenDay, weekOf } from '../hoursWeek';

let seed = 20261224;
const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
const DAY = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const spansOf = (set: boolean[]) => { const out: [number, number][] = []; for (let m = 0; m < 1440; m += 1) if (set[m] && !set[m - 1]) { let e = m; while (e < 1440 && set[e]) e += 1; out.push([m, e]); } return out; };
const said = (s: [number, number][]) => { const t = s.map(([a, b]) => `${hourLabel(a)} to ${hourLabel(b)}`); return t.length < 2 ? t.join('') : `${t.slice(0, -1).join(', ')} and ${t[t.length - 1]}`; };

it('600 random weeks with random time off, minute by minute', () => {
  for (let round = 0; round < 600; round += 1) {
    const step = [5, 15, 30][rnd(3)];
    const windows = Array.from({ length: rnd(12) }, (_u, i) => { const a = rnd(1440 / step) * step; const b = Math.min(1440, a + (1 + rnd(480 / step)) * step); return { id: String(i), coach_id: 'c', day_of_week: rnd(7), start_minute: a, end_minute: b, session_type_id: null } as unknown as AvailabilityWindow; });
    const today = dateAfter('2026-02-20', rnd(400));
    const off = Array.from({ length: rnd(9) }, (_u, i) => { const whole = rnd(4) === 0; const a = rnd(1440 / step) * step; return { id: `o${i}`, coach_id: 'c', date: `${dateAfter(today, rnd(12) - 3)}T00:00:00.000Z`, start_minute: whole ? null : a, end_minute: whole ? null : Math.min(1440, a + (1 + rnd(400 / step)) * step), kind: ['block', 'holiday', 'vacation', 'extra'][rnd(4)], note: 'x' } as unknown as AvailabilityOverride; });
    const week = weekOf(windows);
    const cut = cutThisWeek(week, off, today);
    const scale = scaleOf(week);
    if (!scale) { expect([windows.length, offLine(week, cut)]).toEqual([0, null]); continue; }
    expect([(scale.to - scale.from) % 2, scale.to - scale.from >= 10, scale.from >= 0, scale.to <= 24]).toEqual([0, true, true, true]);
    const monday = dateAfter(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7));
    const line: string[] = [];
    for (let d = 0; d < 7; d += 1) {
      const date = dateAfter(monday, d);
      const open = Array(1440).fill(false); const gone = Array(1440).fill(false);
      windows.filter((w) => w.day_of_week === (d + 1) % 7).forEach((w) => open.fill(true, w.start_minute, w.end_minute));
      if (date >= today) off.filter((o) => o.kind !== 'extra' && o.date.slice(0, 10) === date).forEach((o) => { for (let m = o.start_minute ?? 0; m < (o.end_minute ?? 1440); m += 1) if (open[m]) gone[m] = true; });
      const blocks = drawDay(week[d], cut[d], scale);
      const plain = drawDay(week[d], [], scale);
      expect(plain.length).toBe(spansOf(open).length); // none lost
      blocks.forEach((b, i) => { expect(b.top).toBeGreaterThanOrEqual(-1e-6); expect(b.top + b.height).toBeLessThanOrEqual(96 + 1e-6); expect(b.height).toBeGreaterThan(0); if (i) expect(b.top).toBeGreaterThanOrEqual(blocks[i - 1].top + blocks[i - 1].height - 1e-6); });
      plain.forEach((b, i) => { if (i) expect(b.top - (plain[i - 1].top + plain[i - 1].height)).toBeGreaterThanOrEqual(step >= 15 ? 2 - 1e-6 : 0.9); if (i && step < 15) return; });
      // The same outer shape with and without time off, and outlined in the share of the minutes gone.
      expect(blocks.reduce((n, b) => n + b.height, 0)).toBeCloseTo(plain.reduce((n, b) => n + b.height, 0), 5);
      const count = spansOf(open).reduce((n, [a, e]) => { let runs = 1; for (let m = a + 1; m < e; m += 1) if (gone[m] !== gone[m - 1]) runs += 1; return n + runs; }, 0);
      expect(blocks.length).toBe(count);
      const [o, g] = [spansOf(open), spansOf(gone)];
      const [all, some] = [open.filter(Boolean).length, gone.filter(Boolean).length];
      const words = some === 0 ? '' : ` Off this week ${some === all ? 'all day' : said(g)}.`;
      expect(spokenDay(d, week[d], cut[d])).toBe(o.length ? `${DAY[d]}: ${said(o)}.${words}` : `${DAY[d]}: no hours.`);
      if (some) line.push(`${DAY[d].slice(0, 3)}${some === all ? '' : ` ${said(g)}`}`);
    }
    expect(offLine(week, cut)).toBe(line.length ? `Off this week: ${line.join(' \u00b7 ')}` : null);
  }
});

it.each([['America/New_York', '2026-10-31T00:00:00Z'], ['America/New_York', '2027-03-13T00:00:00Z'], ['Australia/Lord_Howe', '2026-10-03T00:00:00Z'], ['Pacific/Apia', '2026-12-26T00:00:00Z'], ['America/Los_Angeles', '2026-11-01T00:00:00Z']])('hour by hour over a change of the clocks, %s', (zone, from) => {
  const all = weekOf([0, 1, 2, 3, 4, 5, 6].map((d) => ({ id: String(d), coach_id: 'c', day_of_week: d, start_minute: 540, end_minute: 1020, session_type_id: null }) as unknown as AvailabilityWindow));
  for (let h = 0; h < 96; h += 1) {
    const now = new Date(+new Date(from) + h * 3_600_000);
    const today = calendarDateInZone(now, zone);
    const name = new Intl.DateTimeFormat('en-US', { timeZone: zone, weekday: 'short' }).format(now);
    const cut = cutThisWeek(all, [{ id: 'o', coach_id: 'c', date: `${today}T00:00:00.000Z`, start_minute: null, end_minute: null, kind: 'block', note: null } as unknown as AvailabilityOverride], today);
    expect(offLine(all, cut)).toBe(`Off this week: ${name}`);
  }
});
it('six weeks, as blocks', () => {
  const w = (d: number, a: number, b: number) => ({ id: `${d}${a}`, coach_id: 'c', day_of_week: d, start_minute: a * 60, end_minute: b * 60, session_type_id: null }) as unknown as AvailabilityWindow;
  const weeks: [string, AvailabilityWindow[]][] = [['one half hour', [w(3, 12, 12.5)]], ['midnight to midnight', [w(1, 0, 24)]], ['equal', [w(1, 9, 17), w(1, 9, 17)]], ['touching', [w(1, 9, 12), w(1, 12, 17)]], ['three', [w(1, 6, 8), w(1, 12, 13), w(1, 18, 21)]], ['break of 30 and a late end', [w(1, 5, 12), w(1, 12.5, 24), w(0, 23.5, 24)]]];
  for (const [name, list] of weeks) { const week = weekOf(list); const scale = scaleOf(week)!; console.log('WEEK', name, hourLabel(scale.from * 60), hourLabel((scale.from + scale.to) * 30), hourLabel(scale.to * 60), JSON.stringify(week.map((d) => drawDay(d, [], scale).map((b) => [Math.round(b.top * 10) / 10, Math.round(b.height * 10) / 10])))); }
});
