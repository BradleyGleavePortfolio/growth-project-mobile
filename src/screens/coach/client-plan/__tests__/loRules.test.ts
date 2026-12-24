/** LO 1197, throwaway: the rules of before (client-plan-old, main) and of now on 3,000 random days. */
import * as now from '../planDraft';
import * as was from '../../client-plan-old/planDraft';
import type { PlanDay } from '../planTypes';

const dice = (seed: number) => { let a = seed * 7919 + 13; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const freeze = <T,>(x: T): T => { if (x && typeof x === 'object' && !Object.isFrozen(x)) { Object.freeze(x); Object.values(x).forEach(freeze); } return x; };
it('moveRow, canMove, blocksIn, roundsOf and changeRow answer the same, and write into nothing', () => {
  let moves = 0; let same = 0; let blocks = 0;
  for (let seed = 1; seed <= 3000; seed += 1) {
    const r = dice(seed); const pick = <T,>(...of: T[]): T => of[Math.floor(r() * of.length)];
    let g: string | null = null;
    const exercises = Array.from({ length: 1 + Math.floor(r() * 9) }, (_, i) => {
      g = pick(g, g, null, 'g', `g${i}`, '');
      return { order: i + 1, exercise_external_id: pick('a', 'a', 'b'), key: 'a', sets: pick(1, 3, 5), reps_or_duration_seconds: 10, unit: 'reps', weight_lbs: null, rest_seconds: 60, superset_group_id: g, notes: null, alternatives: 0, was: null, added: false };
    });
    const day = freeze({ id: 'd', version: 'v', note: null, exercises, removed: [] }) as unknown as PlanDay;
    let [a, b] = [freeze(was.openDraft(day)) as now.PlanDraft, freeze(now.openDraft(day))];
    for (let step = 0; step < 6; step += 1) {
      for (const key of [...b.rows.map((x) => x.key), 'nobody']) for (const way of ['up', 'down'] as const) {
        const [x, y] = [was.moveRow(a, key, way), now.moveRow(b, key, way)];
        expect(JSON.stringify(y)).toBe(JSON.stringify(x));
        expect([y === b, now.canMove(b, key, way), now.roundsOf(b, key)]).toEqual([x === a, was.canMove(a, key, way), was.roundsOf(a, key)]);
        moves += 1; if (y === b) same += 1;
      }
      expect(JSON.stringify(now.blocksIn(b.rows))).toBe(JSON.stringify(was.blocksIn(a.rows)));
      blocks += now.blocksIn(b.rows).filter((l) => l.length > 1).length;
      const at = Math.floor(r() * b.rows.length); const way = pick('up', 'down') as now.Way;
      [a, b] = [freeze(was.moveRow(a, a.rows[at].key, way)), freeze(now.moveRow(b, b.rows[at].key, way))];
      if (r() < 0.4) { const sets = pick(1, 7, 200); [a, b] = [freeze(was.changeRow(a, a.rows[at].key, { sets })), freeze(now.changeRow(b, b.rows[at].key, { sets }))]; }
    }
  }
  process.stdout.write(`\nLORULES moves ${moves}, of them no change ${same}, supersets ${blocks}\n`);
  expect(blocks).toBeGreaterThan(500);
});
it('moveIn on rows that are not a draft: nothing is lost, doubled or torn apart, and up undoes down', () => {
  for (let seed = 1; seed <= 3000; seed += 1) {
    const r = dice(seed);
    let g: string | null = null;
    const rows = freeze(Array.from({ length: 1 + Math.floor(r() * 9) }, (_, i) => { const x = r(); if (x < 0.3) g = null; else if (x < 0.6) g = `g${i}`; return { id: i, exercise: 'same', superset_group_id: g }; }));
    for (const { id } of rows) for (const way of ['up', 'down'] as const) {
      const next = now.moveIn(rows, (x) => x.id === id, way);
      expect(next.map((x) => x.id).sort()).toEqual(rows.map((x) => x.id));
      const groups = next.map((x) => x.superset_group_id).filter((x, i, all) => x && x !== all[i - 1]);
      expect(new Set(groups).size).toBe(groups.length);
      const moved = next.some((x, i) => x !== rows[i]);
      if (moved && now.blocksIn(rows).some((b) => b.length === 1 && b[0].id === id)) expect(now.moveIn(next, (x) => x.id === id, way === 'up' ? 'down' : 'up')).toEqual(rows);
    }
  }
});
