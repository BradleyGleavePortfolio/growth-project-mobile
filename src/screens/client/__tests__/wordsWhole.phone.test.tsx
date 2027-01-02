/**
 * REFINE-3-4: at 200 percent no word breaks in the middle on the pages the walk named, laid out at 360 points by the installed
 * React Native's own engine (testSupport/phoneScreen.ts); and the food search has a name for a screen reader.
 */
import React from 'react';
import { Dimensions, StyleSheet, View } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';

jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: () => undefined, getParent: () => undefined }), useFocusEffect: () => undefined, useIsFocused: () => true }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: ({ size }: { size: number }) => jest.requireActual('react').createElement(jest.requireActual('react-native').View, { style: { width: size, height: size } }) }));
jest.mock('../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null, MastheadBand: () => null, useStatusBarBand: () => undefined }));
jest.mock('../../../components/FoodImage', () => ({ __esModule: true, default: () => null }));
jest.mock('../../../components/tutorial/TutorialTarget', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u1', name: 'Margaret Ellison', role: 'student' }) }));
jest.mock('../../../lib/userCache', () => ({ readUserCacheSync: () => null }));
jest.mock('../../../components/coachless/JoinCoachState', () => ({ useClientNeedsCoach: () => true }));
jest.mock('../../../hooks/useWorkoutBuilder', () => ({ useMyWorkoutAssignments: () => ({ data: [] }) }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: async () => ({ data: null }) } }));
jest.mock('../../../hooks/useFoodDay', () => ({ useFoodDay: () => ({ daily: { refetch: () => undefined }, read: null, dailyTotals: {}, foodLogs: [] }) }));
jest.mock('../../../hooks/useMacros', () => ({
  useCurrentMacrosForSelf: () => ({ data: { id: 't1', client_id: 'u1', calories_kcal: 1844, protein_g: 133, carbs_g: 185, fats_g: 61, fiber_g: 25, notes: null, effective_from: null }, isLoading: false, isError: false, refetch: () => undefined, isRefetching: false }),
}));

import FoodSearchView from '../../../components/log/FoodSearchView';
import { Masthead } from '../../coach/meals/mealUi';
import { queryClient } from '../../../services/queryClient';
import ClientMacrosScreen from '../ClientMacrosScreen';
import YouScreen from '../YouScreen';

const noop = () => undefined;
const meal = { entries: [{ name: 'Overnight oats' }], calories: 420 } as never;
const sheet = (
  <FoodSearchView searchQuery="" onSearchChange={noop} onClearSearch={noop} onRetrySearch={noop} searching={false} showSlowMessage={false} searchError={null} searchResults={[]} didYouMean={[]}
    recentTab="recent" onRecentTabChange={noop} recentFoods={[]} frequentFoods={[]} onSelectFood={noop} onEnterManualMode={noop} repeatMeal={meal} repeatMealTitle="Repeat yesterday's breakfast" onRepeatMeal={noop} />
);

const styleOf = (p: Part) => (StyleSheet.flatten(p.props.style as object) ?? {}) as Record<string, number | string | undefined>;
const said = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(said).join(''));
const realWindow = Dimensions.get('window');
afterAll(() => Dimensions.set({ window: realWindow, screen: realWindow }));

async function show(page: React.ReactElement, fontScale: number): Promise<(words: string) => { text: Placed; cut: string[] }> {
  const size = { width: 360, height: 640, fontScale };
  Dimensions.set({ window: { ...size, scale: 3 }, screen: { ...size, scale: 3 } });
  await render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 360, height: 640 }, insets: { top: 28, bottom: 0, left: 0, right: 0 } }}><QueryClientProvider client={queryClient}>{page}</QueryClientProvider></SafeAreaProvider>);
  const all = onPhone([screen.toJSON()].flat() as unknown as Part[], size);
  return (words) => {
    const text = all.find((p) => p.part.type === 'Text' && said(p.part) === words)!;
    // Each word laid out alone, without the room of the page.
    const cut = words.split(' ').filter((word) => onPhone([{ type: 'View', props: { style: { flexDirection: 'row' } }, children: [
      { ...text.part, props: { ...text.part.props, style: { ...styleOf(text.part), flex: undefined } }, children: [word] }] }], { ...size, width: 2000 }).at(-1)!.width > text.width + 0.5);
    return { text, cut };
  };
}

it.each<[string, React.ReactElement, string[]]>([
  ["a coach's page", <View key="m" style={{ paddingHorizontal: 24 }}><Masthead title="Broadcasts" onBack={noop} /></View>, ['Broadcasts']],
  ['You', <YouScreen key="y" />, ['Margaret Ellison']],
  ['the Add sheet', sheet, ["Repeat yesterday's breakfast", 'Add all']],
  ['Macro targets', <ClientMacrosScreen key="c" />, ['133g', 'Protein', '185g', 'Carbs', '61g', 'Fats']],
])('200 percent, %s: every word stands whole', async (_where, page, texts) => {
  const look = await show(page, 2);
  expect(texts.flatMap((words) => look(words).cut)).toEqual([]);
});

it('the Add sheet: "Add all" stands under its text with large letters, beside it else', async () => {
  const beside = await show(sheet, 1);
  expect(beside('Add all').text.x).toBeGreaterThan(beside("Repeat yesterday's breakfast").text.x + 100);
  const under = await show(sheet, 2);
  expect(under('Add all').text.y).toBeGreaterThan(under("Repeat yesterday's breakfast").text.y + under("Repeat yesterday's breakfast").text.height);
});

it('Macro targets: the three numbers stay in one row at normal letters', async () => {
  const look = await show(<ClientMacrosScreen />, 1);
  expect(new Set(['133g', '185g', '61g'].map((n) => look(n).text.y)).size).toBe(1);
});

it('the food search says its name', async () => {
  await show(sheet, 1);
  expect(screen.getByLabelText('Search foods').props.placeholder).toBe('Search foods...');
});
