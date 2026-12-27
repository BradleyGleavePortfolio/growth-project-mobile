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
jest.mock('../../../../storage/activeWorkoutSession', () => ({ loadActiveWorkoutSession: () => mockNet.active() }));
import { useWorkoutsToday, workoutOffer } from '../useWorkoutsToday';
import { movementsDial } from '../movements';
import { queueWorkout, releaseQueuedWorkout, pushQueuedWorkouts } from '../../../../offline';
import * as engine from '../../../../offline/sync/sync-engine';
import { __resetDatabaseForTests } from '../../../../offline/database';
import { createIdentityPersistence, purgePersistedQueryCacheForAllUsers, queryClient } from '../../../../services/queryClient';
import { getTodayString } from '../../../../utils/date';


const rowsOf = (n: number) => ['bench-press', 'barbell-row', 'overhead-press', 'lat-pulldown'].slice(0, n).map((x, i) => ({ exercise_external_id: x, order: i + 1, sets: 1, reps_or_duration_seconds: 8, weight_lbs: 100, rest_seconds: 60, superset_group_id: null, notes: null }));
const row = (id: string, day: string, n = 3, more = {}) => ({ id, client_id: 'u1', scheduled_for: day, completed_at: null, completion_payload: null, skipped_at: null, snapshot_source: true, snapshot: { plan_name: id }, workout_plan: { id: 'p', name: id, exercises: [] }, exercises: rowsOf(n), ...more });
const { buildActiveWorkoutExercises } = require('../../../../utils/workout/buildActiveWorkout');
const names = (n: number): string[] => buildActiveWorkoutExercises({ exercises: rowsOf(n) }).map((e: any) => e.exerciseName);
const NO = () => Object.assign(new Error('no answer'), { code: 'ERR_NETWORK' });
let now = '';
function Probe({ again = 0, who = 'u1' }: { again?: number; who?: string }) {
  const w = useWorkoutsToday(who, getTodayString(), again);
  now = `${getTodayString()} ${movementsDial({ ...w, today: getTodayString() }).value} next=${workoutOffer(w, getTodayString()).next?.id ?? '-'}`;
  return null;
}
const step = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const LIST = ['assignments', 'me'];
const offline = () => { mockNet.history = async () => { throw NO(); }; mockNet.list = async () => { throw NO(); }; mockNet.save = async () => { throw NO(); }; mockNet.done = async () => { throw NO(); }; };
const online = (list: any[]) => { mockNet.history = async () => ({ data: [] }); mockNet.list = async () => list; };
const queueA = async (day: string) => {
  const payload = { exercises: names(3).map((n, i) => ({ exerciseName: n, workoutPlanExerciseId: null, sets: [{ status: i < 2 ? 'completed' : 'skipped' }] })) };
  await queueWorkout({ clientKey: 'u1:1', userId: 'u1', payload: { workout_name: 'A', date: day, exercises: names(3).slice(0, 2).map((n, i) => ({ exercise_name: n, sets_completed: 1, plan_assignment_id: 'A', plan_order: i + 1 })) } as never, assignment: { assignmentId: 'A', input: { completion_payload: payload } as never } });
  await releaseQueuedWorkout('u1:1', NO());
};
const at = (iso: string) => jest.setSystemTime(new Date(iso));
const real = Intl.DateTimeFormat.prototype.resolvedOptions; const zone = (z: string) => { Intl.DateTimeFormat.prototype.resolvedOptions = function r(this: Intl.DateTimeFormat) { return { ...real.call(this), timeZone: z }; }; };
beforeEach(async () => { jest.useFakeTimers({ now: new Date(2026, 4, 2, 12, 0, 0) }); queryClient.clear(); mockNet.active = async () => null; mockFocused = true; await __resetDatabaseForTests(); });
afterEach(() => { jest.useRealTimers(); Intl.DateTimeFormat.prototype.resolvedOptions = real; });

it('T1 T2 midnight', async () => {
  jest.setSystemTime(new Date(2026, 4, 2, 23, 50));
  online([row('A', '2026-05-02'), row('N', '2026-05-03', 4)]);
  let v = await render(<Probe />); await step(2000); say('T1 before', now);
  offline(); await queueA('2026-05-02'); await step(1000); await v.rerender(<Probe again={1} />); await step(2000); say('T1 finished', now);
  await act(async () => { jest.setSystemTime(new Date(2026, 4, 3, 0, 5)); }); await v.rerender(<Probe again={2} />); await step(2000); say('T2 open over midnight, no signal', now);
  mockNet.save = async () => ({ data: { id: 'w1' } }); mockNet.done = async (_i, input) => ({ data: { completed_at: new Date().toISOString(), completion_payload: input.completion_payload } });
  await act(async () => { await pushQueuedWorkouts(); }); await step(2000);
  const st = queryClient.getQueryState(LIST)!; say('T2 sent after midnight', now, 'kept A done', !!(st.data as any[])[0].completed_at, 'read at', new Date(st.dataUpdatedAt).toString().slice(0, 21));
  await v.unmount(); v = await render(<Probe />); await step(2000); say('T1 opened after midnight, no signal', now); await v.unmount();
});
it('T3 zones', async () => {
  for (const [from, to, iso, later] of [['Asia/Tokyo', 'America/Los_Angeles', '2026-05-02T23:00:00Z', '2026-05-02T23:30:00Z'], ['America/Los_Angeles', 'Asia/Tokyo', '2026-05-03T03:00:00Z', '2026-05-03T03:30:00Z'], ['America/Los_Angeles', 'America/New_York', '2026-05-03T06:30:00Z', '2026-05-03T06:50:00Z']]) {
    zone(from); at(iso); queryClient.clear();
    online([row('D2', '2026-05-02', 3), row('D3', '2026-05-03', 4)]);
    let v = await render(<Probe />); await step(2000); const a = now; await v.unmount();
    zone(to); at(later); offline(); v = await render(<Probe />); await step(2000); say('T3', from, a, '->', to, now); await v.unmount();
  }
});
it('T4 the coach changed the list', async () => {
  const today = '2026-05-02';
  online([row('A', today, 3)]); let v = await render(<Probe />); await step(2000); const a = now;
  await queueA(today); online([row('A', today, 4)]); await v.rerender(<Probe again={1} />); await step(2000); const b = now; await v.unmount();
  offline(); v = await render(<Probe />); await step(2000); say('T4 plan grew from 3 to 4 while the finish waits:', a, '|', b, '| opened with no signal', now); await v.unmount();
  online([row('B', today, 4)]); v = await render(<Probe />); await step(2000); const c = now; await v.unmount(); offline(); v = await render(<Probe />); await step(2000); say('T4 coach took A away and gave B:', c, '| no signal', now); await v.unmount();
});
it('T6 other person, late answers', async () => {
  let answer!: (l: any[]) => void; mockNet.history = async () => ({ data: [] }); mockNet.list = () => new Promise((r) => { answer = r; });
  let v = await render(<Probe />); await step(500); await v.unmount(); queryClient.clear(); await act(async () => { answer([row('A', '2026-05-02')]); }); await step(500);
  say('T6 answer after the page is gone: kept', JSON.stringify(queryClient.getQueryData(LIST) ?? null));
  v = await render(<Probe />); await step(500); const first = answer; offline(); await v.rerender(<Probe who="u2" />); await act(async () => { first([row('A', '2026-05-02')]); }); await step(1500);
  say('T6 the person changed under Home:', now, 'kept', JSON.stringify(queryClient.getQueryData(LIST) ?? null)); await v.unmount();
  queryClient.setQueryData(LIST, [row('A', '2026-05-02'), row('B', '2026-05-02', 3, { client_id: 'u2' })]); v = await render(<Probe who="u2" />); await step(1500); say('T6 mixed list', now); await v.unmount();
  queryClient.setQueryData(LIST, { items: [] } as never); v = await render(<Probe />); await step(1500); say('T6 not a list', now); await v.unmount();
});
it('T7 an older answer of Home after the finish', async () => {
  const today = '2026-05-02'; online([row('A', today)]); let v = await render(<Probe />); await step(2000);
  let answer!: (l: any[]) => void; mockNet.list = () => new Promise((r) => { answer = r; });
  await v.rerender(<Probe again={1} />); await step(100);
  await queueWorkout({ clientKey: 'u1:1', userId: 'u1', payload: { workout_name: 'A', date: today, exercises: [{ exercise_name: names(3)[0], sets_completed: 1, plan_assignment_id: 'A', plan_order: 1 }] } as never, assignment: { assignmentId: 'A', input: { completion_payload: { exercises: names(3).map((n) => ({ exerciseName: n, sets: [{ status: 'completed' }] })) } } as never } });
  mockNet.done = async (_i, input) => ({ data: { completed_at: 'x', completion_payload: input.completion_payload } });
  await act(async () => { await (engine as any).settleQueuedWorkout('u1:1', 'w1'); }); await step(1000);
  const s1 = queryClient.getQueryState(LIST)!; say('T7 after the finish', now, !!(s1.data as any[])[0].completed_at, 'out of date', s1.isInvalidated);
  await act(async () => { answer([row('A', today)]); }); await step(1000);
  const s2 = queryClient.getQueryState(LIST)!; say('T7 after the older answer', now, !!(s2.data as any[])[0].completed_at, 'out of date', s2.isInvalidated); await v.unmount();
  offline(); v = await render(<Probe />); await step(2000); say('T7 opened with no signal', now); await v.unmount();
});
