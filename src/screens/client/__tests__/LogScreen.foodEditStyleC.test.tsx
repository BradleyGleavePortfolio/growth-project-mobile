/**
 * FOODEDIT-C-M: editing a logged food reads as the portion sheet does (C2 C_portion), and the older food log stands on
 * the Food day's forest masthead and paper page (C2 C_day, C_error, C_offline). The look only: the last block holds
 * that the numbers under the amount and the amount that is sent come from one rule, editPortion.ts, for every unit.
 */
import React from 'react';
import { Dimensions, StyleSheet, Text, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosHeaders, type AxiosResponse } from 'axios';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { FoodLog } from '../../../types';
import LogScreen from '../LogScreen';
import { StatusBarBand, STATUS_BAR_BONE } from '../../../components/StatusBarBand';
import { logApi } from '../../../services/api';
import { featureFlags } from '../../../config/featureFlags';
import { colors, gold, lightTokens as sc, radius } from '../../../theme/tokens';

const almonds: FoodLog = {
  id: 'almonds', userId: 'user', coachId: '', date: '2026-10-06', mealType: 'lunch', foodName: 'Almonds',
  calories: 162.12, protein: 5.88, carbs: 6.16, fat: 14, quantity: 1, unit: 'serving', originalQuantity: 1, originalUnit: 'serving',
  quantityMultiplier: 0.28, createdAt: '2026-10-06T12:00:00Z',
  foodItem: { id: 'almonds', name: 'Almonds', calories: 579, protein: 21, carbs: 22, fat: 50, serving_size_grams: 28,
    nutrient_basis: 'PER_100G', supports_volume_units: false },
};
// No food behind it and no weight for a serving: its own unit is the only one.
const soup: FoodLog = {
  ...almonds, id: 'soup', foodName: 'Lentil soup', calories: 310, protein: 18, carbs: 44, fat: 7, originalUnit: 'bowl', originalQuantity: 2,
  quantityMultiplier: 1, foodItem: undefined,
};
const mockStore = {
  selectedDate: '2026-10-06', foodLogs: [almonds, soup], hasLoadedDay: true, loadError: null as string | null, isLoading: false,
  dailyTotals: { calories: 472, protein: 24, carbs: 50, fat: 21 }, waterOz: 0,
  setSelectedDate: jest.fn(), loadDayData: jest.fn().mockResolvedValue(undefined), refreshShownDay: jest.fn().mockResolvedValue(undefined),
  logWater: jest.fn(),
};
const mockPending = jest.fn(() => 0);
// The Food day's switch, off here (this log is the page) unless a case turns it on (this log is the Food day's fallback).
jest.mock('../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, foodPlanChecklist: false } };
});
const flags = featureFlags as { foodPlanChecklist: boolean };
jest.mock('../../../store/clientStore', () => ({ useClientStore: () => mockStore }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'user' }) }));
jest.mock('../../../hooks/useMacroTargets', () => ({ useMacroTargets: () => ({ calories: 2000, protein: 150, carbs: 200, fat: 60 }) }));
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => true }));
jest.mock('../../../hooks/useFoodLogQueueSync', () => ({ usePendingFoodLogCount: () => mockPending() }));
jest.mock('../../../hooks/useFoodBrowse', () => ({
  useFoodBrowse: () => ({ recentFoods: [], frequentFoods: [], lastMeals: {}, loadBrowseFoods: jest.fn() }),
}));
jest.mock('../../../macros/macroDisplayStore', () => ({ useMacroDisplayMode: () => 'full' }));
jest.mock('../../../services/api', () => ({
  foodApi: { search: jest.fn(), create: jest.fn() }, logApi: { updateEntry: jest.fn(), deleteEntry: jest.fn() },
}));
jest.mock('../../../services/foodLogQueue', () => ({ flush: jest.fn() }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../components/FoodImage', () => ({ __esModule: true, default: () => null }));

type Flat = TextStyle & ViewStyle;
const flat = (node: { props: { style?: unknown } }): Flat => StyleSheet.flatten(node.props.style as StyleProp<Flat>) ?? {};
type Json = { props?: { testID?: string; accessibilityLabel?: string; style?: unknown }; children?: (Json | string)[] | null };
/** What a person meets from top to bottom: each testID, label and word in the order it is drawn. */
const order = (node: Json | Json[] | string | null, out: string[] = []): string[] => {
  if (!node) return out;
  if (typeof node === 'string') out.push(node);
  else if (Array.isArray(node)) node.forEach((n) => order(n, out));
  else {
    if (node.props?.testID) out.push(node.props.testID);
    if (node.props?.accessibilityLabel) out.push(node.props.accessibilityLabel);
    order((node.children ?? []) as Json[], out);
  }
  return out;
};
/** Words drawn with no family of their own or around them: a phone draws those in its own face, never the app's Inter. */
type Drawn = { type?: string; props?: { style?: unknown }; children?: (Drawn | string)[] | null };
const faceless = (node: Drawn | Drawn[] | string | null, face?: string): string[] => {
  if (!node) return [];
  if (typeof node === 'string') return face || !node.trim() ? [] : [node];
  if (Array.isArray(node)) return node.flatMap((n) => faceless(n, face));
  const own = node.type === 'Text' ? (flat(node as { props: { style?: unknown } }).fontFamily ?? face) : undefined;
  return (node.children ?? []).flatMap((n) => faceless(n, own));
};
const inOrder = (names: string[]) => {
  const seen = order(screen.toJSON() as Json);
  const at = names.map((n) => seen.indexOf(n));
  expect(names.filter((_, i) => at[i] < 0)).toEqual([]);
  expect(at).toEqual([...at].sort((a, b) => a - b));
};

beforeEach(() => {
  jest.clearAllMocks();
  const phone = { width: 390, height: 844, scale: 2, fontScale: 1 };
  Dimensions.set({ window: phone, screen: phone });
  Object.assign(mockStore, { foodLogs: [almonds, soup], hasLoadedDay: true, loadError: null });
  mockPending.mockReturnValue(0);
  flags.foodPlanChecklist = false;
  const response: AxiosResponse = { data: {}, status: 200, statusText: 'OK', headers: {}, config: { headers: new AxiosHeaders() } };
  jest.mocked(logApi.updateEntry).mockResolvedValue(response);
});

async function openEdit(name: string) {
  await render(<LogScreen />);
  await fireEvent.press(screen.getByLabelText(new RegExp(`${name}.*Tap to edit`)));
}

describe('Edit a logged food (C_portion)', () => {
  it('has the portion sheet in the drawn order, with the meal and the two quiet links where the built sheets have them', async () => {
    await openEdit('Almonds');
    inOrder(['log-edit-sheet', 'sheet-grip', 'Edit entry', 'Almonds', 'Edit unit g', 'Edit unit oz', 'Edit unit serving', 'Edit quantity',
      'portion-ruler', 'log-edit-numbers', 'Meal', 'log-edit-meals', 'log-edit-save', 'Cancel', 'Delete entry'].filter((n) => n !== 'Almonds'));
    const sheet = within(screen.getByTestId('log-edit-sheet'));
    expect(sheet.getByRole('header', { name: 'Almonds' })).toHaveStyle({ fontFamily: 'CormorantGaramond_400Regular', fontSize: 24, color: sc.textPrimary });
    expect(flat(sheet.getByText('Edit entry'))).toMatchObject({ fontFamily: 'Inter_600SemiBold', fontSize: 11, color: colors.graphite });
  });

  it('draws the unit tabs on a line with gold under the chosen one, and the amount in the large serif', async () => {
    await openEdit('Almonds');
    expect(flat(screen.getByLabelText('Edit unit serving'))).toMatchObject({ borderBottomWidth: 2, borderBottomColor: gold[300], minHeight: 44 });
    expect(flat(screen.getByLabelText('Edit unit g')).borderBottomColor).toBe('transparent');
    await fireEvent.press(screen.getByLabelText('Edit unit g'));
    expect(flat(screen.getByLabelText('Edit unit g')).borderBottomColor).toBe(gold[300]);
    expect(screen.getByLabelText('Edit unit g').props.accessibilityState.selected).toBe(true);
    expect(flat(screen.getByLabelText('Edit quantity'))).toMatchObject({ fontFamily: 'CormorantGaramond_500Medium', fontSize: 48, textAlign: 'center',
      fontVariant: ['lining-nums'] });
  });

  it('LAST-MENDS-3: another unit is the same food, and a serving says its grams', async () => {
    await openEdit('Almonds');
    expect(screen.getByText('1 serving = 28 g')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Edit unit g'));
    expect(screen.getByLabelText('Edit quantity').props.value).toBe('28');
    await fireEvent.press(screen.getByTestId('log-edit-save'));
    expect(logApi.updateEntry).toHaveBeenCalledWith('almonds', { quantity_multiplier: 0.28, original_quantity: 28, original_unit: 'g', meal_type: 'lunch' });
  });

  it('has one forest button, and Cancel and Delete entry as underlined forest links under it', async () => {
    await openEdit('Almonds');
    expect(flat(screen.getByTestId('log-edit-save'))).toMatchObject({ backgroundColor: sc.accent, borderRadius: radius.button, minHeight: 54 });
    for (const label of ['Cancel', 'Delete entry']) {
      expect(flat(screen.getByText(label))).toMatchObject({ color: sc.accentText, textDecorationLine: 'underline' });
      expect(flat(screen.getByRole('button', { name: label })).minHeight).toBe(44);
    }
  });

  it('draws a long amount smaller in its row, never cut', async () => {
    await openEdit('Almonds');
    await fireEvent.changeText(screen.getByLabelText('Edit quantity'), '1234567.8901');
    const long = flat(screen.getByLabelText('Edit quantity'));
    expect(long.fontSize).toBeLessThan(48);
    expect(Number(long.width)).toBeGreaterThanOrEqual(12 * 0.5 * Number(long.fontSize));
  });
});

describe('The ruler in the edit sheet (its rules are held in PortionSheet.rulerTouch)', () => {
  const ruler = () => screen.getByTestId('portion-ruler');
  const amount = () => screen.getByLabelText('Edit quantity').props.value;
  const touch = (pageX: number, pageY: number) => ({ nativeEvent: { pageX, pageY, locationX: pageX - 24, locationY: 30 } });
  let clock: jest.SpyInstance<number>;
  beforeEach(() => { clock = jest.spyOn(Date, 'now').mockReturnValue(1_760_000_000_000); });
  afterEach(() => clock.mockRestore());

  /** Almonds in the sheet for `stood` ms, 175 g typed, the ruler 342 pt wide. */
  async function type175(stood = 1000) {
    await openEdit('Almonds');
    await fireEvent.press(screen.getByLabelText('Edit unit g'));
    await fireEvent.changeText(screen.getByLabelText('Edit quantity'), '175');
    await fireEvent(ruler(), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 342, height: 72 } } });
    clock.mockReturnValue(1_760_000_000_000 + stood);
  }
  /** A thumb right of the middle, 120 pt straight up: a scroll toward Save changes. */
  async function swipeUp() {
    await fireEvent(ruler(), 'responderGrant', touch(290, 420));
    for (const y of [400, 370, 330, 300]) await fireEvent(ruler(), 'responderMove', touch(291, y));
    await fireEvent(ruler(), 'responderRelease', touch(291, 300));
  }

  it('a scroll up the sheet that starts on the ruler leaves the typed amount as it was', async () => {
    await type175();
    await swipeUp();
    expect(amount()).toBe('175');
  });

  it('and Save changes sends the amount the client typed', async () => {
    await type175();
    await swipeUp();
    await fireEvent.press(screen.getByLabelText('Save changes'));
    await waitFor(() => expect(logApi.updateEntry).toHaveBeenCalledWith('almonds', expect.objectContaining({ original_quantity: 175, original_unit: 'g' })));
  });

  it.each([[300, '175'], [1000, '270']])('a tap on a mark %i ms after the sheet came up gives %s', async (stood, shown) => {
    await type175(stood);
    await fireEvent(ruler(), 'responderGrant', touch(308, 420));
    await fireEvent(ruler(), 'responderRelease', touch(308, 420));
    expect(amount()).toBe(shown);
  });

  it('is at rest while the change is being saved', async () => {
    jest.mocked(logApi.updateEntry).mockReturnValue(new Promise(() => undefined));
    await type175();
    await fireEvent.press(screen.getByLabelText('Save changes'));
    const { onStartShouldSetResponder, onResponderGrant, onResponderRelease } = ruler().props;
    expect(onStartShouldSetResponder()).toBe(false);
    await act(async () => { onResponderGrant(touch(308, 420)); onResponderRelease(touch(308, 420)); });
    await fireEvent(ruler(), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
    expect(amount()).toBe('175');
  });
});

describe('Every word on these pages is in the app\'s own faces', () => {
  it('the edit sheet over the log, with the numbers line in Inter as the portion sheet has it', async () => {
    await openEdit('Almonds');
    expect(faceless(screen.toJSON() as Drawn)).toEqual([]);
    expect(flat(screen.getByTestId('log-edit-numbers'))).toMatchObject({ fontFamily: 'Inter_400Regular', fontSize: 14, color: colors.graphite });
  });

  it.each([
    ['an empty day', { foodLogs: [] }, 0],
    ['a day that could not load, a food waiting', { loadError: 'This day could not be loaded.' }, 1],
  ])('the older log: %s', async (_, over, pending) => {
    Object.assign(mockStore, over);
    mockPending.mockReturnValue(pending);
    await render(<LogScreen />);
    expect(faceless(screen.toJSON() as Drawn)).toEqual([]);
  });
});

describe('The line of numbers and the amount that is sent', () => {
  it('reads as the log does while nothing has changed', async () => {
    await openEdit('Almonds');
    expect(screen.getByTestId('log-edit-numbers')).toHaveTextContent('162 kcal, 6 g protein, 6 g carbs, 14 g fat.');
    await fireEvent.press(screen.getByLabelText('Cancel'));
    await fireEvent.press(screen.getByLabelText(/Lentil soup.*Tap to edit/));
    expect(screen.getByTestId('log-edit-numbers')).toHaveTextContent('310 kcal, 18 g protein, 44 g carbs, 7 g fat.');
  });

  it.each([
    ['g', '60', 0.6, '347 kcal, 13 g protein, 13 g carbs, 30 g fat.'],
    ['oz', '2', 0.56699, '328 kcal, 12 g protein, 12 g carbs, 28 g fat.'],
    ['serving', '2', 0.56, '324 kcal, 12 g protein, 12 g carbs, 28 g fat.'],
  ])('%s: the line under %s is the food at the multiplier the save sends', async (unit, amount, multiplier, line) => {
    await openEdit('Almonds');
    await fireEvent.press(screen.getByLabelText(`Edit unit ${unit}`));
    await fireEvent.changeText(screen.getByLabelText('Edit quantity'), amount);
    expect(screen.getByTestId('log-edit-numbers')).toHaveTextContent(line);
    await fireEvent.press(screen.getByLabelText('Save changes'));
    await waitFor(() => expect(logApi.updateEntry).toHaveBeenCalledWith('almonds', {
      quantity_multiplier: expect.closeTo(multiplier, 6), original_quantity: Number(amount), original_unit: unit, meal_type: 'lunch',
    }));
  });

  it('a food with no serving keeps its one unit; the ruler moves the amount, the line and the save together', async () => {
    await openEdit('Lentil soup');
    expect(screen.getAllByLabelText(/^Edit unit /).map((n) => n.props.accessibilityLabel)).toEqual(['Edit unit bowl']);
    await fireEvent(screen.getByTestId('portion-ruler'), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
    expect(screen.getByLabelText('Edit quantity').props.value).toBe('3');
    expect(screen.getByTestId('log-edit-numbers')).toHaveTextContent('465 kcal, 27 g protein, 66 g carbs, 11 g fat.');
    await fireEvent.press(screen.getByLabelText('Save changes'));
    await waitFor(() => expect(logApi.updateEntry).toHaveBeenCalledWith('soup', {
      quantity_multiplier: 1.5, original_quantity: 3, original_unit: 'bowl', meal_type: 'lunch',
    }));
  });

  // FOOD-PAGES-WEEK-ONE-M (the review of growth-project-mobile#1138): the ruler's end is never under the amount in the box.
  it.each([['as it was logged', '750', '750', '749'], ['typed over it', '900', '900', '899']])('750 ml, %s: a step up never lowers it, and that is saved', async (_, typed, up, down) => {
    mockStore.foodLogs = [{ ...soup, foodName: 'Shake', originalQuantity: 750, originalUnit: 'ml' }];
    await openEdit('Shake');
    const step = (actionName: string) => fireEvent(screen.getByTestId('portion-ruler'), 'accessibilityAction', { nativeEvent: { actionName } });
    await fireEvent.changeText(screen.getByLabelText('Edit quantity'), typed);
    await step('decrement');
    expect(screen.getByLabelText('Edit quantity').props.value).toBe(down);
    await step('increment');
    await step('increment');
    expect(screen.getByLabelText('Edit quantity').props.value).toBe(up);
    await fireEvent.press(screen.getByLabelText('Save changes'));
    await waitFor(() => expect(logApi.updateEntry).toHaveBeenCalledWith('soup', expect.objectContaining({ original_quantity: Number(up), original_unit: 'ml' })));
  });

  it('a tap in the amount box selects the number, so typing replaces it (FOOD-PAGES-WEEK-ONE-M, part 2)', async () => {
    await openEdit('Almonds');
    expect(screen.getByLabelText('Edit quantity').props.selectTextOnFocus).toBe(true);
  });

  it.each(['', '0', 'x'])('shows no numbers for the amount "%s"', async (amount) => {
    await openEdit('Almonds');
    await fireEvent.changeText(screen.getByLabelText('Edit quantity'), amount);
    expect(screen.queryByTestId('log-edit-numbers')).toBeNull();
  });
});

describe('The older food log (C_day, C_error, C_offline)', () => {
  const masthead = () => within(screen.getByTestId('food-log-masthead'));
  const page = () => within(screen.getByTestId('food-log-page'));

  it('has the day and the one number on the forest, light, and the title as the header', async () => {
    await render(<LogScreen />);
    expect(flat(screen.getByTestId('food-log-masthead')).backgroundColor).toBe(sc.surface.forestBand);
    expect(masthead().getByRole('header', { name: 'Food log' })).toBeTruthy();
    const day = masthead().getByLabelText(/^Viewing .*, tap to go to today$/);
    expect(flat(within(day).getByText(/./))).toMatchObject({ fontFamily: 'CormorantGaramond_400Regular', color: sc.textOnAccent });
    expect(flat(masthead().getByText('1528'))).toMatchObject({ fontFamily: 'CormorantGaramond_400Regular', color: sc.textOnAccent });
    expect(flat(masthead().getByText('Calories left')).color).toBe(sc.textOnMastheadMuted);
    // The gold foot rule in the Food day's own tone: paging between the two never changes it.
    const rule = (screen.getByTestId('food-log-masthead').children as { props: { style?: unknown } }[]).slice(-1)[0];
    expect(flat(rule)).toMatchObject({ height: 1, backgroundColor: gold[300], opacity: 0.8 });
  });

  it('has everything else on the white page with the 24 pt top, in today\'s order, its small grey words graphite', async () => {
    await render(<LogScreen />);
    expect(flat(screen.getByTestId('food-log-page'))).toMatchObject({ backgroundColor: sc.bgPrimary, borderTopLeftRadius: 24, borderTopRightRadius: 24 });
    inOrder(['food-log-masthead', 'Food log', 'Previous day', 'Next day', 'daily-summary-hero', 'food-log-page', 'daily-summary-full',
      'log-edit-hint', 'meal-section-breakfast', 'meal-section-lunch', 'meal-section-dinner', 'meal-section-snack', 'Water']);
    expect(flat(page().getByTestId('log-edit-hint')).color).toBe(colors.graphite);
    expect(flat(page().getByText('24g / 150g goal')).color).toBe(colors.graphite);
    expect(page().queryByText('Calories left')).toBeNull();
  });

  it.each([['off', false], ['on', true]])('keeps the forest above the page for a pull or a bounce, and under the status bar: Food day %s', async (_, on) => {
    flags.foodPlanChecklist = on;
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await render(<QueryClientProvider client={client}><LogScreen /></QueryClientProvider>);
    // FOOD-DAY-ONE-M: with the switch on this log is never drawn; the Food day's own masthead has the same two.
    await screen.findByTestId(on ? 'food-day-masthead' : 'food-log-masthead');
    const forest = (node: Json | string | null): Flat[] => (!node || typeof node === 'string' ? [] : [
      ...(flat(node as { props: { style?: unknown } }).backgroundColor === sc.surface.forestBand ? [flat(node as { props: { style?: unknown } })] : []),
      ...(node.children ?? []).flatMap(forest),
    ]);
    const all = forest(screen.toJSON() as Json);
    // Down to the masthead's first line.
    expect(all.some((s) => s.position === 'absolute' && s.top === -1000 && Number(s.height) >= 1012 && s.left === -24)).toBe(true);
    // With the switch off the page keeps its top inset while it scrolls: that strip is pinned, and forest.
    expect(all.some((s) => s.position === 'absolute' && s.top === 0 && Number(s.height) >= 12)).toBe(!on);
    // The refresh sign turns on that forest, so it is light.
    expect(screen.getByTestId('log-screen-scroll').props.refreshControl.props.tintColor).toBe(sc.textOnAccent);
  });

  it.each([['off', false], ['on', true]])('has light status bar icons on forest while Food is shown, and gives the bar back after: Food day %s', async (_, on) => {
    flags.foodPlanChecklist = on;
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const nav = createNavigationContainerRef<{ Food: undefined; You: undefined }>();
    const Tab = createBottomTabNavigator<{ Food: undefined; You: undefined }>();
    const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };
    await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <QueryClientProvider client={client}>
          <NavigationContainer ref={nav}>
            <Tab.Navigator screenOptions={{ headerShown: false }}>
              <Tab.Screen name="Food">{() => <LogScreen />}</Tab.Screen>
              <Tab.Screen name="You">{() => <Text>You</Text>}</Tab.Screen>
            </Tab.Navigator>
          </NavigationContainer>
          <StatusBarBand />
        </QueryClientProvider>
      </SafeAreaProvider>,
    );
    await screen.findByTestId(on ? 'food-day-masthead' : 'food-log-masthead');
    const band = () => screen.getByTestId('status-bar-band');
    // The band draws the light icons inside itself, and only while a page has asked for its colour.
    await waitFor(() => expect(flat(band())).toMatchObject({ height: 47, backgroundColor: sc.surface.forestBand }));
    await act(async () => { nav.navigate('You'); });
    await waitFor(() => expect(flat(band()).backgroundColor).toBe(STATUS_BAR_BONE));
    await act(async () => { nav.navigate('Food'); });
    await waitFor(() => expect(flat(band()).backgroundColor).toBe(sc.surface.forestBand));
  });

  it('says an empty day on the page', async () => {
    Object.assign(mockStore, { foodLogs: [] });
    await render(<LogScreen />);
    expect(flat(page().getByText('No foods logged for this day. Add food to a meal below.')).color).toBe(colors.graphite);
  });

  it('puts a day that could not load first on the page, on the warm notice, with the day\'s numbers still under it', async () => {
    Object.assign(mockStore, { loadError: 'This day could not be loaded.' });
    await render(<LogScreen />);
    expect(flat(screen.getByTestId('log-day-data-error'))).toMatchObject({ backgroundColor: colors.warningBg, borderLeftWidth: 3, borderLeftColor: colors.warningInk });
    expect(page().getByText('Calories left')).toBeTruthy();
    expect(masthead().queryByText('Calories left')).toBeNull();
    inOrder(['food-log-page', 'log-day-data-error', 'log-day-data-error-retry', 'daily-summary-full', 'meal-section-breakfast']);
  });

  it('puts a food waiting for a connection on the page as a quiet line', async () => {
    mockPending.mockReturnValue(1);
    await render(<LogScreen />);
    expect(flat(page().getByTestId('log-offline-pending'))).toMatchObject({ fontSize: 13, color: colors.graphite });
  });
});
