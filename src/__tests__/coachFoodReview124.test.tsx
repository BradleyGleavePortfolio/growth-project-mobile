import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import api, { coachApi } from '../services/api';
import { FoodLogReviewSection } from '../screens/coach/client-detail/FoodLogReviewSection';
import { SummaryTab } from '../screens/coach/client-detail/SummaryTab';
import { makeStyles } from '../screens/coach/client-detail/styles';
import type { ThemeColors } from '../theme/ThemeProvider';
import type { ClientProfile } from '../types';
import { useCurrentMacrosForClient } from '../hooks/useMacros';
import { layout } from '../theme/tokens';

jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn() },
  coachApi: { getClientFoodLogs: jest.fn() },
}));
jest.mock('../hooks/useMacros', () => ({
  useCurrentMacrosForClient: jest.fn(),
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../components/coach/CoachAiSection', () => () => null);
jest.mock('../screens/coach/client-detail/ConsultationSummaryCard', () => ({
  ConsultationSummaryCard: () => null,
}));
jest.mock('../theme/ThemeProvider', () => ({
  useTheme: () => ({ colors: {} }),
}));

const colors = {} as ThemeColors;
const styles = makeStyles(colors);
const macroQuery = useCurrentMacrosForClient as jest.Mock;
const target = {
  calories_kcal: 2200, protein_g: 160, carbs_g: 245, fats_g: 65,
};

function meal(id: string, date = '2026-10-05') {
  return {
    id, date, meal_type: 'lunch', quantity_multiplier: 0.333,
    original_quantity: 33.3, original_unit: 'g',
    food_item: { name: `Food ${id}`, calories: 100, protein_g: 10, carbs_g: 20, fat_g: 5 },
  };
}

const reviewProps = { clientId: 'client-a', today: '2026-10-05', colors, styles };
const summaryProps = {
  clientId: 'client-a', clientName: 'Client', profile: null, answer: 'read' as const, weightLogs: [],
  totals: { calories: 1100, protein: 80, carbs: 100, fat: 30 },
  nudgeSuccess: false, onOpenMessages: jest.fn(), onOpenNudge: jest.fn(),
  onOpenMacrosReview: jest.fn(), onOpenWorkoutBuilder: jest.fn(),
  onOpenAskAi: jest.fn(), colors, styles,
};

beforeEach(() => {
  jest.clearAllMocks();
  macroQuery.mockReturnValue({ data: target, isLoading: false, isError: false, refetch: jest.fn() });
});

function respondWithPages(pages: ReturnType<typeof meal>[][]) {
  const read = async (url: string) => ({
    data: { meals: pages[url.includes('mealsCursor=') ? 1 : 0] ?? [], consent: { food_macros: true } },
  });
  (coachApi.getClientFoodLogs as jest.Mock).mockImplementation(read);
  (api.get as jest.Mock).mockImplementation(read);
}

describe('FOOD-COACH-124 normal-day regressions', () => {
  it('B1: includes food entries beyond the first 100-row timeline page', async () => {
    respondWithPages([
      Array.from({ length: 100 }, (_, i) => meal(`new-${i}`)),
      [meal('older-meal', '2026-10-04')],
    ]);
    await render(<FoodLogReviewSection {...reviewProps} />);
    await waitFor(() => expect(screen.getByText('Food older-meal')).toBeTruthy());
    expect(api.get).toHaveBeenLastCalledWith('/coach/clients/client-a/timeline?days=7&mealsCursor=new-99');
  });

  it('B-404-O1: counts each entry once when the next page repeats the boundary day', async () => {
    const whole = (id: string, date: string) => ({ ...meal(id, date), quantity_multiplier: 1 });
    // A date-only server sort restarts page 2 at the boundary day, so
    // b-1 and b-2 arrive on both pages.
    respondWithPages([
      [
        ...Array.from({ length: 97 }, (_, i) => whole(`a-${i}`, '2026-10-05')),
        whole('b-0', '2026-10-04'), whole('b-1', '2026-10-04'), whole('b-2', '2026-10-04'),
      ],
      [
        whole('b-1', '2026-10-04'), whole('b-2', '2026-10-04'),
        whole('b-3', '2026-10-04'), whole('b-4', '2026-10-04'),
        whole('c-0', '2026-10-03'),
      ],
    ]);
    await render(<FoodLogReviewSection {...reviewProps} />);
    await waitFor(() => expect(screen.getByText('Food c-0')).toBeTruthy());
    expect(api.get).toHaveBeenLastCalledWith('/coach/clients/client-a/timeline?days=7&mealsCursor=b-2');
    expect(screen.getAllByText('Food b-1')).toHaveLength(1);
    expect(screen.getAllByText('Food b-2')).toHaveLength(1);
    // Day totals equal what the client logged: 97, 5 and 1 entries of 100 kcal.
    expect(screen.getByText('9,700 kcal')).toBeTruthy();
    expect(screen.getByText('500 kcal')).toBeTruthy();
    expect(screen.queryByText('700 kcal')).toBeNull();
    expect(screen.getByText('Logged 3 of 7 days. Average 300 kcal and 30 g protein.')).toBeTruthy(); // 500 and 100: today is not over
  });

  it('shows macro totals and averages only over recorded days', async () => {
    respondWithPages([[meal('one'), meal('two', '2026-10-04')]]);
    await render(<FoodLogReviewSection {...reviewProps} />);
    await waitFor(() => expect(screen.getByText('Logged 2 of 7 days. Average 33 kcal and 3 g protein.')).toBeTruthy());
    expect(screen.getAllByText('3 g protein, 7 g carbs, 2 g fat')).toHaveLength(2);
  });

  // COACH-MENDS-M 1 (#FOODAVG): the same rule as This week and Before the call. Today counts as logged and never joins the average.
  it('leaves today, still being logged, out of the average', async () => {
    const whole = (id: string, date: string, calories: number, protein_g: number) => {
      const row = meal(id, date);
      return { ...row, quantity_multiplier: 1, food_item: { ...row.food_item, calories, protein_g } };
    };
    respondWithPages([[whole('today', '2026-10-05', 300, 12), whole('two', '2026-10-04', 2000, 150), whole('three', '2026-10-03', 1800, 130)]]);
    await render(<FoodLogReviewSection {...reviewProps} />);
    expect(await screen.findByText('Logged 3 of 7 days. Average 1,900 kcal and 140\u00A0g protein.')).toBeTruthy();
  });

  it('says no average while today is the only day with food', async () => {
    respondWithPages([[meal('one')]]);
    await render(<FoodLogReviewSection {...reviewProps} />);
    expect(await screen.findByText('Logged 1 of 7 days.')).toBeTruthy();
  });

  it('shows the selected eat date, original portion and client notes', async () => {
    (api.get as jest.Mock).mockResolvedValue({
      data: { meals: [{ ...meal('one'), logged_at: '2026-10-06T18:00:00Z', notes: 'Before training' }] },
    });
    await render(<FoodLogReviewSection {...reviewProps} />);
    await waitFor(() => expect(screen.getByText('Monday, October 5')).toBeTruthy());
    expect(screen.getByText('33.3 g · 3.3 g protein, 6.7 g carbs, 1.7 g fat')).toBeTruthy();
    expect(screen.getByText('Client note: Before training')).toBeTruthy();
  });

  it('REAL-MENDS-1: a day reads breakfast, lunch, dinner, snacks, each in the order of its time, however the server lists them', async () => {
    const at = (id: string, meal_type: string, time: string) => ({ ...meal(id), meal_type, logged_at: `2026-10-05T${time}:00.000Z` });
    respondWithPages([[
      at('soup', 'lunch', '16:10'), at('fish', 'dinner', '23:30'), at('nuts', 'snack', '14:00'), at('rice', 'dinner', '23:05'),
      at('oats', 'breakfast', '11:00'), at('other', 'brunch', '10:00'), at('milk', 'breakfast', '10:55'),
    ]]);
    await render(<FoodLogReviewSection {...reviewProps} />);
    await waitFor(() => expect(screen.getByText('Food oats')).toBeTruthy());
    expect(screen.getAllByText(/^Food (?!log)/).map((n) => n.props.children)).toEqual(['milk', 'oats', 'soup', 'rice', 'fish', 'nuts', 'other'].map((id) => `Food ${id}`));
  });

  it('names the goal in whole words, and counts the last seven days of the client, not the eighth the server sends with them', async () => {
    respondWithPages([['05', '04', '03', '02', '01'].map((d) => meal(`oct-${d}`, `2026-10-${d}`)).concat(
      meal('sep-30', '2026-09-30'), meal('sep-29', '2026-09-29'), meal('sep-28', '2026-09-28'))]);
    await render(<FoodLogReviewSection {...reviewProps} />);
    await waitFor(() => expect(screen.getByText('Goal: 2,200 kcal and 160 g protein a day')).toBeTruthy());
    expect(screen.getByText(/^Logged 7 of 7 days\./)).toBeTruthy();
    expect(screen.getByText('Food sep-29')).toBeTruthy();
    expect(screen.queryByText('Food sep-28')).toBeNull();
  });

  it('labels current-target comparisons and does not clamp over-target intake to 100%', async () => {
    macroQuery.mockReturnValue({ data: { ...target, calories_kcal: 20 }, isLoading: false, isError: false, refetch: jest.fn() });
    respondWithPages([[meal('one')]]);
    await render(<FoodLogReviewSection {...reviewProps} />);
    await waitFor(() => expect(screen.getByText('167% of the goal')).toBeTruthy());
  });

  it('offers the existing message action and no retired meal-plan action', async () => {
    respondWithPages([[meal('one')]]);
    const onOpenMessages = jest.fn();
    await render(<FoodLogReviewSection {...reviewProps} onOpenMessages={onOpenMessages} />);
    await fireEvent.press(screen.getByText('Send feedback'));
    expect(onOpenMessages).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Meal plans')).toBeNull();
  });

  // Owner rule: 44 pt minimum tap targets. These are the client-file actions
  // that are not the shared pills or chips walked in clientFileLayout152.
  it.each([
    ['Send feedback', 'ready'],
    ['Retry', 'error'],
    ['Retry target', 'target-error'],
  ] as const)('44 pt: %s is a full-size target that still does its job', async (name, state) => {
    const refetch = jest.fn();
    const onOpenMessages = jest.fn();
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    macroQuery.mockReturnValue({ data: target, isLoading: false, isError: state === 'target-error', refetch });
    respondWithPages([[meal('one')]]);
    if (state === 'error') (api.get as jest.Mock).mockRejectedValueOnce(new Error('Network Error'));
    if (state === 'target-error') {
      await render(<SummaryTab {...summaryProps} />);
    } else {
      await render(<FoodLogReviewSection {...reviewProps} onOpenMessages={onOpenMessages} />);
      await waitFor(() => expect(screen.getByText(state === 'error' ? /could not be loaded/ : 'Food one')).toBeTruthy());
    }
    const button = screen.getByRole('button', { name });
    expect(StyleSheet.flatten(button.props.style).minHeight).toBe(layout.touchMin);
    const reads = (api.get as jest.Mock).mock.calls.length;
    await fireEvent.press(button);
    if (name === 'Send feedback') expect(onOpenMessages).toHaveBeenCalledTimes(1);
    if (name === 'Retry target') expect(refetch).toHaveBeenCalledTimes(1);
    if (name === 'Retry') {
      expect((api.get as jest.Mock).mock.calls.length).toBeGreaterThan(reads);
      await waitFor(() => expect(screen.getByText('Food one')).toBeTruthy());
    }
    spy.mockRestore();
  });

  it('an empty week reads as no meals logged; there is no "not shared" card (SHARE-UNWIND)', async () => {
    (api.get as jest.Mock).mockResolvedValue({ data: { meals: [] } });
    await render(<FoodLogReviewSection {...reviewProps} />);
    await waitFor(() => expect(screen.getByText('No meals logged in the last 7 days.')).toBeTruthy());
    expect(screen.queryByText(/not shared/)).toBeNull();
  });

  it('does not display partial totals when a later page fails, and can retry', async () => {
    (api.get as jest.Mock)
      .mockResolvedValueOnce({ data: { meals: Array.from({ length: 100 }, (_, i) => meal(String(i))) } })
      .mockRejectedValueOnce(new Error('Network Error'));
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    await render(<FoodLogReviewSection {...reviewProps} />);
    await waitFor(() => expect(screen.getByText(/Food logs could not be loaded/)).toBeTruthy());
    expect(screen.queryByText('Food 0')).toBeNull();
    respondWithPages([[meal('retry')]]);
    await fireEvent.press(screen.getByText('Retry'));
    await waitFor(() => expect(screen.getByText('Food retry')).toBeTruthy());
    spy.mockRestore();
  });

  it('changing the review period sends the selected days to the backend', async () => {
    respondWithPages([[meal('one')]]);
    await render(<FoodLogReviewSection {...reviewProps} />);
    await waitFor(() => expect(screen.getByText('Food one')).toBeTruthy());
    await fireEvent.press(screen.getByText('30d'));
    await waitFor(() => expect(api.get).toHaveBeenLastCalledWith('/coach/clients/client-a/timeline?days=30'));
  });

  it('summary never claims 0% of an unset target', async () => {
    macroQuery.mockReturnValue({ data: null, isLoading: false, isError: false, refetch: jest.fn() });
    await render(<SummaryTab {...summaryProps} />);
    expect(screen.getByText('No daily target available')).toBeTruthy();
    expect(screen.queryByText('0% of daily target')).toBeNull();
  });

  it('target errors leave food visible without falling back to an outdated prescription', async () => {
    macroQuery.mockReturnValue({ data: null, isLoading: false, isError: true, refetch: jest.fn() });
    respondWithPages([[meal('one')]]);
    await render(<FoodLogReviewSection {...reviewProps} />);
    await waitFor(() => expect(screen.getByText('Food one')).toBeTruthy());
    expect(screen.getByText('Target unavailable. Pull down to try again.')).toBeTruthy();
    expect(screen.queryByText(/% of the goal/)).toBeNull();
  });

  it('B2: sums unrounded portions before rounding the daily total', async () => {
    respondWithPages([[meal('one'), meal('two')]]);
    await render(<FoodLogReviewSection {...reviewProps} />);
    // Client daily endpoint: round(100 * .333 + 100 * .333) = 67,
    // not round(33.3) + round(33.3) = 66.
    await waitFor(() => expect(screen.getByText('67 kcal')).toBeTruthy());
  });

  it('B3: summary uses the live prescription rather than missing camel-case profile targets', async () => {
    await render(<SummaryTab {...summaryProps} />);
    expect(screen.getByText('/ 2,200 kcal')).toBeTruthy();
    expect(screen.getByText('50% of daily target')).toBeTruthy();
  });

  it('B3: summary falls back to actual server-computed profile targets, not generic defaults', async () => {
    macroQuery.mockReturnValue({ data: null, isLoading: false, isError: false, refetch: jest.fn() });
    const profile = {
      macro_target_calories: 1900, macro_target_protein_g: 150,
      macro_target_carbs_g: 180, macro_target_fat_g: 60,
    } as unknown as ClientProfile;
    await render(<SummaryTab {...summaryProps} profile={profile} />);
    expect(screen.getByText('/ 1,900 kcal')).toBeTruthy();
  });

  it('B3: summary reports an over-target percentage while keeping the visual bar bounded', async () => {
    await render(<SummaryTab {...summaryProps} totals={{ ...summaryProps.totals, calories: 3300 }} />);
    expect(screen.getByText('150% of daily target')).toBeTruthy();
  });
});
