/**
 * LO lens, round 1 of growth-project-mobile#1204: a client who eats vegan. Sign-up asks the way of eating first (N1) and
 * then "Anything you can't or won't eat?" (N2), which has no choice for vegan, vegetarian or pescatarian. The server keeps
 * the first in dietary_pattern and the second in dietary_restrictions (its consultation-answers.ts, profileFieldsFromAnswers).
 */
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render } from '@testing-library/react-native';
import { EATS_EVERYTHING, SIGNED_UP } from '../../../../lib/__fixtures__/savedProfileRows';
import { screenById } from '../../../../lib/consultation/definitions';
import { foodLimitsOf, limitsAtRow, limitsInFile } from '../../../../utils/coach/foodLimits';

const mockRoster: unknown[] = [];
let mockOn: string[] = [];
const mockMeal = { id: 'm1', name: 'Chicken pesto bowl', description: null, calories_kcal: 610, protein_g: 48, carbs_g: 50, fats_g: 20, archived_at: null };
const mockPlan = { id: 'p1', coach_id: 'k', name: 'Lean week', notes: null, archived_at: null, slots: [{ id: 's1', meal_template_id: 'm1', slot_label: 'lunch', order: 0, meal_template: mockMeal }] };
const mockGet = async (url: string) => ({ data: url.endsWith('/assignments')
  ? mockOn.map((id) => ({ id, daily_meal_plan_id: 'p1', client_id: id, starts_on: '2026-10-01T00:00:00.000Z', ends_on: null }))
  : url.startsWith('/coach/clients/') ? null : url === '/coach/meal-templates' ? [mockMeal] : url === '/coach/daily-meal-plans' ? [mockPlan] : mockPlan });
jest.mock('../../../../services/api', () => ({ __esModule: true, foodApi: {}, default: { get: (u: string) => mockGet(u) },
  coachApi: { getClients: async () => ({ data: mockRoster }) } }));
jest.mock('../../../../theme/ThemeProvider', () => ({ useTheme: () => ({ colors: require('../../../../constants/colors').default,
  tokens: require('../../../../theme/tokens').default, semanticColors: require('../../../../theme/tokens').lightTokens }) }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({}), usePreventRemove: () => undefined, useFocusEffect: () => undefined }));

import DayPlanBuilder from '../DayPlanBuilderScreen';
import MealPlanAssign from '../MealPlanAssignScreen';

/** Finished sign-up: a way of eating at N1, "Nothing" at N2. */
const eats = (dietary_pattern: string) => ({ ...SIGNED_UP, ...EATS_EVERYTHING, dietary_pattern });
let cache: QueryClient;
beforeEach(() => {
  cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  mockRoster.splice(0, 99, { id: 'c1', name: 'Nina Shah', email: 'c1@example.com', archived_at: null, profile: eats('vegan') });
  mockOn = [];
});
afterEach(() => cache.clear());
const mount = (Page: React.ComponentType<any>) =>
  render(<QueryClientProvider client={cache}><Page route={{ params: { planId: 'p1' } }} navigation={{ navigate: jest.fn(), goBack: jest.fn() }} /></QueryClientProvider>);
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });

it('sign-up asks vegan, vegetarian and pescatarian at N1 only: N2 has no such choice (holds today)', () => {
  const values = (id: 'N1' | 'N2') => screenById(id)!.options!.map((o) => o.value);
  for (const way of ['vegan', 'vegetarian', 'pescatarian']) expect([values('N1').includes(way), values('N2').includes(way)]).toEqual([true, false]);
});

it.each(['vegan', 'vegetarian', 'pescatarian'])('B1 a client who told sign-up "%s" is never one without food limits', (way) => {
  const answer = foodLimitsOf(eats(way));
  expect([answer.kind, limitsAtRow(answer)?.toLowerCase().includes(way), limitsInFile(answer).toLowerCase().includes(way)]).toEqual(['named', true, true]);
});

it('B1 vegan and nuts: both are named', () => {
  const answer = foodLimitsOf({ ...eats('vegan'), dietary_restrictions: ['nuts'] });
  expect(limitsAtRow(answer)?.toLowerCase()).toMatch(/nut allergy/);
  expect(limitsAtRow(answer)?.toLowerCase()).toMatch(/vegan/);
});

it('B1 the page to give does not say of a vegan client that no food limits were named', async () => {
  const view = await mount(MealPlanAssign);
  await fireEvent.press(await view.findByTestId('client-c1'));
  await settle();
  expect(view.queryByText('Nina named no food limits.')).toBeNull();
});

it('B1 the plan page, with a vegan client on a plan of chicken, does not say so either', async () => {
  mockOn = ['c1'];
  const view = await mount(DayPlanBuilder);
  await view.findByText('Chicken pesto bowl');
  await settle();
  expect(view.queryByText('Nina named no food limits.')).toBeNull();
});
