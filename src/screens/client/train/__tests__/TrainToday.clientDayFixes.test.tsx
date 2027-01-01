/**
 * CLIENT-DAY-FIXES-M (#ALM-E94, "#ALM-D91 - op 1"): with the new Train on (clientTrainV2), the day's heading and
 * Start's hint and the missed-day card's line draw a seeded "Week N · {Program} · {Session}" as "{Session}". Only what
 * is drawn changes: Start and "Log it for {day}" still hand the logger the stored name (useWorkoutStart.ts, saved as
 * the workout's routine name). The class table checks every place the built Home and the new Train draw the plan
 * name, or choose the day's workout, goes through the one helper (src/utils/workout/planDisplayName.ts).
 * Week of Monday 2026-11-23; today is Wednesday 2026-11-25 (TrainDay and TrainHead take `today`).
 */
import React from 'react';
import { Text } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TrainDay, TrainHead, type TrainWorkout } from '../TrainToday';

let mockTrain = true;
const mockNavigate = jest.fn();
jest.mock('../../../../config/featureFlags', () => {
  const flags = { ...jest.requireActual('../../../../config/featureFlags').featureFlags };
  Object.defineProperty(flags, 'clientTrainV2', { get: () => mockTrain });
  return { featureFlags: flags };
});
jest.mock('@react-navigation/native', () => {
  const ReactLib = jest.requireActual('react');
  return {
    useNavigation: () => ({ navigate: mockNavigate }),
    useFocusEffect: (cb: () => undefined | (() => void)) => {
      // eslint-disable-next-line react-hooks/exhaustive-deps
      ReactLib.useEffect(() => cb(), []);
    },
  };
});
jest.mock('../../../../components/workout/RefusedWorkoutCard', () => () => null);
jest.mock('../../../../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: [{ coach_id: 'coach', name: 'Sam Rivera' }] }) }));
jest.mock('../../../../hooks/useExerciseNames', () => ({ useExerciseNames: () => ({ names: { squat: 'Back squat' }, loading: false }) }));
jest.mock('../../../../storage/activeWorkoutSession', () => ({ loadActiveWorkoutSession: async () => null }));
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1, useFonts: () => [true] }));

const MON = '2026-11-23';
const WED = '2026-11-25';
const seeded = (session: string, program = 'Considered Strength', week = 1) => `Week ${week} · ${program} · ${session}`;
const workout = (id: string, day: string, name: string) => ({
  id, workout_plan_id: `p-${id}`, client_id: 'c1', assigned_by_coach_id: 'coach', scheduled_for: day,
  completed_at: null, skipped_at: null, post_rpe: null, post_notes: null, snapshot_source: true,
  snapshot: { plan_name: name, plan_type: 'strength' },
  workout_plan: { id: `p-${id}`, name, type: 'strength', duration_estimate_minutes: 50, exercises: [] },
  exercises: [{ exercise_external_id: 'squat', order: 1, sets: 3, reps_or_duration_seconds: 8, weight_lbs: 135, rest_seconds: 90, superset_group_id: null, notes: null }],
}) as unknown as TrainWorkout;

const day = (w: TrainWorkout, onStart = jest.fn()) => render(
  <TrainDay workout={w} hasAny state="ready" coachless={false} coachId="coach" userId="c1" onStart={onStart} onRetry={jest.fn()} today={WED} />,
);
const head = (rows: TrainWorkout[]) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <TrainHead on rows={rows} today={WED} state="ready"><Text>Workouts</Text></TrainHead>
  </QueryClientProvider>,
);
const heading = (view: Awaited<ReturnType<typeof render>>) => view.getByRole('header').props.children;

beforeEach(() => {
  jest.clearAllMocks();
  mockTrain = true;
});

describe("T-name (W3): the new Train's day draws the seeded workout's session", () => {
  it.each([
    ['Considered Strength', 'Full body A', 1],
    ['Steady Foundations', 'Session B', 2],
    ['Strength & Balance', 'Easy conditioning', 4],
  ] as const)('%s: heading and hint read "%s"', async (program, session, week) => {
    const view = await day(workout('a-today', WED, seeded(session, program, week)));
    expect(heading(view)).toBe(session);
    expect(view.getByTestId('train-start').props.accessibilityHint).toBe(`Opens ${session} as a live workout`);
  });
});

describe('T-missed (W4): the missed-day card names the session', () => {
  it('"Monday · Full body A"', async () => {
    const view = await head([workout('a-mon', MON, seeded('Full body A'))]);
    await waitFor(() => expect(view.getByTestId('missed-day-card')).toBeTruthy());
    expect(view.getByText('Monday · Full body A')).toBeTruthy();
    expect(view.queryByText(/Considered Strength/)).toBeNull();
  });
});

describe('T-sent (U2): what Train hands the logger keeps the stored name', () => {
  it('Start workout', async () => {
    const onStart = jest.fn();
    const view = await day(workout('a-today', WED, seeded('Full body A')), onStart);
    await fireEvent.press(view.getByTestId('train-start'));
    expect(onStart).toHaveBeenCalledWith(expect.objectContaining({ routineName: seeded('Full body A'), assignmentId: 'a-today' }));
  });
  it('Log it for Monday', async () => {
    const view = await head([workout('a-mon', MON, seeded('Full body A'))]);
    await fireEvent.press(await view.findByTestId('missed-log'));
    expect(mockNavigate).toHaveBeenCalledWith('ActiveWorkout', expect.objectContaining({
      routineName: seeded('Full body A'), assignmentId: 'a-mon', logDay: MON,
    }));
  });
});

describe("T-coach (U3): a coach's own name reads as typed on Train", () => {
  it.each(['Week 2, Day 3', 'Push · Pull', 'Week 1 · Full body A'])('"%s"', async (name) => {
    const view = await day(workout('a-today', WED, name));
    expect(heading(view)).toBe(name);
    const card = await head([workout('a-mon', MON, name)]);
    expect(await card.findByText(`Monday · ${name}`)).toBeTruthy();
  });
});

// Class-first (R24): every place the built Home and the new Train choose the day's workout or draw its plan name.
describe('T-class: each member goes through planDisplayName.ts', () => {
  const read = (file: string) => require('fs').readFileSync(require('path').join(__dirname, '../../../../..', file), 'utf8') as string;
  it.each([
    ["useWorkoutsToday.ts: the day's row (rings Home: Train's day)", 'src/components/home/rings/useWorkoutsToday.ts', /lead: open, next \} = dayPlan\(/],
    ["useWorkoutsToday.ts: Start's name (rings Home)", 'src/components/home/rings/useWorkoutsToday.ts', /drawnPlanName\(assignmentPlanName\(open\)\?\.trim\(\), 'home'\)/],
    ["HomeScreen.tsx: Start's name", 'src/screens/client/HomeScreen.tsx', /drawnPlanName\(assignmentPlanName\(pending\)\?\.trim\(\), 'home'\)/],
    ["TrainToday.tsx: the day's heading", 'src/screens/client/train/TrainToday.tsx', /\{drawnPlanName\(plan\.name, 'train'\)\}<\/Text>/],
    ["TrainToday.tsx: Start's hint", 'src/screens/client/train/TrainToday.tsx', /`Opens \$\{drawnPlanName\(plan\.name, 'train'\)\} as a live workout`/],
    ["MissedDayCard.tsx: the card's line", 'src/screens/client/train/MissedDayCard.tsx', /c\.over\(weekday\(day\), drawnPlanName\(plan\.name, 'train'\)\)/],
    ['PlanExplanationCard.tsx: Next', 'src/components/tutorial/PlanExplanationCard.tsx', /drawnPlanName\(assignmentPlanName\(first\), 'card'\)/],
  ])('%s', (member, file, call) => {
    expect({ member, through: call.test(read(file)) }).toEqual({ member, through: true });
  });
  it('the stored name stays whole where it is saved and sent', () => {
    expect(read('src/utils/workout/assignmentPrescription.ts')).toContain('return a.snapshot?.plan_name || a.workout_plan?.name;');
    expect(read('src/screens/client/train/useWorkoutStart.ts')).toContain('routineName: plan.name,');
  });
});
