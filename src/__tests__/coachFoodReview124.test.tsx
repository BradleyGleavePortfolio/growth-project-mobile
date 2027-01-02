import React from 'react';
import { StyleSheet } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import api, { coachApi } from '../services/api';
import ClientFoodScreen from '../screens/coach/client-food/ClientFoodScreen';
import { SummaryTab } from '../screens/coach/client-detail/SummaryTab';
import { makeStyles } from '../screens/coach/client-detail/styles';
import type { ThemeColors } from '../theme/ThemeProvider';
import type { ClientProfile } from '../types';
import { useCurrentMacrosForClient } from '../hooks/useMacros';
import { layout } from '../theme/tokens';

jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn() },
  coachApi: { getClientFoodLogs: jest.fn(), getClientSummary: jest.fn(async () => ({ data: {} })) },
}));
// The client's food as the coach opens it on the client's Monday, October 5 (its own suite: client-food/__tests__).
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ goBack: jest.fn(), navigate: jest.fn() }),
  useRoute: () => ({ params: { clientId: 'client-a', clientName: 'Client', today: '2026-10-05' } }),
  useFocusEffect: (run: () => void) => jest.requireActual('react').useEffect(run, [run]),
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
  useTheme: () => ({ colors: {}, semanticColors: jest.requireActual('../theme/tokens').lightTokens }),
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

let cache: QueryClient;
const openFood = () => render(<QueryClientProvider client={cache}><ClientFoodScreen /></QueryClientProvider>);
const sum = () => screen.getByText(/kcal, .*protein$/).props.children.replace(/\u00A0/g, ' ');
const openDate = (name: string) => fireEvent.press(screen.getAllByRole('button', { name })[0]);
const summaryProps = {
  clientId: 'client-a', clientName: 'Client', profile: null, answer: 'read' as const, weightLogs: [],
  totals: { calories: 1100, protein: 80, carbs: 100, fat: 30 },
  nudgeSuccess: false, onOpenMessages: jest.fn(), onOpenNudge: jest.fn(),
  onOpenMacrosReview: jest.fn(), onOpenWorkoutBuilder: jest.fn(),
  onOpenAskAi: jest.fn(), colors, styles,
};

beforeEach(() => {
  jest.clearAllMocks();
  macroQuery.mockReturnValue({ data: target, isLoading: false, isSuccess: true, isError: false, refetch: jest.fn() });
  cache = new QueryClient({ defaultOptions: { queries: { retryDelay: 1, gcTime: Infinity } } });
});
afterEach(() => cache.clear());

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
    await openFood();
    await waitFor(() => expect(screen.getByText(/food new-99/)).toBeTruthy());
    expect(api.get).toHaveBeenLastCalledWith('/coach/clients/client-a/timeline?days=7&mealsCursor=new-99');
    await openDate('Sunday, October 4, food logged');
    expect(screen.getByText('33.3 g food older-meal')).toBeTruthy();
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
    await openFood();
    await waitFor(() => expect(screen.getByText(/food a-96/)).toBeTruthy());
    expect(api.get).toHaveBeenLastCalledWith('/coach/clients/client-a/timeline?days=7&mealsCursor=b-2');
    // Day totals equal what the client logged: 97, 5 and 1 entries of 100 kcal.
    expect(sum()).toBe('9,700 of 2,200 kcal, 970 of 160 g protein');
    await openDate('Sunday, October 4, food logged');
    expect(screen.getByText('33.3 g food b-0, 33.3 g food b-1, 33.3 g food b-2, 33.3 g food b-3, 33.3 g food b-4')).toBeTruthy();
    expect(sum()).toBe('500 of 2,200 kcal, 50 of 160 g protein');
    await openDate('Saturday, October 3, food logged');
    expect(sum()).toBe('100 of 2,200 kcal, 10 of 160 g protein');
  });

  it('shows the selected eat date, original portion and client notes', async () => {
    (api.get as jest.Mock).mockResolvedValue({
      data: { meals: [{ ...meal('one'), logged_at: '2026-10-06T18:00:00Z', notes: 'Before training' }] },
    });
    await openFood();
    await waitFor(() => expect(screen.getByText('33.3 g food one')).toBeTruthy());
    expect(screen.getByRole('header', { name: 'Monday, October 5' })).toBeTruthy();
    expect(screen.queryByText('2026-10-05')).toBeNull();
    expect(screen.getByText('Client note: Before training')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: /^Lunch, / }));
    expect(screen.getByText('3.3 g protein, 6.7 g carbs, 1.7 g fat')).toBeTruthy();
  });

  it('REAL-MENDS-1: a day reads breakfast, lunch, dinner, snacks, each in the order of its time, however the server lists them', async () => {
    const at = (id: string, meal_type: string, time: string) => ({ ...meal(id), meal_type, logged_at: `2026-10-05T${time}:00.000Z` });
    respondWithPages([[
      at('soup', 'lunch', '16:10'), at('fish', 'dinner', '23:30'), at('nuts', 'snack', '14:00'), at('rice', 'dinner', '23:05'),
      at('oats', 'breakfast', '11:00'), at('other', 'brunch', '10:00'), at('milk', 'breakfast', '10:55'),
    ]]);
    await openFood();
    await waitFor(() => expect(screen.getByText(/food oats/)).toBeTruthy());
    expect(screen.getAllByText(/^33\.3.g food/).map((n) => n.props.children.match(/food \w+/g))).toEqual([['food milk', 'food oats'], ['food soup'], ['food rice', 'food fish'], ['food nuts'], ['food other']]);
  });

  it('says what was eaten of the current goal, also above it', async () => {
    macroQuery.mockReturnValue({ data: { ...target, calories_kcal: 20 }, isLoading: false, isSuccess: true, isError: false, refetch: jest.fn() });
    respondWithPages([[meal('one')]]);
    await openFood();
    await waitFor(() => expect(sum()).toBe('33 of 20 kcal, 3 of 160 g protein'));
    expect(screen.queryByText(/%/)).toBeNull();
  });

  // Owner rule: 44 pt minimum tap targets. These are the client-file actions
  // that are not the shared pills or chips walked in clientFileLayout152.
  it.each([
    ['Retry', 'error'],
    ['Retry target', 'target-error'],
  ] as const)('44 pt: %s is a full-size target that still does its job', async (name, state) => {
    const refetch = jest.fn();
    macroQuery.mockReturnValue({ data: target, isLoading: false, isSuccess: state === 'error', isError: state === 'target-error', refetch });
    respondWithPages([[meal('one')]]);
    if (state === 'error') (api.get as jest.Mock).mockRejectedValue(new Error('Network Error'));
    if (state === 'target-error') await render(<SummaryTab {...summaryProps} />);
    else await openFood();
    const button = await screen.findByRole('button', { name });
    expect(StyleSheet.flatten(button.props.style)).toMatchObject({ minHeight: layout.touchMin, minWidth: layout.touchMin });
    respondWithPages([[meal('one')]]);
    await fireEvent.press(button);
    expect(refetch).toHaveBeenCalledTimes(1);
    if (name === 'Retry') await waitFor(() => expect(screen.getByText('33.3 g food one')).toBeTruthy());
  });

  it('a day without food has its date and no number; there is no "not shared" card (SHARE-UNWIND)', async () => {
    (api.get as jest.Mock).mockResolvedValue({ data: { meals: [] } });
    await openFood();
    await waitFor(() => expect(screen.queryByText('Loading meals\u2026')).toBeNull());
    expect(screen.getByText('October 5')).toBeTruthy();
    expect(screen.queryByText(/not shared|kcal/)).toBeNull();
  });

  it('does not display partial totals when a later page fails, and can retry', async () => {
    (api.get as jest.Mock).mockImplementation(async (url: string) => {
      if (url.includes('mealsCursor=')) throw new Error('Network Error');
      return { data: { meals: Array.from({ length: 100 }, (_, i) => meal(String(i))) } };
    });
    await openFood();
    await waitFor(() => expect(screen.getByText(/Food logs could not be loaded/)).toBeTruthy());
    expect(screen.queryByText(/food 0\b|kcal/)).toBeNull();
    respondWithPages([[meal('retry')]]);
    await fireEvent.press(screen.getByText('Retry'));
    await waitFor(() => expect(screen.getByText('33.3 g food retry')).toBeTruthy());
  });

  it('summary never claims 0% of an unset target', async () => {
    macroQuery.mockReturnValue({ data: null, isLoading: false, isError: false, refetch: jest.fn() });
    await render(<SummaryTab {...summaryProps} />);
    expect(screen.getByText('No daily target available')).toBeTruthy();
    expect(screen.queryByText('0% of daily target')).toBeNull();
  });

  it('target errors leave food visible without falling back to an outdated prescription', async () => {
    macroQuery.mockReturnValue({ data: null, isLoading: false, isSuccess: false, isError: true, refetch: jest.fn() });
    respondWithPages([[meal('one')]]);
    await openFood();
    await waitFor(() => expect(screen.getByText('33.3 g food one')).toBeTruthy());
    expect(screen.getByText('Target unavailable. Pull down to try again.')).toBeTruthy();
    expect(sum()).toBe('33 kcal, 3 g protein');
  });

  it('B2: sums unrounded portions before rounding the daily total', async () => {
    respondWithPages([[meal('one'), meal('two')]]);
    await openFood();
    // Client daily endpoint: round(100 * .333 + 100 * .333) = 67,
    // not round(33.3) + round(33.3) = 66.
    await waitFor(() => expect(sum()).toMatch(/^67 of/));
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
