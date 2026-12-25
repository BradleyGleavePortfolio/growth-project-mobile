/** LO attack: the live workout of this change beside the one under it, the same taps on both. */
import React from 'react';
import { Alert, AppState, Dimensions, StyleSheet, type AppStateStatus, type TextStyle, type ViewStyle } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('../../../config/featureFlags', () => ({ featureFlags: { romanChat: false, shareSheetV2: false, clientTrainV2: false } }));
const mockUser = { id: 'client-a', role: 'student', coach_id: 'sam' };
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../../components/coachless/JoinCoachState', () => ({ useClientNeedsCoach: () => false }));
let mockParams: Record<string, unknown> = {};
const mockNavigation = { navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), setParams: jest.fn(), addListener: () => () => undefined };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'), useNavigation: () => mockNavigation, useRoute: () => ({ params: mockParams }),
}));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../storage/activeWorkoutSession', () => ({
  loadActiveWorkoutSession: async () => null, saveActiveWorkoutSession: async () => undefined, clearActiveWorkoutSession: async () => undefined,
}));
const mockHaptic = jest.fn();
jest.mock('../../../ui/haptics/haptics.service', () => ({
  HapticService: new Proxy({}, { get: (_t, kind: string) => () => mockHaptic(kind) }),
}));
jest.mock('../../../db/workoutDb', () => ({ getAllExercises: async () => [{ id: 'chin', name: 'Chin-up', muscle: 'back', equipment: 'bar' }] }));
jest.mock('../../../hooks/useApi', () => ({ useCreateWorkout: () => ({ isPending: false, mutate: jest.fn() }) }));
jest.mock('../../../api/workoutBuilderApi', () => ({ workoutBuilderApi: { completeMyAssignment: jest.fn(async () => ({})), listMyAssignments: async () => [] } }));
jest.mock('../../../offline', () => ({
  queueWorkout: async () => ({ id: 'q', alreadySynced: false }), settleQueuedWorkout: async () => undefined, releaseQueuedWorkout: async () => undefined,
  triggerSync: async () => undefined, workoutSyncEvents: { on: jest.fn(), off: jest.fn() },
}));
jest.mock('../../../services/api', () => ({
  __esModule: true, default: { get: async () => { throw { response: { status: 404 } }; } }, workoutApi: { getAll: async () => ({ data: [] }) },
}));
const mockCancel = jest.fn();
const mockSchedule = jest.fn(async (_n: { trigger: { seconds: number } }) => 'rest-1');
jest.mock('expo-notifications', () => ({
  ...jest.requireActual('expo-notifications'), getPermissionsAsync: async () => ({ status: 'granted' }), cancelScheduledNotificationAsync: async () => { mockCancel(); },
  scheduleNotificationAsync: (n: { trigger: { seconds: number } }) => mockSchedule(n), SchedulableTriggerInputTypes: { TIME_INTERVAL: 'timeInterval' },
}));

import { onPhone, type Part } from '../../../testSupport/phoneScreen';
import { layout, lightTokens as sc, radius } from '../../../theme/tokens';
import { buildActiveWorkoutExercises } from '../../../utils/workout/buildActiveWorkout';
import ActiveWorkoutScreen from '../ActiveWorkoutScreen';
import ActiveWorkoutScreenBase from '../ActiveWorkoutScreenBase';
import { WorkoutBar } from '../workouts/workoutStyleC';
import { WorkoutBar as WorkoutBarBase } from '../workouts/workoutStyleCBase';


type View = Awaited<ReturnType<typeof render>>;
type Flat = ViewStyle & TextStyle;
const flat = (node: { props: { style?: unknown } }) => (StyleSheet.flatten(node.props.style as Flat) ?? {}) as Flat;
const HIDDEN = { includeHiddenElements: true };
let qc: QueryClient;
let listeners: Array<(state: AppStateStatus) => void> = [];
const START = new Date('2026-12-02T10:00:00');
const row = (id: string, order: number, rest: number | null, group: string | null) => ({
  exercise_external_id: `own-${id}`, order, sets: 3, reps_or_duration_seconds: 8, unit: 'reps', weight_lbs: 50, rest_seconds: rest, superset_group_id: group, notes: null,
});
const open = async (Page: React.ComponentType, rows: unknown[]): Promise<View> => {
  jest.setSystemTime(START);
  mockParams = { routineName: 'Full body A', assignmentId: 'wed', exercises: JSON.stringify(buildActiveWorkoutExercises({ exercises: rows as never } as never).map((e, i) => ({ ...e, exerciseName: `Move ${i + 1}` }))) };
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const view = await render(<QueryClientProvider client={qc}><Page /></QueryClientProvider>);
  await waitFor(() => expect(view.getByTestId('set-row-0-0')).toBeTruthy());
  return view;
};
const wait = (seconds: number) => act(async () => { await jest.advanceTimersByTimeAsync(Math.round(seconds * 1000)); });
const app = (state: AppStateStatus) => act(async () => { [...listeners].forEach((l) => l(state)); await jest.advanceTimersByTimeAsync(0); });
const secs = (text: string) => text.split(':').reduce((n, part) => n * 60 + Number(part), 0);
const ring = (view: View): number => {
  const [fill, whole] = [view.getByTestId('rest-ring-left', HIDDEN).props.strokeDasharray].flat(2).join(' ').split(/[ ,]+/).map(Number);
  return fill / whole;
};
const shown = (view: View): string | null => {
  const box = view.queryByTestId('rest-timer');
  if (!box) return null;
  const flatText = (n: unknown): string => (typeof n === 'string' ? n : ((n as { children?: unknown[] }).children ?? []).map(flatText).join(''));
  return within(box).getAllByText(/\d+:\s*\d\d/).map(flatText)[0].replace(/\s/g, '');
};
const rnd = (seed: number) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
type Op = [string, number, number];
const plan = (seed: number, n: number, exercises: number): Op[] => {
  const r = rnd(seed);
  const kinds = ['set', 'set', 'set', 'add', 'add', 'skip', 'wait', 'wait', 'wait', 'half', 'lock', 'lock', 'sheet', 'addset', 'inactive', 'type'];
  return Array.from({ length: n }, () => [kinds[Math.floor(r() * kinds.length)], Math.floor(r() * exercises), Math.floor(r() * 60) + 1]);
};
const tapId = (view: View, id: string) => act(async () => { const at = view.queryByTestId(id); if (at) fireEvent.press(at); });
const tapLabel = (view: View, label: string) => act(async () => { const at = view.queryByLabelText(label); if (at) fireEvent.press(at); });
const run = async (Page: React.ComponentType, rows: Array<{ rest_seconds: number | null }>, ops: Op[], withRing: boolean) => {
  jest.clearAllMocks();
  listeners = [];
  const view = await open(Page, rows);
  const log: string[] = [];
  for (const [kind, ex, n] of ops) {
    if (kind === 'set') {
      for (const shut of ['waiting', 'folded']) await tapId(view, `exercise-${shut}-${ex}`);
      await tapId(view, `set-done-${ex}-${n % 3}`);
    }
    else if (kind === 'add') await tapLabel(view, 'Add 30 seconds to rest timer');
    else if (kind === 'skip') await tapLabel(view, 'Skip rest timer');
    else if (kind === 'wait') await wait(n);
    else if (kind === 'half') await wait(n / 7);
    else if (kind === 'lock') { await app('background'); jest.setSystemTime(Date.now() + n * 2000); await app('active'); }
    else if (kind === 'inactive') { await app('inactive'); await wait(1); await app('active'); }
    else if (kind === 'sheet') { await act(async () => { fireEvent.press(view.getByText('Add exercise')); }); await wait(n); await tapLabel(view, 'Close'); }
    else if (kind === 'addset') await act(async () => { const at = view.queryAllByText('Add set')[ex]; if (at) fireEvent.press(at); });
    else if (kind === 'type') await act(async () => { const at = view.queryByTestId(`set-weight-${ex}-${n % 3}`); if (at) fireEvent.changeText(at, String(n)); });
    const time = shown(view);
    if (withRing && time !== null) {
      expect(time).toMatch(/^\d{1,2}:\d\d$/);
      const share = ring(view);
      expect(share > 0 && share <= 1).toBe(true);
      // The whole length the ring says is the coach's rest and some thirties, to the rounding of the text.
      const whole = secs(time) / share;
      expect(rows.some((r) => { const more = (whole - (r.rest_seconds ?? 60)) / 30; return more > -0.02 && Math.abs(more - Math.round(more)) < 0.02; })).toBe(true);
    }
    log.push(JSON.stringify([kind, ex, n, time === null ? null : secs(time), mockHaptic.mock.calls.map((c) => c[0]).join(','),
      mockSchedule.mock.calls.map((c) => c[0].trigger.seconds), mockCancel.mock.calls.length, (Alert.alert as jest.Mock).mock.calls.length,
      view.getByLabelText(/^Workout time/).props.accessibilityLabel, view.getByTestId('live-set-count').props.accessibilityLabel]));
  }
  await view.unmount();
  qc.clear();
  return { log, late: [mockSchedule.mock.calls.length, mockCancel.mock.calls.length] };
};

beforeEach(() => {
  jest.useFakeTimers({ now: START });
  jest.clearAllMocks();
  const size = { width: 390, height: 844, scale: 3, fontScale: 1 };
  Dimensions.set({ window: size, screen: size });
  listeners = [];
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    listeners.push(listener as never);
    return { remove: () => { listeners = listeners.filter((l) => l !== listener); } } as never;
  });
});
afterEach(async () => { await cleanup(); jest.restoreAllMocks(); jest.useRealTimers(); });

const PLAINS = [row('a', 1, 90, null), row('b', 2, 45, null)];
const SUPER = [row('a', 1, 60, 'g'), row('b', 2, 120, 'g')];
it.each([[1, PLAINS], [2, PLAINS], [3, PLAINS], [4, PLAINS], [5, SUPER], [6, SUPER], [7, SUPER], [10, SUPER], [11, PLAINS], [8, [row('a', 1, 5, null), row('b', 2, 600, null)]], [9, [row('a', 1, 5, null), row('b', 2, 600, null)]]] as Array<[number, typeof PLAINS]>)(
  'LO twin, taps %s: the timer, the buzz, the alert of a locked phone and the counts are those of the page before', async (seed, rows) => {
    const ops = plan(seed * 104729, 70, 2);
    const before = await run(ActiveWorkoutScreenBase, rows, ops, false);
    const now = await run(ActiveWorkoutScreen, rows, ops, true);
    expect(before.log.some((l) => /,\d+,"/.test(l))).toBe(true); // a rest was seen
    // eslint-disable-next-line no-console
    console.log(`taps ${seed}: ends with a buzz ${before.log.filter((l) => l.includes('heavyImpact')).length}, alerts planned ${before.late[0]}, taken back ${before.late[1]}`);
    expect(now).toEqual(before);
  }, 240000);

it.each([[5, 1], [5, 3], [90, 0], [90, 41], [600, 7]])('LO: a rest of %s seconds, +30s after %s: every second the number and the ring say the same', async (rest, after) => {
  const view = await open(ActiveWorkoutScreen, [row('a', 1, rest, null)]);
  await tapId(view, 'set-done-0-0');
  let total = rest;
  let left = rest;
  const words: string[] = [];
  for (let at = 0; left > 0; at += 1) {
    if (at === after) { await tapLabel(view, 'Add 30 seconds to rest timer'); total += 30; left += 30; }
    const time = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    expect(shown(view)).toBe(time);
    expect(ring(view)).toBeCloseTo(left / total, 3);
    words.push(time);
    await wait(1);
    left -= 1;
  }
  expect(shown(view)).toBeNull();
  expect(words).toHaveLength(rest + 30);
  expect(mockHaptic.mock.calls.filter(([kind]) => kind === 'heavyImpact')).toHaveLength(1);
  await view.unmount();
}, 240000);

it('LO: the bar of the three pages that had it is the same, prop for prop', async () => {
  for (const props of [{}, { foot: true }]) {
    const now = await render(<WorkoutBar onBack={mockNavigation.goBack} {...props} />);
    const then = await render(<WorkoutBarBase onBack={mockNavigation.goBack} {...props} />);
    expect(JSON.stringify(now.toJSON())).toBe(JSON.stringify(then.toJSON()));
    expect(JSON.stringify(now.toJSON()).length).toBeGreaterThan(400);
  }
});
void flat; void onPhone; void layout; void sc; void radius; type Unused = Part; void (0 as unknown as Unused);
