/**
 * LO lens, round 2 on m#1115: Start on Train with a weak signal.
 * The coach's builder saves words for ids ("barbell-back-squat"). The client sees today's workout at home, the app is
 * closed, and the client opens it in a gym whose signal answers nothing. The plan and its names are on the page. On main
 * Start works at once, because the answers about the names were kept. Start must work here too: the phone holds the names.
 */
import React from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createIdentityPersistence } from '../services/queryClient';
import { TrainDay, type TrainWorkout } from '../screens/client/train/TrainToday';
import { getTodayString } from '../utils/date';

const mockGet = jest.fn();
jest.mock('../services/api', () => ({ __esModule: true, default: { get: (url: string) => mockGet(url) } }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }), useFocusEffect: () => undefined }));
jest.mock('../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: [{ coach_id: 'coach-1', name: 'Sam Rivera' }] }) }));
jest.mock('../storage/activeWorkoutSession', () => ({ loadActiveWorkoutSession: async () => null }));
jest.mock('../ui/haptics/haptics.service', () => ({ HapticService: { mediumImpact: jest.fn(), softImpact: jest.fn(), selection: jest.fn() } }));
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1, useFonts: () => [true] }));

// GET /exercises/<id> answers a word, and one of our own ids, with a row of our own list.
const ROWS: Record<string, { name: string; equipment: string }> = {
  'barbell-back-squat': { name: 'Back Squat', equipment: 'barbell' }, 'push-up': { name: 'Push Up', equipment: 'body weight' },
  'seed:legs-001': { name: 'Back Squat', equipment: 'barbell' }, 'seed:push-003': { name: 'Push Up', equipment: 'body weight' },
};
const online = async (url: string) => {
  const id = decodeURIComponent(url.split('/').pop() as string);
  return { data: { id, ...ROWS[id] } };
};
/** Bars on the phone, and no answer: a request ends only at the app's own limit of 30 seconds. */
const silent = () => new Promise(() => undefined);

const today = getTodayString();
const planOf = (ids: string[]) => ({
  id: 'asg-1', workout_plan_id: 'plan-1', client_id: 'client-a', assigned_by_coach_id: 'coach-1', scheduled_for: `${today}T12:00:00`,
  completed_at: null, post_rpe: null, post_notes: null, snapshot: { plan_name: 'Upper A', plan_type: 'strength' }, snapshot_source: true, roman_adjusted_sets: [],
  workout_plan: { id: 'plan-1', coach_id: 'coach-1', name: 'Upper A', type: 'strength', duration_estimate_minutes: 30, created_at: '', updated_at: '', archived_at: null, exercises: [] },
  exercises: ids.map((id, i) => ({
    exercise_external_id: id, order: i + 1, sets: 3, reps_or_duration_seconds: 8, unit: 'reps', weight_lbs: 135, rest_seconds: 60, superset_group_id: null, notes: null,
  })),
} as unknown as TrainWorkout);

const onStart = jest.fn();
const page = (client: QueryClient, ids: string[]) => render(
  <QueryClientProvider client={client}>
    <TrainDay workout={planOf(ids)} hasAny state="ready" coachless={false} coachId="coach-1" userId="client-a" onStart={onStart} onRetry={jest.fn()} today={today} />
  </QueryClientProvider>,
);
const wait = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

beforeEach(() => { onStart.mockClear(); mockGet.mockReset(); });
afterEach(async () => { await cleanup(); });

it.each([
  ['words, as the coach\'s builder saves them', ['barbell-back-squat', 'push-up']],
  ['our own ids', ['seed:legs-001', 'seed:push-003']],
])('a plan of %s, seen at home: Start works at once in a gym whose signal answers nothing', async (_what, ids) => {
  mockGet.mockImplementation(online);
  const home = new QueryClient();
  const kept = createIdentityPersistence(`member-${ids[0]}`, { client: home });
  await kept.restore();
  const atHome = await page(home, ids);
  expect(await atHome.findByText('Back Squat')).toBeTruthy();
  await wait(1500); // the kept answers are written at most once a second
  await kept.drain({ timeoutMs: 2000 });
  await atHome.unmount();
  kept.retire();
  home.clear();

  mockGet.mockImplementation(silent);
  const gym = new QueryClient({ defaultOptions: { queries: { gcTime: 2000 } } }); // so the run ends once the silent reads are dropped
  const again = createIdentityPersistence(`member-${ids[0]}`, { client: gym });
  await again.restore();
  const atGym = await page(gym, ids);
  await wait(100);
  expect(atGym.getByText('Back Squat')).toBeTruthy(); // the page has the names
  await fireEvent.press(atGym.getByTestId('train-start'));
  const started = onStart.mock.calls.map(([p]) => JSON.parse(p.exercises).map((e: { exerciseName: string }) => e.exerciseName));
  await atGym.unmount();
  again.retire();
  gym.clear();
  expect(started).toEqual([['Back Squat', 'Push Up']]);
}, 20000);
