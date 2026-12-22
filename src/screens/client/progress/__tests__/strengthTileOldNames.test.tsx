/**
 * EXERCISE-LIST-M: the Progress page's Strength tile and the names of one exercise. A client whose sets were saved under
 * an old name ("Barbell Squat") picks the same exercise from the list ("Back Squat"). The live workout reads the two as
 * one exercise (sessionQuality.ts, exerciseNameKey), and so does the tile: a lighter set is never the new best. The
 * tile shows the name the set was saved with. The pairs are old names of the phone's own list and the list's names.
 */
import React from 'react';
import { render, waitFor, within } from '@testing-library/react-native';
import ProgressScreen from '../../ProgressScreen';
import { getTodayString } from '../../../../utils/date';
import { workoutSummary, type LoggedWorkout } from '../../active-workout/sessionQuality';
import { latestBest, type Session } from '../progressV2';

const today = getTodayString();
const ago = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
let mockSessions: unknown[] = [];
const mockHistory = jest.fn(async (): Promise<unknown> => ({ data: { logs: [] } }));
jest.mock('../../../../services/api', () => ({
  weightApi: { getHistory: () => mockHistory(), log: jest.fn(async () => ({})) },
  workoutApi: { getAll: jest.fn(async () => ({ data: mockSessions })) },
}));
jest.mock('../../../../api/workoutBuilderApi', () => ({ workoutBuilderApi: { listMyAssignments: jest.fn(async () => []) } }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u1', coach_id: 'c1', profile: {} }) }));
jest.mock('../../../../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => false }));
jest.mock('../../../../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: [{ coach_id: 'c1', name: 'Sam Rivera', timezone: null }] }) }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }), useFocusEffect: jest.fn() }));
jest.mock('../../../../config/featureFlags', () => ({ featureFlags: { clientProgressV2: true, clientTimelineV2: true } }));
jest.mock('../../../../ui/haptics/haptics.service', () => {
  const fns: Record<string | symbol, jest.Mock> = {};
  return { HapticService: new Proxy(fns, { get: (t, k) => (t[k] ??= jest.fn()) }), setHapticsEnabled: jest.fn() };
});
jest.mock('../../wearables/components/useReduceMotion', () => ({ useReduceMotion: () => true }));
jest.mock('../../../../theme/ThemeProvider', () => {
  const tokens = require('../../../../theme/tokens');
  return { useTheme: () => ({ colorScheme: 'light', colors: tokens.colors, semanticColors: tokens.lightTokens }) };
});
jest.mock('../../../../ui/charts/StyleCMarks', () => {
  const { createElement } = require('react');
  const { View } = require('react-native');
  return { PeakStar: () => createElement(View, { testID: 'peak-star' }), SegmentedRing: () => createElement(View, { testID: 'ring' }) };
});
jest.mock('../../../../components/progress/WeightTrendChartDark', () => () =>
  require('react').createElement(require('react-native').View, { testID: 'progress-weight-chart' }));

const lift = (day: string, name: string, weight: number): Session => ({
  date: `${day}T00:00:00.000Z`, exercises: [{ exercise_name: name, weight_per_set: [weight], reps_per_set: [5] }],
});
/** 225 lb twelve days ago under the first name, then 205 and 215 under the second. */
const kept = (before: string, now: string) => [lift(ago(1), now, 215), lift(ago(4), now, 205), lift(ago(12), before, 225), lift(ago(19), before, 200)];

beforeEach(() => { mockSessions = []; });

it('under one name the best is 225 lb, and 215 lb after it is no New best', () => {
  expect(latestBest(kept('Back Squat', 'Back Squat'), today)).toMatchObject({ weight: 225, date: ago(12), isNew: true });
});

it.each([
  ['Barbell Squat', 'Back Squat'], ['Face Pulls', 'Face Pull'], ['Lateral Raises', 'Lateral Raise'], ['Hammer Curl', 'Dumbbell Hammer Curl'],
  ['Tricep Pushdown', 'Triceps Pushdown'], ['Skull Crushers', 'Skullcrusher'], ['T-Bar Row', 'T Bar Row'], ['Rack Pulls', 'Rack Pull'],
])('sets saved as %s, then as %s: the tile keeps the real best, as the live workout does', (before, now) => {
  // The live workout, over the same kept workouts: 215 lb today beats nothing.
  const today215 = [{ exerciseId: 'x', exerciseName: now, sets: [{ weight: 215, reps: 5, completed: true }] }];
  expect(workoutSummary(today215, kept(before, now).slice(1) as unknown as LoggedWorkout[]).records).toEqual([]);
  expect(latestBest(kept(before, now), today)).toMatchObject({ name: before, weight: 225, date: ago(12), isNew: true });
});

it('a set counted in seconds and one counted in reps never compare, whatever the names', () => {
  const plank: Session = { date: `${ago(2)}T00:00:00.000Z`, exercises: [{ exercise_name: 'Front Plank', weight_per_set: [25], reps_per_set: [60], asked_unit: 'seconds' }] };
  expect(latestBest([plank, lift(ago(9), 'Plank', 45)], today)).toMatchObject({ name: 'Front Plank', weight: 25, isNew: false, timed: true });
});

it('the page: 215 lb is not shown as a New best over the 225 lb lifted twelve days ago', async () => {
  mockSessions = kept('Barbell Squat', 'Back Squat');
  const view = await render(<ProgressScreen />);
  const tile = await view.findByTestId('progress-strength');
  await waitFor(() => expect(within(tile).getByText(/lb \u00d7 5$/)).toBeTruthy());
  expect(within(tile).queryByText('215 lb \u00d7 5')).toBeNull();
  expect(within(tile).getByText('225 lb \u00d7 5')).toBeTruthy();
  expect(within(tile).getByText(/^Barbell Squat, /)).toBeTruthy();
});

it('a saved exercise with no name breaks neither the tile nor the page, and hides no other exercise', async () => {
  const unnamed = (day: string, weight: number) => lift(day, null as unknown as string, weight);
  mockSessions = [lift(ago(1), 'Back Squat', 215), unnamed(ago(3), 95), lift(ago(12), 'Barbell Squat', 205)];
  expect(latestBest(mockSessions as Session[], today)).toMatchObject({ name: 'Back Squat', weight: 215, isNew: true });
  const view = await render(<ProgressScreen />);
  const tile = await view.findByTestId('progress-strength');
  await waitFor(() => expect(within(tile).getByText('215 lb \u00d7 5')).toBeTruthy());
});
