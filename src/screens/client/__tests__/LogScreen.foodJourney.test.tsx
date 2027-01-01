import React from 'react';
import { Alert, Platform, View } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AxiosHeaders, type AxiosResponse } from 'axios';
import LogScreen from '../LogScreen';
import { foodApi, logApi, waterApi } from '../../../services/api';
import { useClientStore } from '../../../store/clientStore';
import type { MealType } from '../../../types';
import Day1WinScreen from '../Day1WinScreen';
import { firstWinApi } from '../../../services/firstWinApi';

const mockUser: { id: string; coach_id?: string } = { id: 'client' };
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../services/firstWinApi', () => ({
  firstWinApi: { complete: jest.fn() },
}));
jest.mock('../../../lib/packagePromptGate', () => ({ shouldOfferPackagePrompt: async () => false }));
jest.mock('../../../components/PackageSelectionSheet', () => () => null);
jest.mock('../../../hooks/useMacroTargets', () => ({ useMacroTargets: () => null }));
jest.mock('../../../macros/macroDisplayStore', () => ({ useMacroDisplayMode: () => 'full' }));
jest.mock('../../../hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({}), isEffectivelyOnline: () => true,
}));
jest.mock('../../../hooks/useFoodLogQueueSync', () => ({ usePendingFoodLogCount: () => 0 }));
jest.mock('../../../services/foodLogSync', () => ({
  syncFoodLogQueue: jest.fn(), notifyPendingFoodLogs: jest.fn(),
}));
jest.mock('../../../services/api', () => ({
  foodApi: { search: jest.fn(), create: jest.fn() },
  logApi: { getDaily: jest.fn(), logFood: jest.fn(), updateEntry: jest.fn(), deleteEntry: jest.fn() },
  waterApi: { getDaily: jest.fn(), log: jest.fn() },
}));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../components/FoodImage', () => ({ __esModule: true, default: () => null }));
// ALL-ON-GREEN-M: the classic Food log's tests; EXPO_PUBLIC_FF_FOOD_PLAN_CHECKLIST draws the Style C day in its place (LogScreen.tsx:690).
jest.mock('../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, foodPlanChecklist: false } };
});

const mockDate = '2026-10-06';
const mockFood = {
  id: 'oats', name: 'Rolled oats', calories: 379, protein_g: 13, carbs_g: 68, fat_g: 6.5,
  serving_size_grams: 40, nutrient_basis: 'PER_100G' as const, supports_volume_units: false,
};
const mockBanana = { ...mockFood, id: 'banana', name: 'Banana', calories: 89 };
interface Entry {
  id: string;
  food_item_id: string;
  user_id: string;
  meal_type: MealType;
  quantity_multiplier: number;
  original_quantity?: number;
  original_unit?: string;
  food_item: typeof mockFood;
}
const mockPastEntry: Entry = {
  id: 'past', food_item_id: 'oats', user_id: 'client', meal_type: 'breakfast',
  quantity_multiplier: 0.6, original_quantity: 60, original_unit: 'g', food_item: mockFood,
};
let mockEntries: Entry[] = [];
const ok: AxiosResponse = {
  data: {}, status: 200, statusText: 'OK', headers: {}, config: { headers: new AxiosHeaders() },
};

beforeEach(() => {
  jest.clearAllMocks();
  delete mockUser.coach_id;
  mockEntries = [];
  useClientStore.getState().reset();
  useClientStore.getState().setSelectedDate(mockDate);
  jest.mocked(waterApi.getDaily).mockResolvedValue({ ...ok, data: { total_ml: 0 } });
  jest.mocked(waterApi.log).mockResolvedValue(ok);
  jest.mocked(foodApi.create).mockResolvedValue({ ...ok, data: { id: 'manual' } });
  jest.mocked(foodApi.search).mockResolvedValue({
    ...ok, data: { results: [mockFood], parsed_quantity: 60, parsed_unit: 'g' },
  });
  jest.mocked(logApi.getDaily).mockImplementation(async (date) => {
    const entries = date === mockDate ? mockEntries : date === '2026-10-05' ? [mockPastEntry] : [];
    const total = (key: 'calories' | 'protein_g' | 'carbs_g' | 'fat_g') =>
      entries.reduce((sum, e) => sum + e.food_item[key] * e.quantity_multiplier, 0);
    return { ...ok, data: {
      entries, total_calories: total('calories'), total_protein_g: total('protein_g'),
      total_carbs_g: total('carbs_g'), total_fat_g: total('fat_g'),
    } };
  });
  jest.mocked(logApi.logFood).mockImplementation(async (data) => {
    mockEntries.push({
      id: jest.mocked(logApi.deleteEntry).mock.calls.length ? 'entry-after' : 'entry', // an id that was taken out is never given again
      food_item_id: String(data.food_item_id), user_id: 'client',
      meal_type: data.meal_type as MealType, quantity_multiplier: data.quantity_multiplier ?? 1,
      original_quantity: data.original_quantity, original_unit: data.original_unit,
      food_item: data.food_item_id === 'banana' ? mockBanana : mockFood,
    });
    return ok;
  });
  jest.mocked(logApi.updateEntry).mockImplementation(async (id, data) => {
    mockEntries = mockEntries.map((e) => e.id === id ? { ...e, ...data } : e);
    return ok;
  });
  jest.mocked(logApi.deleteEntry).mockImplementation(async (id) => {
    mockEntries = mockEntries.filter((e) => e.id !== id);
    return ok;
  });
});

afterEach(() => jest.restoreAllMocks());

describe.each(['ios', 'android'] as const)('%s client food journey (real screen, store and portion math)', (os) => {
  beforeEach(() => jest.replaceProperty(Platform, 'OS', os));
  // LogScreen searches 600 ms after the last keystroke (its search debounce), and each wait after
  // typing gave that search 1,000 ms of real time: a stall over both ends let the wait end first
  // (LSO-COR-1 C1). Every journey holds jest's clock from its first line, so those waits spend
  // fake time only and the search always lands inside them, however slow the machine.
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it.each(['coachless', 'coached'])(
    '%s first meal resumes the same search and success feedback, with no second note', async (client) => {
      if (client === 'coached') mockUser.coach_id = 'coach';
      jest.mocked(foodApi.search).mockResolvedValue({ ...ok, data: { results: [mockFood, mockBanana] } });
      jest.mocked(firstWinApi.complete).mockResolvedValue({
        ...ok, data: { completedAt: '2026-10-14', aiMessage: `Server note for ${client}.` },
      });
      function SavedMeal() {
        const consumed = React.useRef(false);
        const [noteVisible, setNoteVisible] = React.useState(false);
        return <View>
          <View style={{ display: noteVisible ? 'none' : 'flex' }}>
            <LogScreen suspended={noteVisible} onSaved={() => {
              if (consumed.current) return;
              consumed.current = true;
              setNoteVisible(true);
            }} />
          </View>
          {noteVisible ? <Day1WinScreen savedWin="first_meal" onComplete={() => setNoteVisible(false)} /> : null}
        </View>;
      }
      await render(<SavedMeal />);
      expect(firstWinApi.complete).not.toHaveBeenCalled();
      await fireEvent.press(screen.getAllByText('Add food')[2]);
      await fireEvent.changeText(screen.getByPlaceholderText('Search foods...'), 'foods');
      await fireEvent.press(await screen.findByText('Banana'));
      await fireEvent.press(screen.getByRole('button', { name: 'Log food' }));
      expect(await screen.findByText(`Server note for ${client}.`)).toBeTruthy();
      expect(screen.queryByPlaceholderText('Search foods...')).toBeNull();
      expect(firstWinApi.complete).toHaveBeenCalledTimes(1);
      expect(firstWinApi.complete).toHaveBeenCalledWith('first_meal');
      await fireEvent.press(screen.getByTestId('day1win-continue-button'));
      expect(await screen.findByText('Added Banana.')).toBeTruthy();
      expect(screen.getByText('Add to Dinner')).toBeTruthy();
      expect(screen.getByPlaceholderText('Search foods...').props.value).toBe('foods');
      await fireEvent.press(screen.getByText('Rolled oats'));
      await fireEvent.press(screen.getByRole('button', { name: 'Log food' }));
      expect(await screen.findByText('Added Rolled oats.')).toBeTruthy();
      expect(logApi.logFood).toHaveBeenCalledTimes(2);
      expect(mockEntries.map((e) => e.meal_type)).toEqual(['dinner', 'dinner']);
      expect(firstWinApi.complete).toHaveBeenCalledTimes(1);
      await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
      expect(await screen.findByText('Rolled oats added to Dinner.')).toBeTruthy();
    },
  );

  it.each(['manual', 'repeat'])('%s keeps its added-to line after the note is dismissed', async (flow) => {
    const onSaved = jest.fn();
    const view = await render(<LogScreen onSaved={onSaved} />);
    await fireEvent.press(screen.getAllByText('Add food')[0]);
    if (flow === 'manual') {
      await fireEvent.press(screen.getByText('Enter manually'));
      await fireEvent.changeText(screen.getByPlaceholderText('Food name'), 'Rolled oats');
      for (const [index, value] of ['379', '13', '68', '6.5'].entries()) {
        await fireEvent.changeText(screen.getAllByPlaceholderText('0')[index], value);
      }
      expect(screen.getByRole('button', { name: 'Log food' })).toBeEnabled();
      await fireEvent.press(screen.getByRole('button', { name: 'Log food' }));
    } else {
      await fireEvent.press(await screen.findByRole('button', { name: /Repeat .*breakfast: add all 1 food/ }));
    }
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    await view.rerender(<LogScreen onSaved={onSaved} suspended />);
    await view.rerender(<LogScreen onSaved={onSaved} suspended={false} />);
    expect(screen.getByText(flow === 'manual' ? 'Rolled oats added to Breakfast.' : '1 food added to Breakfast.')).toBeTruthy();
    expect(logApi.logFood).toHaveBeenCalledTimes(1);
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('searches, picks a portion in one sheet, cancels back, adds, edits, deletes and repeats', async () => {
    const onSaved = jest.fn();
    await render(<LogScreen onSaved={onSaved} />);
    await fireEvent.press(screen.getAllByText('Add food')[0]);
    await fireEvent.changeText(screen.getByPlaceholderText('Search foods...'), '60 g oats');
    await waitFor(() => expect(foodApi.search).toHaveBeenCalledWith('60 g oats', 50));
    await fireEvent.press(screen.getByText('Rolled oats'));
    expect(screen.getByLabelText('Food quantity').props.value).toBe('60');
    expect(screen.getByLabelText('Portion unit g').props.accessibilityState.selected).toBe(true);
    // A single native sheet replaces search with the portion picker.
    expect(screen.queryByPlaceholderText('Search foods...')).toBeNull();
    await fireEvent.press(screen.getByText('Cancel'));
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByPlaceholderText('Search foods...').props.value).toBe('60 g oats');
    expect(screen.queryByLabelText('Food quantity')).toBeNull();
    await fireEvent.press(screen.getByText('Rolled oats'));
    await fireEvent(screen.getByTestId('food-search-sheet'), 'requestClose');
    expect(screen.getByPlaceholderText('Search foods...').props.value).toBe('60 g oats');
    await fireEvent.press(screen.getByText('Rolled oats'));
    await fireEvent.press(screen.getByRole('button', { name: 'Log food' }));
    await waitFor(() => expect(useClientStore.getState().foodLogs).toHaveLength(1));
    expect(logApi.logFood).toHaveBeenCalledWith({
      food_item_id: 'oats', date: mockDate, meal_type: 'breakfast',
      quantity_multiplier: 0.6, original_quantity: 60, original_unit: 'g', client_uuid: expect.stringMatching(/^pfl_/),
    });
    expect(useClientStore.getState().dailyTotals.calories).toBeCloseTo(227.4);
    expect(screen.queryByLabelText('Food quantity')).toBeNull();
    expect(await screen.findByText('Added Rolled oats.')).toBeTruthy();
    expect(onSaved).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));

    await fireEvent.press(screen.getByLabelText(/Rolled oats.*Tap to edit/));
    await fireEvent.press(screen.getByRole('button', { name: 'Edit unit oz' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Edit unit g' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Lunch' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Breakfast' }));
    await fireEvent.changeText(screen.getByLabelText('Edit quantity'), '80');
    await fireEvent.press(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(useClientStore.getState().dailyTotals.calories).toBeCloseTo(303.2));
    expect(logApi.updateEntry).toHaveBeenCalledWith('entry', {
      quantity_multiplier: 0.8, original_quantity: 80, original_unit: 'g', meal_type: 'breakfast',
    });
    await fireEvent.press(screen.getByLabelText(/Rolled oats.*Tap to edit/));
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));

    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await fireEvent.press(screen.getByLabelText(/Rolled oats.*Tap to edit/));
    await fireEvent.press(screen.getByRole('button', { name: 'Delete entry' }));
    expect(alert).toHaveBeenCalledWith('Delete food', 'Remove Rolled oats?', expect.any(Array));
    expect(logApi.deleteEntry).not.toHaveBeenCalled();
    const buttons = alert.mock.calls[0][2];
    await act(async () => buttons?.find((button) => button.text === 'Delete')?.onPress?.());
    await waitFor(() => expect(useClientStore.getState().foodLogs).toHaveLength(0));
    expect(useClientStore.getState().dailyTotals.calories).toBe(0);
    alert.mockRestore();

    await fireEvent.press(screen.getAllByText('Add food')[0]);
    await fireEvent.press(await screen.findByRole('button', { name: /Repeat .*breakfast: add all 1 food/ }));
    await waitFor(() => expect(useClientStore.getState().foodLogs).toHaveLength(1));
    expect(logApi.logFood).toHaveBeenLastCalledWith({
      date: mockDate, meal_type: 'breakfast', food_item_id: 'oats',
      quantity_multiplier: 0.6, original_quantity: 60, original_unit: 'g', client_uuid: expect.stringMatching(/^pfl_/),
    });
    expect(useClientStore.getState().dailyTotals.calories).toBeCloseTo(227.4);
    expect(await screen.findByText('1 food added to Breakfast.')).toBeTruthy();
    expect(onSaved).toHaveBeenCalledTimes(2);
  });

  it('keeps the entered portion after failure, then returns to search after saving', async () => {
    jest.mocked(logApi.logFood).mockRejectedValueOnce(new Error('Network Error'));
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const onSaved = jest.fn();
    await render(<LogScreen onSaved={onSaved} />);
    await fireEvent.press(screen.getAllByText('Add food')[0]);
    await fireEvent.press(await screen.findByText('Rolled oats'));
    await fireEvent.changeText(screen.getByLabelText('Food quantity'), '85');
    await fireEvent.press(screen.getByRole('button', { name: 'Log food' }));
    expect(alert).toHaveBeenCalledWith("Couldn't log food", expect.any(String));
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Food quantity').props.value).toBe('85');
    expect(screen.getByLabelText('Portion unit g').props.accessibilityState.selected).toBe(true);
    expect(screen.getByTestId('food-search-sheet').props.visible).toBe(true);
    expect(screen.queryByText('Added Rolled oats.')).toBeNull();
    expect(screen.queryByPlaceholderText('Search foods...')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Log food' }));
    expect(await screen.findByText('Added Rolled oats.')).toBeTruthy();
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(screen.getByPlaceholderText('Search foods...')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    expect(await screen.findByText('Rolled oats added to Breakfast.')).toBeTruthy();
    expect(screen.queryByLabelText('Food quantity')).toBeNull();
  });

  it('adds two foods without reopening, updates totals and closes with Done', async () => {
    jest.mocked(foodApi.search).mockResolvedValue({ ...ok, data: { results: [mockFood, mockBanana] } });
    await render(<LogScreen />);
    await fireEvent.press(screen.getAllByText('Add food')[0]);
    await fireEvent.changeText(screen.getByPlaceholderText('Search foods...'), 'foods');
    await fireEvent.press(await screen.findByText('Banana'));
    await fireEvent.press(screen.getByRole('tab', { name: 'Portion unit g' }));
    await fireEvent.changeText(screen.getByLabelText('Food quantity'), '100');
    await fireEvent.press(screen.getByRole('button', { name: 'Log food' }));
    expect(await screen.findByText('Added Banana.')).toBeTruthy();
    expect(screen.getByPlaceholderText('Search foods...').props.value).toBe('foods');
    expect(useClientStore.getState().dailyTotals.calories).toBe(89);
    await fireEvent.press(screen.getByText('Rolled oats'));
    await fireEvent.press(screen.getByRole('tab', { name: 'Portion unit g' }));
    await fireEvent.changeText(screen.getByLabelText('Food quantity'), '100');
    await fireEvent.press(screen.getByRole('button', { name: 'Log food' }));
    expect(await screen.findByText('Added Rolled oats.')).toBeTruthy();
    expect(useClientStore.getState().foodLogs).toHaveLength(2);
    expect(useClientStore.getState().dailyTotals.calories).toBe(468);
    expect(logApi.logFood).toHaveBeenCalledTimes(2);
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByPlaceholderText('Search foods...')).toBeNull();
    await fireEvent.press(screen.getAllByText('Add food')[0]);
    expect(screen.queryByText('Added Rolled oats.')).toBeNull();
  });

  it('retains browse tabs, retry, suggestions, clear, manual entry and close', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const onSaved = jest.fn();
    await render(<LogScreen onSaved={onSaved} />);
    await fireEvent.press(screen.getAllByText('Add food')[0]);
    await fireEvent.press(screen.getByText('Frequent'));
    expect(screen.getByRole('tab', { name: 'Frequent' }).props.accessibilityState.selected).toBe(true);
    await fireEvent.press(screen.getByText('Recent'));
    expect(screen.getByRole('tab', { name: 'Recent' }).props.accessibilityState.selected).toBe(true);
    jest.mocked(foodApi.search).mockRejectedValueOnce(new Error('Network Error'));
    await fireEvent.changeText(screen.getByPlaceholderText('Search foods...'), 'fruit');
    await fireEvent.press(await screen.findByText(/^(Retry Search|Try again)$/));
    await waitFor(() => expect(foodApi.search).toHaveBeenCalledTimes(2));
    await fireEvent.press(screen.getByLabelText('Clear food search'));
    jest.mocked(foodApi.search).mockResolvedValueOnce({ ...ok, data: { results: [], suggestions: [mockBanana] } });
    await fireEvent.changeText(screen.getByPlaceholderText('Search foods...'), 'bananna');
    await fireEvent.press(await screen.findByText('Banana'));
    await fireEvent.press(screen.getByText('Cancel'));
    await fireEvent.press(screen.getByLabelText('Clear food search'));
    await fireEvent.press(screen.getByText('Enter manually'));
    for (const input of screen.getAllByPlaceholderText('0')) await fireEvent.changeText(input, '0');
    await fireEvent.press(screen.getByText('Log food'));
    expect(alert).toHaveBeenCalledWith('Missing info', 'Enter at least a food name and calories.');
    expect(onSaved).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByPlaceholderText('Food name'), 'Lunch label');
    await fireEvent.changeText(screen.getByPlaceholderText('1'), '2');
    await fireEvent.changeText(screen.getByPlaceholderText('serving'), 'g');
    jest.mocked(logApi.logFood).mockRejectedValueOnce(new Error('Network Error'));
    await fireEvent.press(screen.getByText('Log food'));
    expect(onSaved).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText('Log food'));
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(foodApi.create).toHaveBeenCalledWith(expect.objectContaining({ name: 'Lunch label', serving_size_grams: 2 }));
    await fireEvent.press(screen.getAllByText('Add food')[0]);
    await fireEvent.press(screen.getByText('Enter manually'));
    await fireEvent.press(screen.getByText('Back to search'));
    await fireEvent.press(screen.getByRole('button', { name: 'Close food search' }));
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(screen.queryByPlaceholderText('Search foods...')).toBeNull();
  });

  it('retains day selection, water, refresh and all four meal entry points', async () => {
    await render(<LogScreen />);
    await fireEvent.press(screen.getByLabelText('Previous day'));
    expect(useClientStore.getState().selectedDate).toBe('2026-10-05');
    await fireEvent.press(screen.getByLabelText('Next day'));
    expect(useClientStore.getState().selectedDate).toBe(mockDate);
    await fireEvent.press(screen.getByLabelText(/tap to go to today/));
    for (const oz of [8, 12, 16]) await fireEvent.press(screen.getByLabelText(`Add ${oz} ounces of water`));
    expect(waterApi.log).toHaveBeenCalledTimes(3);
    expect(useClientStore.getState().waterOz).toBe(36);
    const reads = jest.mocked(logApi.getDaily).mock.calls.length;
    let scroll = screen.getByText('Food log').parent;
    while (scroll && !scroll.props.refreshControl) scroll = scroll.parent;
    expect(scroll?.props.refreshControl).toBeTruthy();
    await act(async () => scroll?.props.refreshControl.props.onRefresh());
    expect(jest.mocked(logApi.getDaily).mock.calls.length).toBeGreaterThan(reads);
    for (const [index, meal] of ['Breakfast', 'Lunch', 'Dinner', 'Snacks'].entries()) {
      await fireEvent.press(screen.getAllByText('Add food')[index]);
      expect(screen.getByTestId('food-search-meal')).toHaveTextContent(meal);
      await fireEvent(screen.getByTestId('food-search-sheet'), 'requestClose');
    }
  });
});
