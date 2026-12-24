/** LO lens, throwaway measurement on #1204: what a phone shows after the pick, by React Native's own layout engine. */
import React from 'react';
import { Dimensions } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { fireEvent, render, screen } from '@testing-library/react-native';
type Row = Record<string, any>;
const mockNamed = { kind: 'named', names: ['nut allergy', 'dairy allergy'] };
const mockRoster: Row = { data: Array.from({ length: 24 }, (_, i) => ({ id: `c${i}`, name: `Maya${i} Chen`, email: '', limits: i % 3 ? { kind: 'none' } : mockNamed })),
  isFetchedAfterMount: true, isError: false, isFetching: false, isLoading: false, refetch: jest.fn() };
const mockPlan = { id: 'p1', name: 'Lean week', notes: null, slots: [{ id: 's1', meal_template_id: 'm1', slot_label: 'lunch', order: 0, meal_template: { id: 'm1', name: 'Bowl', calories_kcal: 1840, protein_g: 48, carbs_g: 50, fats_g: 20, archived_at: null } }] };
jest.mock('../../../../hooks/usePrograms', () => ({ useAssignableClients: () => mockRoster }));
let mockTarget: unknown;
jest.mock('../../../../hooks/useMacros', () => ({ useCurrentMacrosForClient: (id: string) => ({ data: id ? mockTarget : undefined }) }));
jest.mock('../../../../hooks/useMealTemplates', () => {
  const idle = () => ({ isPending: false, error: null, mutateAsync: jest.fn(), reset: jest.fn() });
  return { useDailyMealPlan: () => ({ data: mockPlan }), useMealPlanRuns: () => ({ runs: [], error: null }), useMealTemplates: () => ({ data: [] }),
    useAssignDailyMealPlan: idle, useCreateDailyMealPlan: idle, useUpdateDailyMealPlan: idle, useCreateMealTemplate: idle };
});
jest.mock('@tanstack/react-query', () => ({ ...jest.requireActual('@tanstack/react-query'), useQuery: () => ({}), useQueries: () => [], useIsFetching: () => 0, useQueryClient: () => ({}) }));
jest.mock('../../../../services/api', () => ({ __esModule: true, default: {}, foodApi: {}, coachApi: {} }));
jest.mock('../../../../theme/ThemeProvider', () => ({ useTheme: () => ({ colors: require('../../../../constants/colors').default,
  tokens: require('../../../../theme/tokens').default, semanticColors: require('../../../../theme/tokens').lightTokens }) }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({}), usePreventRemove: () => undefined, useFocusEffect: () => undefined }));
import MealPlanAssign from '../MealPlanAssignScreen';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';
jest.setTimeout(300000);

it('where the note and the picked row stand', async () => {
  mockTarget = { calories_kcal: 1900 };
  for (const [width, height, top, bottom] of [[320, 568, 20, 0], [375, 667, 20, 0], [390, 844, 47, 34]] as const) for (const fontScale of [1, 1.3, 2]) {
    const size = { width, height, scale: 3, fontScale };
    Dimensions.set({ window: size, screen: size });
    const page = await render(<SafeAreaInsetsContext.Provider value={{ top, bottom, left: 0, right: 0 }}><MealPlanAssign {...({ route: { params: { planId: 'p1' } }, navigation: { navigate: jest.fn(), goBack: jest.fn() } } as any)} /></SafeAreaInsetsContext.Provider>);
    const at = () => { const all = onPhone([screen.toJSON() as unknown as Part].flat(), size); return (id: string): Placed => all.find((a) => a.part.props.testID === id)!; };
    const before = at();
    const wasAt = before('client-c9').y;
    await fireEvent.press(screen.getByTestId('client-c9'));
    const after = at();
    const [box, row, foot] = [after('food-limits'), after('client-c9'), after('assign-submit')];
    process.stdout.write(`LO-MEASURE ${width}x${height} at ${fontScale * 100}: note ${Math.round(box.y)}..${Math.round(box.y + box.height)}, button from ${Math.round(foot.y)}, picked row moved ${Math.round(row.y - wasAt)}, row high ${Math.round(row.height)}\n`);
    await page.unmount();
  }
});
