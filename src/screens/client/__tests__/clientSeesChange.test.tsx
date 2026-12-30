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
jest.mock('../active-workout/line/lineSwitch', () => ({ LINE_PAGES: false })); // the page before "Line by line" (LINE-TESTS-MOVE-M)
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
import { TUTORIAL_STEPS } from '../../../tutorial/tutorialSteps';
import { useTutorialStore } from '../../../tutorial/tutorialStore';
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

describe.each(DOORS)('one changed exercise on %s', (_name, door) => {
  // what the row is now | what the server says it was | the mark | read aloud
  it.each<[string, Extra, Extra, string, string]>([
    ['the count', {}, { reps_or_duration_seconds: 10 }, 'Changed by Sam · was 3 × 10', 'Changed by Sam, was 3 sets of 10'],
    ['the sets', {}, { sets: 4 }, 'Changed by Sam · 3 sets, was 4', 'Changed by Sam, was 4 sets of 8'],
    ['a timed count', { unit: 'seconds', reps_or_duration_seconds: 45 }, { reps_or_duration_seconds: 60 }, 'Changed by Sam · was 3 × 60 sec', 'Changed by Sam, was 3 sets of 60 seconds'],
    ['another exercise', {}, { exercise_external_id: PUSH }, 'Changed by Sam · was Push-up', 'Changed by Sam, was Push-up'],
    ['the weight', { weight_lbs: 205 }, { weight_lbs: 185 }, 'Changed by Sam · was 185 lb', 'Changed by Sam, was 185 pounds'],
    ['no weight before', { weight_lbs: 45 }, { weight_lbs: null }, 'Changed by Sam · was no weight', 'Changed by Sam, was no weight'],
    ['the rest', { rest_seconds: 90 }, { rest_seconds: 120 }, 'Changed by Sam · was rest 2:00', 'Changed by Sam, was rest 2 minutes'],
    ['only its note', { notes: 'Pause at the bottom.' }, { notes: null }, 'Changed by Sam', 'Changed by Sam'],
  ])('%s', async (_what, now, was, shown, spoken) => {
    const view = await open(door, day([row(1, SQUAT, now), row(2, BENCH)], told([{ order: 1, was }])));
    expect(marks(view, door)).toEqual([shown]);
    expect(read(view, door)).toEqual([spoken]);
  });

  it('all of them on one day: each once, and under the list what was taken out', async () => {
    const view = await open(door, EVERYTHING);
    expect(marks(view, door)).toEqual(['Changed by Sam · was 3 × 10', 'Changed by Sam · was Push-up', 'Added by Sam']);
    expect(view.queryAllByTestId(door.marks).map((m) => StyleSheet.flatten(m.props.style).fontVariant)).toEqual([['tabular-nums'], undefined, ['tabular-nums']]);
    const all = words(view);
    expect(all.match(/by Sam/g)).toHaveLength(3);
    const order = ['Fewer reps today. Go slow.', '4 exercises', 'Back Squat', 'was 3 × 10', 'Added by Sam', 'Sam took out Romanian Deadlift.'].map((w) => all.indexOf(w));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect(order.filter((_, i) => door === TRAIN || i !== 1)).toEqual([...order.filter((_, i) => door === TRAIN || i !== 1)].sort((a, b) => a - b));
    expect(all).not.toMatch(/55 min/);
  });

  it('two taken out are named in one line; one that still stands in the list is not named', async () => {
    const rows = [row(3, SQUAT), row(4, BENCH)];
    const view = await open(door, day(rows, told([], { removed: [DEADLIFT, SQUAT, CURL] })));
    expect(view.getByText('Sam took out Romanian Deadlift and Calf Raise.')).toBeTruthy();
    await view.unmount();
    queryClient.clear();
    const again = await open(door, day(rows, told([], { removed: [SQUAT] })));
    expect(again.queryByText(/took out/)).toBeNull();
    expect(words(again)).not.toMatch(/55 min/); // one of two squats is gone all the same
  });
});

describe.each(DOORS)('what is not there says nothing, and the workout always shows: %s', (_name, door) => {
  it.each<[string, Extra]>([
    ['the field is null', { coach_changes: null }], ['the field is missing', {}], ['the field is a word', { coach_changes: 'none' }], ['the field is a list', { coach_changes: [] }],
    ['an empty object', { coach_changes: {} }], ['rows and removed are null', told(null, { removed: null })], ['rows is a word', told('all')],
    ['a row nobody has', told([{ order: 77, was: { sets: 4 } }, { order: 78, added: true }])],
    ['"was" is null', told([{ order: 1, was: null }])], ['"was" is a word', told([{ order: 1, was: 'squat' }])], ['"was" is empty', told([{ order: 1, was: {} }])],
    ['wrong types', told([null, 4, { was: { sets: 4 } }, { order: '1', was: { sets: 4 } }, { order: 1, added: 'yes' }, { order: 1, was: { sets: '4', unit: 'miles', rest_seconds: '60', exercise_external_id: 7, weight_lbs: 'heavy', notes: 3 } }], { removed: [null, 5, ''] })],
    ['a field the phone does not know', told([{ order: 1, was: { tempo: '3-1-1' } }], { kind: 'later' })],
  ])('%s', async (_what, extra) => {
    const view = await open(door, day([row(1, SQUAT), row(2, BENCH)], extra));
    expect([view.getByText('Back Squat'), view.getByText('Bench Press')]).toHaveLength(2);
    expect(marks(view, door)).toEqual([]);
    expect(words(view)).not.toMatch(/took out|adjusted|undefined|null/);
    expect(words(view)).toMatch(/bout 55 min/);
  });

  it('one broken entry hides only itself', async () => {
    const view = await open(door, day([row(1, SQUAT), row(2, BENCH), row(3, PULL)], told([{ order: 1, was: 5 }, { order: 2, was: { sets: 'x', rest_seconds: 0 } }, { order: 3, was: { sets: 4 } }], { by: 7, removed: [9, DEADLIFT] })));
    expect(marks(view, door)).toEqual(['Changed by Sam · was no rest', 'Changed by Sam · 3 sets, was 4']);
    expect(view.getByText('Sam took out Romanian Deadlift.')).toBeTruthy();
  });
});

describe.each(DOORS)('one source at a time: %s', (_name, door) => {
  const roman = [{ order: 1, sets: 2, sets_before: 4, client_reason: 'Easy week.' }];

  it('both sent: one mark, from the day\'s own record, and the rows stand as they are sent', async () => {
    const view = await open(door, day([row(1, SQUAT)], { roman_adjusted_sets: roman, ...told([{ order: 1, was: { sets: 5 }, reason: 'Knee first.' }]) }));
    expect(marks(view, door)).toEqual(['Changed by Sam · 3 sets, was 5']);
    expect(numbers(view, door)).toMatch(/^3 /);
    expect(words(view)).not.toMatch(/Easy week|was 4/);
    if (door === TRAIN) expect(view.getByTestId('train-block-A-reason').props.children).toBe('Knee first.');
  });

  it('the record says nothing about a count Roman changed: no mark', async () => {
    const view = await open(door, day([row(1, SQUAT)], { roman_adjusted_sets: roman, ...told([], { by: null, note_by: 'sam' }) }));
    expect([marks(view, door), numbers(view, door).slice(0, 2)]).toEqual([[], '3 ']);
  });

  it('no record, as today: Roman\'s count over the rows, with the old number, or without it when it was not saved', async () => {
    const view = await open(door, day([row(1, SQUAT), row(2, BENCH)], { coach_changes: null, roman_adjusted_sets: [...roman, { order: 2, sets: 3 }] }));
    expect(marks(view, door)).toEqual(['Changed by Sam · 2 sets, was 4', 'Updated by your coach']);
    expect(numbers(view, door)).toMatch(/^2 /);
    expect(words(view)).toMatch(/bout 55 min/);
  });

  it('only the note was written, over a count of Roman\'s: the coach who set the workout has made the change', async () => {
    mockCoaches = [{ coach_id: 'alex', name: 'Alex Kim' }, SAM];
    const view = await open(door, day([row(1, SQUAT)], { client_note: 'Go slow.', ...told([{ order: 1, was: { sets: 4 }, reason: 'Easy week.' }], { by: null, note_by: 'alex' }) }));
    expect(marks(view, door)).toEqual(['Changed by Sam · 3 sets, was 4']);
    expect(view.getByTestId('train-coach-note-author').props.children).toBe('Alex');
  });
});

describe.each(DOORS)('who it was: %s', (_name, door) => {
  const noted = (note_by: unknown) => day([row(1, SQUAT)], { client_note: ' Go slow. ', ...told([], { by: null, note_by }) });
  it.each<[string, unknown, string | null]>([['another coach of the client', 'alex', 'Alex'], ['a former coach', 'robin', null], ['nobody named', null, 'Sam']])(
    'the note is signed by its writer: %s', async (_who, by, signed) => {
      mockCoaches = [{ coach_id: 'alex', name: 'Alex Kim' }, SAM];
      const view = await open(door, noted(by));
      expect(within(view.getByTestId('train-coach-note')).getByText('Go slow.')).toBeTruthy();
      expect(view.queryByTestId('train-coach-note-author')?.props.children ?? null).toBe(signed);
      // A note alone is no change of the training.
      expect(words(view)).not.toMatch(/adjusted today|Changed by/);
      expect(words(view)).toMatch(/bout 55 min/);
    });

  it('a client without a coach sees no note card', async () => {
    mockCoachless = true;
    const view = await open(door, noted('sam'));
    expect(view.queryByTestId('train-coach-note')).toBeNull();
    expect(view.queryByText('Go slow.')).toBeNull();
  });

  it.each<[string, typeof mockCoaches]>([['not read yet', undefined], ['a former coach made it', [{ coach_id: 'alex', name: 'Alex Kim' }]], ['an address in place of a name', [{ coach_id: 'sam', name: 'sam@example.org' }]]])(
    'no name of the coach (%s): "your coach"', async (_why, coaches) => {
      mockCoaches = coaches;
      const view = await open(door, EVERYTHING);
      expect(marks(view, door)).toEqual(['Changed by your coach · was 3 × 10', 'Changed by your coach · was Push-up', 'Added by your coach']);
      expect(view.getByText('Your coach took out Romanian Deadlift.')).toBeTruthy();
      if (door === TRAIN) expect(view.getByText("Your coach adjusted today's workout.")).toBeTruthy();
      expect(words(view)).not.toMatch(/Sam|Alex|@/);
    });
});

describe('the name of an exercise that is no longer there', () => {
  const swapped = day([row(1, SQUAT)], told([{ order: 1, was: { exercise_external_id: PUSH } }], { removed: [DEADLIFT, CURL] }));
  it.each(DOORS)('comes later: only whose change it is until then, and Start is free: %s', async (_name, door) => {
    mockName.mockImplementation((id: string) => new Promise((resolve) => { setTimeout(() => resolve({ data: { id, name: NAMES[id] } }), id === SQUAT ? 0 : 1000); }));
    const view = await open(door, swapped);
    expect(marks(view, door)).toEqual(['Changed by Sam']);
    expect(words(view)).not.toMatch(/took out|Exercise\b(?!s)|900\d/);
    await fireEvent.press(view.getByTestId(door.start));
    expect(opened().map((p) => JSON.parse(p.exercises)[0].exerciseName)).toEqual(['Back Squat']);
    await pass(1000);
    expect(marks(view, door)).toEqual(['Changed by Sam · was Push-up']);
    expect(view.getByText('Sam took out Romanian Deadlift and Calf Raise.')).toBeTruthy();
  });

  it.each(DOORS)('cannot be had: it is left away, and never "was Exercise": %s', async (_name, door) => {
    mockName.mockImplementation(async (id: string) => {
      if (id === PUSH || id === CURL) throw { response: { status: 404 } };
      return { data: { id, name: NAMES[id] } };
    });
    const view = await open(door, swapped);
    await pass(5000);
    expect(marks(view, door)).toEqual(['Changed by Sam']);
    expect(view.getByText('Sam took out Romanian Deadlift.')).toBeTruthy();
    expect(words(view)).not.toMatch(/was Exercise|900\d/);
  });
});

describe('a superset', () => {
  const pair = (a: Extra, b: Extra) => [row(1, PULL, { superset_group_id: 'g', ...a }), row(2, SQUAT, { superset_group_id: 'g', ...b })];
  // the two rows now | what the server says | Train's one line | the marks on the page
  it.each<[string, unknown[], unknown[], string, string[]]>([
    ['the rounds', pair({}, {}), [{ order: 1, was: { sets: 4 } }, { order: 2, was: { sets: 4 } }], 'Changed by Sam · 3 sets, was 4', ['Changed by Sam · 3 sets, was 4', 'Changed by Sam · 3 sets, was 4']],
    ['one swapped, its weight and note with it', pair({}, {}), [{ order: 2, was: { exercise_external_id: PUSH, weight_lbs: 20, notes: 'Slow' } }], 'Changed by Sam · was Push-up', ['Changed by Sam · was Push-up']],
    ['one swapped and the rounds', pair({}, {}), [{ order: 1, was: { sets: 4 } }, { order: 2, was: { exercise_external_id: PUSH, sets: 4 } }], 'Changed by Sam', ['Changed by Sam · 3 sets, was 4', 'Changed by Sam · was Push-up']],
    ['one added', pair({}, {}), [{ order: 2, added: true }], 'Changed by Sam', ['Added by Sam']],
    ['the count of one', pair({}, {}), [{ order: 1, was: { reps_or_duration_seconds: 10 } }], 'Changed by Sam', ['Changed by Sam · was 3 × 10']],
    ['both swapped', pair({}, {}), [{ order: 1, was: { exercise_external_id: BENCH } }, { order: 2, was: { exercise_external_id: PUSH } }], 'Changed by Sam', ['Changed by Sam · was Bench Press', 'Changed by Sam · was Push-up']],
    ['the sets of one, and the rounds stay', pair({ sets: 2 }, {}), [{ order: 1, was: { sets: 3 } }], 'Changed by Sam', ['Changed by Sam · 2 sets, was 3']],
  ])('%s', async (_what, rows, changes, line, each) => {
    const train = await open(TRAIN, day(rows, told(changes)));
    expect(marks(train, TRAIN)).toEqual([line]);
    await train.unmount();
    expect(marks(await open(PAGE, day(rows, told(changes))), PAGE)).toEqual(each);
  });

  // The two can have different counts, and the block shows none: the old rounds are all that is true of both.
  it.each<[string, Extra, Extra]>([
    ['8 and 12', { reps_or_duration_seconds: 8 }, { reps_or_duration_seconds: 12 }], ['30 seconds and 12', { reps_or_duration_seconds: 30, unit: 'seconds' }, { reps_or_duration_seconds: 12 }],
  ])('other rounds read aloud say the old rounds and no count: %s', async (_what, a, b) => {
    const view = await open(TRAIN, day(pair(a, b), told([{ order: 1, was: { sets: 4 } }, { order: 2, was: { sets: 4 } }])));
    expect([marks(view, TRAIN), read(view, TRAIN)]).toEqual([['Changed by Sam · 3 sets, was 4'], ['Changed by Sam, was 4 sets']]);
  });

  it.each(DOORS)('uneven sets read as many rounds on both: %s', async (_name, door) => {
    const view = await open(door, day(pair({ sets: 2 }, { sets: 4 })));
    expect(words(view)).toContain(door === TRAIN ? 'Superset · 4 rounds' : 'Superset| · |4 rounds');
  });

  // LOGGER-SUPERSET-M: one rest after a round, so it stands on the superset's line; a row says its own only when the coach has changed it.
  it.each<[string, number | null, number | null, Extra, string, string[]]>([
    ['the longest one', 45, 60, {}, ' · rest 1:00', ['', '']], ['one left empty', null, 90, {}, ' · rest 1:30', ['', '']], ['none written', null, null, {}, '', ['', '']], ['0 on both', 0, 0, {}, '', ['', '']],
    ['one changed by the coach', 90, 60, told([{ order: 1, was: { rest_seconds: 60 } }]), ' · rest 1:30', [' · rest 1:30', '']],
  ])('the page says its rest once: %s', async (_what, a, b, extra, rest, each) => {
    const view = await open(PAGE, day([...pair({ rest_seconds: a }, { rest_seconds: b }), row(3, BENCH, { rest_seconds: 120 })], extra));
    const line = within(view.getByTestId('assignment-block-A')).getByText(/^Superset/);
    expect([line.props.children].flat().join('')).toBe(`Superset · 3 rounds${rest}`);
    expect([1, 2, 3].map((n) => numbers(view, PAGE, n))).toEqual([...each.map((x) => `3 sets × 8 reps${x}`), '3 sets × 8 reps · rest 2:00']);
  });
});

describe('one line of a superset on Train for more than one change, or for one that is no swap alone', () => {
  const pair = (a: Extra = {}, b: Extra = {}) => [row(1, PULL, { superset_group_id: 'g', ...a }), row(2, SQUAT, { superset_group_id: 'g', ...b })];
  it.each<[string, unknown[], Extra, string, string | null]>([
    ['the reason stands on its second exercise', pair(), told([{ order: 1, was: { sets: 4 } }, { order: 2, was: { sets: 4 }, reason: 'For your knee.' }]), 'Changed by Sam · 3 sets, was 4', 'For your knee.'],
    ['one swapped, and its rest', pair(), told([{ order: 2, was: { exercise_external_id: PUSH, rest_seconds: 30 } }]), 'Changed by Sam', null],
    ['one swapped, and its count', pair(), told([{ order: 1, was: { exercise_external_id: PUSH, reps_or_duration_seconds: 5 } }]), 'Changed by Sam', null],
    ['the sets of the shorter one, and the rounds stay', pair({ sets: 3 }, { sets: 4 }), told([{ order: 1, was: { sets: 2 } }]), 'Changed by Sam', null],
    ['Roman, without the old number', pair(), { roman_adjusted_sets: [{ order: 2, sets: 5 }] }, 'Updated by your coach', null],
    ['Roman, one without the old number, and an empty note', pair(), { client_note: '   ', roman_adjusted_sets: [{ order: 1, sets: 2, sets_before: 3, client_reason: null }, { order: 2, sets: 2 }] }, 'Updated by your coach', null],
    ['Roman, one exercise, and the rounds go up', pair(), { roman_adjusted_sets: [{ order: 2, sets: 5, sets_before: 3, client_reason: 'Stronger.' }] }, 'Changed by Sam · 5 sets, was 3', 'Stronger.'],
  ])('%s', async (_what, rows, extra, line, reason) => {
    const view = await open(TRAIN, day(rows, extra));
    expect([marks(view, TRAIN), view.queryByTestId('train-block-A-reason')?.props.children ?? null]).toEqual([[line], reason]);
    expect(view.queryByTestId('train-coach-note')).toBeNull();
    expect(words(view)).not.toMatch(/undefined|null|NaN/);
  });
});

describe('who signs the note of an exercise on Train', () => {
  const noted = (changes: unknown[], by = 'alex') => day([row(1, SQUAT, { notes: 'Pause at the bottom.' }), row(2, BENCH)], told(changes, { by }));
  it.each<[string, unknown, string | null]>([
    ['written in the change', noted([{ order: 1, was: { notes: null } }]), 'Alex'], ['on an added exercise', noted([{ order: 1, added: true }]), 'Alex'],
    ['on a swapped one', noted([{ order: 1, was: { exercise_external_id: PUSH, notes: null } }]), 'Alex'], ['as first given, its sets changed by another coach', noted([{ order: 1, was: { sets: 4 } }]), 'Sam'],
    ['as first given, another exercise changed', noted([{ order: 2, was: { notes: null } }]), 'Sam'], ['written by a former coach', noted([{ order: 1, was: { notes: null } }], 'robin'), null],
  ])('%s', async (_what, answer, who) => {
    mockCoaches = [{ coach_id: 'alex', name: 'Alex Kim' }, SAM];
    const view = await open(TRAIN, answer);
    expect(view.getByTestId('train-coach-note')).toBeTruthy();
    expect(view.queryByTestId('train-coach-note-author')?.props.children ?? null).toBe(who);
  });
});

it.each(DOORS)('two ids of one exercise are no swap, and nobody took it out: %s', async (_name, door) => {
  mockName.mockImplementation(async (id: string) => ({ data: { id, name: id === '9901' ? 'back squat' : NAMES[id] } }));
  for (const [more, line, removed, out] of [[{}, 'Changed by Sam', [], null], [{ reps_or_duration_seconds: 10 }, 'Changed by Sam · was 3 × 10', [DEADLIFT], 'Sam took out Romanian Deadlift.']] as const) {
    queryClient.clear();
    const view = await open(door, day([row(1, SQUAT), row(2, BENCH)], told([{ order: 1, was: { exercise_external_id: '9901', ...more } }], { removed: ['9901', ...removed] })));
    expect([marks(view, door), view.queryByTestId(/taken-out$/)?.props.children ?? null]).toEqual([[line], out]);
    await view.unmount();
  }
});

it("the day's note stands aside on the page while the tour points at the first exercise", async () => {
  const flags = jest.requireMock('../../../config/featureFlags').featureFlags;
  flags.clientTutorial = true;
  const view = await open(PAGE, day([row(1, SQUAT)], { client_note: 'Go slow.', ...told([], { by: null, note_by: 'sam' }) }));
  expect(view.queryByText('Go slow.')).not.toBeNull();
  const tour = { ...useTutorialStore.getState().tutorial, status: 'active', stepIndex: TUTORIAL_STEPS.findIndex((x) => x.id === 'first_exercise'), gateIndex: 0 };
  await act(async () => { useTutorialStore.setState({ tutorial: tour as never }); });
  expect(view.queryByText('Go slow.')).toBeNull();
  await view.unmount();
  useTutorialStore.setState(useTutorialStore.getInitialState(), true);
  flags.clientTutorial = false;
});

/** What the server's own functions answer (its main a641a933: placedRows, withNewNumbers, withNewNote, coachChanges), printed by a run and copied here. */
const ANSWERS = {
  untouched: {"exercises": [{"order": 1, "exercise_external_id": "9001", "sets": 3, "reps_or_duration_seconds": 10, "unit": "reps", "weight_lbs": null, "rest_seconds": null, "superset_group_id": null, "notes": null}, {"order": 2, "exercise_external_id": "9002", "sets": 3, "reps_or_duration_seconds": 10, "unit": "reps", "weight_lbs": 95, "rest_seconds": 90, "superset_group_id": null, "notes": null}, {"order": 3, "exercise_external_id": "9003", "sets": 3, "reps_or_duration_seconds": 10, "unit": "reps", "weight_lbs": null, "rest_seconds": null, "superset_group_id": "g", "notes": null}, {"order": 4, "exercise_external_id": "9004", "sets": 3, "reps_or_duration_seconds": 10, "unit": "reps", "weight_lbs": null, "rest_seconds": null, "superset_group_id": "g", "notes": null}, {"order": 5, "exercise_external_id": "9006", "sets": 3, "reps_or_duration_seconds": 10, "unit": "reps", "weight_lbs": null, "rest_seconds": null, "superset_group_id": null, "notes": null}], "client_note": null, "roman_adjusted_sets": [], "coach_changes": null},
  all: {"exercises": [{"exercise_external_id": "9001", "sets": 3, "reps_or_duration_seconds": 8, "unit": "reps", "weight_lbs": null, "rest_seconds": null, "superset_group_id": null, "notes": null, "order": 6}, {"exercise_external_id": "9002", "sets": 3, "reps_or_duration_seconds": 10, "unit": "reps", "weight_lbs": 95, "rest_seconds": 0, "superset_group_id": null, "notes": null, "order": 7}, {"exercise_external_id": "9003", "sets": 3, "reps_or_duration_seconds": 10, "unit": "reps", "weight_lbs": null, "rest_seconds": null, "superset_group_id": "g", "notes": null, "order": 8}, {"exercise_external_id": "9007", "sets": 3, "reps_or_duration_seconds": 10, "unit": "reps", "weight_lbs": null, "rest_seconds": null, "superset_group_id": "g", "notes": null, "order": 9}, {"exercise_external_id": "9005", "sets": 3, "reps_or_duration_seconds": 12, "unit": "reps", "weight_lbs": null, "rest_seconds": null, "superset_group_id": null, "notes": null, "order": 10}], "client_note": "Go slow.", "roman_adjusted_sets": [], "coach_changes": {"by": "sam", "note_by": "sam", "rows": [{"order": 6, "was": {"reps_or_duration_seconds": 10}}, {"order": 7, "was": {"rest_seconds": 90}}, {"order": 9, "was": {"exercise_external_id": "9004"}}, {"order": 10, "added": true}], "removed": ["9006"]}},
  back: {"exercises": [{"exercise_external_id": "9001", "sets": 3, "reps_or_duration_seconds": 10, "unit": "reps", "weight_lbs": null, "rest_seconds": null, "superset_group_id": null, "notes": null, "order": 11}, {"exercise_external_id": "9002", "sets": 3, "reps_or_duration_seconds": 10, "unit": "reps", "weight_lbs": 95, "rest_seconds": 90, "superset_group_id": null, "notes": null, "order": 12}, {"exercise_external_id": "9003", "sets": 3, "reps_or_duration_seconds": 10, "unit": "reps", "weight_lbs": null, "rest_seconds": null, "superset_group_id": "g", "notes": null, "order": 13}, {"exercise_external_id": "9004", "sets": 3, "reps_or_duration_seconds": 10, "unit": "reps", "weight_lbs": null, "rest_seconds": null, "superset_group_id": "g", "notes": null, "order": 14}], "client_note": "Go slow.", "roman_adjusted_sets": [], "coach_changes": {"by": "sam", "note_by": "sam", "rows": [], "removed": ["9006"]}},
  two: {"exercises": [{"exercise_external_id": "9001", "sets": 4, "reps_or_duration_seconds": 10, "unit": "reps", "weight_lbs": null, "rest_seconds": null, "superset_group_id": null, "notes": "Pause at the bottom.", "order": 11}, {"exercise_external_id": "9002", "sets": 3, "reps_or_duration_seconds": 10, "unit": "reps", "weight_lbs": 95, "rest_seconds": 90, "superset_group_id": null, "notes": null, "order": 12}, {"exercise_external_id": "9003", "sets": 3, "reps_or_duration_seconds": 10, "unit": "reps", "weight_lbs": null, "rest_seconds": null, "superset_group_id": "g", "notes": null, "order": 13}, {"exercise_external_id": "9004", "sets": 3, "reps_or_duration_seconds": 10, "unit": "reps", "weight_lbs": null, "rest_seconds": null, "superset_group_id": "g", "notes": null, "order": 14}, {"exercise_external_id": "9006", "sets": 3, "reps_or_duration_seconds": 10, "unit": "reps", "weight_lbs": null, "rest_seconds": null, "superset_group_id": null, "notes": null, "order": 15}], "client_note": null, "roman_adjusted_sets": [], "coach_changes": {"by": "alex", "note_by": null, "rows": [{"order": 11, "was": {"sets": 3, "notes": null}}], "removed": []}},
  roman: {"exercises": [{"order": 1, "exercise_external_id": "9001", "sets": 2, "reps_or_duration_seconds": 10, "unit": "reps", "weight_lbs": null, "rest_seconds": null, "superset_group_id": null, "notes": null}, {"order": 2, "exercise_external_id": "9002", "sets": 3, "reps_or_duration_seconds": 10, "unit": "reps", "weight_lbs": 95, "rest_seconds": 90, "superset_group_id": null, "notes": null}, {"order": 3, "exercise_external_id": "9003", "sets": 3, "reps_or_duration_seconds": 10, "unit": "reps", "weight_lbs": null, "rest_seconds": null, "superset_group_id": "g", "notes": null}, {"order": 4, "exercise_external_id": "9004", "sets": 3, "reps_or_duration_seconds": 10, "unit": "reps", "weight_lbs": null, "rest_seconds": null, "superset_group_id": "g", "notes": null}, {"order": 5, "exercise_external_id": "9006", "sets": 3, "reps_or_duration_seconds": 10, "unit": "reps", "weight_lbs": null, "rest_seconds": null, "superset_group_id": null, "notes": null}], "client_note": null, "roman_adjusted_sets": [{"order": 1, "sets": 2, "sets_before": 3, "client_reason": "Easy week."}], "coach_changes": null},
  romanNote: {"exercises": [{"order": 1, "exercise_external_id": "9001", "sets": 2, "reps_or_duration_seconds": 10, "unit": "reps", "weight_lbs": null, "rest_seconds": null, "superset_group_id": null, "notes": null}, {"order": 2, "exercise_external_id": "9002", "sets": 3, "reps_or_duration_seconds": 10, "unit": "reps", "weight_lbs": 95, "rest_seconds": 90, "superset_group_id": null, "notes": null}, {"order": 3, "exercise_external_id": "9003", "sets": 3, "reps_or_duration_seconds": 10, "unit": "reps", "weight_lbs": null, "rest_seconds": null, "superset_group_id": "g", "notes": null}, {"order": 4, "exercise_external_id": "9004", "sets": 3, "reps_or_duration_seconds": 10, "unit": "reps", "weight_lbs": null, "rest_seconds": null, "superset_group_id": "g", "notes": null}, {"order": 5, "exercise_external_id": "9006", "sets": 3, "reps_or_duration_seconds": 10, "unit": "reps", "weight_lbs": null, "rest_seconds": null, "superset_group_id": null, "notes": null}], "client_note": "Go slow.", "roman_adjusted_sets": [{"order": 1, "sets": 2, "sets_before": 3, "client_reason": "Easy week."}], "coach_changes": {"by": null, "note_by": "alex", "rows": [{"order": 1, "was": {"sets": 3}, "reason": "Easy week."}], "removed": []}},
  romanBack: {"exercises": [{"exercise_external_id": "9001", "sets": 3, "reps_or_duration_seconds": 10, "unit": "reps", "weight_lbs": null, "rest_seconds": null, "superset_group_id": null, "notes": null, "order": 6}, {"exercise_external_id": "9002", "sets": 3, "reps_or_duration_seconds": 10, "unit": "reps", "weight_lbs": 95, "rest_seconds": 90, "superset_group_id": null, "notes": null, "order": 7}, {"exercise_external_id": "9003", "sets": 3, "reps_or_duration_seconds": 10, "unit": "reps", "weight_lbs": null, "rest_seconds": null, "superset_group_id": "g", "notes": null, "order": 8}, {"exercise_external_id": "9004", "sets": 3, "reps_or_duration_seconds": 10, "unit": "reps", "weight_lbs": null, "rest_seconds": null, "superset_group_id": "g", "notes": null, "order": 9}, {"exercise_external_id": "9006", "sets": 3, "reps_or_duration_seconds": 10, "unit": "reps", "weight_lbs": null, "rest_seconds": null, "superset_group_id": null, "notes": null, "order": 10}], "client_note": null, "roman_adjusted_sets": [{"order": 6, "sets": 3, "sets_before": 4, "client_reason": "Easy week."}], "coach_changes": null},
};
const real = (name: keyof typeof ANSWERS) => { const { exercises, ...rest } = ANSWERS[name]; return day(exercises, rest); };
describe.each(DOORS)("the answers of the server's own functions: %s", (_name, door) => {
  it.each<[keyof typeof ANSWERS, string[], string | null, boolean, string | null]>([
    ['untouched', [], null, true, null],
    ['all', ['Changed by Sam · was 3 × 10', 'Changed by Sam · was rest 1:30', 'Changed by Sam · was Push-up', 'Added by Sam'], 'Sam took out Romanian Deadlift.', false, 'Sam'],
    ['back', [], 'Sam took out Romanian Deadlift.', false, 'Sam'],
    ['two', ['Changed by Alex · 4 sets, was 3'], null, false, null],
    ['roman', ['Changed by Sam · 2 sets, was 3'], null, true, null],
    ['romanNote', ['Changed by Sam · 2 sets, was 3'], null, false, 'Alex'],
    ['romanBack', ['Changed by Sam · 3 sets, was 4'], null, true, null], // the server says nothing itself, so Roman's own count is told
  ])('%s', async (name, lines, out, minutes, author) => {
    mockCoaches = [{ coach_id: 'alex', name: 'Alex Kim' }, SAM];
    const view = await open(door, real(name));
    expect(marks(view, door)).toEqual(lines);
    expect(view.queryByTestId(/taken-out$/)?.props.children ?? null).toBe(out);
    expect(/55 min/.test(words(view))).toBe(minutes);
    if (author) expect(view.queryByTestId('train-coach-note-author')?.props.children ?? null).toBe(author);
  });
});

describe('the rest is on the screen when the mark speaks of it', () => {
  it.each<[string, number | null, number | null, string, string]>([
    ['longer', 90, 120, 'rest 1:30', 'was rest 2:00'], ['to none', 0, 60, 'no rest', 'was rest 1:00'],
    ['from an empty one', 90, null, 'rest 1:30', 'was rest 1:00'], ['to an empty one', null, 90, 'rest 1:00', 'was rest 1:30'],
  ])('%s', async (_what, now, was, rest, before) => {
    const answer = day([row(1, SQUAT, { rest_seconds: now }), row(2, BENCH, { rest_seconds: 45 }), row(3, PULL)], told([{ order: 1, was: { rest_seconds: was } }]));
    const train = await open(TRAIN, answer);
    expect([1, 2, 3].map((n) => numbers(train, TRAIN, n))).toEqual([`3 × 8 · ${rest}`, '3 × 8', '3 × 8']);
    expect(marks(train, TRAIN)).toEqual([`Changed by Sam · ${before}`]);
    await train.unmount();
    const page = await open(PAGE, answer);
    expect([1, 2, 3].map((n) => numbers(page, PAGE, n))).toEqual([`3 sets × 8 reps · ${rest}`, '3 sets × 8 reps · rest 0:45', '3 sets × 8 reps']);
    expect(marks(page, PAGE)).toEqual([`Changed by Sam · ${before}`]);
  });
});

describe('the minutes of the plan', () => {
  const PAGES: Array<[string, () => React.ReactElement]> = [['Train', TRAIN.page], ['the page', PAGE.page], ['Your workouts', () => <ClientWorkoutViewerScreen />]];
  const others = [
    ...[{ sets: 4 }, { reps_or_duration_seconds: 10 }, { unit: 'seconds' }, { exercise_external_id: PUSH }, { rest_seconds: 0 }].map((was) => told([{ order: 1, was }])),
    told([{ order: 2, added: true }]), told([], { removed: [DEADLIFT] }),
  ];
  const same = [told([{ order: 1, was: { notes: 'Slow', weight_lbs: 20 } }], { note_by: 'sam' }), { roman_adjusted_sets: [{ order: 1, sets: 3, sets_before: 4 }] }, {}];
  it.each(PAGES)('are left out when the exercises are others, and stay for a note, a weight or a count of Roman\'s: %s', async (_name, page) => {
    for (const extra of [...others, ...same]) {
      queryClient.clear();
      const view = await show(page, day([row(1, SQUAT), row(2, BENCH)], extra));
      expect(words(view)).toMatch(/2\|? ?\|?exercise/);
      expect([extra, /55/.test(words(view))]).toEqual([extra, same.includes(extra)]);
      await view.unmount();
    }
  });
});

describe('the day', () => {
  it('"adjusted today" stands on Train for today\'s changes: not for a note alone, another day, or on the page', async () => {
    for (const [door, answer, there] of [
      [TRAIN, EVERYTHING, true], [TRAIN, day([row(1, SQUAT)], told([], { removed: [SQUAT] })), true], // no name is left to say, and it was taken out
      [TRAIN, day([row(1, SQUAT)], { client_note: 'Go slow.', ...told([], { note_by: 'sam' }) }), false], [TRAIN, { ...EVERYTHING, scheduled_for: '2026-11-27T00:00:00.000Z' }, false], [PAGE, EVERYTHING, false],
    ] as Array<[Door, unknown, boolean]>) {
      queryClient.clear();
      const view = await open(door, answer);
      expect([answer, view.queryByText("Sam adjusted today's workout.") !== null]).toEqual([answer, there]);
      await view.unmount();
    }
  });

  it.each([
    [WED, 'Strength · Today', '12:00:00'], [WED, 'Strength · Today', '23:59:00'], [WED, 'Strength · Today', '00:01:00'], ['2026-11-24', 'Strength · Tue, Nov 24', '00:01:00'],
    ['2026-11-26', 'Strength · Thu, Nov 26', '23:59:00'], ['not a day', 'Strength', '12:00:00'],
  ])('the page says its day above the title, by the clock of the phone: %s, "%s" at %s', async (date, line, at) => {
    jest.setSystemTime(new Date(`${WED}T${at}`));
    const view = await open(PAGE, day([row(1, SQUAT)], { scheduled_for: date }));
    expect(view.getByText(line)).toBeTruthy();
    expect(words(view).indexOf(line)).toBeLessThan(words(view).indexOf('Full body A'));
  });

  it.each(DOORS)('a day nobody changed says nothing new: %s', async (_name, door) => {
    const view = await open(door, day([row(1, SQUAT, { rest_seconds: 90 })]));
    expect(marks(view, door)).toEqual([]);
    expect(numbers(view, door)).toBe(door === TRAIN ? '3 × 8' : '3 sets × 8 reps · rest 1:30');
    expect(words(view)).toMatch(/bout 55 min/);
    expect(words(view)).not.toMatch(/Sam|Changed|Added|Updated|adjusted|took out/);
  });

  it('a finished day keeps its marks and its note, without Start', async () => {
    const view = await open(PAGE, { ...EVERYTHING, completed_at: `${WED}T10:00:00.000Z` });
    expect(marks(view, PAGE)).toHaveLength(3);
    expect(view.getByText('Fewer reps today. Go slow.')).toBeTruthy();
    expect(view.queryByTestId('assignment-start')).toBeNull();
  });

  it('a change that arrives while the page is open: the marks appear on the list that stands', async () => {
    const view = await open(PAGE, day([row(1, SQUAT, { reps_or_duration_seconds: 10 }), row(2, BENCH)]));
    const list = view.getByTestId('assignment-detail-scroll');
    mockRows.mockReturnValue([day([row(3, SQUAT), row(4, BENCH)], told([{ order: 3, was: { reps_or_duration_seconds: 10 } }]))]);
    await appToFront();
    expect(marks(view, PAGE)).toEqual(['Changed by Sam · was 3 × 10']);
    expect(view.getByTestId('assignment-detail-scroll')).toBe(list);
    // Set back to where it began: the mark is gone.
    mockRows.mockReturnValue([day([row(5, SQUAT, { reps_or_duration_seconds: 10 }), row(6, BENCH)])]);
    await appToFront();
    expect(marks(view, PAGE)).toEqual([]);
  });
});

describe.each(DOORS)('in the middle of a workout on %s', (_name, door) => {
  const LINE = 'changed this workout after you started. You finish it as it began.';
  const began = [row(1, SQUAT, { reps_or_duration_seconds: 10, notes: 'Pause at the bottom.' }), row(2, CURL)]; // the deadlift was gone before the start
  /** Starts the day as it stood, ticks a set and leaves it on the phone. */
  const underWay = async (answer: unknown) => {
    const view = await open(door, answer);
    await fireEvent.press(view.getByTestId(door.start));
    await pass(5);
    const [params] = opened();
    await view.unmount();
    const sessionExercises = routineSessionExercises(params.exercises);
    sessionExercises[0].sets[0].completed = true;
    await saveActiveWorkoutSession('client-a', {
      startedAtMs: Date.now(), routineName: 'Full body A', exercisesJson: params.exercises, assignmentId: 'wed', idempotencyKey: 'k', sessionExercises,
    });
    queryClient.clear();
  };

  it('the coach changed it since: the exercises it began with, one line that says so, and nothing of the new version', async () => {
    await underWay(day(began));
    const view = await open(door, EVERYTHING);
    const all = words(view);
    expect(view.getByText(`Sam ${LINE}`)).toBeTruthy();
    expect(all).toMatch(/Calf Raise/);
    expect(all).not.toMatch(/Glute Bridge|by Sam|took out|adjusted today|55 min|Fewer reps/);
    expect(view.queryByTestId('train-coach-note')).toBeNull();
    expect(marks(view, door)).toEqual([]);
    const [button, line, list] = [all.indexOf(door === TRAIN ? 'Resume workout' : 'Full body A'), all.indexOf(LINE), all.indexOf('Back Squat')];
    expect(button < line && line < list).toBe(true);
    expect(faults(view, hold(320, 2), 1)).toEqual([]);
  });

  // Every save of the coach gives the rows new numbers: a number alone is no other exercise.
  it('the same exercises, one with a new note: the page as without a started workout, and the note on it', async () => {
    await underWay(day([row(1, SQUAT), row(2, BENCH)]));
    const view = await open(door, day([row(3, SQUAT, { notes: 'Slow on the way down.' }), row(4, BENCH)], told([{ order: 3, was: { notes: null } }])));
    expect(view.queryByText(new RegExp(LINE))).toBeNull();
    expect(marks(view, door)).toEqual(['Changed by Sam']);
    expect(words(view)).toMatch(/Slow on the way down\./);
    expect(view.getByTestId(door.start)).toBeTruthy();
    expect(words(view)).toMatch(/Resume workout/);
  });

  it('a day the coach changed and put back as it was: no word of a change', async () => {
    await underWay(day([row(1, SQUAT), row(2, BENCH)]));
    const view = await open(door, day([row(5, SQUAT), row(6, BENCH)], { coach_changes: null }));
    expect(view.queryByText(new RegExp(LINE))).toBeNull();
    expect(words(view)).toMatch(/bout 55 min/);
  });

  it('without a name, and without a word from the server: "Your coach"', async () => {
    await underWay(day(began));
    mockCoaches = undefined;
    const view = await open(door, day([row(3, SQUAT)]));
    expect(view.getByText(`Your coach ${LINE}`)).toBeTruthy();
  });

  it('it was changed before the start: the same exercises, and everything as without a started workout', async () => {
    const fresh = await open(door, EVERYTHING);
    const before = words(fresh);
    await fresh.unmount();
    queryClient.clear();
    await underWay(EVERYTHING);
    const view = await open(door, EVERYTHING);
    expect(view.queryByText(new RegExp(LINE))).toBeNull();
    expect(marks(view, door)).toEqual(['Changed by Sam · was 3 × 10', 'Changed by Sam · was Push-up', 'Added by Sam']);
    const without = (s: string) => s.replace(/Start workout|Resume workout/g, '').slice(s.indexOf('Full body A'));
    if (door === PAGE) expect(without(words(view))).toBe(without(before));
  });
});

describe('on a phone', () => {
  const FULL = day([
    row(1, PULL, { superset_group_id: 'g' }), row(2, SQUAT, { superset_group_id: 'g' }), row(3, BENCH, { rest_seconds: 90 }), row(4, PUSH), row(5, BRIDGE),
  ], { client_note: 'Go slow.', ...told([
    { order: 1, was: { sets: 4 }, reason: 'An easier week for your knee.' }, { order: 2, was: { sets: 4 } }, { order: 3, was: { rest_seconds: 120 } },
    { order: 4, was: { exercise_external_id: DEADLIFT } }, { order: 5, added: true },
  ], { note_by: 'sam', removed: [DEADLIFT, CURL] }) });
  it.each(DOORS)('no new line is cut off, off the screen or broken inside a word, with a short and a long name: %s', async (_name, door) => {
    const wrong: string[] = [];
    for (const width of [320, 375, 390]) for (const text of [1, 1.3, 2]) for (const name of ['Sam Rivera', 'Maximiliana Rivera']) {
      queryClient.clear();
      mockCoaches = [{ coach_id: 'sam', name }];
      const phone = hold(width, text);
      const view = await open(door, FULL);
      // The note, the marks, the rest beside them, what was taken out; on Train the reason and "adjusted today" too.
      wrong.push(...faults(view, phone, (door === TRAIN ? 9 : 8) + (name[0] === 'M' ? 1 : 0)));
      await view.unmount();
    }
    expect(wrong).toEqual([]);
  }, 120000);
});

describe('the edges', () => {
  it('200 exercises, all changed: each has its mark', async () => {
    const rows = Array.from({ length: 200 }, (_, i) => row(i + 1, i % 2 ? SQUAT : BENCH));
    for (const [, door] of DOORS) {
      const view = await open(door, day(rows, told(rows.map((r) => ({ order: r.order, was: { sets: 4 } })))));
      expect(marks(view, door)).toEqual(Array(200).fill('Changed by Sam · 3 sets, was 4'));
      await view.unmount();
    }
  });

  it.each(DOORS)('the same exercise twice, one of them swapped in: %s', async (_name, door) => {
    const view = await open(door, day([row(3, SQUAT), row(4, SQUAT)], told([{ order: 4, was: { exercise_external_id: PUSH } }])));
    expect(marks(view, door)).toEqual(['Changed by Sam · was Push-up']);
  });

  it.each(DOORS)('everything is new and everything else is gone: %s', async (_name, door) => {
    const view = await open(door, day([row(9, BRIDGE)], told([{ order: 9, added: true }], { removed: [SQUAT, BENCH, PULL] })));
    expect(marks(view, door)).toEqual(['Added by Sam']);
    expect(view.getByText('Sam took out Back Squat, Bench Press and Pull Up.')).toBeTruthy();
  });

  it.each(DOORS)('a name with an apostrophe, and one of 40 letters: %s', async (_name, door) => {
    for (const name of ["D'Angelo Reyes", `${'Maximiliana'.repeat(4).slice(0, 40)} Reyes`]) {
      queryClient.clear();
      mockCoaches = [{ coach_id: 'sam', name }];
      const view = await open(door, EVERYTHING);
      expect(marks(view, door)[2]).toBe(`Added by ${name.split(' ')[0]}`);
      await view.unmount();
    }
  });
});
