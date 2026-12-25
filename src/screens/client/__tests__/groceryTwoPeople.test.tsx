/**
 * LATE-ANSWERS-M, point a, on the real Grocery page: its list has one key for the phone. What the first person ticked or
 * added on a slow line is answered after the sign-out, while the next person has the list open. The first case is taken over
 * from the LS lens of growth-project-mobile#1133 (btest/LS-1133-r1), its claim whole.
 */
import React from 'react';
import { Alert } from 'react-native';
import * as Haptics from 'expo-haptics';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { listsApi } from '../../../services/api';
import { queryClient, settleAndClearQueryCache } from '../../../services/queryClient';
import GroceryListScreen from '../GroceryListScreen';

jest.mock('expo-haptics', () => ({ selectionAsync: jest.fn(), impactAsync: jest.fn(), notificationAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ goBack: jest.fn(), navigate: jest.fn() }) }));
jest.mock('../../../components/StatusBarBand', () => ({ useStatusBarBand: () => undefined }));
jest.mock('../../../theme/ThemeProvider', () => ({
  useTheme: () => ({ colors: jest.requireActual('../../../constants/colors').default, semanticColors: jest.requireActual('../../../theme/tokens').lightTokens }),
}));
jest.mock('../../../services/api', () => ({ listsApi: { getList: jest.fn(), addItem: jest.fn(), updateItem: jest.fn() } }));

const holds = (...names: string[]) => jest.mocked(listsApi.getList).mockImplementation((async (type: string) => ({
  data: type === 'grocery' ? names.map((name) => ({ id: name, name, quantity: 1, is_checked: false, added_at: '2026-12-22T10:00:00Z' })) : [],
})) as never);
const wait = () => act(async () => { await new Promise((r) => setTimeout(r, 40)); });
async function opens(...names: string[]) {
  holds(...names);
  const view = await render(<QueryClientProvider client={queryClient}><GroceryListScreen /></QueryClientProvider>);
  await screen.findByText(names[0]);
  return view;
}
/** The first person's page with this list; each answer waits until it is let go, good or bad, after the next one is there. */
async function theFirstPerson(call: jest.Mock, list: string[], does: () => Promise<void>) {
  const ends: Array<(good: boolean) => void> = [];
  call.mockReset().mockImplementation(() => new Promise((ok, no) => { ends.push((good) => (good ? ok({ data: {} }) : no(new Error('Network Error')))); }));
  const first = await opens(...list);
  await does();
  await first.unmount();
  await settleAndClearQueryCache(); // what sign-out does with the lists in memory
  await opens('Rice of the next person');
  jest.mocked(listsApi.getList).mockImplementation(() => new Promise(() => undefined) as never); // the re-read is still on its way
  jest.mocked(Haptics.impactAsync).mockClear();
  return async (...good: boolean[]) => { for (const [at, end] of ends.entries()) { await act(async () => end(good[at])); await wait(); } return ends.length; };
}
const ticks = (...names: string[]) => async () => { for (const name of names) { await fireEvent.press(screen.getByLabelText(`Check ${name}`)); await wait(); } };

let box: jest.SpyInstance;
beforeEach(() => { box = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined); });
afterEach(() => { queryClient.clear(); box.mockRestore(); });

it.each([
  [['Oats of the first person'], [false]], [['Oats', 'Milk', 'Eggs'], [true, false, false]],
])('a tick of the first person that fails late never puts that person\'s list on the next one\'s page: %j ticked, answered %j', async (names, good) => {
  const end = await theFirstPerson(jest.mocked(listsApi.updateItem), names, ticks(...names));
  expect(await end(...good)).toBe(names.length);
  expect(names.filter((name) => screen.queryByText(name))).toEqual([]);
  expect(screen.queryByText('Rice of the next person')).not.toBeNull();
  expect(box).not.toHaveBeenCalled();
});

it.each([['good', true], ['bad', false]] as const)('an item the first person added, a %s answer after the sign-out: no box and no haptic for the next one', async (_what, good) => {
  const end = await theFirstPerson(jest.mocked(listsApi.addItem), ['Oats'], async () => {
    await fireEvent.changeText(screen.getByPlaceholderText(/^Add item/), 'Butter');
    await fireEvent.press(screen.getByLabelText('Add item')); await wait();
  });
  expect(await end(good)).toBe(1);
  expect(box).not.toHaveBeenCalled();
  expect(Haptics.impactAsync).not.toHaveBeenCalled();
});
