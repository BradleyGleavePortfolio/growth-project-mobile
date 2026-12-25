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

it('weekly food totals apply each recorded portion and retain precision until display', async () => {
  const { result } = await renderHook(() => useClientDetailData('client-test', testColors));
  await act(async () => { await result.current.loadWeeklySummaries(7); });
  const actual = result.current.weekSummaries[0];
  expect(actual.weekStart).toBe('2026-10-05');
  expect(actual.totalCalories).toBeCloseTo(366.6);
  expect(actual.totalProtein).toBeCloseTo(36.66);
  expect(api.get).toHaveBeenCalledWith('/coach/clients/client-test/timeline?days=7');
});

// SMALL-TRUTHS-5-M: the server orders weigh-ins by day alone, so two of one day come in either order.
const [TYPO, AGAIN] = [
  { id: 'w1', date: '2026-10-07', weight_lbs: 128, logged_at: '2026-10-07T14:00:00.000Z' }, { id: 'w2', date: '2026-10-07', weight_lbs: 182, logged_at: '2026-10-07T14:05:00.000Z' },
];
const DAY_BEFORE = { id: 'w3', date: '2026-10-06', weight_lbs: 181, logged_at: '2026-10-07T15:00:00.000Z' }; // entered last, for the day before
const plain = ({ logged_at: _none, ...row }: typeof TYPO) => row;
it.each<[string, object[], number]>([
  ['the later one first', [AGAIN, TYPO], 182], ['the later one last', [TYPO, AGAIN], 182], ['one entered afterwards for the day before', [TYPO, AGAIN, DAY_BEFORE], 182],
  ['a server without the time of entry', [AGAIN, TYPO].map(plain), 182], ['a last one without a number', [{ ...AGAIN, weight_lbs: null }, TYPO], 128],
])('the weight of a week is the one entered last on its newest day: %s', async (_case, weights, weight) => {
  (api.get as jest.Mock).mockResolvedValue({ data: { ...timelineData, weights } });
  const { result } = await renderHook(() => useClientDetailData('client-test', testColors));
  await act(async () => { await result.current.loadWeeklySummaries(7); });
  expect(result.current.weekSummaries.map((w) => w.latestWeight)).toEqual([weight]);
});

it('weekly protein reads the persisted protein_g field for each portion', async () => {
  const { result } = await renderHook(() => useClientDetailData('client-test', testColors));
  await act(async () => { await result.current.loadWeeklySummaries(7); });
  expect(result.current.weekSummaries[0].totalProtein).toBeCloseTo(36.66);
});

it('weekly training volume matches the persisted workout shown in Workouts', async () => {
  const { result } = await renderHook(() => useClientDetailData('client-test', testColors));
  await act(async () => { await result.current.loadWeeklySummaries(30); });
  await act(async () => { await result.current.loadData(); });
  expect(result.current.weekSummaries[0].totalWeightMoved).toBe(3375);
  expect(result.current.weekSummaries[0].workoutCount).toBe(1);
  const view = await render(<WorkoutsTab
    workoutSessions={result.current.workoutSessions} colors={testColors} styles={styles}
  />);
  expect(view.getByText('3375')).toBeTruthy();
  expect(view.getByText('3 sets · 135 lb x 10, 135 lb x 10, 135 lb x 5')).toBeTruthy();
});

it('the summary wrapper requests the device calendar day by default', async () => {
  await coachApi.getClientSummary('client-test');
  expect(api.get).toHaveBeenCalledWith('/coach/clients/client-test/summary?date=2026-10-07');
});

it('the summary loader passes the same day used to label its food entries', async () => {
  const read = jest.spyOn(coachApi, 'getClientSummary');
  const { result } = await renderHook(() => useClientDetailData('client-test', testColors));
  await act(async () => { await result.current.loadData(); });
  expect(read).toHaveBeenCalledWith('client-test', '2026-10-07');
  expect(result.current.foodLogs[0]).toMatchObject({ date: '2026-10-07', calories: 300, protein: 30 });
  expect(result.current.totals.calories).toBe(300);
});

it('weekly collapsed and expanded details use lb and preserve the disclosure action', async () => {
  const toggle = jest.fn();
  const props = { summaries: [week], days: 7, onToggleWeek: toggle };
  const view = await render(<WeeklySummaryTab {...props} expandedWeeks={new Set()} />);
  expect(view.getByText('180 lb')).toBeTruthy();
  expect(view.getByText('Volume (lb)')).toBeTruthy();
  expect(view.getByText('367')).toBeTruthy();
  expect(view.getByText('37g')).toBeTruthy();
  await fireEvent.press(view.getByText(week.weekLabel));
  expect(toggle).toHaveBeenCalledWith(week.weekStart);
  await view.rerender(<WeeklySummaryTab {...props} expandedWeeks={new Set([week.weekStart])} />);
  expect(view.getByText('3,375 lb')).toBeTruthy();
  expect(view.getByText('367 kcal')).toBeTruthy();
  expect(view.getByText('1 workout')).toBeTruthy();
  expect(view.queryByText(/lbs/)).toBeNull();
});

it('Workouts uses lb while keeping the existing build action and set details', async () => {
  const build = jest.fn();
  const view = await render(<WorkoutsTab
    workoutSessions={mapCoachWorkoutSessions(workouts)} colors={testColors} styles={styles}
    onBuildWithAi={build} clientName="Test client"
  />);
  expect(view.getByText('Volume (lb)')).toBeTruthy();
  expect(view.getByText('3375')).toBeTruthy();
  await fireEvent.press(view.getByTestId('workouts-build-with-ai'));
  expect(build).toHaveBeenCalledTimes(1);
  expect(view.queryByText(/lbs/)).toBeNull();
});

it('food review shows readable eat dates and meal labels without changing recorded details', async () => {
  const view = await render(<FoodLogReviewSection clientId="client-test" colors={testColors} styles={styles} />);
  await view.findByText('Test lunch');
  expect(view.getByText('Wednesday, October 7')).toBeTruthy();
  expect(view.getByText('Lunch')).toBeTruthy();
  expect(view.getAllByText('Snack')).toHaveLength(2);
  expect(view.getByText('Test lunch')).toBeTruthy();
  expect(view.getByText(/1.5 serving/)).toBeTruthy();
  expect(view.getByText('Client note: After training')).toBeTruthy();
  expect(view.queryByText('2026-10-07')).toBeNull();
  expect(view.queryByText('lunch')).toBeNull();
});

it('food review retains feedback, refresh and all three period filters', async () => {
  const messages = jest.fn();
  const view = await render(<FoodLogReviewSection
    clientId="client-test" colors={testColors} styles={styles}
    onOpenMessages={messages}
  />);
  await view.findByText('Test lunch');
  await fireEvent.press(view.getByText('Send feedback'));
  await fireEvent.press(view.getByText('Refresh'));
  expect(messages).toHaveBeenCalledTimes(1);
  expect(mockRefetch).toHaveBeenCalledTimes(1);
  for (const days of [14, 30, 7]) {
    await fireEvent.press(view.getByText(`${days}d`));
    expect(api.get).toHaveBeenLastCalledWith(`/coach/clients/client-test/timeline?days=${days}`);
  }
});

const day2 = (n: number) => new Date(Date.UTC(2026, 8, 28 + n)).toISOString().slice(0, 10);
it.only('LO1232: a client who weighs in up to three times a day, entered in any order, over four weeks: the last one of the newest day', async () => {
  let seed = 7;
  const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  for (let run = 0; run < 150; run += 1) {
    const rows: { id: string; date: string; weight_lbs: number; logged_at: string }[] = [];
    const n = 1 + rnd(12);
    for (let i = 0; i < n; i += 1) rows.push({ id: `w${i}`, date: `${day2(rnd(28))}T00:00:00.000Z`, weight_lbs: 150 + rnd(400) / 10, logged_at: new Date(Date.UTC(2026, 10, 1, 0, i, rnd(60))).toISOString() });
    // as the server: newest day first, any order inside a day
    const sent = [...rows].map((r) => [r, rnd(1000)] as const).sort((a, b) => b[0].date.localeCompare(a[0].date) || a[1] - b[1]).map(([r]) => r);
    (api.get as jest.Mock).mockResolvedValue({ data: { meals: [], workouts: [], weights: sent } });
    const { result, unmount } = await renderHook(() => useClientDetailData('client-test', testColors));
    await act(async () => { await result.current.loadWeeklySummaries(30); });
    const should: Record<string, number> = {};
    for (const w of [0, 7, 14, 21]) {
      const mine = rows.filter((r) => r.date.slice(0, 10) >= day2(w) && r.date.slice(0, 10) <= day2(w + 6));
      if (!mine.length) continue;
      const newest = mine.map((r) => r.date).sort().pop();
      should[day2(w)] = mine.filter((r) => r.date === newest).sort((a, b) => a.logged_at.localeCompare(b.logged_at)).pop()!.weight_lbs;
    }
    expect(Object.fromEntries(result.current.weekSummaries.map((w) => [w.weekStart, w.latestWeight]))).toEqual(should);
    await unmount();
  }
});
it.only('LO1232: Summary and Progress and the weekly summary name the same weigh-in of a day', async () => {
  const [first, second, third] = [
    { id: 'a', date: '2026-10-07T00:00:00.000Z', weight_lbs: 128, logged_at: '2026-10-07T14:00:00.000Z' }, { id: 'b', date: '2026-10-07T00:00:00.000Z', weight_lbs: 182, logged_at: '2026-10-07T14:05:00.000Z' },
    { id: 'c', date: '2026-10-07T00:00:00.000Z', weight_lbs: 181.5, logged_at: '2026-10-07T21:00:00.000Z' },
  ];
  for (const order of [[first, second, third], [third, second, first], [second, third, first], [second, first, third]]) {
    (api.get as jest.Mock).mockImplementation(async (url: string) => ({ data: url.includes('/timeline') ? { meals: [], workouts: [], weights: order } : { ...summaryData, weight_logs: order } }));
    const { result, unmount } = await renderHook(() => useClientDetailData('client-test', testColors));
    await act(async () => { await result.current.loadData(); await result.current.loadWeeklySummaries(7); });
    const file = [...result.current.weightLogs].sort((x, y) => x.date.localeCompare(y.date)).pop()?.weight;
    expect([result.current.weekSummaries[0].latestWeight, file]).toEqual([181.5, 181.5]);
    await unmount();
  }
});
