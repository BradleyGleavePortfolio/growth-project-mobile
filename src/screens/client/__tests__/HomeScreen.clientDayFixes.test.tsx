/**
 * CLIENT-DAY-FIXES-M (#ALM-E94, "#ALM-D91 - op 1"): with the built Home on (clientHomeRings), Home's Start names and
 * opens Train's workout for the day (nextAssignment with the local today, TrainToday's featuredWorkout) in its short
 * name: a seeded "Week N · {Program} · {Session}" reads "{Session}"; any other name reads as stored. Home follows
 * clientHomeRings alone: with it off (clientTrainV2 on or off) the classic Home is as before, the first open row under
 * its stored name.
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { addDays, getTodayString } from '../../../utils/date';
import { featuredWorkout } from '../train/TrainToday';

let mockRings = true;
let mockTrain = false;
const mockNavigate = jest.fn();
const mockHistory = jest.fn();
const mockAssignments = jest.fn();
const mockActive = jest.fn();
jest.mock('../../../config/featureFlags', () => {
  const flags = { ...jest.requireActual('../../../config/featureFlags').featureFlags };
  Object.defineProperty(flags, 'clientHomeRings', { get: () => mockRings });
  Object.defineProperty(flags, 'clientTrainV2', { get: () => mockTrain });
  return { featureFlags: flags };
});
jest.mock('@react-navigation/native', () => ({
  NavigationContext: require('react').createContext(undefined),
  useNavigation: () => ({ navigate: mockNavigate }),
  useFocusEffect: (cb: () => void) => jest.requireActual('react').useEffect(cb, [cb]),
}));
const mockUser = { id: 'u1', coach_id: 'c1', profile: {} };
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../hooks/useMacroTargets', () => ({ useMacroTargets: () => null }));
jest.mock('../../../hooks/useClientUnreadCount', () => ({ useClientUnreadCount: () => 0 }));
const mockDay = {
  foodLogs: [{ mealType: 'lunch' }], dailyTotals: {}, waterOz: 24, selectedDate: getTodayString(), hasLoadedDay: true,
  loadDayData: jest.fn(async () => undefined), loadProfile: jest.fn(async () => undefined), isLoading: false, loadError: null,
};
jest.mock('../../../store/clientStore', () => ({ useClientStore: Object.assign(() => mockDay, { getState: () => mockDay }) }));
jest.mock('../../../macros/macroDisplayStore', () => ({ useMacroDisplayMode: () => 'full' }));
jest.mock('../../../services/api', () => ({
  __esModule: true, default: { get: async () => ({ data: {} }) }, workoutApi: { getAll: () => mockHistory() },
}));
jest.mock('../../../api/workoutBuilderApi', () => ({ workoutBuilderApi: { listMyAssignments: () => mockAssignments() } }));
jest.mock('../../../storage/activeWorkoutSession', () => ({ loadActiveWorkoutSession: () => mockActive() }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../entitlements/EntitlementProvider', () => ({
  useEntitlement: () => ({ entitlementActive: true, confirmedActive: true, status: 'active' }),
}));
// The rings layout records what Home hands it (RingsHomeScreen.tsx draws `workout.label` on its Start button).
const mockRingsProps = jest.fn();
jest.mock('../home/RingsHomeScreen', () => (p: unknown) => { mockRingsProps(p); return null; });
jest.mock('../../../components/home/HomeHeaderActions', () => () => null);
jest.mock('../../../components/renewal/RenewalHome', () => () => null);
jest.mock('../../../entitlements/dunning/DunningBanner', () => ({ DunningBanner: () => null }));
jest.mock('../../../components/home/HolisticInsightsTile', () => () => null);
jest.mock('../../../components/home/PushPermissionCard', () => () => null);
jest.mock('../../../components/home/CoachIntroductionBanner', () => () => null);
jest.mock('../../../components/home/FullMacrosIntroCard', () => () => null);
jest.mock('../../../components/home/ProfileNudge', () => () => null);
jest.mock('../../../components/tutorial/TutorialHomeSlot', () => () => null);
jest.mock('../../../components/coachless/CoachlessHomeSlot', () => () => null);
jest.mock('../../../components/PendingInviteBanner', () => () => null);
jest.mock('../../../components/join/FinishJoining', () => () => null);

import HomeScreen from '../HomeScreen';

type Workout = { label: string; hint: string; exists: unknown; onContinue: () => void };
const lastWorkout = () => (mockRingsProps.mock.calls[mockRingsProps.mock.calls.length - 1]?.[0] as { workout: Workout }).workout;
const opened = (assignmentId: string) => ['WorkoutAssignmentDetail', { assignmentId }];

const today = getTodayString();
const row = (id: string, day: string, name: string, extra: Record<string, unknown> = {}) => ({
  id, scheduled_for: day, completed_at: null, skipped_at: null, snapshot: { plan_name: name, plan_type: 'strength' },
  workout_plan: { id: `p-${id}`, name, exercises: [] }, ...extra,
});
const seeded = (session: string, program = 'Considered Strength', week = 1) => `Week ${week} · ${program} · ${session}`;
// W2: an open row before today's in list order (a later day the coach set first).
const w2 = () => [row('a-tomorrow', addDays(today, 1), seeded('Full body B')), row('a-today', today, seeded('Full body A'))];

/** Rings Home: waits for the label, presses Start and returns what it opened. */
async function ringsStart(label: string) {
  await render(<HomeScreen />);
  await waitFor(() => expect(lastWorkout()?.label).toBe(label));
  expect(lastWorkout().hint).toBe('Opens the assigned workout');
  await act(async () => { lastWorkout().onContinue(); });
  return mockNavigate.mock.calls[mockNavigate.mock.calls.length - 1];
}

beforeEach(() => {
  jest.clearAllMocks();
  mockRings = true; mockTrain = false;
  mockHistory.mockResolvedValue({ data: [] });
  mockAssignments.mockResolvedValue([]);
  mockActive.mockResolvedValue(null);
});

describe('H-name (W1): rings Home names a seeded workout by its session', () => {
  it.each([
    ['Considered Strength', 'Full body A', 1],
    ['Steady Foundations', 'Session A', 2],
    ['Strength & Balance', 'Upper A', 3],
    ['Considered Strength', 'Quiet practice', 4],
  ] as const)('%s: "Start %s"', async (program, session, week) => {
    mockAssignments.mockResolvedValue([row('a-today', today, seeded(session, program, week))]);
    expect(await ringsStart(`Start ${session}`)).toEqual(opened('a-today'));
  });
});

describe("H-day (W2): rings Home's Start names and opens Train's workout for the day", () => {
  it.each([
    ["an open row before today's in list order", w2, 'Start Full body A', 'a-today'],
    ["a missed row before today's", () => [row('a-missed', addDays(today, -1), seeded('Upper A', 'Strength & Balance')), row('a-today', today, seeded('Full body A'))], 'Start Full body A', 'a-today'],
    ['only a missed row open', () => [row('a-done', addDays(today, -2), seeded('Full body A'), { completed_at: `${addDays(today, -2)}T12:00:00` }), row('a-missed', addDays(today, -1), seeded('Upper A', 'Strength & Balance'))], 'Start Upper A', 'a-missed'],
  ] as const)('%s', async (_case, rows, label, id) => {
    const list = rows();
    mockAssignments.mockResolvedValue(list);
    expect(featuredWorkout(list, today)?.id).toBe(id); // Train's day (TrainToday.tsx featuredWorkout)
    expect(await ringsStart(label)).toEqual(opened(id));
  });
});

// TRAIN-DONE: nothing of today is open, so Home starts nothing, as Train.
describe("no workout of today is open: Home never starts another day's", () => {
  it.each([
    ['a day without one', () => [row('a-tomorrow', addDays(today, 1), seeded('Full body B'))]],
    ["today's is left, and tomorrow's is open", () => [row('a-skipped', today, seeded('Full body C'), { skipped_at: `${today}T08:00:00Z` }), row('a-tomorrow', addDays(today, 1), seeded('Full body B'))]],
    ["today's is done, and an older one was missed", () => [row('a-done', today, seeded('Full body A'), { completed_at: `${today}T12:00:00` }), row('a-missed', addDays(today, -1), seeded('Upper A', 'Strength & Balance'))]],
  ] as const)('%s', async (_case, rows) => {
    const list = rows();
    mockAssignments.mockResolvedValue(list);
    expect(featuredWorkout(list, today)).toBeNull();
    await render(<HomeScreen />);
    await waitFor(() => expect(lastWorkout()?.label).toMatch(/^(Log|Next:) /)); // homeNextStep.test.tsx says which
  });
});

describe('H-coach (U3): any other name reads as stored', () => {
  it.each(['Week 2, Day 3', 'Push · Pull', 'Week 1 · Full body A', 'Week 1 · Considered Strength · Full body A · Extra'])('"%s"', async (name) => {
    mockAssignments.mockResolvedValue([row('a-today', today, name)]);
    expect(await ringsStart(`Start ${name}`)).toEqual(opened('a-today'));
  });
});

describe('H-off (U1, U6): with clientHomeRings off the classic Home is as before', () => {
  it.each([
    ['both switches off', false],
    ['clientTrainV2 on alone', true],
  ] as const)('%s: the first open row, its stored name', async (_case, train) => {
    mockRings = false; mockTrain = train;
    mockAssignments.mockResolvedValue(w2());
    await render(<HomeScreen />);
    const long = seeded('Full body B');
    expect(await screen.findByText(`One meal logged. ${long} is ready.`)).toBeTruthy();
    const button = await screen.findByLabelText(`Start ${long}`);
    expect(button.props.accessibilityHint).toBe('Opens the assigned workout');
    await fireEvent.press(button);
    expect(mockNavigate).toHaveBeenLastCalledWith(...opened('a-tomorrow'));
    expect(mockRingsProps).not.toHaveBeenCalled();
  });
});

describe('H-resume (U5): a saved session still reads Resume workout', () => {
  it('rings Home with a seeded row open', async () => {
    mockAssignments.mockResolvedValue(w2());
    mockActive.mockResolvedValue({ session: { routineName: seeded('Full body A'), exercisesJson: '[]', assignmentId: 'a-today' } });
    await render(<HomeScreen />);
    await waitFor(() => expect(lastWorkout()?.label).toBe('Resume workout'));
    await act(async () => { lastWorkout().onContinue(); });
    expect(mockNavigate).toHaveBeenLastCalledWith('WorkoutTab', {
      screen: 'ActiveWorkout', initial: false, pop: true,
      params: { routineName: seeded('Full body A'), exercises: '[]', assignmentId: 'a-today', resume: true },
    });
  });

  // LINE-ON-M: a list that cannot be read is no untouched workout, and Home still opens.
  it.each([
    ['without its list', {}],
    ['with null for its list', { sessionExercises: null }],
    ['with another kind for its list', { sessionExercises: { 0: { exerciseName: 'Goblet Squat' } } }],
    ['with null in its list', { sessionExercises: [null] }],
  ])('and so does one saved %s', async (_case, broken) => {
    mockAssignments.mockResolvedValue(w2());
    mockActive.mockResolvedValue({ session: { routineName: seeded('Full body A'), exercisesJson: '[]', assignmentId: 'a-today', ...broken } });
    await render(<HomeScreen />);
    await waitFor(() => expect(lastWorkout()?.label).toBe('Resume workout'));
  });
});
