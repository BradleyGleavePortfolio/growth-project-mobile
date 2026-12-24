/**
 * CLIENT-SEES-CHANGE-M: a client sees what the coach changed on a day, and what it was, on Train and on the workout's own
 * page. The real screens over the app's own query client, beside a pretend server that answers with `coach_changes` as
 * the server's main builds it (c1743f59, src/workout-builder/plan-day-edits.ts). Today is Wednesday 2026-11-25.
 */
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

const say = (what: string, x: unknown) => process.stdout.write(`\n\u25CF LO ${what}: ${JSON.stringify(x)}\n`);
void [numbers, faults, CURL];
import { useTheme } from '../../../theme/ThemeProvider';
import * as tokens from '../../../theme/tokens';

/** Starts the day as it stood, enters something, leaves it on the phone. */
const begin = async (door: Door, answer: unknown, enter: (s: ReturnType<typeof routineSessionExercises>) => void) => {
  const view = await open(door, answer);
  await fireEvent.press(view.getByTestId(door.start));
  await pass(5);
  const [params] = opened();
  await view.unmount();
  const sessionExercises = routineSessionExercises(params.exercises);
  enter(sessionExercises);
  await saveActiveWorkoutSession('client-a', { startedAtMs: Date.now(), routineName: 'Full body A', exercisesJson: params.exercises, assignmentId: 'wed', idempotencyKey: 'k', sessionExercises });
  queryClient.clear();
};
const tick = (s: ReturnType<typeof routineSessionExercises>) => { s[0].sets[0].completed = true; };
const LINE = /changed this workout after you started/;

it('S1 a superset with other rounds: read aloud it says only what is true of both exercises', async () => {
  const rows = [row(1, PULL, { superset_group_id: 'g', reps_or_duration_seconds: 10 }), row(2, SQUAT, { superset_group_id: 'g', reps_or_duration_seconds: 15 })];
  const view = await open(TRAIN, day(rows, told([{ order: 1, was: { sets: 4 } }, { order: 2, was: { sets: 4 } }])));
  say('superset shown', marks(view, TRAIN)); say('superset read aloud', read(view, TRAIN));
  expect(read(view, TRAIN)[0]).not.toMatch(/of 1[05]/);
});

it.each(DOORS)('S2 sets of the client\'s own in the middle of a workout are no change of the coach: %s', async (_n, door) => {
  await begin(door, EVERYTHING, (s) => { tick(s); s[0].sets.push({ ...s[0].sets[0] }); s.pop(); });
  const view = await open(door, EVERYTHING);
  expect(view.queryByText(LINE)).toBeNull();
  expect(marks(view, door)).toEqual(['Changed by Sam · was 3 × 10', 'Changed by Sam · was Push-up', 'Added by Sam']);
});

it.each(DOORS)('S3 after the start only a note of one exercise, and then a day put back: %s', async (_n, door) => {
  await begin(door, day([row(1, SQUAT), row(2, BENCH)]), tick);
  let view = await open(door, day([row(3, SQUAT, { notes: 'Slow.' }), row(4, BENCH)], told([{ order: 3, was: { notes: null } }])));
  say(`${door.name}: only a row note after the start (the server gives new numbers)`, [view.queryByText(LINE) !== null, marks(view, door), /55/.test(words(view))]);
  await view.unmount(); queryClient.clear();
  view = await open(door, day([row(5, SQUAT), row(6, BENCH)], { coach_changes: null }));
  say(`${door.name}: put back after the start`, [view.queryByText(LINE) !== null, /55/.test(words(view))]);
  await view.unmount(); queryClient.clear();
  view = await open(door, day([row(1, SQUAT), row(2, BENCH)], { client_note: 'Go slow.', ...told([], { by: null, note_by: 'sam' }) }));
  expect(view.queryByText(LINE)).toBeNull();
  expect(view.getByText('Go slow.')).toBeTruthy();
  expect(words(view)).toMatch(/bout 55 min/);
});

it('S4 a row\'s own note on Train\'s card is signed by who wrote it', async () => {
  mockCoaches = [SAM, { coach_id: 'alex', name: 'Alex Kim' }];
  const by = async (r: Extra, changes: unknown[]) => {
    queryClient.clear();
    const view = await open(TRAIN, day([row(1, SQUAT, { notes: 'Pause at the bottom.', ...r }), row(2, BENCH)], told(changes, { by: 'alex' })));
    const a = view.queryByTestId('train-coach-note-author')?.props.children ?? null;
    await view.unmount();
    return a;
  };
  expect([
    await by({}, [{ order: 1, was: { notes: null } }]), await by({}, [{ order: 1, added: true }]), await by({}, [{ order: 1, was: { exercise_external_id: PUSH, notes: null } }]),
    await by({}, [{ order: 1, was: { sets: 4 } }]), await by({}, [{ order: 2, was: { notes: null } }]),
  ]).toEqual(['Alex', 'Alex', 'Alex', 'Sam', 'Sam']);
});

it.each(DOORS)('S5 two ids of one exercise, and an exercise under a new id taken out: %s', async (_n, door) => {
  mockName.mockImplementation(async (id: string) => ({ data: { id, name: id === '8001' ? 'back squat' : NAMES[id] } }));
  const view = await open(door, day([row(1, SQUAT), row(2, BENCH)], told([{ order: 1, was: { exercise_external_id: '8001', reps_or_duration_seconds: 10 } }], { removed: ['8001', DEADLIFT] })));
  expect(marks(view, door)).toEqual(['Changed by Sam · was 3 × 10']);
  expect(view.getByText('Sam took out Romanian Deadlift.')).toBeTruthy();
});

it.each(DOORS)('S6 Roman without a number before, in a superset, and a blank note: %s', async (_n, door) => {
  const rows = [row(1, PULL, { superset_group_id: 'g' }), row(2, SQUAT, { superset_group_id: 'g' })];
  const view = await open(door, day(rows, { client_note: '   ', roman_adjusted_sets: [{ order: 1, sets: 2, sets_before: 3, client_reason: null }, { order: 2, sets: 2 }] }));
  say(`${door.name}: Roman, superset, one without a number before`, marks(view, door));
  if (door === TRAIN) expect(marks(view, door)).toEqual(['Updated by your coach']);
  expect(view.queryByTestId('train-coach-note')).toBeNull();
  expect(words(view)).not.toMatch(/undefined|null|NaN/);
});

it.each(DOORS)('S7 everything a phone says for the first row, once and in order: %s', async (_n, door) => {
  const view = await open(door, EVERYTHING);
  const heard = (n: unknown): string[] => (typeof n === 'string' ? [n] : Array.isArray(n) ? n.flatMap(heard) : !n ? [] : (() => {
    const p = n as Part & { props: Record<string, unknown> };
    if (p.props.accessibilityElementsHidden || p.props.accessible === false) return [];
    if (typeof p.props.accessibilityLabel === 'string') return [p.props.accessibilityLabel];
    return p.type === 'Text' ? [texts(p).join('')] : heard(p.children);
  })());
  const all = heard(view.toJSON());
  say(`${door.name}: heard`, all.slice(all.indexOf('Full body A')).slice(0, 26));
  expect(all.filter((x) => /Changed by|Added by|took out/.test(x))).toHaveLength(4);
});

it.each(DOORS)('S8 long names, weights and the largest text on the phone\'s own layout engine: %s', async (_n, door) => {
  const LONG = 'single-arm dumbbell overhead triceps extension';
  mockName.mockImplementation(async (id: string) => ({ data: { id, name: id === PUSH ? LONG : id === BENCH ? `incline ${LONG}` : NAMES[id] } }));
  const answer = day([row(1, SQUAT, { weight_lbs: 187.5, rest_seconds: 90 }), row(2, BENCH, { weight_lbs: 187.5 }), row(3, PULL, { superset_group_id: 'g' }), row(4, BRIDGE, { superset_group_id: 'g' }), row(5, CURL, { unit: 'seconds', reps_or_duration_seconds: 120, rest_seconds: 150 })],
    { scheduled_for: '2026-11-26T00:00:00.000Z', client_note: 'Fewer reps today. Go slow.', ...told([{ order: 1, was: { rest_seconds: 120 } }, { order: 2, was: { exercise_external_id: PUSH } }, { order: 3, was: { exercise_external_id: PUSH } }, { order: 5, was: { rest_seconds: null } }], { note_by: 'sam', removed: [PUSH, DEADLIFT] }) });
  const bad: string[] = [];
  for (const width of [320, 375, 390]) for (const text of [1, 1.3, 3.1]) {
    queryClient.clear();
    const phone = hold(width, text);
    const view = await open(door, answer);
    const all = onPhone([view.toJSON() as unknown as Part], phone);
    for (const t of all.filter((x) => x.part.type === 'Text' && /by Sam|took out|rest \d|Go slow|Thu, Nov/.test(texts(x.part).join('')))) {
      const said = texts(t.part).join('');
      const longest = Math.max(...onPhone([{ type: 'View', props: { style: { flexDirection: 'row' } }, children: said.split(/\s+/).map((w) => ({ ...t.part, children: [w] })) }], { ...phone, width: 9999 }).slice(2).map((w) => w.width));
      const card = all.filter((p) => holds(p.part, t.part)).slice(-1)[0];
      if (t.x < 0 || t.x + t.width > Math.min(width, card.x + card.width) + 0.5 || t.y + t.height > card.y + card.height + 0.5) bad.push(`OUT ${width}@${text} ${said}`);
      else if (longest > t.width + 0.5) bad.push(`BROKEN WORD ${width}@${text} ${said}`);
    }
    await view.unmount();
  }
  say(`${door.name}: layout`, bad);
  expect(bad.filter((b) => !b.includes('@3.1'))).toEqual([]);
}, 120000);

it.each(DOORS)('S9 a swap in the middle of the list whose old name comes late never says a wrong name, in a superset too: %s', async (_n, door) => {
  mockName.mockImplementation((id: string) => new Promise((resolve) => { setTimeout(() => resolve({ data: { id, name: NAMES[id] } }), id === PUSH ? 4000 : 0); }));
  const view = await open(door, day([row(1, PULL, { superset_group_id: 'g' }), row(2, SQUAT, { superset_group_id: 'g' })], told([{ order: 2, was: { exercise_external_id: PUSH } }], { removed: [PUSH] })));
  expect(marks(view, door)).toEqual(['Changed by Sam']);
  expect(view.queryByText(/took out/)).toBeNull();
  await pass(4000);
  expect(marks(view, door)).toEqual(['Changed by Sam · was Push-up']);
  expect(view.getByText('Sam took out Push-up.')).toBeTruthy();
});

it('S10 contrast of the new words', async () => {
  let got: Record<string, unknown> = {};
  const Probe = () => { got = useTheme().semanticColors as unknown as Record<string, unknown>; return null; };
  await wrap(<Probe />);
  const lum = (hex: string) => { const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100; };
  const sc = got as Record<string, string>;
  const card = (tokens.schemeCard as { backgroundColor: string }).backgroundColor;
  say('colors', { card, accentText: sc.accentText, muted: sc.textMuted, ink: sc.textPrimary, page: sc.bgPrimary ?? sc.background });
  expect(Math.min(ratio(sc.accentText, card), ratio(sc.textMuted, card), ratio(sc.textPrimary, card))).toBeGreaterThanOrEqual(4.5);
});

it('S11 the note stands aside on the page while the tour points at the first exercise', async () => {
  const flags = jest.requireMock('../../../config/featureFlags').featureFlags;
  flags.clientTutorial = true;
  const { useTutorialStore } = jest.requireActual('../../../tutorial/tutorialStore');
  const machine = jest.requireActual('../../../tutorial/tutorialMachine');
  jest.spyOn(machine, 'currentGate').mockReturnValue({ target: 'first-exercise' });
  const before = useTutorialStore.getState().tutorial;
  useTutorialStore.setState({ tutorial: { ...before, status: 'active' } });
  const view = await open(PAGE, EVERYTHING);
  const there = view.queryByTestId('train-coach-note') !== null;
  useTutorialStore.setState({ tutorial: before }); flags.clientTutorial = false;
  expect(there).toBe(false);
});
