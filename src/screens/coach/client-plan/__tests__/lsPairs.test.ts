/** LS seat: the card against the server's own code (plan-day-later.ts, copied word for word), and the choices against a plain count. */
import { changeFor } from '../../client-plan-ls-server/plan-day-later';
import { leavesAll, placedRows } from '../../client-plan-ls-server/plan-day-edits';
import type { AssignmentExerciseRow } from '../../client-plan-ls-server/plan-exercise-fields';
import { addRow, changeRow, moveRow, openDraft, removeRow, saveBody, swapRow, type PlanDraft } from '../planDraft';
import { keepsItsOwn, laterChoices } from '../planLater';
import type { PlanDay, PlanRow, PlanWeek } from '../planTypes';
import { plusDays } from '../planWeek';

const random = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
type Row = AssignmentExerciseRow & { unit: 'reps' | 'seconds' };
const POOL = ['squat', 'bench', 'row', 'curl', 'plank', 'press'];
const make = (r: () => number) => {
  const one = <T,>(of: readonly T[]) => of[Math.floor(r() * of.length)];
  const numbers = () => ({ sets: one([2, 3, 4, 5]), reps_or_duration_seconds: one([3, 5, 8, 9, 10, 12, 15]), unit: r() < 0.9 ? 'reps' as const : 'seconds' as const, weight_lbs: one([null, 0, 45, 95, 135, 200, 220]), rest_seconds: one([null, 60, 90, 120]) });
  const fresh = (id: string, order: number): Row => ({ exercise_external_id: id, order, ...numbers(), superset_group_id: null, notes: null });
  const joined = (rows: Row[]) => { if (rows.length > 1 && r() < 0.35) { const i = Math.floor(r() * (rows.length - 1)); const sets = rows[i].sets; rows[i] = { ...rows[i], superset_group_id: 'g' }; rows[i + 1] = { ...rows[i + 1], sets, superset_group_id: 'g' }; } return rows; };
  const here = joined([...POOL].sort(() => r() - 0.5).slice(0, 1 + Math.floor(r() * 4)).map((id, i) => fresh(id, i + 1)));
  if (r() < 0.1) here.push(fresh(here[0].exercise_external_id, here.length + 1));
  const kept = here.filter(() => r() < 0.85).map((x): Row => { const n = numbers(); return { ...x, superset_group_id: null, ...(r() < 0.35 && { sets: n.sets }), ...(r() < 0.35 && { reps_or_duration_seconds: n.reps_or_duration_seconds }), ...(r() < 0.4 && { weight_lbs: n.weight_lbs }), ...(r() < 0.3 && { rest_seconds: n.rest_seconds }) }; });
  if (!kept.length || r() < 0.3) kept.push(fresh(one(POOL), 90));
  const later = joined(kept.map((x, i) => ({ ...x, order: i + 11 })));
  return { one, here, later };
};
const dayOf = (rows: Row[]): PlanDay => ({
  id: 'e', day: '2026-10-13', name: 'A', type: 'strength', program: { id: 'p', name: 'P', week: 1, weeks: 6 }, program_day: 2, state: 'open', can_change: true, version: 'v', note: null, kept_earlier: false, removed: [],
  exercises: rows.map((r): PlanRow => ({ ...r, key: r.exercise_external_id, alternatives: 0, was: null, added: false })),
});
/** What the server writes on the later day; null: it stays. */
const written = (draft: PlanDraft, here: Row[], later: Row[]) => {
  const list = placedRows(here, saveBody(draft)!.exercises as never)!;
  return leavesAll(here, list) ? null : changeFor(here, list)(later);
};
/** Each number of the later day that is its own (not the one of the edited day), and what became of it. */
const lost = (here: Row[], later: Row[], out: ReturnType<typeof written>) => later.flatMap((l, i) => {
  if (!out) return [];
  const nth = later.slice(0, i).filter((x) => x.exercise_external_id === l.exercise_external_id).length;
  const b = here.filter((x) => x.exercise_external_id === l.exercise_external_id)[nth];
  const now = out.find((x) => x.from === l.order);
  const own = { sets: b?.sets !== l.sets, count: !b || b.reps_or_duration_seconds !== l.reps_or_duration_seconds || b.unit !== l.unit, weight: !b || b.weight_lbs !== l.weight_lbs, rest: !b || b.rest_seconds !== l.rest_seconds };
  if (!Object.values(own).some(Boolean)) return [];
  if (!now) return ['taken off with its own numbers'];
  return [
    ...(own.sets && now.sets !== l.sets ? [l.superset_group_id ? 'rounds of a superset' : 'sets'] : []), ...(own.count && (now.reps_or_duration_seconds !== l.reps_or_duration_seconds || now.unit !== l.unit) ? ['count'] : []),
    ...(own.weight && now.weight_lbs !== l.weight_lbs ? ['weight'] : []), ...(own.rest && now.rest_seconds !== l.rest_seconds ? ['rest'] : []),
  ];
});
const play = (seed: number, n: number) => {
  const r = random(seed); const tally: Record<string, number> = {}; const examples: Record<string, string> = {}; let pairs = 0; let said = 0;
  while (pairs < n) {
    const { one, here, later } = make(r);
    let d = openDraft(dayOf(here));
    const did: string[] = [];
    for (let k = r() < 0.6 ? 1 : 2; k > 0; k -= 1) {
      const key = one(d.rows).key; const what = one(['reps', 'reps', 'weight', 'sets', 'rest', 'both', 'unit', 'swap', 'add', 'remove', 'move']);
      const row = d.rows.find((x) => x.key === key)!; const reps = Math.max(1, row.reps_or_duration_seconds + one([-4, -2, 1, 2, 3, 5, 7])); const weight = one([null, 0, 45, 100, 155, 230]);
      if (what === 'reps') d = changeRow(d, key, { reps_or_duration_seconds: reps });
      if (what === 'weight') d = changeRow(d, key, { weight_lbs: weight });
      if (what === 'both') d = changeRow(d, key, { reps_or_duration_seconds: reps, weight_lbs: weight });
      if (what === 'sets') d = changeRow(d, key, { sets: one([1, 2, 3, 4, 5, 6]) });
      if (what === 'rest') d = changeRow(d, key, { rest_seconds: one([30, 60, 180]) });
      if (what === 'unit') d = changeRow(d, key, { unit: row.unit === 'reps' ? 'seconds' : 'reps' });
      if (what === 'swap') d = swapRow(d, key, one(POOL));
      if (what === 'add') d = addRow(d, one(POOL));
      if (what === 'remove') d = removeRow(d, key);
      if (what === 'move') d = moveRow(d, key, one(['up', 'down'] as const));
      did.push(what);
    }
    const body = saveBody(d);
    if (!body?.exercises) continue;
    pairs += 1;
    const removed = here.some((x) => !body.exercises!.some((s) => s.from === x.order));
    const says = keepsItsOwn(d); if (says) said += 1;
    for (const l of new Set(lost(here, later, written(d, here, later)))) {
      const name = `${says ? 'SAID' : 'not said'}, ${removed ? 'one taken out' : 'none taken out'}: ${l}`;
      tally[name] = (tally[name] ?? 0) + 1;
      examples[name] ??= JSON.stringify({ did, here, sent: body.exercises, later, out: written(d, here, later) });
    }
  }
  return { tally, examples, said, pairs };
};

describe('the sentence about own numbers against the code of the server', () => {
  const all = [1, 2, 3].map((seed) => play(seed, 10_000));
  it('prints what became of own numbers', () => { all.forEach((a, i) => console.log(`LSTALLY seed ${i + 1} pairs ${a.pairs} said ${a.said} ${JSON.stringify(a.tally)}`)); Object.entries(all[0].examples).filter(([k]) => k.startsWith('SAID')).forEach(([k, v]) => console.log(`LSEXAMPLE ${k} ${v}`)); });
  it('where it is said and nothing is taken out, no count, weight, rest or plain set is lost', () => {
    const bad = all.flatMap((a) => Object.keys(a.tally)).filter((k) => k.startsWith('SAID, none taken out') && !k.endsWith('rounds of a superset'));
    expect([...new Set(bad)]).toEqual([]);
  });
  it('B1: where it is said, no later workout loses an exercise with its own numbers', () => {
    expect(all.map((a) => a.tally['SAID, one taken out: taken off with its own numbers'] ?? 0)).toEqual([0, 0, 0]);
  });
});

describe('B1 by hand', () => {
  const row = (order: number, id: string, reps: number, weight: number): Row => ({ exercise_external_id: id, order, sets: 3, reps_or_duration_seconds: reps, unit: 'reps', weight_lbs: weight, rest_seconds: 120, superset_group_id: null, notes: null });
  it('the squat is taken out on Tuesday; a Friday with its own 5 reps at 225 loses it, so the card must not say that it keeps them', () => {
    const [here, friday] = [[row(1, 'squat', 8, 185), row(2, 'bench', 8, 135)], [row(11, 'squat', 5, 225), row(12, 'press', 8, 95)]];
    const opened = openDraft(dayOf(here));
    const draft = removeRow(opened, opened.rows[0].key);
    expect(written(draft, here, friday)?.map((r) => r.exercise_external_id)).toEqual(['press']); // the server's own code
    expect(keepsItsOwn(draft)).toBe(false);
  });
});

describe('the choices', () => {
  it('hold exactly the days they name, over 3000 random weeks', () => {
    const r = random(7); let some = 0;
    for (let n = 0; n < 3000; n += 1) {
      const { one, here } = make(r);
      const start = plusDays('2026-10-05', Math.floor(r() * 14));
      const ahead = Array.from({ length: Math.floor(r() * 30) }, (_, i) => ({ id: `d${i}`, day: plusDays('2026-10-01', Math.floor(r() * 60)), program_id: one(['p', 'p', 'q', null]), program_day: one([2, 2, 5, null]), keys: POOL.filter(() => r() < 0.5) }));
      const day = { ...dayOf(here), id: 'd3', day: start, ...(r() < 0.2 && { program: null, program_day: null }) };
      let d = openDraft(day); const touched = new Set<string>();
      for (const x of here.filter(() => r() < 0.5)) { d = changeRow(d, d.rows.find((y) => y.from === x.order)!.key, { rest_seconds: 45 }); touched.add(x.exercise_external_id); }
      const w: PlanWeek = { week_start: '2026-10-12', today: '2026-10-13', can: ['save', 'later'], days: [], ahead, ahead_complete: true };
      const got = laterChoices(w, d);
      const after = ahead.filter((a) => a.id !== 'd3' && a.day > start);
      const same = after.filter((a) => day.program && a.program_id === 'p' && a.program_day === 2).map((a) => a.id).sort();
      const holding = touched.size ? after.filter((a) => [...touched].every((k) => a.keys.includes(k))).map((a) => a.id).sort() : [];
      expect(got.map((c) => [c.kind, c.ids])).toEqual(touched.size ? [...(same.length ? [['program', same]] : []), ...(holding.length > same.length ? [['exercise', holding]] : [])] : []);
      for (const c of got) { const days = c.ids.map((id) => ahead.find((a) => a.id === id)!.day).sort(); expect(c.until).toBe(days[days.length - 1]); some += 1; }
    }
    expect(some).toBeGreaterThan(500);
  });
  it('C2: the only exercise is taken out and another one added: "Every workout with ..." never stands after an added one', () => {
    const opened = openDraft(dayOf([{ exercise_external_id: 'treadmill', order: 1, sets: 1, reps_or_duration_seconds: 1800, unit: 'seconds', weight_lbs: null, rest_seconds: null, superset_group_id: null, notes: null }]));
    const added = addRow(opened, 'bike');
    const draft = removeRow(added, added.rows[0].key);
    const w: PlanWeek = { week_start: '2026-10-12', today: '2026-10-13', can: ['save', 'later'], days: [], ahead: [{ id: 'x', day: '2026-10-16', program_id: 'p', program_day: 5, keys: ['squat', 'treadmill'] }], ahead_complete: true };
    expect(laterChoices(w, draft).map((c) => c.kind)).toEqual([]);
  });
});
