import React from 'react';
import { act, render } from '@testing-library/react-native';
const say = (...a: unknown[]) => require('fs').writeSync(1, `\nLS| ${a.map(String).join(' ')}\n`);
let mockFocused = true; const mockVisits = new Set<() => void>();
const mockNet: { [k: string]: (...a: any[]) => Promise<any> } = {};
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (cb: () => void | (() => void)) => {
    const R = require('react'); const [visit, setVisit] = R.useState(0);
    R.useEffect(() => { const bump = () => setVisit((n: number) => n + 1); mockVisits.add(bump); return () => { mockVisits.delete(bump); }; }, []);
    R.useEffect(() => (mockFocused ? cb() : undefined), [cb, visit]);
  },
}));
jest.mock('expo-sqlite', () => require('../../../../offline/__fixtures__/phoneDatabase'));
jest.mock('../../../../lib/userCache', () => ({ readUserCacheSync: () => ({ id: 'u1' }), readUserCache: async () => ({ id: 'u1' }) }));
jest.mock('../../../../services/sentry', () => ({ captureErrorWithoutPii: jest.fn(), captureError: jest.fn(), addBreadcrumb: jest.fn() }));
jest.mock('../../../../services/api', () => ({ workoutApi: { getAll: () => mockNet.history() } }));
jest.mock('../../../../offline/sync/workoutSaveKey', () => ({ createWorkoutOnce: () => mockNet.save(), updateWorkoutOnce: async () => ({ data: {} }) }));
jest.mock('../../../../api/workoutBuilderApi', () => ({ workoutBuilderApi: { listMyAssignments: () => mockNet.list(), completeMyAssignment: (id: string, i: any) => mockNet.done(id, i) } }));
jest.mock('../../../../storage/activeWorkoutSession', () => ({ loadActiveWorkoutSession: async () => null }));
import { useWorkoutsToday, workoutOffer } from '../useWorkoutsToday';
import { movementsDial } from '../movements';
import { queueWorkout, releaseQueuedWorkout, pushQueuedWorkouts } from '../../../../offline';
import * as engine from '../../../../offline/sync/sync-engine';
import { __resetDatabaseForTests } from '../../../../offline/database';
import { createIdentityPersistence, purgePersistedQueryCacheForAllUsers, queryClient } from '../../../../services/queryClient';
import { getTodayString } from '../../../../utils/date';

let seed = 11; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const LIFTS = ['bench-press', 'barbell-row', 'overhead-press'];
const rows = LIFTS.map((x, i) => ({ exercise_external_id: x, order: i + 1, sets: 1, reps_or_duration_seconds: 8, weight_lbs: 100, rest_seconds: 60, superset_group_id: null, notes: null }));
let shown: string[] = []; let offers: string[] = [];
function Probe({ again }: { again: number }) {
  const w = useWorkoutsToday('u1', getTodayString(), again);
  const v = movementsDial({ ...w, today: getTodayString() }).value;
  if (shown[shown.length - 1] !== v) shown.push(v);
  const o = workoutOffer(w, getTodayString()).next?.id ?? '-'; if (offers[offers.length - 1] !== o) offers.push(o);
  return null;
}
const NO = () => Object.assign(new Error('no answer'), { code: 'ERR_NETWORK' });
type P = ReturnType<typeof createIdentityPersistence>;
async function round(route: 'engine' | 'finish', tagged: boolean, drainAtKill: number) {
  const today = getTodayString();
  const server = { done: null as any, saved: false }; let signal = 1; // chance that a call gets through
  const call = async (look: () => any) => { await wait(rnd() * 500); if (rnd() > signal) throw NO(); const v = look(); await wait(rnd() * 500); if (rnd() > signal) throw NO(); return { data: v }; };
  const row = (id: string, done: any) => ({ id, client_id: 'u1', scheduled_for: today, completed_at: done ? '2026-05-02T18:00:00Z' : null, completion_payload: done, skipped_at: null, snapshot_source: true, snapshot: { plan_name: id }, workout_plan: { id: 'p', name: id, exercises: [] }, exercises: rows });
  mockNet.history = () => call(() => (server.saved ? [{ id: 'w1', date: today, exercises: [] }] : []));
  mockNet.list = () => call(() => [row('A', server.done), row('B', null)]).then((r) => r.data);
  mockNet.save = () => call(() => { server.saved = true; return { id: 'w1' }; });
  mockNet.done = (_id, input) => call(() => { server.done = server.done ?? input.completion_payload; return row('A', server.done); });
  const step = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
  const run = async <T,>(p: Promise<T>) => { let out!: T; let over = false; void p.then((v) => { out = v; over = true; }); for (let i = 0; i < 200 && !over; i += 1) await step(50); expect(over).toBe(true); return out; };
  queryClient.clear(); await run(purgePersistedQueryCacheForAllUsers()); await run(__resetDatabaseForTests());
  shown = []; offers = []; mockFocused = true;
  let kept: P = createIdentityPersistence('u1'); await run(kept.restore() as Promise<unknown>);
  let again = 0; let view = await render(<Probe again={again} />); await step(4000);
  expect(shown[shown.length - 1]).toBe('0 of 6');
  // finished: 2 of the 3 of A
  signal = [1, 0.7, 0.4, 0][Math.floor(rnd() * 4)];
  const payload = { exercises: LIFTS.map((n, i) => ({ exerciseName: n, workoutPlanExerciseId: null, sets: [{ status: i < 2 ? 'completed' : 'skipped' }] })) };
  const { buildActiveWorkoutExercises }  = require('../../../../utils/workout/buildActiveWorkout');
  const names = buildActiveWorkoutExercises({ exercises: rows }).map((e: any) => e.exerciseName);
  payload.exercises.forEach((e, i) => { e.exerciseName = names[i]; });
  const exercises = names.slice(0, 2).map((n: string, i: number) => ({ exercise_name: n, sets_completed: 1, ...(tagged ? { plan_assignment_id: 'A', plan_order: i + 1 } : {}) }));
  await run(queueWorkout({ clientKey: 'u1:1', userId: 'u1', payload: { workout_name: 'A', date: today, exercises }, assignment: { assignmentId: 'A', input: { completion_payload: payload } as never } }) as Promise<unknown>);
  void (async () => {
    if (route === 'finish') { try { const r = await mockNet.save(); await (engine as any).settleQueuedWorkout('u1:1', r.data.id); } catch { await releaseQueuedWorkout('u1:1', NO()); } }
    else await releaseQueuedWorkout('u1:1', NO());
  })().catch(() => undefined);
  await step(1200); const from = shown.length - 1;
  const n = Math.floor(rnd() * 6);
  for (let k = 0; k < n; k += 1) {
    const w = rnd();
    if (w < 0.35) void pushQueuedWorkouts().catch(() => undefined);
    else if (w < 0.55) { again += 1; await view.rerender(<Probe again={again} />); }
    else if (w < 0.8) { mockFocused = !mockFocused; await act(async () => { mockVisits.forEach((b) => b()); }); }
    await step(rnd() * 900);
  }
  if (rnd() < 0.8) { // most rounds: the workout goes out, nothing can be read any more, and the app closes at any moment around it
    signal = 1; mockNet.list = async () => { await wait(rnd() * 900); throw NO(); }; mockNet.history = mockNet.list;
    void pushQueuedWorkouts().catch(() => undefined);
    for (let k = 0; k < 160 && !server.done; k += 1) await step(25);
    await step(rnd() * 1800);
  }
  const waiting = (await run(engine.listUnsentCompletions('u1'))).length;
  const live = shown.slice(from);
  // the phone closes the app, at any moment; what is in the file stays
  signal = 0; kept.retire(); if (rnd() < drainAtKill) await run(kept.drain({ timeoutMs: 2000 }) as Promise<unknown>);
  await view.unmount(); await step(3000); queryClient.clear(); mockFocused = true;
  shown = []; offers = [];
  kept = createIdentityPersistence('u1'); await run(kept.restore() as Promise<unknown>);
  const file = ((queryClient.getQueryData(['assignments', 'me']) as any[]) ?? []).some((x) => x.completed_at) ? 'list done' : 'list open';
  view = await render(<Probe again={0} />); await step(4000);
  const reopened = [...shown];
  // the signal comes back
  mockNet.list = () => call(() => [row('A', server.done), row('B', null)]).then((r) => r.data); mockNet.history = () => call(() => (server.saved ? [{ id: 'w1', date: today, exercises: [] }] : []));
  signal = 0.6; for (let k = 0; k < 6; k += 1) { if (rnd() < 0.5) void pushQueuedWorkouts().catch(() => undefined); again += 1; await view.rerender(<Probe again={again} />); await step(rnd() * 1500); }
  signal = 1; void pushQueuedWorkouts().catch(() => undefined); again += 1; await view.rerender(<Probe again={again} />); await step(4000); again += 1; await view.rerender(<Probe again={again} />); await step(4000);
  const back = [...shown]; await view.unmount(); kept.retire(); await step(3000);
  return { live, reopened, back, off: [...offers], state: `${waiting ? 'waiting' : 'sent'}, ${file}` };
}
beforeEach(() => { jest.useFakeTimers({ now: new Date(2026, 4, 2, 12, 0, 0) }); });
afterEach(() => { jest.useRealTimers(); });
const N = Number(process.env.LS_N ?? 80);
it.each([['engine', true, 0, false], ['finish', true, 0, false], ['finish', true, 1, false], ['engine', false, 0, false], ['engine', true, 0, true]] as const)('KEPT %s tagged=%s drain=%s blind=%s', async (route, tagged, drain, blind) => {
  const spy = blind ? jest.spyOn(engine, 'listSentAssignments').mockImplementation(async () => []) : null;
  const out: Record<string, number> = {}; const bad: string[] = [];
  const add = (k: string) => { out[k] = (out[k] ?? 0) + 1; };
  for (let k = 0; k < N; k += 1) {
    const r = await round(route, tagged, drain);
    if (r.live.some((v) => v !== '2 of 6')) { add('live wrong'); bad.push(`live ${r.live.join('>')}`); }
    add(`${r.state} -> ${r.reopened[r.reopened.length - 1]}`); if (r.reopened.some((v) => v !== '2 of 6' && v !== '\u2014')) { add('REOPENED WRONG'); }
    if (r.back.some((v) => v !== '2 of 6' && v !== '\u2014')) { add('wrong number after reopening'); bad.push(`back ${r.back.join('>')}`); }
    if (r.back[r.back.length - 1] !== '2 of 6') { add('end not 2 of 6'); bad.push(`end ${r.back.join('>')}`); }
    if (r.off.includes('A')) { add('offered A again'); }
  }
  spy?.mockRestore(); say('KEPT', route, 'tagged', tagged, 'drain', drain, 'blind', blind, JSON.stringify(out), bad.slice(0, 5));
}, 500000);
