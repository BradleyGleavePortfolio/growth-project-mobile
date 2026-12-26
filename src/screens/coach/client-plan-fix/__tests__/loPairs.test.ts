/** LO: what the card says about a workout's own numbers, against what the server's own code (8cded604) writes. */
import { changeFor } from '../../../../testSupport/lo/later';
import { keyOf, leavesAll, placedRows, type AssignmentExerciseRow } from '../../../../testSupport/lo/edits';
import { addRow, changeRow, moveRow, openDraft, removeRow, saveBody, swapRow, type PlanDraft } from '../planDraft';
import { keepsItsOwn } from '../planLater';
import type { PlanDay } from '../planTypes';

let seed = 7;
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const of = <T,>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)];
const POOL = ['squat', 'bench', 'row', 'press', 'old-squat'];
const some = (order: number): AssignmentExerciseRow => ({ order, exercise_external_id: of(POOL), sets: of([1, 2, 3, 4]), reps_or_duration_seconds: of([3, 5, 6, 8, 10, 12, 15]), unit: rnd() < 0.9 ? 'reps' : 'seconds', weight_lbs: of([null, 0, 45, 95, 135, 200, 225]), rest_seconds: of([null, 60, 90, 120]), superset_group_id: null, notes: of([null, 'Slow']), alternative_external_ids: [] });
const joined = (rows: AssignmentExerciseRow[]) => { if (rows.length > 2 && rnd() < 0.3) { const i = Math.floor(rnd() * (rows.length - 1)); rows[i].superset_group_id = 'g'; rows[i + 1].superset_group_id = 'g'; rows[i + 1].sets = rows[i].sets; } return rows; };
const aDay = () => joined(Array.from({ length: 1 + Math.floor(rnd() * 4) }, (_, i) => some(i + 1)));
/** A later day: the same workout with numbers of its own here and there, sometimes one exercise more or less. */
const laterOf = (rows: AssignmentExerciseRow[]) => {
  const out = rows.map((r) => { const o = some(r.order); const own = rnd() < 0.5; return { ...r, ...(own && rnd() < 0.5 ? { sets: o.sets } : {}), ...(own && rnd() < 0.5 ? { reps_or_duration_seconds: o.reps_or_duration_seconds } : {}), ...(own && rnd() < 0.6 ? { weight_lbs: o.weight_lbs } : {}), ...(own && rnd() < 0.4 ? { rest_seconds: o.rest_seconds } : {}) }; });
  if (rnd() < 0.15 && out.length > 1) out.splice(Math.floor(rnd() * out.length), 1);
  if (rnd() < 0.15) out.push(some(0));
  return out.map((r, i) => ({ ...r, order: 11 + i }));
};
const planOf = (rows: AssignmentExerciseRow[]): PlanDay => ({ id: 'd', day: '2026-10-13', name: 'A', type: 'strength', program: null, program_day: null, state: 'open', can_change: true, version: 'v', note: null, kept_earlier: false, removed: [], exercises: rows.map((r) => ({ ...r, key: keyOf(r.exercise_external_id), alternatives: 0, was: null, added: false })) });
const steps: Record<string, (d: PlanDraft) => PlanDraft> = {
  reps: (d) => changeRow(d, of(d.rows).key, { reps_or_duration_seconds: of([3, 5, 6, 8, 10, 12, 15]) }),
  weight: (d) => changeRow(d, of(d.rows).key, { weight_lbs: of([null, 45, 100, 150, 230]) }),
  sets: (d) => changeRow(d, of(d.rows).key, { sets: of([1, 2, 3, 4, 5]) }),
  rest: (d) => changeRow(d, of(d.rows).key, { rest_seconds: of([45, 75, 120]) }),
  unit: (d) => changeRow(d, of(d.rows).key, { unit: of(['reps', 'seconds']) }),
  off: (d) => removeRow(d, of(d.rows).key),
  add: (d) => addRow(d, of(['squat', 'bench', 'curl'])),
  move: (d) => moveRow(d, of(d.rows).key, of(['up', 'down'])),
  swap: (d) => swapRow(d, of(d.rows).key, of(['press', 'squat', 'lunge'])),
};
type Field = 'sets' | 'count' | 'weight_lbs' | 'rest_seconds';
const value = (r: Omit<AssignmentExerciseRow, 'order'>, f: Field) => (f === 'count' ? `${r.reps_or_duration_seconds} ${r.unit}` : r[f]);
const FIELDS: Field[] = ['sets', 'count', 'weight_lbs', 'rest_seconds'];

interface Seen { said: boolean; off: boolean; swapped: boolean; gone: string[]; lost: string[] }
function look(rows: AssignmentExerciseRow[], draft: PlanDraft, later: AssignmentExerciseRow[]): Seen | null {
  const body = saveBody(draft);
  if (!body?.exercises) return null;
  const list = placedRows(rows, body.exercises as never)!;
  if (leavesAll(rows, list)) return null;
  const its = changeFor(rows, list)(later);
  const gone: string[] = []; const lost: string[] = [];
  if (its) for (const r of later) {
    const twins = rows.filter((h) => keyOf(h.exercise_external_id) === keyOf(r.exercise_external_id));
    if (!twins.length) continue;
    const own = FIELDS.filter((f) => !twins.some((h) => value(h, f) === value(r, f)));
    if (!own.length) continue;
    const now = its.find((p) => p.from === r.order);
    if (!now) gone.push(own.join());
    else for (const f of own) if (value(now, f) !== value(r, f)) lost.push(`${f} ${value(r, f)} -> ${value(now, f)}`);
  }
  return { said: keepsItsOwn(draft), off: rows.some((r) => !body.exercises!.some((s) => s.from === r.order)), swapped: body.exercises.some((s) => s.from !== undefined && s.exercise_external_id !== undefined), gone, lost };
}
const seen: Array<Seen & { how: string; what: string }> = [];
beforeAll(() => {
  for (let i = 0; i < 60_000; i += 1) {
    const rows = aDay();
    const how = [of(Object.keys(steps)), ...(rnd() < 0.4 ? [of(Object.keys(steps))] : [])];
    const draft = how.reduce((d, h) => steps[h](d), openDraft(planOf(rows)));
    const later = laterOf(rows);
    const s = look(rows, draft, later);
    if (s) seen.push({ ...s, how: how.join('+'), what: JSON.stringify({ rows, sent: saveBody(draft)!.exercises, later }) });
  }
  const count = (is: (s: (typeof seen)[number]) => boolean) => seen.filter(is).length;
  console.log('LO PAIRS', JSON.stringify({
    all: seen.length, said: count((s) => s.said), saidOff: count((s) => s.said && s.off),
    saidAndGone: count((s) => s.said && !!s.gone.length), saidAndLost: count((s) => s.said && !!s.lost.length),
    saidNoOffLost: count((s) => s.said && !s.off && !!(s.lost.length + s.gone.length)),
    silent: count((s) => !s.said), silentLost: count((s) => !s.said && !!(s.lost.length + s.gone.length)),
  }));
  console.log('LO LOST', seen.filter((s) => s.said && !s.off && (s.lost.length || s.gone.length)).slice(0, 4).map((s) => `${s.how} ${s.lost} ${s.gone} ${s.what}`).join('\n'));
  console.log('LO GONE', seen.filter((s) => s.said && s.gone.length).sort((a, b) => a.what.length - b.what.length).slice(0, 3).map((s) => `${s.how} ${s.gone} ${s.what}`).join('\n'));
});
it('the pairs were drawn', () => { expect(seen.length).toBeGreaterThan(30_000); });
it('where the sentence stands and nothing is taken off, no number of its own is lost', () => {
  expect(seen.filter((s) => s.said && !s.off && (s.gone.length || s.lost.length)).length).toBe(0);
});
it('B1: where the sentence stands and an exercise is taken off, no number of its own is lost', () => {
  expect(seen.filter((s) => s.said && s.off && (s.gone.length || s.lost.length)).length).toBe(0);
});

const at = (n: number, id: string, sets: number, reps: number, weight: number | null): AssignmentExerciseRow => ({ order: n, exercise_external_id: id, sets, reps_or_duration_seconds: reps, unit: 'reps', weight_lbs: weight, rest_seconds: 120, superset_group_id: null, notes: null, alternative_external_ids: [] });
const words = (rows: ReadonlyArray<Omit<AssignmentExerciseRow, 'order'>> | null) => rows && rows.map((r) => `${r.exercise_external_id} ${r.sets}x${r.reps_or_duration_seconds} ${r.weight_lbs}`);
const tuesday = [at(1, 'squat', 1, 5, 45), at(2, 'squat', 3, 5, 225), at(3, 'bench', 3, 5, 155)];
const run = (rows: AssignmentExerciseRow[], change: (d: PlanDraft) => PlanDraft, later: AssignmentExerciseRow[]) => {
  const draft = change(openDraft(planOf(rows)));
  return [keepsItsOwn(draft), words(changeFor(rows, placedRows(rows, saveBody(draft)!.exercises as never)!)(later))];
};
it('LO table: what the server writes beside what the card says', () => {
  const squat = [at(1, 'squat', 3, 5, 200), at(2, 'bench', 3, 5, 155)];
  const to = (n: number) => (d: PlanDraft) => changeRow(d, d.rows[0].key, { reps_or_duration_seconds: n });
  const light = [at(9, 'squat', 2, 5, 150), at(10, 'bench', 3, 5, 155)];
  expect(run(squat, to(6), light)).toEqual([true, ['squat 2x6 150', 'bench 3x5 155']]);
  expect(run(squat, to(8), light)).toEqual([false, ['squat 2x8 150', 'bench 3x5 155']]);
  expect(run(squat, to(8), [at(9, 'squat', 3, 5, 220), at(10, 'bench', 3, 5, 155)])).toEqual([false, ['squat 3x8 200', 'bench 3x5 155']]);
  expect(run(squat, (d) => swapRow(d, d.rows[0].key, 'press'), light)).toEqual([false, ['press 2x5 null', 'bench 3x5 155']]);
  console.log('LO OFF', JSON.stringify(run(squat, (d) => removeRow(d, d.rows[0].key), light)), 'WARM-UP OFF', JSON.stringify(run(tuesday, (d) => removeRow(d, d.rows[0].key), [at(9, 'squat', 5, 3, 245), at(10, 'bench', 3, 5, 155)])));
});
it('B1: the squat is taken off, a light week has numbers of its own', () => {
  const [said, after] = run([at(1, 'squat', 3, 5, 200), at(2, 'bench', 3, 5, 155)], (d) => removeRow(d, d.rows[0].key), [at(9, 'squat', 2, 5, 150), at(10, 'bench', 3, 5, 155)]);
  expect(said).toBe((after as string[]).includes('squat 2x5 150'));
});
it('B1: the warm-up is taken off, a later week has one squat only, with numbers of its own', () => {
  const [said, after] = run(tuesday, (d) => removeRow(d, d.rows[0].key), [at(9, 'squat', 5, 3, 245), at(10, 'bench', 3, 5, 155)]);
  expect(said).toBe((after as string[]).includes('squat 5x3 245'));
});
