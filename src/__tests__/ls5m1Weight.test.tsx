import React from 'react';
import { act, fireEvent, render, renderHook } from '@testing-library/react-native';
import api, { coachApi } from '../services/api';
import { useClientDetailData } from '../screens/coach/client-detail/useClientDetailData';
import { WeeklySummaryTab } from '../screens/coach/client-detail/WeeklySummaryTab';
import { WorkoutsTab } from '../screens/coach/client-detail/WorkoutsTab';
import { FoodLogReviewSection } from '../screens/coach/client-detail/FoodLogReviewSection';
import { makeStyles } from '../screens/coach/client-detail/styles';
import type { WeekSummary } from '../screens/coach/client-detail/types';
import { mapCoachWorkoutSessions } from '../utils/workout/workoutLogging';
import { testColors } from '../screens/client/wearables/recoveryTestColors';

jest.mock('axios', () => {
  const instance = {
    get: jest.fn(),
    interceptors: { request: { use: jest.fn() }, response: { use: jest.fn() } },
    defaults: { headers: { common: {} } },
  };
  return { __esModule: true, default: { create: () => instance } };
});
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../theme/ThemeProvider', () => ({
  useTheme: () => ({
    colors: jest.requireActual('../screens/client/wearables/recoveryTestColors').testColors,
    semanticColors: jest.requireActual('../theme/tokens').lightTokens,
  }),
}));
jest.mock('../utils/date', () => ({
  ...jest.requireActual('../utils/date'),
  // The device's day is October 7 during an ordinary Pacific evening.
  getTodayString: () => '2026-10-07',
}));
jest.mock('../components/coach/ai-entry/AdjustForClient', () => ({
  AdjustForClientEntry: () => null,
}));
const mockRefetch = jest.fn();
jest.mock('../hooks/useMacros', () => ({
  useCurrentMacrosForClient: () => ({
    data: null, isLoading: false, isError: false, refetch: mockRefetch,
  }),
}));

const styles = makeStyles(testColors);
const meals = [
  {
    id: 'meal-1', date: '2026-10-07', meal_type: 'lunch', quantity_multiplier: 1.5,
    original_quantity: 1.5, original_unit: 'serving', notes: 'After training',
    food_item: { name: 'Test lunch', calories: 200, protein_g: 20, carbs_g: 25, fat_g: 5 },
  },
  ...['meal-2', 'meal-3'].map((id) => ({
    id, date: '2026-10-06', meal_type: 'snack', quantity_multiplier: 0.333,
    food_item: { name: 'Test snack', calories: 100, protein_g: 10, carbs_g: 10, fat_g: 2 },
  })),
];
const workouts = [{
  id: 'workout-1', workout_name: 'Test strength', created_at: '2026-10-07T18:00:00Z',
  duration_minutes: 30,
  exercises: [{
    id: 'exercise-1', exercise_name: 'Bench press', sets_completed: 3,
    weight_per_set: [135, 135, 135], reps_per_set: [10, 10, 5],
  }],
}];
const timelineData = {
  meals, workouts, weights: [{ id: 'weight-1', date: '2026-10-07', weight_lbs: 180 }],
};
const summaryData = {
  profile: null, client_name: 'Test client',
  today: {
    entries: [meals[0]], total_calories: 300, total_protein_g: 30,
    total_carbs_g: 37.5, total_fat_g: 7.5,
  },
  recent_workouts: workouts, weight_logs: [], consent: { food_macros: true },
};
const week: WeekSummary = {
  weekStart: '2026-10-05', weekEnd: '2026-10-11', weekLabel: 'Oct 5 – Oct 11',
  totalCalories: 366.6, totalProtein: 36.66, totalWeightMoved: 3375,
  latestWeight: 180, workoutCount: 1,
};

beforeEach(() => {
  jest.clearAllMocks();
  (api.get as jest.Mock).mockReset().mockImplementation(async (url: string) => ({
    data: url.includes('/timeline') ? timelineData : summaryData,
  }));
});
afterEach(() => jest.restoreAllMocks());


/** LS lens, SMALL-TRUTHS-5-M: the weight of a week, drawn by the real tab from the real read. */
const at = (id: string, date: string, weight_lbs: number | null, logged_at?: string) => ({ id, date: `${date}T00:00:00.000Z`, weight_lbs, ...(logged_at ? { logged_at } : {}) });
const all = <T,>(xs: T[]): T[][] => (xs.length < 2 ? [xs] : xs.flatMap((x, i) => all([...xs.slice(0, i), ...xs.slice(i + 1)]).map((rest) => [x, ...rest])));
const weeks = async (weights: object[]) => {
  (api.get as jest.Mock).mockResolvedValue({ data: { meals: [], workouts: [], weights } });
  const { result } = await renderHook(() => useClientDetailData('client-test', testColors));
  await act(async () => { await result.current.loadWeeklySummaries(30); });
  return result.current.weekSummaries.map((w) => [w.weekStart, w.latestWeight]);
};
it('W1: one, two and three weigh-ins on the newest day, in every order the server may send them', async () => {
  const [a, b, c] = [at('a', '2026-10-07', 128, '2026-10-07T14:00:00.000Z'), at('b', '2026-10-07', 182, '2026-10-07T14:05:00.000Z'), at('c', '2026-10-07', 181, '2026-10-08T02:00:00.000Z')];
  for (const day of [[a], [a, b], [a, b, c]]) {
    const want = [[ '2026-10-05', day.at(-1)!.weight_lbs ]];
    for (const order of all(day)) expect(await weeks(order)).toEqual(want);
  }
});
it('W2: Sunday and Monday beside each other, an older week, a day entered afterwards', async () => {
  const rows = [
    at('mon2', '2026-10-05', 180, '2026-10-05T20:00:00.000Z'), at('mon1', '2026-10-05', 200, '2026-10-05T10:00:00.000Z'),
    at('sun2', '2026-10-04', 190, '2026-10-06T10:00:00.000Z'), at('sun1', '2026-10-04', 191, '2026-10-04T10:00:00.000Z'), at('sat', '2026-10-03', 195, '2026-10-07T10:00:00.000Z'),
  ];
  for (const order of [rows, [rows[1], rows[0], rows[3], rows[2], rows[4]]]) expect(await weeks(order)).toEqual([['2026-10-05', 180], ['2026-09-28', 190]]);
});
it('W3: the tab draws it', async () => {
  (api.get as jest.Mock).mockResolvedValue({ data: { meals: [], workouts: [], weights: [at('a', '2026-10-07', 128, '2026-10-07T14:00:00.000Z'), at('b', '2026-10-07', 182, '2026-10-07T14:05:00.000Z')] } });
  const { result } = await renderHook(() => useClientDetailData('client-test', testColors));
  await act(async () => { await result.current.loadWeeklySummaries(30); });
  expect(result.current.weekSummaries[0].latestWeight).toBe(182);
});
