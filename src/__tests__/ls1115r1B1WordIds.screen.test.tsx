/**
 * LS-1115 r1, B1 (growth-project-mobile#1115): a program the coach's builder wrote holds a word for an id
 * ("barbell-back-squat", growth-project-backend#1330 exercise-library.service getExerciseById). The server answers it
 * with a row of our own list. Main keeps that answer on the phone, so a plan seen at home still has its names in a gym
 * with no signal. At 72d98a43 the answer is not kept and the list in the app is not asked for a word, so the same plan
 * reads "Exercise 1", "Exercise 2", and Push Up reads "0 lb". Red at 72d98a43, green on main bb5dcd60.
 */
import React from 'react';
import { act, cleanup, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ClientWorkoutAssignmentWithPlan } from '../api/workoutBuilderApi';

jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'member-words', role: 'student', coach_id: 'coach-1' }) }));
jest.mock('../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../components/coachless/JoinCoachState', () => ({ useClientNeedsCoach: () => false }));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), getParent: () => undefined, addListener: () => () => undefined }),
  useRoute: () => ({ params: {} }),
  useFocusEffect: () => undefined,
}));
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1, useFonts: () => [true] }));
let mockPlans: unknown[] = [];
jest.mock('../hooks/useWorkoutBuilder', () => ({
  useMyWorkoutAssignments: () => ({ data: mockPlans, isLoading: false, isError: false, refetch: jest.fn(), isRefetching: false }),
}));
const mockOffline = () => Promise.reject(Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' }));
let mockGet: (url: string) => Promise<unknown> = mockOffline;
jest.mock('../services/api', () => ({ __esModule: true, default: { get: (url: string) => mockGet(url) } }));

import ClientWorkoutViewerScreen from '../screens/client/ClientWorkoutViewerScreen';
import { createIdentityPersistence } from '../services/queryClient';

afterEach(async () => { await cleanup(); });

const row = (id: string, order: number) => ({
  exercise_external_id: id, order, sets: 3, reps_or_duration_seconds: 8, unit: 'reps', weight_lbs: 0, rest_seconds: 60, superset_group_id: null, notes: null,
});
const PLAN = {
  id: 'asg-1', workout_plan_id: 'plan-1', client_id: 'client-a', assigned_by_coach_id: 'coach-1', scheduled_for: '2026-12-22T12:00:00',
  completed_at: null, post_rpe: null, post_notes: null, snapshot: { plan_name: 'Upper A', plan_type: 'strength' }, snapshot_source: true, roman_adjusted_sets: [],
  workout_plan: { id: 'plan-1', coach_id: 'coach-1', name: 'Upper A', type: 'strength', duration_estimate_minutes: 30, created_at: '', updated_at: '', archived_at: null, exercises: [] },
  exercises: [row('barbell-back-squat', 1), row('push-up', 2)],
} as unknown as ClientWorkoutAssignmentWithPlan;
// What GET /exercises/<word> answers at growth-project-backend#1330 f84df784: a row of our own list.
const SERVER: Record<string, unknown> = {
  'barbell-back-squat': { id: 'seed:legs-001', name: 'Back Squat', equipment: 'barbell' },
  'push-up': { id: 'seed:push-003', name: 'Push Up', equipment: 'body weight' },
};
const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
const planPage = (client: QueryClient) => render(<QueryClientProvider client={client}><ClientWorkoutViewerScreen /></QueryClientProvider>);

it('a plan with word ids, seen at home, keeps its names and BW when the app is opened again with no signal', async () => {
  mockPlans = [PLAN];
  mockGet = (url) => {
    const answer = SERVER[decodeURIComponent(url.split('/').pop() as string)];
    return answer ? Promise.resolve({ data: answer }) : mockOffline();
  };
  const home = newClient();
  const kept = createIdentityPersistence('member-words', { client: home });
  await kept.restore();
  const atHome = await planPage(home);
  await waitFor(() => expect(atHome.getByText('Push Up')).toBeTruthy());
  await act(async () => { await new Promise((r) => setTimeout(r, 1500)); }); // the cache is written at most once a second
  await kept.drain({ timeoutMs: 2000 });
  await atHome.unmount();
  kept.retire();
  home.clear();

  mockGet = mockOffline;
  const gym = newClient();
  const again = createIdentityPersistence('member-words', { client: gym });
  await again.restore();
  const atGym = await planPage(gym);
  await act(async () => { await new Promise((r) => setTimeout(r, 100)); });
  const names = atGym.queryAllByText(/^(Back Squat|Push Up|Exercise \d+)$/).map((n) => n.props.children);
  const bw = atGym.queryAllByText(/BW prescribed$/).length;
  await atGym.unmount();
  again.retire();
  gym.clear();
  expect(names).toEqual(['Back Squat', 'Push Up']);
  expect(bw).toBe(1);
}, 20000);
