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


const layoutOf = async (Page: React.ComponentType, width: number, height: number, fontScale: number, rest: number) => {
  const size = { width, height, scale: 2, fontScale };
  Dimensions.set({ window: size, screen: size });
  const view = await open(Page, [row('a', 1, rest, null), row('b', 2, 45, null)]);
  await tapId(view, 'set-done-0-0');
  const all = onPhone([view.toJSON() as unknown as Part], { ...size, insets: { top: 20, bottom: 0, left: 0, right: 0 } });
  await view.unmount();
  qc.clear();
  const box = all.find(({ part }) => part.props.testID === 'rest-timer')!;
  const scroll = all.find(({ part }) => part.props.testID === 'active-workout-scroll')!;
  const words = all.slice(all.indexOf(box)).filter(({ part }) => part.type === 'Text').slice(0, 4);
  return { box, scroll, words };
};
it.each([[360, 800, 1.1], [360, 800, 1.15], [375, 667, 1.12], [375, 667, 1.15], [390, 844, 1.12], [430, 932, 1.15], [360, 800, 1.16], [359, 640, 1]])('LO: the band just before it breaks, %s by %s, text %s, 10 minutes: no word on another, each on one line', async (width, height, fontScale) => {
  const { box, words } = await layoutOf(ActiveWorkoutScreen, width, height, fontScale, 600);
  expect(words.map((w) => w.part.children?.join(''))).toEqual(['10:00', 'Rest', '+30s', 'Skip']);
  // eslint-disable-next-line no-console
  console.log(`${width} at ${fontScale}: ` + words.map((w) => `${w.part.children?.join('')} ${w.x.toFixed(1)},${w.y.toFixed(1)} ${w.width.toFixed(1)}x${w.height.toFixed(1)}`).join(' | '));
  const lines = [28, 16, 20, 20];
  words.forEach((w, i) => {
    expect(Math.abs(w.height - lines[i] * fontScale)).toBeLessThan(1.5);
    expect([w.x >= box.x + 10, w.x + w.width <= box.x + box.width - 10]).toEqual([true, true]);
    words.forEach((o) => { if (o !== w) expect(o.x >= w.x + w.width || w.x >= o.x + o.width || o.y >= w.y + w.height - 0.6 || w.y >= o.y + o.height - 0.6).toBe(true); });
  });
}, 120000);
it('LO: how much of the workout is in sight in a rest, before and now', async () => {
  const seen: string[] = [];
  for (const [width, height, fontScale] of [[390, 844, 1], [375, 667, 1], [320, 568, 1], [360, 800, 1.3], [320, 568, 1.3], [375, 667, 2]]) {
    const then = await layoutOf(ActiveWorkoutScreenBase, width, height, fontScale, 90);
    const now = await layoutOf(ActiveWorkoutScreen, width, height, fontScale, 90);
    seen.push(`${width}x${height} at ${fontScale}: before ${Math.round(then.scroll.height)}, now ${Math.round(now.scroll.height)} (less a tab bar of 49)`);
    expect(now.scroll.height - 49).toBeGreaterThan(130);
  }
  // eslint-disable-next-line no-console
  console.log(seen.join('\n'));
}, 240000);
void AppState; void WorkoutBar; void WorkoutBarBase; void secs; void ring; void plan; void run; void wait; void app; void tapLabel; void flat; void layout; void sc; void radius; void mockHaptic;
