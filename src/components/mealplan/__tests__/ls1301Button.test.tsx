/** LS attack: the plan meal's button with words, a servings row and a source of its own, for a recipe. */
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { foodApi, logApi } from '../../../services/api';
import { enqueue } from '../../../services/foodLogQueue';
import { track } from '../../../lib/analytics';
import LogPlannedMealButton, { type OwnMeal, type PlannedMeal } from '../LogPlannedMealButton';

jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => ({ semanticColors: jest.requireActual('../../../theme/tokens').lightTokens }) }));
jest.mock('../../../services/api', () => ({ foodApi: { create: jest.fn() }, logApi: { logFood: jest.fn(), deleteEntry: jest.fn() } }));
jest.mock('../../../services/foodLogQueue', () => ({ enqueue: jest.fn() }));
jest.mock('../../../services/foodLogSync', () => ({ notifyPendingFoodLogs: jest.fn() }));
jest.mock('../../../services/queryClient', () => ({ queryClient: { invalidateQueries: jest.fn() } }));
jest.mock('../../../store/clientStore', () => ({ useClientStore: { getState: () => ({ selectedDate: '2026-12-04', refreshShownDay: jest.fn() }) } }));
jest.mock('../../../lib/userCache', () => ({ readUserCacheSync: () => ({ id: 'jordan' }) }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
let mockToday = '2026-12-04';
jest.mock('../../../utils/date', () => ({ ...jest.requireActual('../../../utils/date'), getTodayString: () => mockToday }));
const netinfo = jest.requireMock('@react-native-community/netinfo');

const OWN: OwnMeal = { button: "Add 1 serving to today's dinner", link: 'Another meal or amount', source: 'recipe', day: '2026-12-04',
  sheet: "Adds one entry to today's food log. The numbers follow the servings; change any that differ." };
const skillet: PlannedMeal = { name: 'Turkey Sweet Potato Skillet', calories: 511, protein: 35.9, carbs: 43.4, fat: 22.4 };
const show = (meal: PlannedMeal = skillet, own: OwnMeal = OWN, slot = 'dinner') => render(<LogPlannedMealButton meal={meal} slot={slot} own={own} />);
const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
/** Ten taps before the page is drawn again. */
const tenTaps = (name: string) => { const { onClick } = screen.getByRole('button', { name }).props; return act(async () => { for (let i = 0; i < 10; i += 1) onClick({ stopPropagation: () => undefined, persist: () => undefined }); }); };
const ONE = "Add 1 serving to today's dinner: Turkey Sweet Potato Skillet";
const values = () => ['Calories', 'Protein (g)', 'Carbs (g)', 'Fat (g)'].map((label) => screen.getByLabelText(label).props.value);
const servings = () => screen.getByTestId('meal-servings').props.children;

beforeEach(() => {
  jest.clearAllMocks();
  netinfo.__reset();
  mockToday = '2026-12-04';
  jest.mocked(foodApi.create).mockResolvedValue({ data: { id: 'food-1' } } as never);
  jest.mocked(logApi.logFood).mockResolvedValue({ data: { id: 'entry-1' } } as never);
  jest.mocked(logApi.deleteEntry).mockResolvedValue({ data: {} } as never);
});


const lost = () => Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' });
const gone = () => Object.assign(new Error('Request failed with status code 404'), { response: { status: 404, data: { message: 'Entry not found' } } });
const keys = () => jest.mocked(logApi.logFood).mock.calls.map(([b]) => (b as { client_uuid?: string }).client_uuid);
const tenOn = (name: string) => tenTaps(name);

it.skip('A1: two Undo taps in one moment take it back once and say so', async () => {
  jest.mocked(logApi.deleteEntry).mockResolvedValueOnce({ data: {} } as never).mockRejectedValue(gone());
  await show(); await press(ONE); await screen.findByText('Undo');
  const { onClick } = screen.getByRole('button', { name: /^Undo/ }).props;
  await act(async () => { for (let i = 0; i < 2; i += 1) onClick({ stopPropagation: () => undefined, persist: () => undefined }); });
  await act(async () => { await new Promise((r) => { setImmediate(r); }); });
  expect({ sent: jest.mocked(logApi.deleteEntry).mock.calls.length, removed: !!screen.queryByText("Removed from today's dinner."), stillAdded: !!screen.queryByText("Added to today's dinner.") }).toEqual({ sent: 1, removed: true, stillAdded: false });
});
it.skip('A2: the answer to Undo is lost after the server removed it: the next Undo does not claim that it is still logged', async () => {
  jest.mocked(logApi.deleteEntry).mockRejectedValueOnce(lost()).mockRejectedValue(gone());
  await show(); await press(ONE); await screen.findByText('Undo');
  await fireEvent.press(screen.getByText('Undo'));
  await screen.findByText('The service could not be reached. Check your connection and try again.');
  await fireEvent.press(screen.getByText('Undo'));
  await act(async () => { await new Promise((r) => { setImmediate(r); }); });
  expect({ added: !!screen.queryByText("Added to today's dinner."), notFound: !!screen.queryByText('Entry not found') }).toEqual({ added: false, notFound: false });
});
it.skip('A3: a missing number typed in, then the servings change: never a zero, and what is typed', async () => {
  await show({ ...skillet, fat: null });
  await press('Log this meal: Turkey Sweet Potato Skillet');
  await fireEvent.changeText(screen.getByLabelText('Fat (g)'), '10');
  await press('More servings');
  expect(values()).toEqual(['767', '53.9', '65.1', '10']);
});
it('A3b: after that the page asks again and logs nothing by itself', async () => {
  await show({ ...skillet, fat: null });
  await press('Log this meal: Turkey Sweet Potato Skillet');
  await fireEvent.changeText(screen.getByLabelText('Fat (g)'), '10');
  await press('More servings');
  await fireEvent.press(screen.getByText('Log to dinner'));
  expect(foodApi.create).not.toHaveBeenCalled();
});
it('A4: a lost answer, then no signal: the queue gets the key that was already sent', async () => {
  jest.mocked(logApi.logFood).mockRejectedValueOnce(lost());
  await show(); await press(ONE);
  await screen.findByText('The service could not be reached. Check your connection and try again.');
  netinfo.__setState({ isConnected: false });
  await press(ONE);
  await screen.findByText(/^Saved offline/);
  expect(jest.mocked(enqueue).mock.calls[0][1]).toBe(keys()[0]);
});
it('A5: the page is left and opened again: a second plate is a second entry', async () => {
  const one = await show(); await press(ONE); await screen.findByText('Undo'); await one.unmount();
  await show(); await press(ONE); await screen.findByText('Undo');
  expect(new Set(keys()).size).toBe(2);
});
it('A7: ten taps on the button of the sheet log once', async () => {
  await show(); await press(OWN.link);
  await fireEvent.press(screen.getByRole('radio', { name: 'Lunch' }));
  await tenOn('Log to lunch');
  await screen.findByText("Added to today's lunch.");
  expect(keys()).toHaveLength(1);
});
it('A8: a lost answer, then the same serving through the sheet: the same key', async () => {
  jest.mocked(logApi.logFood).mockRejectedValueOnce(lost());
  await show(); await press(ONE);
  await screen.findByText('The service could not be reached. Check your connection and try again.');
  await press(OWN.link);
  await fireEvent.press(screen.getByText('Log to dinner'));
  await screen.findByText("Added to today's dinner.");
  expect(keys()[1]).toBe(keys()[0]);
});
it('A9: a lost answer in the sheet: the words stand in the sheet, a second tap sends the same key', async () => {
  jest.mocked(logApi.logFood).mockRejectedValueOnce(lost());
  await show(); await press(OWN.link); await press('Fewer servings');
  await fireEvent.press(screen.getByText('Log to dinner'));
  expect((await screen.findAllByText('The service could not be reached. Check your connection and try again.')).length).toBe(1);
  await fireEvent.press(screen.getByText('Log to dinner'));
  await screen.findByText("Added to today's dinner.");
  expect(keys()[1]).toBe(keys()[0]);
});
it('A10: the meal of the hour turns while it is saving: the answer names the meal that was tapped, with Undo', async () => {
  let answer: (v: unknown) => void = () => undefined;
  jest.mocked(logApi.logFood).mockReturnValueOnce(new Promise((r) => { answer = r; }) as never);
  const page = await show(); await press(ONE);
  await page.rerender(<LogPlannedMealButton meal={skillet} slot="snack" own={{ ...OWN, button: "Add 1 serving to today's snacks" }} />);
  await act(async () => { answer({ data: { id: 'entry-9' } }); });
  expect([await screen.findByText("Added to today's dinner."), screen.getByText('Undo')]).toHaveLength(2);
  expect(jest.mocked(logApi.logFood).mock.calls[0][0]).toMatchObject({ meal_type: 'dinner' });
});
it('A11: two taps on More in one moment: the count and the numbers stay together', async () => {
  await show(); await press(OWN.link);
  const { onClick } = screen.getByRole('button', { name: 'More servings' }).props;
  await act(async () => { onClick({ stopPropagation: () => undefined, persist: () => undefined }); onClick({ stopPropagation: () => undefined, persist: () => undefined }); });
  const n = servings();
  expect(values()[0]).toBe(({ '1 1/2': '767', '2': '1022' } as Record<string, string>)[n]);
});
it('A12: numbers that are no numbers never log by one tap', async () => {
  for (const bad of [NaN, -1, Infinity, undefined, null]) {
    const p = await show({ ...skillet, calories: bad as number });
    expect(screen.queryByText(OWN.button)).toBeNull();
    await p.unmount();
  }
});
it('A13: a comma for a point in the sheet', async () => {
  await show(); await press(OWN.link);
  await fireEvent.changeText(screen.getByLabelText('Fat (g)'), '22,4');
  await fireEvent.press(screen.getByText('Log to dinner'));
  await screen.findByText("Added to today's dinner.");
  expect(jest.mocked(foodApi.create).mock.calls[0][0]).toMatchObject({ fat_g: 22.4 });
});
