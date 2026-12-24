/**
 * LO lens, round 1 of growth-project-mobile#1204: a coach with a long list picks a client far down on "Assign to a client".
 * The note that then appears on top, out of sight, pushes the whole list down: the row goes from under the finger and, picked
 * in the lower part of the page, goes under the button with its mark and its food limits. Laid out by the phone's own engine.
 * Any mend counts: the row stays (within the 45 points it moved before this change), the scroll area keeps its place, or the
 * words stand outside the part that scrolls. A mend that scrolls by hand needs this case put in its own words.
 */
import React from 'react';
import { Dimensions } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { fireEvent, render, screen } from '@testing-library/react-native';

type Row = Record<string, any>;
const mockRoster: Row = { data: Array.from({ length: 45 }, (_, i) => ({ id: `c${i}`, name: `Client${i} Chen`, email: '',
  limits: i === 30 ? { kind: 'named', names: ['nut allergy', 'dairy allergy'] } : { kind: 'none' } })),
isFetchedAfterMount: true, isError: false, isFetching: false, isLoading: false, refetch: jest.fn() };
const mockMeal = { id: 'm1', name: 'Bowl', calories_kcal: 1840, protein_g: 48, carbs_g: 50, fats_g: 20, archived_at: null };
const mockPlan = { id: 'p1', name: 'Lean week', notes: null, slots: [{ id: 's1', meal_template_id: 'm1', slot_label: 'lunch', order: 0, meal_template: mockMeal }] };
jest.mock('../../../../hooks/usePrograms', () => ({ useAssignableClients: () => mockRoster }));
jest.mock('../../../../hooks/useMacros', () => ({ useCurrentMacrosForClient: (id?: string) => ({ data: id ? { calories_kcal: 1900 } : undefined }) }));
jest.mock('../../../../hooks/useMealTemplates', () => ({ useDailyMealPlan: () => ({ data: mockPlan }), useMealPlanRuns: () => ({ runs: [], error: null }),
  useAssignDailyMealPlan: () => ({ isPending: false, error: null, mutateAsync: jest.fn() }) }));
jest.mock('@tanstack/react-query', () => ({ ...jest.requireActual('@tanstack/react-query'), useQueries: () => [], useIsFetching: () => 0, useQueryClient: () => ({}) }));
jest.mock('../../../../services/api', () => ({ __esModule: true, default: {}, foodApi: {}, coachApi: {} }));
jest.mock('../../../../theme/ThemeProvider', () => ({ useTheme: () => ({ colors: require('../../../../constants/colors').default,
  tokens: require('../../../../theme/tokens').default, semanticColors: require('../../../../theme/tokens').lightTokens }) }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({}), usePreventRemove: () => undefined, useFocusEffect: () => undefined }));

import MealPlanAssign from '../MealPlanAssignScreen';
import { onPhone, type Part } from '../../../../testSupport/phoneScreen';

jest.setTimeout(300000);
const said = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(said).join(''));
const area = (part: Part | string): Part | undefined => (typeof part === 'string' ? undefined
  : /ScrollView/.test(part.type) && !part.props.horizontal ? part : (part.children ?? []).map(area).find(Boolean));
const without = (part: Part | string, gone: Part): string => (part === gone ? '' : typeof part === 'string' ? part : (part.children ?? []).map((c) => without(c, gone)).join(''));

it.each([[375, 667, 20, 0], [390, 844, 47, 34]])('B3 %i by %i: the client picked far down in a list of 45 stays in sight, with the food limits, until the press', async (width, height, top, bottom) => {
  const size = { width, height, scale: 3, fontScale: 1 };
  Dimensions.set({ window: size, screen: size });
  await render(<SafeAreaInsetsContext.Provider value={{ top, bottom, left: 0, right: 0 }}>
    <MealPlanAssign {...({ route: { params: { planId: 'p1' } }, navigation: { navigate: jest.fn(), goBack: jest.fn() } } as any)} />
  </SafeAreaInsetsContext.Provider>);
  const tree = () => ({ type: 'View', props: { style: { flex: 1 } }, children: [screen.toJSON() as unknown as Part].flat() }) as Part;
  const rowAt = () => onPhone([tree()], size).find((a) => a.part.props.testID === 'client-c30')!.y;
  const before = rowAt();
  await fireEvent.press(screen.getByTestId('client-c30'));
  const page = tree();
  const scrolls = area(page)!;
  const stays = scrolls.props.maintainVisibleContentPosition != null || /nut allergy/i.test(without(page, scrolls));
  expect(said(page)).toContain('Client30’s food limits.');
  expect(stays ? 0 : Math.round(rowAt() - before)).toBeLessThanOrEqual(45);
});
