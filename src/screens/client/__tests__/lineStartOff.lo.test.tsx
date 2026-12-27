/** LO seat, growth-project-mobile#1321 round 1: with the switch off Train and the workout's page draw and open exactly what they did at 444ce76c (harness: clientFreshRead.test.tsx). */
import React from 'react';
import { AppState } from 'react-native';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const mockNavigate = jest.fn();
let mockFocused = true;
let mockAssignmentId = 'wed';
const mockVisits = new Set<() => void>();
jest.mock('@react-navigation/native', () => {
  const R = jest.requireActual('react');
  const navigate = (...a: unknown[]) => mockNavigate(...a);
  const navigation = { navigate, setParams: jest.fn(), addListener: () => () => undefined, getParent: () => ({ navigate }) };
  return {
    ...jest.requireActual('@react-navigation/native'),
    useNavigation: () => navigation,
    useRoute: () => ({ params: { assignmentId: mockAssignmentId } }),
    // Focus as React Navigation runs it: the effect runs while focused, again on each return, and cleans up on leaving.
    useFocusEffect: (cb: () => void | (() => void)) => {
      const [visit, setVisit] = R.useState(0);
      R.useEffect(() => {
        const bump = () => setVisit((n: number) => n + 1);
        mockVisits.add(bump);
        return () => { mockVisits.delete(bump); };
      }, []);
      R.useEffect(() => (mockFocused ? cb() : undefined), [cb, visit]);
    },
  };
});
jest.mock('../../../config/featureFlags', () => ({
  featureFlags: { ...jest.requireActual('../../../config/featureFlags').featureFlags, clientTrainV2: true, romanChat: false, clientTutorial: false },
}));
const mockUser = { id: 'client-a', role: 'client', coach_id: 'coach' };
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => false }));
jest.mock('../../../components/coachless/JoinCoachState', () => ({ useClientNeedsCoach: () => false }));
jest.mock('../../../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: [{ coach_id: 'coach', name: 'Sam Rivera' }] }) }));
jest.mock('../../../services/api', () => ({
  __esModule: true, default: { get: () => new Promise(() => undefined) },
  workoutApi: { getRoutines: async () => ({ data: [] }), getAll: async () => ({ data: [] }) },
}));
const mockOne = jest.fn();
const mockList = jest.fn();
jest.mock('../../../api/workoutBuilderApi', () => ({
  workoutBuilderApi: { getMyAssignment: (id: string) => mockOne(id), listMyAssignments: () => mockList(), updateMyAssignment: jest.fn() },
}));
jest.mock('../../../offline', () => ({
  countQueuedWorkouts: async () => 0, pushQueuedWorkouts: async () => undefined, workoutSyncEvents: { on: jest.fn(), off: jest.fn() },
}));
jest.mock('../../../components/workout/RefusedWorkoutCard', () => () => null);
jest.mock('../../../components/tutorial/PlanExplanationCard', () => () => null);
jest.mock('../learn/CourseBanner', () => () => null);
jest.mock('../../../components/FadeInView', () => ({ children }: { children: React.ReactNode }) => children);
jest.mock('../../../ui/haptics/haptics.service', () => ({
  HapticService: { selection: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), success: jest.fn() },
}));
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1, useFonts: () => [true] }));

import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from '../../../services/queryClient';
import { saveActiveWorkoutSession } from '../../../storage/activeWorkoutSession';
import { routineSessionExercises } from '../../../utils/workout/workoutLogging';
import DetailNow from '../WorkoutAssignmentDetailScreen';
import TrainNow from '../WorkoutScreen';
import DetailWas from '../WorkoutAssignmentDetailScreen.base';
import TrainWas from '../WorkoutScreen.base';
import { LINE_PAGES } from '../active-workout/line/lineSwitch';
import { summaryHidesTabBar } from '../../../navigation/workoutSummaryTabBar';

const WED = '2026-11-25';
const row = (order: number, id: string, extra: Record<string, unknown> = {}) => ({
  exercise_external_id: id, order, sets: 4, reps_or_duration_seconds: 5, unit: 'reps', weight_lbs: 185, rest_seconds: 90,
  superset_group_id: null, notes: null, ...extra,
});
const day = (id: string, date: string, name: string, exercises: unknown[], extra: Record<string, unknown> = {}) => ({
  id, workout_plan_id: `p-${id}`, client_id: 'client-a', assigned_by_coach_id: 'coach', scheduled_for: `${date}T00:00:00.000Z`,
  completed_at: null, skipped_at: null, post_rpe: null, post_notes: null, snapshot_source: true, roman_adjusted_sets: [],
  snapshot: { plan_name: name, plan_type: 'strength' },
  workout_plan: { id: `p-${id}`, name, type: 'strength', duration_estimate_minutes: 50, exercises: [] }, exercises, ...extra,
});
type Day = ReturnType<typeof day>;
const SQUAT = 'barbell-back-squat';
/** The day as it was first read, and as the coach changed it since: another exercise, another count. */
const was = (id = 'wed', date = WED, extra = {}) => day(id, date, 'Full body A', [row(1, SQUAT), row(2, 'push-up', { weight_lbs: null })], extra);
const now = (id = 'wed', date = WED, extra = {}) => day(id, date, 'Full body A', [row(1, SQUAT, { sets: 3 }), row(2, 'pull-up', { weight_lbs: null })], extra);

/** The pretend server: what it holds, how long an answer takes, and how it fails. */
const server: { rows: Day[]; delay: number; silent: boolean; error: unknown } = { rows: [], delay: 0, silent: false, error: null };
const refusal = (status: number) => ({ response: { status } });
const NO_CONNECTION = { isAxiosError: true, message: 'Network Error' };
const answer = (value: () => unknown) => new Promise((resolve, reject) => {
  if (server.silent) return;
  setTimeout(() => {
    if (server.error) { reject(server.error); return; }
    try { resolve(value()); } catch (e) { reject(e); }
  }, server.delay);
});
const pass = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const wrap = (node: React.ReactElement) => render(<QueryClientProvider client={queryClient}>{node}</QueryClientProvider>);

/** What the phone holds of an earlier read, a minute old. */
const phoneHas = (rows: Day[]) => {
  queryClient.setQueryData(['assignments', 'me'], rows, { updatedAt: Date.now() - 60_000 });
  rows.forEach((r) => queryClient.setQueryData(['assignments', r.id], r, { updatedAt: Date.now() - 60_000 }));
};
let appState: Array<(s: string) => void> = [];
const leave = () => act(async () => { mockFocused = false; mockVisits.forEach((v) => v()); await jest.advanceTimersByTimeAsync(1); });
const comeBack = () => act(async () => { mockFocused = true; mockVisits.forEach((v) => v()); await jest.advanceTimersByTimeAsync(1); });
const appToFront = () => act(async () => { appState.forEach((l) => l('active')); await jest.advanceTimersByTimeAsync(1); });

type Params = { exercises: string; assignmentId?: string; routineName?: string; resume?: boolean; logDay?: string };
/** The params of every workout opened so far, by any of the three doors. */
const opened = (): Params[] => mockNavigate.mock.calls.flatMap(([, p]) => (p?.exercises ? [p] : p?.screen === 'ActiveWorkout' ? [p.params] : []));
const seeds = (p: Params) => JSON.parse(p.exercises).map((e: { exerciseId: string; sets: number }) => `${e.exerciseId} ${e.sets}`);
const OLD = [`${SQUAT} 4`, 'push-up 4'];
const NEW = [`${SQUAT} 3`, 'pull-up 4'];
const GONE = 'This workout is no longer on your plan.';

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(`${WED}T12:00:00`) });
  mockNavigate.mockReset();
  mockFocused = true;
  mockAssignmentId = 'wed';
  appState = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
    appState.push(handler as (s: string) => void);
    return { remove: () => { appState = appState.filter((l) => l !== handler); } } as ReturnType<typeof AppState.addEventListener>;
  });
  Object.assign(server, { rows: [now()], delay: 0, silent: false, error: null });
  mockList.mockReset().mockImplementation(() => answer(() => server.rows));
  mockOne.mockReset().mockImplementation((id: string) => answer(() => {
    const found = server.rows.find((r) => r.id === id);
    if (!found) throw refusal(404);
    return { data: found };
  }));
  await AsyncStorage.clear();
});
afterEach(async () => {
  await cleanup();
  queryClient.clear();
  jest.useRealTimers();
  jest.restoreAllMocks();
});


const changed = { coach_changes: { by: 'coach', note_by: 'coach', rows: [{ order: 1, was: { sets: 4 } }, { order: 2, added: true }], removed: [SQUAT] }, client_note: 'Easy today.' };
const begun = async (list: Day) => {
  const seedsOf = (list.exercises as Array<{ exercise_external_id: string; sets: number; reps_or_duration_seconds: number }>).map((e, n) => ({ exerciseId: e.exercise_external_id, exerciseName: `Begun ${n}`, sets: e.sets, reps: e.reps_or_duration_seconds, restSec: 90, weightLbs: 185, planOrder: n + 1 }));
  const exercisesJson = JSON.stringify(seedsOf);
  const sessionExercises = routineSessionExercises(exercisesJson);
  sessionExercises[0].sets[0].completed = true;
  await saveActiveWorkoutSession(mockUser.id, { routineName: 'Full body A', exercisesJson, sessionExercises, startedAtMs: Date.now(), assignmentId: 'wed', idempotencyKey: 'k' });
};
const CASES: Array<[string, () => void | Promise<void>]> = [
  ['open', () => { server.rows = [was('wed', WED, { client_note: 'Easy today.' })]; }],
  ['changed by the coach', () => { server.rows = [now('wed', WED, changed)]; }],
  ['one exercise', () => { server.rows = [day('wed', WED, 'Full body A', [row(1, SQUAT)])]; }],
  ['no exercises', () => { server.rows = [day('wed', WED, 'Full body A', [])]; }],
  ['a missed day too', () => { server.rows = [was('mon', '2026-11-23'), was()]; }],
  ['done', () => { server.rows = [was('wed', WED, { completed_at: `${WED}T10:00:00.000Z`, post_rpe: 6 })]; }],
  ['skipped', () => { server.rows = [was('wed', WED, { skipped_at: `${WED}T10:00:00.000Z` })]; }],
  ['under way', async () => { server.rows = [was()]; await begun(was()); }],
  ['under way, changed since', async () => { server.rows = [now()]; await begun(was()); }],
  ['gone', () => { server.rows = []; }],
  ['no connection', () => { server.error = NO_CONNECTION; }],
  ['it reads', () => { server.silent = true; }],
  ['read again', () => { phoneHas([was()]); server.delay = 1000; }],
];
const PAGES: Array<[string, () => React.ReactElement, () => React.ReactElement, string[]]> = [
  ['Train', () => <TrainNow />, () => <TrainWas />, ['train-start', 'missed-log']],
  ['the workout\'s page', () => <DetailNow />, () => <DetailWas />, ['assignment-start', 'assignment-retry']],
];
it('the switch is off, and the tab bar stays', () => {
  expect([LINE_PAGES, summaryHidesTabBar({ name: 'WorkoutTab', state: { index: 0, routes: [{ name: 'WorkoutAssignmentDetail' }] } })]).toEqual([false, false]);
});
describe.each(PAGES)('%s', (_page, head, base, buttons) => {
  it.each(CASES)('%s', async (_case, given) => {
    const walk = async (page: () => React.ReactElement) => {
      jest.setSystemTime(new Date(`${WED}T12:00:00`));
      Object.assign(server, { rows: [], delay: 0, silent: false, error: null });
      await AsyncStorage.clear();
      queryClient.clear();
      mockNavigate.mockClear();
      mockOne.mockClear();
      mockList.mockClear();
      await given();
      const view = await wrap(page());
      const drawn: string[] = [];
      const look = () => {
        const control: unknown[] = [];
        drawn.push(JSON.stringify(view.toJSON(), (key, value) => {
          if (key !== 'refreshControl' || !value) return value;
          const { refreshing, tintColor, colors } = value.props;
          control.push([refreshing, String(tintColor), colors]);
          return undefined;
        }).replace(/"(nativeID|id)":"[^"]*"/g, '') + JSON.stringify(control));
      };
      look();
      await pass(5);
      look();
      for (const button of buttons) {
        const one = view.queryByTestId(button);
        if (one) { await fireEvent.press(one); await pass(1); look(); await pass(2500); look(); }
      }
      await pass(20_000);
      look();
      const calls = JSON.stringify([mockNavigate.mock.calls, mockOne.mock.calls, mockList.mock.calls.length]);
      await view.unmount();
      return { drawn, calls };
    };
    const before = await walk(base);
    const after = await walk(head);
    expect(before.drawn[1].length).toBeGreaterThan(200);
    expect(after.calls).toBe(before.calls);
    expect(after.drawn).toEqual(before.drawn);
  }, 30_000);
});
