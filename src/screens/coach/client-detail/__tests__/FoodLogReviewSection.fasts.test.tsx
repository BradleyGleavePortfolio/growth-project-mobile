/**
 * FAST-FOOD-M (owner #DYN-E125): "make sure a coach can see a clients fasting with their food logs too - Fasted 13.8hr -
 * Breakfast; 2 eggs, 1 slice turkey bacon, ect". The fast of the client's own timer stands over the first meal after it,
 * on the day the server names; a meal is one row that opens its foods. An older server sends no `fasts`: no line, no word.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import api from '../../../../services/api';
import { FoodLogReviewSection } from '../FoodLogReviewSection';
import { makeStyles } from '../styles';
import type { ClientFast, RecordedFoodEntry } from '../../../../api/coachFoodReviewApi';
import type { ThemeColors } from '../../../../theme/ThemeProvider';
import { useCurrentMacrosForClient } from '../../../../hooks/useMacros';
import { layout } from '../../../../theme/tokens';

jest.mock('../../../../services/api', () => ({ __esModule: true, default: { get: jest.fn() } }));
jest.mock('../../../../hooks/useMacros', () => ({ useCurrentMacrosForClient: jest.fn() }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

const colors = {} as ThemeColors;
const props = { clientId: 'client-a', today: '2027-01-02', colors, styles: makeStyles(colors) };
const get = api.get as jest.Mock;
const D2 = '2027-01-02', D1 = '2027-01-01';

let n = 0;
const ate = (day: string, meal_type: string, logged_at: string, name: string, serving_description: string, kcal: number, qty = 1, more: Partial<RecordedFoodEntry> = {}): RecordedFoodEntry => ({
  id: `m${(n += 1)}`, date: `${day}T00:00:00.000Z`, logged_at, meal_type, quantity_multiplier: qty, original_quantity: qty, original_unit: 'serving',
  food_item: { name, serving_description, calories: kcal, protein_g: 6.3, carbs_g: 0.4, fat_g: 4.8 }, ...more,
});
const breakfast = () => [
  ate(D2, 'breakfast', '2027-01-02T17:12:00.000Z', 'Eggs', '1 large (50g)', 72, 2),
  ate(D2, 'breakfast', '2027-01-02T17:12:01.000Z', 'Turkey bacon', '1 slice (16g)', 35, 1, { notes: 'At work' }),
];
const lunch = () => ate(D2, 'lunch', '2027-01-02T21:05:00.000Z', 'Soup', '1 cup (240g)', 120, 2);
const night: ClientFast = { id: 'night', start_time: '2027-01-02T03:10:00.000Z', end_time: '2027-01-02T16:58:00.000Z', day: D2 };

const answer = (data: object) => get.mockResolvedValue({ data });
/** Every text of the page, in the order it stands there. */
const page = () => screen.getAllByText(/./).map((t) => [t.props.children].flat().filter((c) => typeof c === 'string' || typeof c === 'number').join('').replace(/\u00A0/g, ' '));
const order = (...wanted: string[]) => page().filter((t) => wanted.includes(t));
const settled = async () => { await render(<FoodLogReviewSection {...props} />); await act(async () => undefined); };

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: new Date('2027-01-03T03:30:00.000Z') });
  (useCurrentMacrosForClient as jest.Mock).mockReturnValue({ data: null, isLoading: false, isError: false, refetch: jest.fn() });
});
afterEach(() => { jest.useRealTimers(); });

it('the fast stands right over the meal that ended it, and the meal says what was eaten, with the amount', async () => {
  answer({ meals: [lunch(), ...breakfast()], fasts: [night] });
  await settled();
  expect(order('Fasted 13.8 hr', 'Breakfast', '2 large eggs, 1 slice turkey bacon', 'Lunch', '2 cups soup'))
    .toEqual(['Fasted 13.8 hr', 'Breakfast', '2 large eggs, 1 slice turkey bacon', 'Lunch', '2 cups soup']);
  expect(screen.getByLabelText('Fasted 13.8\u00A0hr')).toBeTruthy();
  expect(screen.getByText('179 kcal')).toBeTruthy(); // 2 x 72 + 35
  expect(screen.getByText('Client note: At work')).toBeTruthy();
});

it('an older server sends no fasts, a client without the timer has none: the page says nothing of fasting', async () => {
  for (const data of [{ meals: breakfast() }, { meals: breakfast(), fasts: [] }]) {
    answer(data);
    await settled();
    expect(screen.getByText('2 large eggs, 1 slice turkey bacon')).toBeTruthy();
    expect(screen.queryByText(/fast(ed|ing)/i)).toBeNull();
    await screen.unmount();
  }
});

it('a running fast stands first on today and counts on; a day without a meal is its date and the line, and no logged day', async () => {
  const yesterday = { ...night, id: 'y', start_time: '2027-01-01T04:40:00.000Z', end_time: '2027-01-01T17:10:00.000Z', day: D1 };
  answer({ meals: breakfast(), fasts: [{ id: 'run', start_time: '2027-01-02T17:30:00.000Z', end_time: null, day: D2 }, night, yesterday] });
  await settled();
  expect(order('Saturday, January 2', 'Fasting now, 10.0 hr', 'Fasted 13.8 hr', 'Breakfast', 'Friday, January 1', 'Fasted 12.5 hr'))
    .toEqual(['Saturday, January 2', 'Fasting now, 10.0 hr', 'Fasted 13.8 hr', 'Breakfast', 'Friday, January 1', 'Fasted 12.5 hr']);
  expect(screen.getByText(/^Logged 1 of 7 days\. Average 179 kcal/)).toBeTruthy();
  expect(screen.queryByText('0 kcal')).toBeNull();
  await act(async () => { jest.advanceTimersByTime(6 * 60_000); });
  expect(screen.getByText('Fasting now, 10.1 hr')).toBeTruthy();
});

it('a week with fasts and no meal keeps its sentence, the fasts under it; a fast of an eighth day is not shown', async () => {
  const old = { ...night, id: 'old', start_time: '2026-12-26T04:00:00.000Z', end_time: '2026-12-26T18:00:00.000Z', day: '2026-12-26' };
  answer({ meals: [], fasts: [night, old] });
  await settled();
  expect(order('No meals logged in the last 7 days.', 'Saturday, January 2', 'Fasted 13.8 hr', 'Fasted 14.0 hr'))
    .toEqual(['No meals logged in the last 7 days.', 'Saturday, January 2', 'Fasted 13.8 hr']);
});

it('a tap on a meal opens its foods, each with its own numbers, and a second one closes them; one food has no tap', async () => {
  answer({ meals: [...breakfast(), lunch()], fasts: [] });
  await settled();
  const row = screen.getByRole('button', { name: /^Breakfast, 179 kcal\. 2 large eggs, 1 slice turkey bacon\./ });
  expect(StyleSheet.flatten(row.props.style).minHeight).toBe(layout.touchMin);
  expect(row.props.accessibilityState).toMatchObject({ expanded: false });
  expect(screen.queryByText('2 large eggs')).toBeNull();
  await fireEvent.press(row);
  expect(order('2 large eggs', '144 kcal', '12.6 g protein, 0.8 g carbs, 9.6 g fat', '1 slice turkey bacon', '35 kcal', '6.3 g protein, 0.4 g carbs, 4.8 g fat', 'Lunch'))
    .toEqual(['2 large eggs', '144 kcal', '12.6 g protein, 0.8 g carbs, 9.6 g fat', '1 slice turkey bacon', '35 kcal', '6.3 g protein, 0.4 g carbs, 4.8 g fat', 'Lunch', '12.6 g protein, 0.8 g carbs, 9.6 g fat']); // the last: the soup's own
  await fireEvent.press(screen.getByRole('button', { name: /^Breakfast/ }));
  expect(screen.queryByText('2 large eggs')).toBeNull();
  expect(screen.queryByRole('button', { name: /^Lunch/ })).toBeNull();
});

it('a number that is not known is never a 0: the meal says of how many foods, the food says which', async () => {
  const typed = ate(D2, 'breakfast', '2027-01-02T17:12:02.000Z', 'Coffee', '1 cup (240g)', 40);
  typed.food_item = { ...typed.food_item, carbs_g: null };
  answer({ meals: [...breakfast(), typed], fasts: [night] });
  await settled();
  const row = screen.getByRole('button', { name: /^Breakfast, 219 kcal\. 2 large eggs, 1 slice turkey bacon, 1 cup coffee\. .*Carbs of 1 food are not known\.$/ });
  await fireEvent.press(row);
  expect(screen.getByText('6.3 g protein, carbs not known, 4.8 g fat')).toBeTruthy();
});

it('a pull reads the fasts again: one the client removed is gone', async () => {
  answer({ meals: breakfast(), fasts: [night] });
  await settled();
  expect(screen.getByText('Fasted 13.8 hr')).toBeTruthy();
  answer({ meals: breakfast(), fasts: [] });
  await screen.rerender(<FoodLogReviewSection {...props} reloadKey={1} />);
  await act(async () => undefined);
  expect(screen.queryByText(/^Fasted/)).toBeNull();
});

it('more than a hundred of either: the next page is asked for, and each fast is kept once', async () => {
  const fasts = Array.from({ length: 101 }, (_, i): ClientFast => ({ ...night, id: `f${i}`, start_time: new Date(Date.parse('2027-01-02T10:00:00.000Z') - i * 600_000).toISOString(), end_time: new Date(Date.parse('2027-01-02T10:00:00.000Z') - i * 600_000 + 360_000).toISOString() }));
  get.mockImplementation(async (url: string) => ({ data: url.includes('fastsCursor=f99') ? { meals: [], fasts: fasts.slice(99) } : { meals: breakfast().slice(0, 1), fasts: fasts.slice(0, 100) } }));
  await settled();
  expect(get).toHaveBeenCalledTimes(2);
  expect(screen.getAllByText('Fasted 0.1 hr')).toHaveLength(101);
});
