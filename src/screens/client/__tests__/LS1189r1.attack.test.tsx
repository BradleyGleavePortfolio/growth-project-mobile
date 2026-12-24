/** Review seat, round 1: attack cases on what a mark says. Not for main. */
import React from 'react';
import { AppState, Dimensions, StyleSheet } from 'react-native';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => {
  const R = jest.requireActual('react');
  const navigate = (...a: unknown[]) => mockNavigate(...a);
  const navigation = { navigate, goBack: jest.fn(), setParams: jest.fn(), addListener: () => () => undefined, getParent: () => ({ navigate }) };
  return {
    ...jest.requireActual('@react-navigation/native'),
    useNavigation: () => navigation,
    useRoute: () => ({ params: { assignmentId: 'wed' } }),
    useFocusEffect: (cb: () => void | (() => void)) => { R.useEffect(() => cb(), [cb]); },
  };
});
jest.mock('../../../config/featureFlags', () => ({
  featureFlags: { ...jest.requireActual('../../../config/featureFlags').featureFlags, clientTrainV2: true, romanChat: false, clientTutorial: false },
}));
const mockUser = { id: 'client-a', role: 'client', coach_id: 'sam' };
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
let mockCoachless = false;
jest.mock('../../../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => mockCoachless }));
jest.mock('../../../components/coachless/JoinCoachState', () => ({ useClientNeedsCoach: () => false }));
const SAM = { coach_id: 'sam', name: 'Sam Rivera' };
let mockCoaches: Array<typeof SAM> | undefined = [SAM];
jest.mock('../../../hooks/useCalendar', () => ({ useMyCoaches: (on: boolean) => ({ data: on ? mockCoaches : undefined }) }));
jest.mock('../../../services/api', () => ({
  __esModule: true, default: { get: () => new Promise(() => undefined) }, workoutApi: { getRoutines: async () => ({ data: [] }), getAll: async () => ({ data: [] }) },
}));
const mockRows = jest.fn();
jest.mock('../../../api/workoutBuilderApi', () => ({
  workoutBuilderApi: { getMyAssignment: async () => ({ data: mockRows()[0] }), listMyAssignments: async () => mockRows(), updateMyAssignment: jest.fn() },
}));
const mockName = jest.fn();
jest.mock('../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { getById: (id: string) => mockName(id) } }));
jest.mock('../../../offline', () => ({ countQueuedWorkouts: async () => 0, pushQueuedWorkouts: async () => undefined, workoutSyncEvents: { on: jest.fn(), off: jest.fn() } }));
jest.mock('../../../components/workout/RefusedWorkoutCard', () => () => null);
jest.mock('../../../components/tutorial/PlanExplanationCard', () => () => null);
jest.mock('../learn/CourseBanner', () => () => null);
jest.mock('../../../components/FadeInView', () => ({ children }: { children: React.ReactNode }) => children);
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), success: jest.fn() } }));
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1, useFonts: () => [true] }));

import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from '../../../services/queryClient';
import { saveActiveWorkoutSession } from '../../../storage/activeWorkoutSession';
import { onPhone, type Part } from '../../../testSupport/phoneScreen';
import { routineSessionExercises } from '../../../utils/workout/workoutLogging';
import ClientWorkoutViewerScreen from '../ClientWorkoutViewerScreen';
import WorkoutAssignmentDetailScreen from '../WorkoutAssignmentDetailScreen';
import WorkoutScreen from '../WorkoutScreen';

const WED = '2026-11-25';
// Numbers, as an imported plan has them: the phone's own list knows none, so each name comes from the server or not at all.
const [SQUAT, BENCH, PULL, PUSH, BRIDGE, DEADLIFT, CURL] = ['9001', '9002', '9003', '9004', '9005', '9006', '9007'];
const NAMES: Record<string, string> = {
  [SQUAT]: 'back squat', [BENCH]: 'bench press', [PULL]: 'pull up', [PUSH]: 'push-up', [BRIDGE]: 'glute bridge', [DEADLIFT]: 'romanian deadlift', [CURL]: 'calf raise',
};
type Extra = Record<string, unknown>;
const row = (order: number, id: string, extra: Extra = {}) => ({
  exercise_external_id: id, order, sets: 3, reps_or_duration_seconds: 8, unit: 'reps', weight_lbs: null, rest_seconds: null, superset_group_id: null, notes: null, ...extra,
});
const day = (exercises: unknown[], extra: Extra = {}) => ({
  id: 'wed', workout_plan_id: 'p', client_id: 'client-a', assigned_by_coach_id: 'sam', scheduled_for: `${WED}T00:00:00.000Z`,
  completed_at: null, skipped_at: null, post_rpe: null, post_notes: null, client_note: null, snapshot_source: true, roman_adjusted_sets: [],
  snapshot: { plan_name: 'Full body A', plan_type: 'strength' },
  workout_plan: { id: 'p', name: 'Full body A', type: 'strength', duration_estimate_minutes: 55, exercises: [] }, exercises, ...extra,
});
/** The server's answer about the coach's changes, whole; each case names what it needs. */
const told = (rows: unknown, extra: Extra = {}) => ({ coach_changes: { by: 'sam', note_by: null, rows, removed: [], ...extra } });

const pass = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const wrap = (node: React.ReactElement) => render(<QueryClientProvider client={queryClient}>{node}</QueryClientProvider>);
type View = Awaited<ReturnType<typeof wrap>>;
type Door = { name: 'Train' | 'the page'; page: () => React.ReactElement; start: string; marks: RegExp };
const TRAIN: Door = { name: 'Train', page: () => <WorkoutScreen />, start: 'train-start', marks: /^train-block-.+-adjusted$/ };
const PAGE: Door = { name: 'the page', page: () => <WorkoutAssignmentDetailScreen />, start: 'assignment-start', marks: /^assignment-adjusted-/ };
const DOORS: Array<[string, Door]> = [['Train', TRAIN], ['the page', PAGE]];
const show = async (page: () => React.ReactElement, answer: unknown) => {
  mockRows.mockReturnValue([answer]);
  const view = await wrap(page());
  await pass(5);
  return view;
};
const open = (door: Door, answer: unknown) => show(door.page, answer);
/** Every mark on the screen, top to bottom, and what a screen reader says for it. */
const marks = (view: View, door: Door) => view.queryAllByTestId(door.marks).map((m) => m.props.children);
const read = (view: View, door: Door) => view.queryAllByTestId(door.marks).map((m) => m.props.accessibilityLabel ?? m.props.children);
const texts = (n: unknown): string[] => (typeof n === 'string' ? [n] : Array.isArray(n) ? n.flatMap(texts) : n ? texts((n as Part).children) : []);
/** All words on the screen, in order. */
const words = (view: View): string => texts(view.toJSON()).join('|');
/** The numbers of one exercise as the screen writes them. */
const numbers = (view: View, door: Door, order = 1) => {
  const block = within(view.getByTestId(door === TRAIN ? `train-block-${'ABCDEFG'[order - 1]}` : `assignment-row-${order}`));
  return [block.getByText(door === TRAIN ? /^\d+ × |^Superset/ : /^\d+ sets × /).props.children].flat(Infinity).join('');
};
const hold = (width: number, fontScale: number) => {
  const size = { width, height: 667, scale: 3, fontScale };
  Dimensions.set({ window: size, screen: size });
  return { ...size, insets: { top: 20, bottom: 0, left: 0, right: 0 } };
};
const holds = (p: Part, one: Part): boolean => !!p.children?.some((k) => k === one || (typeof k !== 'string' && holds(k, one)));
/** The new lines that the phone's own layout engine puts out of their card or off the screen, or breaks inside a word. */
const faults = (view: View, phone: ReturnType<typeof hold>, lines: number): string[] => {
  const all = onPhone([view.toJSON() as unknown as Part], phone);
  const ours = all.filter((t) => t.part.type === 'Text' && / by |took out|adjusted today|changed this|rest \d|Go slow|for your knee|^Maximiliana$/.test(texts(t.part).join('')));
  expect(ours).toHaveLength(lines);
  return ours.flatMap((t) => {
    const each = texts(t.part).join('').split(/\s+/).map((w) => ({ ...t.part, children: [w] }));
    const longest = Math.max(...onPhone([{ type: 'View', props: { style: { flexDirection: 'row' } }, children: each }], { ...phone, width: 9999 }).slice(2).map((w) => w.width));
    const card = all.filter((p) => holds(p.part, t.part)).slice(-1)[0];
    const whole = t.x >= 0 && t.x + t.width <= Math.min(phone.width, card.x + card.width) + 0.5 && t.y + t.height <= card.y + card.height + 0.5;
    return whole && longest <= t.width + 0.5 ? [] : [`${phone.width} at ${phone.fontScale}: ${texts(t.part).join('')}`];
  });
};
/** What Start hands to the logger. */
const opened = () => mockNavigate.mock.calls.flatMap(([, p]) => (p?.exercises ? [p] : p?.params ? [p.params] : []));
let appState: Array<(s: string) => void> = [];
const appToFront = async () => { await act(async () => { appState.forEach((l) => l('active')); await jest.advanceTimersByTimeAsync(5); }); await pass(5); };

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(`${WED}T12:00:00`) });
  mockNavigate.mockReset();
  [mockCoachless, mockCoaches] = [false, [SAM]];
  hold(390, 1);
  mockName.mockReset().mockImplementation(async (id: string) => ({ data: { id, name: NAMES[id] } }));
  appState = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
    appState.push(handler as (s: string) => void);
    return { remove: () => { appState = appState.filter((l) => l !== handler); } } as ReturnType<typeof AppState.addEventListener>;
  });
  await AsyncStorage.clear();
});
afterEach(async () => { await cleanup(); queryClient.clear(); jest.useRealTimers(); jest.restoreAllMocks(); });


/** One day with everything: a count, a swap, an exercise as it was, an added one, and one taken out. */
const EVERYTHING = day(
  [row(5, SQUAT), row(6, BENCH), row(7, PULL), row(8, BRIDGE, { reps_or_duration_seconds: 10 })],
  { client_note: 'Fewer reps today. Go slow.', ...told([{ order: 5, was: { reps_or_duration_seconds: 10 } }, { order: 7, was: { exercise_external_id: PUSH, weight_lbs: 20, notes: 'Slow' } }, { order: 8, added: true }], { note_by: 'sam', removed: [DEADLIFT] }) },
);

const say = (label: string, value: unknown) => process.stdout.write(`\nLSOUT ${label}: ${JSON.stringify(value)}\n`);
const again = async (view: View) => { await view.unmount(); queryClient.clear(); };
const pair = (a: Extra, b: Extra) => [row(1, PULL, { superset_group_id: 'g', ...a }), row(2, SQUAT, { superset_group_id: 'g', ...b })];
const ALEX = { coach_id: 'alex', name: 'Alex Kim' };
const signed = (view: View) => view.queryByTestId('train-coach-note-author')?.props.children ?? null;

describe('B or C: a mark that lies', () => {
  it('S1 a superset with fewer rounds: what is read aloud does not name a count that only one of its exercises has', async () => {
    const view = await open(TRAIN, day(pair({ reps_or_duration_seconds: 8 }, { reps_or_duration_seconds: 12 }), told([{ order: 1, was: { sets: 4 } }, { order: 2, was: { sets: 4 } }])));
    say('S1', [words(view), read(view, TRAIN)]);
    expect(read(view, TRAIN)[0]).not.toMatch(/of 8|of 12/);
  });
  it('S2 a superset of a timed and a counted exercise, the same', async () => {
    const view = await open(TRAIN, day(pair({ reps_or_duration_seconds: 30, unit: 'seconds' }, { reps_or_duration_seconds: 12 }), told([{ order: 1, was: { sets: 4 } }, { order: 2, was: { sets: 4 } }])));
    say('S2', read(view, TRAIN));
    expect(read(view, TRAIN)[0]).not.toMatch(/seconds|of 12/);
  });
});

describe('observed, for the audit', () => {
  it.each(DOORS)('O1 an empty rest written out as 60 (trained the same): %s', async (_n, door) => {
    const view = await open(door, day([row(1, SQUAT, { rest_seconds: 60 })], told([{ order: 1, was: { rest_seconds: null } }])));
    say(`O1 ${door.name}`, [marks(view, door), numbers(view, door), /55/.test(words(view))]);
  });
  it.each(DOORS)('O2 none to 0 lb: %s', async (_n, door) => {
    const view = await open(door, day([row(1, SQUAT, { weight_lbs: 0 })], told([{ order: 1, was: { weight_lbs: null } }])));
    say(`O2 ${door.name}`, [marks(view, door), numbers(view, door), /55/.test(words(view))]);
  });
  it.each(DOORS)('O3 "was" that holds the number that stands (no server sends it): %s', async (_n, door) => {
    const view = await open(door, day([row(1, SQUAT)], told([{ order: 1, was: { sets: 3 } }])));
    say(`O3 ${door.name}`, marks(view, door));
  });
  it.each(DOORS)('O4 the same number twice in the record: one mark: %s', async (_n, door) => {
    const view = await open(door, day([row(1, SQUAT)], told([{ order: 1, was: { sets: 4 } }, { order: 1, added: true }])));
    expect(marks(view, door)).toHaveLength(1);
  });
});

describe('holds: who signs a note that stands in a row (Train)', () => {
  const noted = (rows: unknown[], by: unknown, extra: Extra = {}) => day([row(1, SQUAT, { notes: 'Pause at the bottom.' }), row(2, BENCH)], told(rows, { by, ...extra }));
  it.each<[string, unknown, string | null]>([
    ['written in the change', noted([{ order: 1, was: { notes: null } }], 'alex'), 'Alex'],
    ['on an added exercise', noted([{ order: 1, added: true }], 'alex'), 'Alex'],
    ['as first given, its sets changed by another coach', noted([{ order: 1, was: { sets: 4 } }], 'alex'), 'Sam'],
    ['as first given, another exercise changed', noted([{ order: 2, was: { sets: 4 } }], 'alex'), 'Sam'],
    ['written by a former coach', noted([{ order: 1, was: { notes: null } }], 'robin'), null],
  ])('%s', async (_n, answer, who) => {
    mockCoaches = [ALEX, SAM];
    const view = await open(TRAIN, answer);
    expect(view.getByTestId('train-coach-note')).toBeTruthy();
    expect(signed(view)).toBe(who);
  });
});

describe('holds: a superset on Train', () => {
  it.each<[string, unknown[], Extra, string, string | null]>([
    ['the reason of its second exercise', pair({ sets: 3 }, { sets: 3 }), told([{ order: 1, was: { sets: 4 } }, { order: 2, was: { sets: 4 }, reason: 'For your knee.' }]), 'Changed by Sam · 3 sets, was 4', 'For your knee.'],
    ['one swapped and its rest', pair({}, {}), told([{ order: 2, was: { exercise_external_id: PUSH, rest_seconds: 30 } }]), 'Changed by Sam', null],
    ['one swapped and its count', pair({}, {}), told([{ order: 1, was: { exercise_external_id: PUSH, reps_or_duration_seconds: 5 } }]), 'Changed by Sam', null],
    ['one swapped, the other its note', pair({}, {}), told([{ order: 1, was: { exercise_external_id: PUSH } }, { order: 2, was: { notes: 'x' } }]), 'Changed by Sam', null],
    ['Roman, without the old number', pair({}, {}), { roman_adjusted_sets: [{ order: 2, sets: 5 }] }, 'Updated by your coach', null],
    ['Roman, one exercise, the rounds go up', pair({}, {}), { roman_adjusted_sets: [{ order: 2, sets: 5, sets_before: 3, client_reason: 'Stronger.' }] }, 'Changed by Sam · 5 sets, was 3', 'Stronger.'],
    ['Roman, one exercise, the rounds stay', pair({}, {}), { roman_adjusted_sets: [{ order: 2, sets: 2, sets_before: 3 }] }, 'Changed by Sam', null],
    ['only a rest', pair({}, { rest_seconds: 30 }), told([{ order: 2, was: { rest_seconds: 90 } }]), 'Changed by Sam', null],
  ])('%s', async (_n, rows, extra, line, reason) => {
    const view = await open(TRAIN, day(rows, extra));
    expect(marks(view, TRAIN)).toEqual([line]);
    expect(view.queryByTestId('train-block-A-reason')?.props.children ?? null).toBe(reason);
  });
});

describe('holds: names', () => {
  it.each(DOORS)('two ids of one exercise are no swap, and nobody took it out: %s', async (_n, door) => {
    NAMES['9901'] = 'back squat';
    const view = await open(door, day([row(1, SQUAT), row(2, BENCH)], told([{ order: 1, was: { exercise_external_id: '9901', sets: 4 } }], { removed: ['9901'] })));
    say(`N1 ${door.name}`, marks(view, door));
    expect(words(view)).not.toMatch(/was Back|took out/);
  });
  it.each(DOORS)('an old name that never answers: the workout shows and Start opens at once: %s', async (_n, door) => {
    mockName.mockImplementation((id: string) => (id === SQUAT ? Promise.resolve({ data: { id, name: NAMES[id] } }) : new Promise(() => undefined)));
    const view = await open(door, day([row(1, SQUAT)], told([{ order: 1, was: { exercise_external_id: PUSH } }], { removed: [DEADLIFT] })));
    await fireEvent.press(view.getByTestId(door.start));
    await pass(1);
    expect(opened()).toHaveLength(1);
    await pass(10000);
    expect(marks(view, door)).toEqual(['Changed by Sam']);
  });
  it.each(DOORS)('every read of a name fails: %s', async (_n, door) => {
    mockName.mockRejectedValue({ response: { status: 500 } });
    const view = await open(door, EVERYTHING);
    await pass(20000);
    expect(words(view)).not.toMatch(/was Exercise|took out|undefined/);
    await fireEvent.press(view.getByTestId(door.start));
    await pass(3000);
    expect(opened()).toHaveLength(1);
  });
});

describe.each(DOORS)('the middle of a workout: %s', (_n, door) => {
  const LINE = /changed this workout after you started/;
  const began = day([row(1, SQUAT, { reps_or_duration_seconds: 10, notes: 'Old cue.' }), row(2, BENCH)]);
  const underWay = async (answer: unknown) => {
    const view = await open(door, answer);
    await fireEvent.press(view.getByTestId(door.start));
    await pass(5);
    const [params] = opened();
    await view.unmount();
    const sessionExercises = routineSessionExercises(params.exercises);
    sessionExercises[0].sets[0].completed = true;
    // The client swapped the second exercise and added a set: that is the client's own change, not the coach's.
    sessionExercises[1].exerciseName = 'Dumbbell Press';
    sessionExercises[1].exerciseId = '9999';
    sessionExercises[1].sets.push({ ...sessionExercises[1].sets[0] });
    await saveActiveWorkoutSession('client-a', { startedAtMs: Date.now(), routineName: 'Full body A', exercisesJson: params.exercises, assignmentId: 'wed', idempotencyKey: 'k', sessionExercises });
    queryClient.clear();
  };
  it('the client\'s own swap in it is no change of the coach', async () => {
    await underWay(began);
    const view = await open(door, began);
    expect(words(view)).not.toMatch(LINE);
    expect(words(view)).toMatch(/55 min/);
  });
  it('only the day\'s note was written since: no line, and the note is there', async () => {
    await underWay(began);
    const view = await open(door, { ...(began as object), client_note: 'Go slow.', ...told([], { by: null, note_by: 'sam' }) });
    expect(words(view)).not.toMatch(LINE);
    expect(view.getByText('Go slow.')).toBeTruthy();
  });
  it('only a note on an exercise was changed since (every number is new): the line, the old cue on the page, no new one', async () => {
    await underWay(began);
    const view = await open(door, day([row(3, SQUAT, { reps_or_duration_seconds: 10, notes: 'New cue.' }), row(4, BENCH)], told([{ order: 3, was: { notes: 'Old cue.' } }])));
    say(`M3 ${door.name}`, words(view).slice(-260));
    expect(words(view)).toMatch(LINE);
    expect(words(view)).not.toMatch(/New cue|by Sam/);
  });
  it('changed and put back since: observed', async () => {
    await underWay(began);
    const view = await open(door, day([row(5, SQUAT, { reps_or_duration_seconds: 10, notes: 'Old cue.' }), row(6, BENCH)], { coach_changes: null }));
    say(`M4 ${door.name}`, [LINE.test(words(view)), /55 min/.test(words(view))]);
  });
  it('a count of Roman approved since: the line, no mark, no reason', async () => {
    await underWay(began);
    const view = await open(door, { ...(began as object), roman_adjusted_sets: [{ order: 1, sets: 2, sets_before: 3, client_reason: 'Easy week.' }] });
    expect(words(view)).toMatch(LINE);
    expect(words(view)).not.toMatch(/Easy week|by Sam|adjusted today/);
    expect(numbers(view, door)).toMatch(/^3 /);
  });
  it('finished, and the started copy is still on the phone: no line; the marks of the day', async () => {
    await underWay(began);
    const view = await open(PAGE, { ...EVERYTHING, completed_at: `${WED}T10:00:00.000Z` });
    expect(words(view)).not.toMatch(LINE);
    expect(marks(view, PAGE)).toHaveLength(3);
  });
});

describe('odd answers', () => {
  const row1 = [row(1, SQUAT), row(2, BENCH)];
  it.each(DOORS)('nothing breaks the page: %s', async (_n, door) => {
    const odd: Extra[] = [
      told([{ order: 1, was: { sets: 1e9, reps_or_duration_seconds: 0.5, rest_seconds: 59.5 } }]), told([{ order: 1, was: { rest_seconds: 1e12 } }]),
      told([{ order: 1, was: { exercise_external_id: '   ' } }]), told([{ order: NaN, was: { sets: 4 } }, { order: null, added: true }]),
      told([[{ order: 1 }]]), told({ 0: { order: 1, added: true } }), told([{ order: 1, was: [4] }]), told([], { removed: { 0: DEADLIFT } }), told([], { removed: 'abc' }),
      { coach_changes: 0 }, { coach_changes: true }, { roman_adjusted_sets: {} }, { roman_adjusted_sets: 'x' }, { roman_adjusted_sets: [{ order: 1, sets: 2, sets_before: 'four', client_reason: 9 }] },
      { assigned_by_coach_id: null }, { snapshot: null }, { scheduled_for: null }, { scheduled_for: 5 }, { client_note: null, coach_changes: { by: {}, note_by: [], rows: [{ order: 1, was: { sets: 4 }, reason: { a: 1 } }], removed: [[DEADLIFT]] } },
    ];
    for (const extra of odd) {
      const view = await open(door, day(row1, extra));
      say(`ODD ${door.name} ${JSON.stringify(extra)}`, marks(view, door));
      expect([extra, view.queryByText('Back Squat') !== null, view.queryByTestId(door.start) !== null]).toEqual([extra, true, true]);
      expect([extra, /undefined|NaN|\[object/.test(words(view))]).toEqual([extra, false]);
      await again(view);
    }
  });
});

describe('the day by the clock of the phone', () => {
  it.each<[string, string]>([['a calendar day', `${WED}T00:00:00.000Z`], ['a moment, noon of the phone', new Date(`${WED}T12:00:00`).toISOString()], ['a moment, late in the evening', new Date(`${WED}T23:30:00`).toISOString()]])('%s is today on both', async (_n, at) => {
    for (const clock of ['00:01:00', '12:00:00', '23:59:00']) {
      jest.setSystemTime(new Date(`${WED}T${clock}`));
      const page = await open(PAGE, day([row(1, SQUAT)], { scheduled_for: at }));
      expect(words(page)).toContain('Strength · Today');
      await again(page);
      const train = await open(TRAIN, day([row(1, SQUAT)], { scheduled_for: at, ...told([{ order: 1, was: { sets: 4 } }]) }));
      expect(words(train)).toContain("Sam adjusted today's workout.");
      await again(train);
    }
  });
});

describe('the largest text of an iPhone', () => {
  const FULL = day([row(1, PULL, { superset_group_id: 'g' }), row(2, SQUAT, { superset_group_id: 'g' }), row(3, BENCH, { rest_seconds: 90 }), row(4, PUSH), row(5, BRIDGE)], {
    client_note: 'Go slow.', ...told([{ order: 1, was: { sets: 4 }, reason: 'An easier week for your knee.' }, { order: 2, was: { sets: 4 } }, { order: 3, was: { rest_seconds: 120 } }, { order: 4, was: { exercise_external_id: DEADLIFT } }, { order: 5, added: true }], { note_by: 'sam', removed: [DEADLIFT, CURL] }) });
  it.each(DOORS)('observed at 310 percent, 320, 375 and 390 wide: %s', async (_n, door) => {
    for (const width of [320, 375, 390]) for (const text of [1, 1.3, 2.35, 3.1]) {
      queryClient.clear();
      const phone = hold(width, text);
      const view = await open(door, FULL);
      say(`BIG ${door.name} ${width} ${text}`, faults(view, phone, door === TRAIN ? 9 : 8));
      await view.unmount();
    }
  }, 180000);
});
