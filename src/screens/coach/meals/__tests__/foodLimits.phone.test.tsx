/**
 * FOOD-LIMITS-M: the food limits on a phone, laid out by the installed React Native's own engine (testSupport/phoneScreen.ts):
 * the page to give, the plan page and the one line where the meal is chosen, at three phones with text at 100, 130 and 200
 * percent. Nothing passes the edge, the note stands right under the green top and in sight, Try again is 44 points high.
 */
import React from 'react';
import { Dimensions } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';

type Row = Record<string, any>;
const mockLimits = { kind: 'named', names: ['nut allergy', 'dairy allergy'] };
const mockTwelve = { kind: 'named', names: ['nut allergy', 'peanut allergy', 'shellfish allergy', 'egg allergy', 'dairy allergy', 'soy', 'sesame', 'fish', 'gluten-free', 'no pork', 'halal only', 'k'.repeat(140)] };
const mockRoster: Row = { data: [
  { id: 'c1', name: 'Maya Chen', email: '', limits: mockLimits }, { id: 'c2', name: 'Christopher Martinez-Richardson', email: '', limits: mockTwelve },
  { id: 'c3', name: 'Omar Reyes', email: '', limits: { kind: 'not_said' } }, { id: 'c4', name: 'Priya Nair', email: '', limits: { kind: 'unread' } },
], isFetchedAfterMount: true, isError: true, isFetching: false, isLoading: false, refetch: jest.fn() };
const mockMeal = { id: 'm1', name: 'Chicken pesto bowl', calories_kcal: 610, protein_g: 48, carbs_g: 50, fats_g: 20, archived_at: null };
const mockPlan = { id: 'p1', name: 'Lean week', notes: null, slots: [{ id: 's1', meal_template_id: 'm1', slot_label: 'lunch', order: 0, meal_template: mockMeal }] };
jest.mock('../../../../hooks/usePrograms', () => ({ useAssignableClients: () => mockRoster }));
jest.mock('../../../../hooks/useMacros', () => ({ useCurrentMacrosForClient: () => ({ data: undefined }) }));
jest.mock('../../../../hooks/useMealTemplates', () => {
  const idle = () => ({ isPending: false, error: null, mutateAsync: jest.fn(), reset: jest.fn() });
  const runs = () => ['c1', 'c2', 'c3', 'c4'].map((client) => ({ plan: mockPlan, client, from: '2026-01-01' }));
  return { useDailyMealPlan: () => ({ data: mockPlan }), useMealPlanRuns: () => ({ runs: runs(), error: null }), useMealTemplates: () => ({ data: [mockMeal] }),
    useAssignDailyMealPlan: idle, useCreateDailyMealPlan: idle, useUpdateDailyMealPlan: idle, useCreateMealTemplate: idle, useUpdateMealTemplate: idle };
});
jest.mock('@tanstack/react-query', () => ({ ...jest.requireActual('@tanstack/react-query'), useQuery: () => ({}), useMutation: () => ({ isPending: false, error: null }), useQueries: () => [], useIsFetching: () => 0, useQueryClient: () => ({}) }));
jest.mock('../../../../services/api', () => ({ __esModule: true, default: {}, foodApi: {}, coachApi: {} }));
jest.mock('../../../../theme/ThemeProvider', () => ({ useTheme: () => ({ colors: require('../../../../constants/colors').default,
  tokens: require('../../../../theme/tokens').default, semanticColors: require('../../../../theme/tokens').lightTokens }) }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({}), usePreventRemove: () => undefined, useFocusEffect: () => undefined }));

import DayPlanBuilder from '../DayPlanBuilderScreen';
import MealPicker from '../MealPickerScreen';
import MealPlanAssign from '../MealPlanAssignScreen';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';

jest.setTimeout(300000);
const PHONES = [[320, 568], [375, 667], [390, 844]] as const;
const TEXT = [1, 1.3, 2] as const;
const ends = (p: Placed) => p.y + p.height;
const id = (all: Placed[], testID: string) => all.find((a) => a.part.props.testID === testID)!;

it.each<[string, React.ComponentType<any>, string | null]>([
  ['give, two limits', MealPlanAssign, 'client-c1'],
  ['give, twelve limits and a word of 140 letters', MealPlanAssign, 'client-c2'],
  ['give, not said yet', MealPlanAssign, 'client-c3'],
  ['give, not read', MealPlanAssign, 'client-c4'],
  ['the plan page, four who follow it', DayPlanBuilder, null],
  ['where the meal is chosen', MealPicker, null],
])('%s: nothing passes the edge on three phones at three text sizes', async (_, Page, press) => {
  const wrong: string[] = [];
  for (const [width, height] of PHONES) for (const fontScale of TEXT) {
    const size = { width, height, scale: 3, fontScale };
    Dimensions.set({ window: size, screen: size });
    const page = await render(<Page route={{ params: { planId: 'p1' } }} navigation={{ navigate: jest.fn(), goBack: jest.fn() }} />);
    if (press) await fireEvent.press(screen.getByTestId(press));
    const all = onPhone([screen.toJSON() as unknown as Part], { ...size });
    const at = `${width} at ${fontScale * 100} percent`;
    const box = id(all, 'food-limits');
    const mast = all.find((a) => a.part.type === 'Text' && a.part.props.accessibilityRole === 'header') ?? all.find((a) => /TextInput/.test(a.part.type))!;
    if (box.y < ends(mast) || box.y > ends(mast) + 400 * fontScale) wrong.push(`${at}: the note starts at ${Math.round(box.y)}`);
    const from = all.indexOf(box);
    for (const a of all.slice(from).filter((x) => x.part.type === 'Text')) if (a.x + a.width > width - 23.5) wrong.push(`${at}: ${JSON.stringify(a.part.children).slice(0, 40)} ends at ${Math.round(a.x + a.width)}`);
    const again = all.find((a) => a.part.props.accessibilityLabel === 'Try again')!;
    if (again.height < 43.9 || ends(again) > ends(box) + 0.5) wrong.push(`${at}: Try again is ${again.height} high and ends ${Math.round(ends(again) - ends(box))} under the note`);
    if (press) {
      const row = id(all, press);
      const words = all.slice(all.indexOf(row)).filter((a) => a.part.type === 'Text').slice(0, 2).pop()!;
      if (ends(words) > ends(row) || row.height < 44) wrong.push(`${at}: the row's words end under it`);
      if (width === 375 && fontScale <= 1.3 && press === 'client-c1' && box.y > height) wrong.push(`${at}: the note is out of sight`);
    }
    await page.unmount();
  }
  expect(wrong).toEqual([]);
});
