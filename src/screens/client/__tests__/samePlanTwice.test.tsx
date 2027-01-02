/**
 * COACH-MENDS-M 3: a coach gives the same day plan a second time. Today's meals shows it once, by its plan id, as the
 * Food tab does (FoodDayView); a door that names one of the two still opens that plan.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import ClientDailyMealPlanScreen from '../ClientDailyMealPlanScreen';

const meal = (id: string, name: string) => ({
  id, daily_meal_plan_id: 'dp', meal_template_id: `m-${id}`, slot_label: 'breakfast', order: 0, time_of_day: null,
  meal_template: { id: `m-${id}`, coach_id: 'coach', name, description: null, calories_kcal: 420, protein_g: 24, carbs_g: 55, fats_g: 12,
    fiber_g: null, items: null, created_at: '2026-10-01', archived_at: null },
});
const given = (id: string, plan: string, name: string, food: string) => ({
  id, daily_meal_plan_id: plan, client_id: 'client', assigned_by_coach_id: 'coach', starts_on: '2026-10-01', ends_on: null, created_at: '2026-10-01',
  daily_meal_plan: { id: plan, coach_id: 'coach', name, notes: null, created_at: '2026-10-01', archived_at: null, slots: [meal(`s-${plan}`, food)] },
});
const WEEKDAY = ['dp', 'Weekday plan', 'Overnight oats'] as const;
const mockAnswer = { assignments: [given('a1', ...WEEKDAY), given('a2', ...WEEKDAY), given('a3', 'dp2', 'Training day', 'Rice bowl')], changes_today: [] };
const mockRoute: { params?: { assignmentId?: string } } = {};

jest.mock('@react-navigation/native', () => ({
  useRoute: () => mockRoute, useNavigation: () => ({ navigate: jest.fn(), addListener: () => () => undefined }), useFocusEffect: () => undefined, useIsFocused: () => true,
}));
jest.mock('../../../hooks/useApi', () => ({ ...jest.requireActual('../../../hooks/useApi'), useTodayLog: () => ({ data: undefined, isLoading: false, isError: false, refetch: jest.fn() }) }));
jest.mock('../../../hooks/useMacros', () => ({ ...jest.requireActual('../../../hooks/useMacros'), useCurrentMacrosForSelf: () => ({ data: undefined, isLoading: false, isError: false, refetch: jest.fn() }) }));
jest.mock('../../../hooks/useMealTemplates', () => ({ useMealPlanToday: () => ({ data: mockAnswer, isLoading: false, isError: false, isRefetching: false, refetch: jest.fn() }) }));
jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => ({ colors: new Proxy({}, { get: () => '#000000' }), semanticColors: jest.requireActual('../../../theme/tokens').lightTokens }) }));

it.each([
  ['the page with every plan', undefined, [1, 1]],
  ['a door that names the second giving', 'a2', [1, 0]],
] as const)('%s shows a plan given twice once', async (_name, assignmentId, shown) => {
  mockRoute.params = assignmentId ? { assignmentId } : undefined;
  const view = await render(<ClientDailyMealPlanScreen />);
  expect([view.queryAllByText('Overnight oats').length, view.queryAllByText('Rice bowl').length]).toEqual(shown);
});
