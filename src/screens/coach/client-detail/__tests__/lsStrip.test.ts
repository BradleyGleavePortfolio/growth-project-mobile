/** LS: the rule of the strip. For every caller without the second value nothing changed; for the two pages the headline and the strip agree. */
import { workoutWeek, weekHeadline, type ClientWeek } from '../thisWeek';
import { stripOf } from '../../client-plan/planWeek';
import type { PlanWeek } from '../../client-plan/planTypes';

const DAY_MS = 86_400_000;
const daysFrom = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
/** workoutWeek of main 2a81114e, word for word but for the names of the types. */
function before(w: ClientWeek) {
  const today = daysFrom(w.week_start, w.today);
  const week = w.assignments.map((a) => ({ day: daysFrom(w.week_start, a.day), done: !!a.completed_at, skipped: !!a.skipped_at }));
  const state = (r: (typeof week)[number]) => (r.done ? 'done' : r.skipped || r.day < today ? 'missed' : 'planned');
  const segments = week.map(state);
  const days = Array.from({ length: 7 }, (_, d) => {
    const mine = week.filter((r) => r.day === d).map(state);
    if (mine.length > 0 && mine.every((s) => s === 'done')) return 'done';
    if (mine.includes('missed')) return 'missed';
    if (d === today) return 'today';
    return mine.length > 0 ? 'planned' : 'rest';
  });
  const missedDays = week.filter((r) => state(r) === 'missed' && r.day <= today).map((r) => r.day);
  return { segments, days, missed: missedDays.length > 0 ? Math.max(...missedDays) : null };
}
let seed = 7;
const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
const plus = (d: string, n: number) => new Date(Date.parse(d) + n * DAY_MS).toISOString().slice(0, 10);
const NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

it('5000 weeks', () => {
  for (let i = 0; i < 5000; i += 1) {
    const week_start = '2026-10-12';
    const today = plus(week_start, rnd(11) - 2);
    const assignments = Array.from({ length: rnd(9) }, () => {
      const k = rnd(3); const day = plus(week_start, rnd(7));
      return { day, completed_at: k === 0 ? day : null, skipped_at: k === 1 ? day : null };
    });
    const w = { week_start, today, assignments };
    const now = workoutWeek(w);
    expect([now.segments, now.days, now.missed]).toEqual([before(w).segments, before(w).days, before(w).missed]);
    const coach = workoutWeek(w, true);
    expect(coach.segments).toEqual(now.segments);
    if (coach.missed !== null) expect([weekHeadline(coach), coach.days[coach.missed]]).toEqual([`Missed ${NAMES[coach.missed]}`, 'missed']);
    for (let d = 0; d < 7; d += 1) {
      const date = plus(week_start, d);
      const waits = date >= today && assignments.some((a) => a.day === date && !a.completed_at && !a.skipped_at);
      if (waits) expect(['planned', 'today']).toContain(coach.days[d]);
      else expect(coach.days[d]).toBe(now.days[d]);
    }
    const page = stripOf({ week_start, today, can: [], days: assignments.map((a, n) => ({ id: String(n), day: a.day, state: a.completed_at ? 'done' : a.skipped_at ? 'left_out' : a.day < today ? 'missed' : 'open' })) } as unknown as PlanWeek);
    expect([page.days, page.segments, page.missed]).toEqual([coach.days, coach.segments, coach.missed]);
  }
});
