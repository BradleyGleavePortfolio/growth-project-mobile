import React from 'react';
import { Dimensions } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AxiosHeaders, type AxiosResponse } from 'axios';
import type { FoodLog } from '../../../types';
import LogScreen from '../LogScreen';
import { logApi } from '../../../services/api';

const almonds: FoodLog = {
  id: 'almonds', userId: 'user', coachId: '', date: '2026-10-06', mealType: 'lunch', foodName: 'Almonds',
  calories: 162.12, protein: 5.88, carbs: 6.16, fat: 14, quantity: 1, unit: 'serving', originalQuantity: 1, originalUnit: 'serving',
  quantityMultiplier: 0.28, createdAt: '2026-10-06T12:00:00Z',
  foodItem: { id: 'almonds', name: 'Almonds', calories: 579, protein: 21, carbs: 22, fat: 50, serving_size_grams: 28,
    nutrient_basis: 'PER_100G', supports_volume_units: false },
};
const mockStore = {
  selectedDate: '2026-10-06', foodLogs: [almonds], hasLoadedDay: true, loadError: null as string | null, isLoading: false,
  dailyTotals: { calories: 472, protein: 24, carbs: 50, fat: 21 }, waterOz: 0,
  setSelectedDate: jest.fn(), loadDayData: jest.fn().mockResolvedValue(undefined), refreshShownDay: jest.fn().mockResolvedValue(undefined),
  logWater: jest.fn(),
};
const mockPending = jest.fn(() => 0);
// The Food day's switch, off here: this log is the page.
jest.mock('../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, foodPlanChecklist: false } };
});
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

/**
 * m#1138 round 1, LS lens. The edit sheet scrolls, and the amount's ruler now fills a 72 pt band across its middle. A scroll
 * that starts on that band moves the sheet on an iPhone, but the ruler keeps the touch: it answers false to
 * onResponderTerminationRequest, React Native lets the scroll view scroll all the same (ScrollView.js, _handleResponderReject)
 * and does not cancel the touch for a scroll view inside the page (RCTSurfaceTouchHandler.mm, canBePreventedByGestureRecognizer).
 * When the finger lifts, the ruler takes the scroll for a tap on a mark, and the typed amount is replaced. On main this
 * sheet had no ruler, so a scroll changed nothing. On Android the scroll view takes the touch away, so nothing changes there.
 */
beforeEach(() => {
  jest.clearAllMocks();
  const phone = { width: 390, height: 844, scale: 2, fontScale: 1 };
  Dimensions.set({ window: phone, screen: phone });
  const response: AxiosResponse = { data: {}, status: 200, statusText: 'OK', headers: {}, config: { headers: new AxiosHeaders() } };
  jest.mocked(logApi.updateEntry).mockResolvedValue(response);
});

const touch = (pageX: number, pageY: number, locationX = pageX - 24) => ({ nativeEvent: { pageX, pageY, locationX, locationY: 30 } });

async function typeThenSwipeUp() {
  await render(<LogScreen />);
  await fireEvent.press(screen.getByLabelText(/Almonds.*Tap to edit/));
  await fireEvent.press(screen.getByLabelText('Edit unit g'));
  await fireEvent.changeText(screen.getByLabelText('Edit quantity'), '175');
  const ruler = screen.getByTestId('portion-ruler');
  await fireEvent(ruler, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 342, height: 72 } } });
  // A thumb right of the middle, 120 pt straight up: a scroll toward Save changes.
  await fireEvent(ruler, 'responderGrant', touch(290, 420));
  for (const y of [400, 370, 330, 300]) await fireEvent(ruler, 'responderMove', touch(291, y));
  await fireEvent(ruler, 'responderRelease', touch(291, 300));
}

it('a scroll up the edit sheet that starts on the ruler leaves the typed amount as it was', async () => {
  await typeThenSwipeUp();
  expect(screen.getByLabelText('Edit quantity').props.value).toBe('175');
});

it('and Save changes sends the amount the client typed', async () => {
  await typeThenSwipeUp();
  await fireEvent.press(screen.getByLabelText('Save changes'));
  await waitFor(() => expect(logApi.updateEntry).toHaveBeenCalledWith('almonds', expect.objectContaining({ original_quantity: 175, original_unit: 'g' })));
});
