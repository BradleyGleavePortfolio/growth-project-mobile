import { bookAheadLine, changeRuleFor, lockHours, moveOrCancelLine } from '../calendar/bookingRules';
import { cutThisWeek, dateAfter, drawDay, offLine, scaleOf, spokenDay, TRACK, weekOf, type Span } from '../screens/coach/calendar/hoursWeek';

let seed = 1200;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));

it('the lock of the phone is the lock of the server at every hour, both clock changes in it', () => {
  for (const start of ['2026-03-08T15:00:00.000Z', '2026-11-01T16:30:00.000Z', '2027-01-05T00:00:00.000Z']) for (let n = 0; n <= 168; n += 1) {
    const at = +new Date(start) - n * 3_600_000; // server: scheduling.types.ts changeLockedAt
    expect(lockHours(start, new Date(at).toISOString())).toBe(n === 0 ? null : n);
    if (n === 0) continue;
    for (const now of [at - 1, at, at + 1]) {
      const open = at > now; // server: scheduling-session.view.ts changeOpen
      expect(changeRuleFor(start, n, now) === moveOrCancelLine(n)).toBe(open);
    }
  }
  expect(bookAheadLine({ min_notice_minutes: 13 * 1440, booking_window_days: 1 })).toBe('Book at least 13 days ahead, up to 1 day out.');
});

it('600 random weeks with random time off: nothing outside, nothing lost, time off exactly where it is', () => {
  for (let run = 0; run < 600; run += 1) {
    const step = [5, 15, 30][int(0, 2)];
    const windows = Array.from({ length: int(0, 14) }, (_x, i) => { const a = int(0, 1440 / step - 1) * step; const b = Math.min(1440, a + int(1, 16) * step); return { id: String(i), coach_id: 'c', day_of_week: int(0, 6), start_minute: a, end_minute: b, session_type_id: null }; });
    const week = weekOf(windows as never);
    const scale = scaleOf(week);
    if (!scale) { expect(windows.length).toBe(0); continue; }
    expect([(scale.from + scale.to) % 2, scale.to - scale.from >= 10, scale.from >= 0, scale.to <= 24]).toEqual([0, true, true, true]);
    const today = dateAfter('2026-12-21', int(0, 6)); // a Monday and after
    const first = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
    const list = Array.from({ length: int(0, 5) }, (_x, i) => { const full = rnd() < 0.3; const a = int(0, 1440 / step - 1) * step; return { id: String(i), coach_id: 'c', date: `${dateAfter('2026-12-21', int(-2, 9))}T00:00:00.000Z`, start_minute: full ? null : a, end_minute: full ? null : Math.min(1440, a + int(1, 20) * step), kind: rnd() < 0.2 ? 'extra' : 'block', note: 'Dentist' }; });
    const cut = cutThisWeek(week, list as never, today);
    const line = offLine(week, cut);
    week.forEach((hours, day) => {
      const date = dateAfter('2026-12-21', day);
      const mins = (spans: Span[]) => { const set = new Set<number>(); spans.forEach((s) => { for (let m = s.start; m < s.end; m += 1) set.add(m); }); return set; };
      const open = mins(windows.filter((w) => w.day_of_week === (day + 1) % 7).map((w) => ({ start: w.start_minute, end: w.end_minute })));
      expect(mins(hours)).toEqual(open);
      const off = day < first ? [] : list.filter((o) => o.kind !== 'extra' && o.date.slice(0, 10) === date).map((o) => ({ start: o.start_minute ?? 0, end: o.end_minute ?? 1440 }));
      const gone = new Set([...mins(off)].filter((m) => open.has(m)));
      expect(mins(cut[day])).toEqual(gone);
      const blocks = drawDay(hours, cut[day], scale);
      let last = 0;
      for (const b of blocks) { expect(b.top).toBeGreaterThanOrEqual(-1e-6); expect(b.top + b.height).toBeLessThanOrEqual(TRACK + 1e-6); expect(b.top).toBeGreaterThanOrEqual(last - 1e-6); expect(b.height).toBeGreaterThan(0); last = b.top + b.height; }
      const full = blocks.reduce((sum, b) => sum + b.height, 0);
      if (hours.length && hours.every((h) => ((h.end - h.start) / ((scale.to - scale.from) * 60)) * TRACK >= 4)) {
        const outlined = blocks.filter((b) => b.off).reduce((sum, b) => sum + b.height, 0);
        expect(outlined / full).toBeCloseTo(gone.size / open.size, 1);
      }
      expect(blocks.some((b) => b.off)).toBe(gone.size > 0);
      expect(blocks.some((b) => !b.off)).toBe(gone.size < open.size);
      const name = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][day];
      expect(!!line && line.includes(name)).toBe(gone.size > 0);
      expect(/Off this week/.test(spokenDay(day, hours, cut[day]))).toBe(gone.size > 0);
      if (gone.size > 0) expect(/all day/.test(spokenDay(day, hours, cut[day]))).toBe(gone.size === open.size);
      expect(`${line}${spokenDay(day, hours, cut[day])}`).not.toMatch(/Dentist/);
    });
  }
});
