/** LS round 1 attack on the rest band of WORKOUT-C-2-M. */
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
const mockSchedule = jest.fn(async (_n: { trigger: { seconds: number } }) => 'rest-1');
const mockDrop = jest.fn(async (_id: string) => undefined);
jest.mock('expo-notifications', () => ({
  ...jest.requireActual('expo-notifications'), getPermissionsAsync: async () => ({ status: 'granted' }), cancelScheduledNotificationAsync: (id: string) => mockDrop(id),
  scheduleNotificationAsync: (n: { trigger: { seconds: number } }) => mockSchedule(n), SchedulableTriggerInputTypes: { TIME_INTERVAL: 'timeInterval' },
}));

import { onPhone, type Part } from '../../../testSupport/phoneScreen';
import { layout, lightTokens as sc, radius } from '../../../theme/tokens';
import { buildActiveWorkoutExercises } from '../../../utils/workout/buildActiveWorkout';
import ActiveWorkoutScreen from '../ActiveWorkoutScreen';
import { RestBand } from '../active-workout/RestBand';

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


const heavy = () => mockHaptic.mock.calls.filter(([kind]) => kind === 'heavyImpact').length;
const secondsOf = (time: string) => time.split(':').reduce((n, p) => n * 60 + Number(p), 0);

/** Every second of a rest: the number is what is left, and the ring says the same share of the whole length. */
it.each<[number, number[]]>([[5, []], [5, [1, 4]], [90, []], [90, [0, 45, 89]], [600, [0, 1, 2, 300, 599, 600]]])('LS: a rest of %s seconds with +30s at %j, second by second', async (rest, adds) => {
  const view = await open(rest);
  await tick(view);
  let whole = rest;
  let left = rest;
  const wrong: string[] = [];
  for (let s = 0; left > 0; s += 1) {
    if (adds.includes(s)) { await press(view, ADD); whole += 30; left += 30; }
    const [number, share] = [secondsOf(band(view)[0]), ring(view)];
    if (number !== left || Math.abs(share - left / whole) > 0.0011) wrong.push(`second ${s}: ${band(view)[0]} ring ${share}, left ${left} of ${whole}`);
    await wait(1);
    left -= 1;
  }
  expect(wrong).toEqual([]);
  expect(view.queryByTestId('rest-timer')).toBeNull();
  expect(heavy()).toBe(1);
  await wait(700);
  expect(heavy()).toBe(1);
}, 120000);

it('LS: one interval at any time: a second tick, +30s, Skip, un-tick and the end leave none behind', async () => {
  const live = new Set<unknown>();
  const [set, clear] = [global.setInterval, global.clearInterval];
  jest.spyOn(global, 'setInterval').mockImplementation(((fn: () => void, ms: number) => { const id = set(fn, ms); if (ms === 1000) live.add(id); return id; }) as never);
  jest.spyOn(global, 'clearInterval').mockImplementation(((id: never) => { live.delete(id); clear(id); }) as never);
  const view = await open();
  const idle = live.size;
  await tick(view, 0);
  await wait(10);
  await press(view, ADD);
  expect([band(view)[0], live.size]).toEqual(['1:50', idle + 1]);
  await tick(view, 1); // the next set while the first rest runs: a new whole rest, one interval
  expect([band(view)[0], ring(view), live.size]).toEqual(['1:30', 1, idle + 1]);
  await wait(3);
  expect(band(view)[0]).toBe('1:27');
  await press(view, SKIP);
  expect([view.queryByTestId('rest-timer'), live.size]).toEqual([null, idle]);
  await tick(view, 1); // un-tick
  await tick(view, 1); // and again
  expect([band(view)[0], ring(view), live.size]).toEqual(['1:30', 1, idle + 1]);
  await tick(view, 1);
  expect([view.queryByTestId('rest-timer'), live.size]).toEqual([null, idle]);
  await wait(200);
  expect(heavy()).toBe(0);
});

it('LS: the alert of a phone in the pocket: once for each lock, with +30s in it, and dropped on the way back', async () => {
  const view = await open();
  await tick(view);
  await wait(10);
  await press(view, ADD);
  await app('background');
  expect(mockSchedule.mock.calls.map(([n]) => n.trigger.seconds)).toEqual([110]);
  jest.setSystemTime(Date.now() + 50_000);
  await app('active');
  expect(mockDrop.mock.calls).toEqual([['rest-1']]);
  expect([band(view)[0], ring(view)]).toEqual(['1:00', 0.5]);
  await press(view, ADD);
  expect([band(view)[0], ring(view)]).toEqual(['1:30', 0.6]);
  await app('background');
  expect(mockSchedule.mock.calls.map(([n]) => n.trigger.seconds)).toEqual([110, 90]);
  jest.setSystemTime(Date.now() + 500_000); // long over
  await app('active');
  expect(view.queryByTestId('rest-timer')).toBeNull();
  expect(heavy()).toBe(1);
  await app('background');
  await wait(100);
  expect(mockSchedule).toHaveBeenCalledTimes(2);
  expect(heavy()).toBe(1);
});

it('LS: the rest of the exercise is changed while it runs: the ring keeps the length it began with', async () => {
  const view = await open();
  await tick(view);
  await wait(30);
  const change = view.queryAllByLabelText(/120 seconds/)[0];
  expect(change).toBeTruthy();
  await act(async () => { fireEvent.press(change); });
  expect([band(view)[0], ring(view)]).toEqual(['1:00', 0.667]);
  await tick(view, 1);
  expect([band(view)[0], ring(view)]).toEqual(['2:00', 1]);
});

const WIDTHS = [320, 344, 359, 360, 375, 390, 393, 402, 412, 430, 440, 768];
const TEXTS = [0.82, 1, 1.12, 1.15, 1.16, 1.3, 1.5, 2, 2.35, 2.75, 3.1];
it('LS: the band alone on twelve widths and eleven text sizes, with 0:05, 1:30 and 15:00: nothing cut, nothing on another', async () => {
  const wrong: string[] = [];
  for (const width of WIDTHS) for (const text of TEXTS) for (const time of ['0:05', '1:30', '15:00']) {
    const phone = hold(width, 844, text);
    const view = await render(<RestBand time={time} left={0.5} onAdd={() => undefined} onSkip={() => undefined} />);
    const all = onPhone([{ type: 'View', props: { style: { paddingHorizontal: 24 } }, children: [view.toJSON() as unknown as Part] }], phone);
    const box = all.find(({ part }) => part.props.testID === 'rest-timer')!;
    const words = all.filter(({ part }) => part.type === 'Text');
    const pills = [ADD, SKIP].map((label) => all.find(({ part }) => part.props.accessibilityLabel === label)!);
    const ringBox = all.find(({ part }) => part.props.testID === 'rest-ring')!;
    const say = (what: string) => wrong.push(`${width} at ${text}, ${time}: ${what}`);
    if (words.length !== 4) say(`${words.length} words`);
    for (const p of [...words, ...pills, ringBox]) {
      if (p.x < box.x + 9 || p.x + p.width > box.x + box.width - 9 || p.y < box.y + 7 || p.y + p.height > box.y + box.height - 7) say(`out of the band's own margin: ${Math.round(p.x + p.width - box.x - box.width + 10)} right, ${Math.round(p.y + p.height - box.y - box.height + 8)} low`);
    }
    const lines = [28, 16, 20, 20];
    words.forEach((w, i) => { if (Math.round(w.height) > Math.ceil(lines[i] * text) + 1) say(`word ${i} on two lines`); });
    const apart = (a: { x: number; y: number; width: number; height: number }, b: typeof a) => a.x + 0.5 >= b.x + b.width || b.x + 0.5 >= a.x + a.width || a.y + 0.5 >= b.y + b.height || b.y + 0.5 >= a.y + a.height;
    const parts = [ringBox, words[0], words[1], ...pills];
    parts.forEach((a, i) => parts.slice(i + 1).forEach((b) => { if (!apart(a, b)) say('one on another'); }));
    if (ringBox.width !== 40 || ringBox.height !== 40) say(`ring ${ringBox.width} by ${ringBox.height}`);
    if (pills.some((p) => p.height < 44)) say('pill under 44');
    await view.unmount();
  }
  expect(wrong).toEqual([]);
}, 240000);

it('LS: the whole page in a rest with very large text: Finish and the band stay on the phone and the sets keep a strip', async () => {
  const seen: string[] = [];
  for (const [width, height, text] of [[320, 568, 1.3], [320, 568, 2], [375, 667, 2.35], [375, 667, 3.1], [390, 844, 3.1]]) {
    const phone = hold(width, height - 49, text); // the tab bar's 49 are not the page's
    const view = await open(600);
    await tick(view);
    const all = onPhone([view.toJSON() as unknown as Part], phone);
    const by = (id: string) => all.find(({ part }) => part.props.testID === id)!;
    const [bar, box, finish] = ['workout-bar', 'rest-timer', 'finish-workout'].map(by);
    const room = Math.round(box.y - bar.y - bar.height);
    seen.push(`${width} at ${text}: room ${room}, Finish ends ${Math.round(finish.y + finish.height)} of ${height - 49}`);
    expect(finish.y + finish.height).toBeLessThanOrEqual(height - 49);
    expect(room).toBeGreaterThan(44);
    await view.unmount();
    qc.clear();
  }
  console.log(seen.join('\n'));
}, 120000);
