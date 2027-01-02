/**
 * WORKOUT-C-2-M: the rest as drawn in C2_rest: a forest band in the foot above Finish with a ring that empties, the time
 * left and two pills. The real live workout with its real timer; only the clock, native storage, transport, navigation
 * and notifications are pretended.
 */
import React from 'react';
import { Alert, AppState, Dimensions, StyleSheet, type AppStateStatus, type TextStyle, type ViewStyle } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('../active-workout/line/lineSwitch', () => ({ LINE_PAGES: false })); // the page before "Line by line" (LINE-TESTS-MOVE-M)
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
const mockSchedule = jest.fn(async (_n: { trigger: { seconds: number } }) => 'rest-1');
jest.mock('expo-notifications', () => ({
  ...jest.requireActual('expo-notifications'), getPermissionsAsync: async () => ({ status: 'granted' }), cancelScheduledNotificationAsync: async () => undefined,
  scheduleNotificationAsync: (n: { trigger: { seconds: number } }) => mockSchedule(n), SchedulableTriggerInputTypes: { TIME_INTERVAL: 'timeInterval' },
}));

import { onPhone, type Part } from '../../../testSupport/phoneScreen';
import { layout, lightTokens as sc, radius } from '../../../theme/tokens';
import { buildActiveWorkoutExercises } from '../../../utils/workout/buildActiveWorkout';
import ActiveWorkoutScreen from '../ActiveWorkoutScreen';

type View = Awaited<ReturnType<typeof render>>;
type Flat = ViewStyle & TextStyle;
type Host = { type?: unknown; props: Record<string, unknown>; queryAll: (match: (n: Host) => boolean) => Host[] };
const flat = (node: { props: { style?: unknown } }) => (StyleSheet.flatten(node.props.style as Flat) ?? {}) as Flat;
const HIDDEN = { includeHiddenElements: true };
let qc: QueryClient;
let listeners: Array<(state: AppStateStatus) => void> = [];

const hold = (width: number, height: number, fontScale: number) => {
  const size = { width, height, scale: 3, fontScale };
  Dimensions.set({ window: size, screen: size });
  return { ...size, insets: { top: 20, bottom: 0, left: 0, right: 0 } };
};
/** The live workout with one exercise of three sets, `rest` seconds after each. */
const open = async (rest = 90): Promise<View> => {
  mockParams = { routineName: 'Full body A', assignmentId: 'wed', exercises: JSON.stringify(buildActiveWorkoutExercises({ exercises: [{
    exercise_external_id: 'own-Squat', order: 1, sets: 3, reps_or_duration_seconds: 8, unit: 'reps', weight_lbs: 50, rest_seconds: rest, superset_group_id: null, notes: null,
  }] as never }).map((e) => ({ ...e, exerciseName: 'Squat' }))) };
  const view = await render(<QueryClientProvider client={qc}><ActiveWorkoutScreen /></QueryClientProvider>);
  await waitFor(() => expect(view.getByTestId('set-row-0-0')).toBeTruthy());
  return view;
};
const tick = (view: View, set = 0) => act(async () => { fireEvent.press(view.getByTestId(`set-done-0-${set}`)); });
const press = (view: View, label: string) => act(async () => { fireEvent.press(view.getByLabelText(label)); });
const wait = (seconds: number) => act(async () => { await jest.advanceTimersByTimeAsync(seconds * 1000); });
const app = (state: AppStateStatus) => act(async () => { [...listeners].forEach((l) => l(state)); await jest.advanceTimersByTimeAsync(0); });
/** The phone is locked for so long: no timer of the page runs meanwhile. */
const locked = async (seconds: number) => {
  await app('background');
  jest.setSystemTime(Date.now() + seconds * 1000);
  await app('active');
};
const ADD = 'Add 30 seconds to rest timer';
const SKIP = 'Skip rest timer';
/** The band's words in order, and how much of the ring is left (1 is the whole ring). */
const band = (view: View) => within(view.getByTestId('rest-timer')).getAllByText(/./).map((t) => t.children.join(''));
const ring = (view: View): number => {
  const [fill, whole] = [view.getByTestId('rest-ring-left', HIDDEN).props.strokeDasharray].flat(2).join(' ').split(/[ ,]+/).map(Number);
  expect(whole).toBeCloseTo(2 * Math.PI * 18, 1); // 40 across with a stroke of 4
  return Math.round((fill / whole) * 1000) / 1000;
};

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-12-02T10:00:00') });
  jest.clearAllMocks();
  hold(390, 844, 1);
  listeners = [];
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    listeners.push(listener as never);
    return { remove: () => { listeners = listeners.filter((l) => l !== listener); } } as never;
  });
});
afterEach(async () => { await cleanup(); qc.clear(); jest.restoreAllMocks(); jest.useRealTimers(); });

it('looks as drawn: a forest band in the foot, the time over "Rest", two outlined pills in light words', async () => {
  const view = await open();
  await tick(view);
  const box = within(view.getByTestId('active-workout-footer')).getByTestId('rest-timer');
  expect(flat(box)).toMatchObject({ backgroundColor: sc.surface.forestBand, borderRadius: radius.card, minHeight: 60 });
  expect(band(view)).toEqual(['1:30', 'Rest', '+30s', 'Skip']); // not 01:30
  expect(flat(within(box).getByText('1:30'))).toMatchObject({ fontSize: 22, lineHeight: 28, fontVariant: ['tabular-nums'], color: sc.textOnAccent });
  expect(flat(within(box).getByText('Rest'))).toMatchObject({ fontSize: 13, color: sc.textOnMastheadMuted });
  for (const [label, words] of [[ADD, '+30s'], [SKIP, 'Skip']]) {
    const pill = within(box).getByRole('button', { name: label });
    expect(flat(pill)).toMatchObject({ minHeight: 44, borderRadius: radius.chip, borderWidth: 1, borderColor: sc.surface.forestBandLine });
    expect(flat(pill).backgroundColor).toBeUndefined();
    expect(flat(within(pill).getByText(words)).color).toBe(sc.textOnAccent);
  }
});

it('the ring is whole at the start, empties with the second, takes 30 more with each +30s and is true after the phone was locked', async () => {
  const view = await open();
  await tick(view);
  expect([band(view)[0], ring(view)]).toEqual(['1:30', 1]);
  await wait(30);
  expect([band(view)[0], ring(view)]).toEqual(['1:00', 0.667]);
  await press(view, ADD);
  expect([band(view)[0], ring(view)]).toEqual(['1:30', 0.75]); // 90 of 120
  await locked(60);
  expect([band(view)[0], ring(view)]).toEqual(['0:30', 0.25]);
  await wait(29);
  expect([band(view)[0], ring(view)]).toEqual(['0:01', 0.008]);
  await wait(1);
  expect(view.queryByTestId('rest-timer')).toBeNull();
  expect(mockHaptic.mock.calls.filter(([kind]) => kind === 'heavyImpact')).toHaveLength(1);
  // The next rest begins whole again: the 30 seconds more were for the last one.
  await tick(view, 1);
  expect([band(view)[0], ring(view)]).toEqual(['1:30', 1]);
});

it('a rest of 5 seconds, and one of 10 minutes with +30s ten times', async () => {
  const short = await open(5);
  await tick(short);
  expect([band(short)[0], ring(short)]).toEqual(['0:05', 1]);
  await wait(4);
  expect([band(short)[0], ring(short)]).toEqual(['0:01', 0.2]);
  await wait(1);
  expect(short.queryByTestId('rest-timer')).toBeNull();
  await short.unmount();
  const view = await open(600);
  await tick(view);
  expect(band(view)[0]).toBe('10:00');
  for (let i = 0; i < 10; i += 1) await press(view, ADD);
  expect([band(view)[0], ring(view)]).toEqual(['15:00', 1]);
  await wait(450);
  expect([band(view)[0], ring(view)]).toEqual(['7:30', 0.5]);
});

it('a rest goes on under the sheet of Add exercise, and ends there with its one strong tick', async () => {
  const view = await open();
  const add = () => act(async () => { fireEvent.press(view.getByText('Add exercise')); });
  await tick(view);
  await add();
  await wait(10);
  await press(view, 'Close');
  expect([band(view)[0], ring(view)]).toEqual(['1:20', 0.889]);
  await add();
  await wait(100);
  expect(mockHaptic.mock.calls.filter(([kind]) => kind === 'heavyImpact')).toHaveLength(1);
  await press(view, 'Close');
  expect(view.queryByTestId('rest-timer')).toBeNull();
});

it('the ring: 40 across, a stroke of 4, leaf over the quiet band; a screen reader passes it and is not told each second', async () => {
  const view = await open();
  await tick(view);
  expect(view.queryByTestId('rest-ring')).toBeNull(); // hidden from a screen reader
  const drawn = view.getByTestId('rest-ring', HIDDEN);
  const picture = (drawn as unknown as Host).queryAll((n) => n.type === 'RNSVGSvgView')[0];
  expect([picture.props.bbWidth, picture.props.bbHeight].map(Number)).toEqual([40, 40]);
  const paint = (id: string) => view.getByTestId(id, HIDDEN).props;
  expect([paint('rest-ring-whole').strokeWidth, paint('rest-ring-left').strokeWidth].map(Number)).toEqual([4, 4]);
  const ink = (hex: string) => (parseInt(hex.slice(1), 16) | 0xff000000) >>> 0;
  const stroke = (id: string) => ((paint(id).stroke as { payload: number }).payload >>> 0);
  expect([stroke('rest-ring-whole'), stroke('rest-ring-left')]).toEqual([ink(sc.data.range), ink(sc.data.leaf)]);
  const box = view.getByTestId('rest-timer') as unknown as Host;
  expect([box, ...box.queryAll(() => true)].filter((n) => n.props.accessibilityLiveRegion || n.props['aria-live'] || n.props.accessibilityRole === 'timer')).toEqual([]);
});

it('+30s and Skip keep their tick in the hand, and Skip ends the rest for good', async () => {
  const view = await open();
  await tick(view);
  mockHaptic.mockClear();
  await press(view, ADD);
  expect(mockHaptic.mock.calls).toEqual([['softImpact']]);
  await press(view, SKIP);
  expect(mockHaptic.mock.calls).toEqual([['softImpact'], ['softImpact']]);
  expect(view.queryByTestId('rest-timer')).toBeNull();
  await app('background');
  await wait(300);
  expect(mockSchedule).not.toHaveBeenCalled();
  expect(mockHaptic).toHaveBeenCalledTimes(2);
});

it('on the phone: 12 over Finish, all of it in the band; the pills go under the time on a narrow phone or with large text', async () => {
  const seen: string[] = [];
  for (const [width, height, text] of [[390, 844, 1], [360, 800, 1], [320, 568, 1], [390, 844, 1.3], [360, 800, 1.3], [320, 568, 1.3], [375, 667, 2]]) {
    const phone = hold(width, height, text);
    const view = await open();
    await locked(3700); // the workout is past its first hour
    await tick(view);
    const all = onPhone([view.toJSON() as unknown as Part], phone);
    const box = all.find(({ part }) => part.props.testID === 'rest-timer')!;
    const at = (match: (p: Part) => boolean) => all.slice(all.indexOf(box)).find(({ part }) => match(part))!; // in the band or after it
    const finish = at((p) => p.props.testID === 'finish-workout');
    const time = at((p) => p.type === 'Text' && p.children?.join('') === '1:30');
    const pills = [ADD, SKIP].map((label) => at((p) => p.props.accessibilityLabel === label));
    const parts = [at((p) => p.props.testID === 'rest-ring'), time, at((p) => p.type === 'Text' && p.children?.join('') === 'Rest'), ...pills];
    expect(Math.round(finish.y - box.y - box.height)).toBe(12);
    expect([box.x, width - box.x - box.width, box.height >= 60]).toEqual([24, 24, true]);
    expect(parts.every((p) => p.x >= box.x + 8 && p.x + p.width <= box.x + box.width - 8 && p.y >= box.y + 7 && p.y + p.height <= box.y + box.height - 7)).toBe(true);
    expect(pills.every((p) => p.height >= 44)).toBe(true);
    expect(finish.y + finish.height).toBeLessThanOrEqual(height);
    // The workout's clock is whole in the bar: beside Back, on one line, to the page's gutter.
    const [back, clock] = [(p: Part) => p.props.accessibilityLabel === 'Leave workout', (p: Part) => /^Workout time 1:01:4\d$/.test(String(p.props.accessibilityLabel))]
      .map((match) => all.find(({ part }) => match(part))!);
    expect([clock.x >= back.x + back.width, Math.round(clock.x + clock.width), Math.round(clock.height)]).toEqual([true, width - layout.gutter, Math.round(22 * text)]);
    // With the keyboard up (260) or without, tab bar and all, two boxes of "Exercise notes" have room over the band.
    const notes = all.find(({ part }) => part.props.placeholder === 'Exercise notes')!;
    const bar = all.find(({ part }) => part.props.testID === 'workout-bar')!;
    expect(Math.min(box.y - 49, height - 260) - bar.y - bar.height).toBeGreaterThan(2 * notes.height);
    const under = pills[0].y >= time.y + time.height;
    expect(pills[1].x).toBeGreaterThanOrEqual(pills[0].x + pills[0].width + 8); // beside each other, never as one
    seen.push(`${width} at ${text}: ${under ? 'under' : 'beside'}`);
    await view.unmount();
    qc.clear();
  }
  expect(seen).toEqual(['390 at 1: beside', '360 at 1: beside', '320 at 1: under', '390 at 1.3: under', '360 at 1.3: under', '320 at 1.3: under', '375 at 2: under']);
}, 120000);
