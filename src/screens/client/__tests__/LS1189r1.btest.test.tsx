/** Review seat LS, round 1 of growth-project-mobile#1189: the first group is red at the head it was written for, the rest holds there. */
import React from 'react';
import { act, cleanup, render } from '@testing-library/react-native';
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
  featureFlags: { ...jest.requireActual('../../../config/featureFlags').featureFlags, clientTrainV2: true, romanChat: false, clientTutorial: true },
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
import type { Part } from '../../../testSupport/phoneScreen';
import { TUTORIAL_STEPS } from '../../../tutorial/tutorialSteps';
import { useTutorialStore } from '../../../tutorial/tutorialStore';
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
beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(`${WED}T12:00:00`) });
  mockNavigate.mockReset();
  [mockCoachless, mockCoaches] = [false, [SAM]];
  mockName.mockReset().mockImplementation(async (id: string) => ({ data: { id, name: NAMES[id] } }));
  await AsyncStorage.clear();
});
afterEach(async () => { await cleanup(); queryClient.clear(); useTutorialStore.setState(useTutorialStore.getInitialState(), true); jest.useRealTimers(); });

const ALEX = { coach_id: 'alex', name: 'Alex Kim' };
const signed = (view: View) => view.queryByTestId('train-coach-note-author')?.props.children ?? null;
const pair = (a: Extra, b: Extra) => [row(1, PULL, { superset_group_id: 'g', ...a }), row(2, SQUAT, { superset_group_id: 'g', ...b })];

describe('RED at 3fb91f34: the rounds of a superset, read aloud on Train', () => {
  // The block shows no count, and its exercises can have different ones: the old rounds are all that is true of both.
  it.each<[string, Extra, Extra]>([
    ['8 and 12', { reps_or_duration_seconds: 8 }, { reps_or_duration_seconds: 12 }],
    ['30 seconds and 12', { reps_or_duration_seconds: 30, unit: 'seconds' }, { reps_or_duration_seconds: 12 }],
  ])('do not say the count of one of its exercises as if both had it: %s', async (_n, a, b) => {
    const view = await open(TRAIN, day(pair(a, b), told([{ order: 1, was: { sets: 4 } }, { order: 2, was: { sets: 4 } }])));
    expect(marks(view, TRAIN)).toEqual(['Changed by Sam · 3 sets, was 4']);
    expect(read(view, TRAIN)[0]).toMatch(/^Changed by Sam/);
    expect(read(view, TRAIN)[0]).not.toMatch(/of \d/);
  });
});

describe('right today, and held by no test before: who signs a note that stands in a row (Train)', () => {
  const noted = (rows: unknown[], by: string) => day([row(1, SQUAT, { notes: 'Pause at the bottom.' }), row(2, BENCH)], told(rows, { by }));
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

describe('right today, and held by no test before: the one line of a superset on Train', () => {
  it.each<[string, unknown[], Extra, string, string | null]>([
    ['the reason of its second exercise', pair({}, {}), told([{ order: 1, was: { sets: 4 } }, { order: 2, was: { sets: 4 }, reason: 'For your knee.' }]), 'Changed by Sam · 3 sets, was 4', 'For your knee.'],
    ['one swapped and its rest', pair({}, {}), told([{ order: 2, was: { exercise_external_id: PUSH, rest_seconds: 30 } }]), 'Changed by Sam', null],
    ['one swapped and its count', pair({}, {}), told([{ order: 1, was: { exercise_external_id: PUSH, reps_or_duration_seconds: 5 } }]), 'Changed by Sam', null],
    ['the sets of the shorter one, and the rounds stay', pair({ sets: 3 }, { sets: 4 }), told([{ order: 1, was: { sets: 2 } }]), 'Changed by Sam', null],
    ['Roman, without the old number', pair({}, {}), { roman_adjusted_sets: [{ order: 2, sets: 5 }] }, 'Updated by your coach', null],
    ['Roman, one exercise, the rounds go up', pair({}, {}), { roman_adjusted_sets: [{ order: 2, sets: 5, sets_before: 3, client_reason: 'Stronger.' }] }, 'Changed by Sam · 5 sets, was 3', 'Stronger.'],
  ])('%s', async (_n, rows, extra, line, reason) => {
    const view = await open(TRAIN, day(rows, extra));
    expect(marks(view, TRAIN)).toEqual([line]);
    expect(view.queryByTestId('train-block-A-reason')?.props.children ?? null).toBe(reason);
  });
});

it.each(DOORS)('right today, and held by no test before: two ids of one exercise are no swap, and nobody took it out: %s', async (_n, door) => {
  mockName.mockImplementation(async (id: string) => ({ data: { id, name: id === '9901' ? 'back squat' : NAMES[id] } }));
  const view = await open(door, day([row(1, SQUAT), row(2, BENCH)], told([{ order: 1, was: { exercise_external_id: '9901' } }], { removed: ['9901'] })));
  expect(marks(view, door)).toEqual(['Changed by Sam']);
  expect(words(view)).not.toMatch(/took out/);
});

it("right today, and held by no test before: the day's note makes room while the tour points at the first exercise", async () => {
  const noted = day([row(1, SQUAT)], { client_note: 'Go slow.', ...told([], { by: null, note_by: 'sam' }) });
  const view = await open(PAGE, noted);
  expect(view.queryByText('Go slow.')).not.toBeNull();
  const tour = { ...useTutorialStore.getState().tutorial, status: 'active', stepIndex: TUTORIAL_STEPS.findIndex((x) => x.id === 'first_exercise'), gateIndex: 0 };
  await act(async () => { useTutorialStore.setState({ tutorial: tour as never }); });
  expect(view.queryByText('Go slow.')).toBeNull();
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
    ['back', [], 'Sam took out Romanian Deadlift.', false, 'Sam'],
    ['two', ['Changed by Alex · 4 sets, was 3'], null, false, null],
    ['roman', ['Changed by Sam · 2 sets, was 3'], null, true, null],
    ['romanNote', ['Changed by Sam · 2 sets, was 3'], null, false, 'Alex'],
    ['romanBack', ['Changed by Sam · 3 sets, was 4'], null, true, null], // the server says nothing itself, so Roman's own count is told
  ])('%s', async (name, lines, out, minutes, author) => {
    mockCoaches = [ALEX, SAM];
    const view = await open(door, real(name));
    expect(marks(view, door)).toEqual(lines);
    expect(view.queryByTestId(/taken-out$/)?.props.children ?? null).toBe(out);
    expect(/55 min/.test(words(view))).toBe(minutes);
    if (author) expect(signed(view)).toBe(author);
  });
  it('all', async () => {
    const view = await open(door, real('all'));
    expect(marks(view, door)).toEqual(['Changed by Sam · was 3 × 10', 'Changed by Sam · was rest 1:30', 'Changed by Sam · was Push-up', 'Added by Sam']);
    expect(view.getByText('Sam took out Romanian Deadlift.')).toBeTruthy();
    expect(signed(view)).toBe('Sam');
  });
});
