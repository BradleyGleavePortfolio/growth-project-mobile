// Scratch, never merged: random workouts with every pick allowed, saved by this branch, read by mobile#1331's card and Home's ring.
import { movementsDial } from '../../../../components/home/rings/movements';
import { routineSessionExercises } from '../../../../utils/workout/workoutLogging';
import { exerciseNameKey } from '../../../../utils/workout/exerciseSearch';
import { notDoneReader } from '../../../../utils/workout/zzNotDone';
import { assignedWork, countedSets } from '../assignedWork';
import { ownWeight, withoutSet } from '../carriedWeight';
import * as Q from '../sessionQuality';
import { withoutLone } from '../supersetRounds';
import type { SessionExercise } from '../types';

const byRow: (l: SessionExercise[], o: SessionExercise[]) => SessionExercise[] = (Q as any).byRow ?? ((l: SessionExercise[]) => l);
const { addExercise, completedExercisePayload, moveExercise, swapExercise } = Q;
const rng = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const NAMES = ['Back Squat', 'Bench Press', 'Plank', 'Seated Row', 'Dips', 'Leg Press'];
const pick = (name: string) => ({ id: `cat-${name}`, name, muscle: 'legs', equipment: '' });
const key = (e: { exerciseName: string }) => exerciseNameKey(e.exerciseName);

function play(seed: number, dup: boolean) {
  const r = rng(seed); const n = (k: number) => Math.floor(r() * k);
  const names = NAMES.slice(0, 3 + n(2)); if (dup) names.push(names[n(names.length)]);
  const ss = n(3);
  const rows = names.map((exerciseName, i) => ({
    exerciseId: `cat-${exerciseName}`, exerciseName, sets: 1 + n(4), reps: exerciseName === 'Plank' ? 40 : 6 + n(6), restSec: 30 * (1 + n(4)), weightLbs: exerciseName === 'Plank' ? 0 : 50 + 5 * n(20),
    ...(exerciseName === 'Plank' ? { unit: 'seconds' } : {}), planOrder: i + 1, workoutPlanExerciseId: `row-${i + 1}`, ...(ss === 1 && i < 2 ? { supersetGroupId: 'a' } : {}),
  }));
  const json = JSON.stringify(rows); const opened = routineSessionExercises(json);
  let list = opened; let taken = false; let order = 0; const taps: string[] = [];
  const change = (to: (l: SessionExercise[]) => SessionExercise[]) => { list = to(list); };
  const tick = (i: number, k: number) => { const on = !list[i].sets[k].completed; order += 1; const o = order;
    change((l) => l.map((e, a) => (a === i ? ownWeight({ ...e, sets: e.sets.map((s, b) => (b === k ? { ...s, completed: on, ...(on ? { doneOrder: o } : {}) } : s)) }, k) : e))); taps.push(`${on ? 'tick' : 'untick'} ${i}.${k} ${list[i]?.exerciseName}`); };
  const steps = 4 + n(14);
  for (let s = 0; s < steps; s += 1) {
    const i = n(list.length); const e = list[i]; const w = r();
    if (!e) { const p = NAMES[n(NAMES.length)]; change((l) => addExercise(l, pick(p), opened)); taps.push(`add ${p}`); continue; }
    if (w < 0.35 && e.sets.length) tick(i, n(e.sets.length));
    else if (w < 0.45) { for (let k = 0; k < (list[i]?.sets.length ?? 0); k += 1) if (!list[i].sets[k].completed) tick(i, k); }
    else if (w < 0.62) { const p = NAMES[n(NAMES.length)]; taps.push(`swap ${i} ${e.exerciseName} for ${p}`); change((l) => swapExercise(l, i, pick(p), opened)); }
    else if (w < 0.74) { const p = NAMES[n(NAMES.length)]; taps.push(`add ${p}`); change((l) => addExercise(l, pick(p), opened)); }
    else if (w < 0.82) { taps.push(`bin ${i} ${e.exerciseName}`); taken = true; change((l) => withoutLone(l.filter((_, a) => a !== i))); }
    else if (w < 0.88 && e.sets.length) { const k = n(e.sets.length); taps.push(`set out ${i}.${k} ${e.exerciseName}`); taken = true; change((l) => withoutLone(l.map((x, a) => (a === i ? withoutSet(x, k) : x)))); }
    else if (w < 0.93) { const last = e.sets[e.sets.length - 1]; taps.push(`set more ${i} ${e.exerciseName}`); list = list.map((x, a) => (a === i ? { ...x, sets: [...x.sets, { reps: last?.reps || 10, weight: last?.weight || 0, completed: false, ...(last?.round !== undefined ? { round: last.round + 1 } : {}) }] } : x)); }
    else { const d = r() < 0.5 ? -1 : 1; taps.push(`move ${i} ${d}`); list = moveExercise(list, i, d); }
    list = JSON.parse(JSON.stringify(list));
  }
  const all = r() < 0.4;
  if (all) for (let g = 0; g < 200; g += 1) { const i = list.findIndex((e) => e.sets.some((x) => !x.completed)); if (i < 0) break; tick(i, list[i].sets.findIndex((x) => !x.completed)); }
  return { json, opened, list, taps, all: all && !taken };
}
const day = '2026-12-28'; const at = Date.parse(`${day}T12:00:00Z`);
const ring = (json: string, list: SessionExercise[], opened: SessionExercise[]) => {
  const rows = JSON.parse(json) as any[];
  const a: any = { id: 'a1', scheduled_for: `${day}T00:00:00.000Z`, scheduled_date: day, exercises: rows.map((x) => ({ id: x.workoutPlanExerciseId, exercise_external_id: x.exerciseName, order: x.planOrder, sets: x.sets, reps_or_duration_seconds: x.reps, rest_seconds: x.restSec })), workout_plan: { id: 'p', name: 'Day', exercises: [] } };
  const active: any = { assignmentId: 'a1', startedAtMs: at, exercisesJson: json, sessionExercises: list };
  const payload = JSON.parse(JSON.stringify({ exercises: assignedWork(list, opened) }));
  const now = movementsDial({ today: day, assignments: [a], history: [], active, unsent: [] }).value;
  const waiting = movementsDial({ today: day, assignments: [a], history: [], active: null, unsent: [{ key: 'u:1', day, serverId: null, refused: false, assignmentId: 'a1', payload, exercises: [] } as any] }).value;
  const sent = movementsDial({ today: day, assignments: [{ ...a, completed_at: `${day}T18:00:00Z`, completion_payload: payload }], history: [], active: null, unsent: [] }).value;
  return { now, waiting, sent, of: rows.length };
};
it('plays', () => {
  const bad: Record<string, string[]> = {}; const seen: Record<string, number> = {};
  const say = (k: string, p: ReturnType<typeof play>, seed: number, more = '') => { seen[k] = (seen[k] ?? 0) + 1; (bad[k] ??= []).push(`#${seed} ${more}\n   ${p.opened.map((e) => `${e.exerciseName}x${e.sets.length}`).join(', ')}\n   ${p.taps.join('; ')}\n   ${p.list.map((e) => `${e.exerciseName}[p${e.planOrder ?? ''} i${e.insteadOf}] ${e.sets.map((s) => (s.completed ? 'x' : '-')).join('')}`).join(' | ')}`); };
  const N = Number(process.env.PLAYS ?? 3000);
  for (let seed = 1; seed <= N; seed += 1) {
    const p = play(seed, seed % 5 === 0);
    const kept = byRow(p.list, p.opened);
    const trained = kept.filter((e) => e.sets.some((s) => s.completed));
    if (!trained.length) { seen.none = (seen.none ?? 0) + 1; continue; }
    const w = { exercises: trained.map((e) => completedExercisePayload(e, 'd')) };
    const saved = JSON.parse(JSON.stringify({ exercises: assignedWork(p.list, p.opened) }));
    const left = notDoneReader([w], [{ id: 'd', completion_payload: saved }])(w);
    if (!left) seen.unknown = (seen.unknown ?? 0) + 1; else {
      seen.read = (seen.read ?? 0) + 1;
      for (const name of new Set(p.opened.map(key))) {
        const rows = p.opened.filter((e) => key(e) === name).length; const its = trained.filter((e) => key(e) === name); const did = its.filter((e) => e.planOrder === undefined).length + new Set(its.flatMap((e) => e.planOrder ?? [])).size;
        const skipped = left.rows.filter((x) => x.done === 0 && key(p.opened.find((e) => e.planOrder === x.planOrder)!) === name).length;
        if (skipped > rows - Math.min(rows, did)) say('told as skipped, was done', p, seed, name);
      }
      if (p.all && left.rows.length) say('all on the page done, told as not done', p, seed, JSON.stringify(left.rows));
    }
    for (const row of p.opened) {
      const has = kept.filter((e) => e.planOrder === row.planOrder);
      if (has.some((e) => e.unit !== row.unit || key(e) !== key(row) || e.workoutPlanExerciseId !== row.workoutPlanExerciseId)) say('row of another', p, seed);
    }
    if (p.list.some((e) => key(e) === key({ exerciseName: 'Plank' }) && e.unit !== 'seconds')) say('reps for seconds', p, seed);
    if (p.list.some((e) => e.planOrder === undefined && e.insteadOf === undefined)) say('no origin', p, seed);
    const ins = (saved.exercises as any[]).filter((e) => e.instead_of !== undefined && e.sets.some((x: any) => x.status === 'completed'));
    if (seed % 5 && ins.some((e) => ins.some((x) => x.exerciseName === e.instead_of_name && e.exerciseName === x.instead_of_name))) say('in place of each other', p, seed);
    if (ins.some((e) => e.exerciseName === e.instead_of_name)) say('in place of itself', p, seed);
    const doneFor = (o: number) => (saved.exercises as any[]).some((e) => (e.plan_order ?? e.instead_of) === o && e.sets.some((x: any) => x.status === 'completed'));
    if (seed % 5 && w.exercises.some((e) => p.opened.some((o) => o.exerciseName === e.exercise_name && !doneFor(o.planOrder as number)))) say('skipped in the save, was done', p, seed);
    const c = ring(p.json, p.list, p.opened);
    if (c.now !== c.waiting || c.now !== c.sent) say('ring moves', p, seed, `${c.now} / ${c.waiting} / ${c.sent}`);
    if (p.all && c.now !== `${c.of} of ${c.of}`) say('all done, ring not full', p, seed, c.now);
    if (countedSets(saved.exercises).done !== trained.flatMap((e) => e.sets).filter((s) => s.completed).length) say('count', p, seed);
  }
  throw new Error(`RESULT ${JSON.stringify(seen)}\n${Object.entries(bad).map(([k, v]) => `== ${k}: ${v.length}\n${v.slice(0, 4).join('\n')}`).join('\n')}`);
}, 300000);
