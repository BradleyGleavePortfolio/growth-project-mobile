/**
 * LATE-ANSWERS-M, point a, on the real Grocery page: its list has one key for the phone. What the first person ticked,
 * added or cleared on a slow line is answered after the sign-out, while the next person has the list open. The first case
 * is taken over from the LS lens of growth-project-mobile#1133 (btest/LS-1133-r1), its claim whole.
 */
import React from 'react';
import { Alert } from 'react-native';
import * as Haptics from 'expo-haptics';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { listsApi } from '../../../services/api';
import { queryClient, settleAndClearQueryCache } from '../../../services/queryClient';
import GroceryListScreen from '../GroceryListScreen';

jest.mock('expo-haptics', () => ({
  selectionAsync: jest.fn(async () => undefined), impactAsync: jest.fn(async () => undefined), notificationAsync: jest.fn(async () => undefined),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' }, NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));
const mockNavigation = { goBack: jest.fn(), navigate: jest.fn() };
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNavigation }));
jest.mock('../../../components/StatusBarBand', () => ({ useStatusBarBand: () => undefined }));
jest.mock('../../../theme/ThemeProvider', () => ({
  useTheme: () => ({ colors: jest.requireActual('../../../constants/colors').default, semanticColors: jest.requireActual('../../../theme/tokens').lightTokens }),
}));
jest.mock('../../../services/api', () => ({
  listsApi: { getList: jest.fn(), addItem: jest.fn(), bulkAdd: jest.fn(), updateItem: jest.fn(), deleteItem: jest.fn(), clearChecked: jest.fn() },
}));
type ListResponse = Awaited<ReturnType<typeof listsApi.getList>>;
const row = (id: string, name: string) => ({ id, name, quantity: 1, is_checked: false, added_at: '2026-12-22T10:00:00Z' });
const holds = (...items: object[]) => jest.mocked(listsApi.getList).mockImplementation((type) => Promise.resolve({ data: type === 'grocery' ? items : [] } as unknown as ListResponse));
const open = () => render(<QueryClientProvider client={queryClient}><GroceryListScreen /></QueryClientProvider>);
const wait = () => act(async () => { await new Promise((r) => setTimeout(r, 40)); });

/** The next answers of this call wait; each is let go, good or bad, by its place. */
const late = (call: jest.Mock) => {
  const ends: Array<(good: boolean) => void> = [];
  call.mockImplementation(() => new Promise((ok, no) => { ends.push((good) => (good ? ok({ data: {} }) : no(new Error('Network Error')))); }));
  return async (at: number, good: boolean) => { await act(async () => ends[at](good)); await wait(); };
};
/** Sign-out empties the lists in memory; the next person opens the page, whose next read is still on its way. */
async function theNextPersonOpensTheList(first: Awaited<ReturnType<typeof open>>) {
  await first.unmount();
  await settleAndClearQueryCache(); // what sign-out does with the lists in memory
  holds(row('b1', 'Rice of the next person'));
  await open();
  await screen.findByText('Rice of the next person');
  jest.mocked(listsApi.getList).mockImplementation(() => new Promise(() => undefined) as never); // the re-read is still on its way
  jest.mocked(Haptics.impactAsync).mockClear();
}

let box: jest.SpyInstance;
beforeEach(() => { box = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined); });
afterEach(() => { queryClient.clear(); box.mockRestore(); });

it('a tick of the first person that fails late never puts that person\'s list on the next one\'s page', async () => {
  const end = late(jest.mocked(listsApi.updateItem));
  holds(row('a1', 'Oats of the first person'));
  const first = await open();
  await screen.findByText('Oats of the first person');
  await fireEvent.press(screen.getByLabelText('Check Oats of the first person')); await wait();
  expect(listsApi.updateItem).toHaveBeenCalledTimes(1);
  await theNextPersonOpensTheList(first);
  await end(0, false);
  expect(screen.queryByText('Oats of the first person')).toBeNull();
  expect(screen.queryByText('Rice of the next person')).not.toBeNull();
});

it('three ticks of the first person, one good and two bad, late: the next one sees only their own list and no box', async () => {
  const end = late(jest.mocked(listsApi.updateItem));
  const names = ['Oats', 'Milk', 'Eggs'];
  holds(...names.map((name, i) => row(`a${i}`, name)));
  const first = await open();
  await screen.findByText('Eggs');
  for (const name of names) { await fireEvent.press(screen.getByLabelText(`Check ${name}`)); await wait(); }
  await theNextPersonOpensTheList(first);
  for (const [at, good] of [[0, true], [1, false], [2, false]] as const) await end(at, good);
  expect(names.filter((name) => screen.queryByText(name))).toEqual([]);
  expect(screen.queryByText('Rice of the next person')).not.toBeNull();
  expect(box).not.toHaveBeenCalled();
});

it.each([['good', true], ['bad', false]] as const)('an item the first person added, a %s answer after the sign-out: no box and no haptic for the next one', async (_what, good) => {
  const end = late(jest.mocked(listsApi.addItem));
  holds(row('a1', 'Oats'));
  const first = await open();
  await screen.findByText('Oats');
  await fireEvent.changeText(screen.getByPlaceholderText(/^Add item/), 'Butter');
  await fireEvent.press(screen.getByLabelText('Add item')); await wait();
  expect(listsApi.addItem).toHaveBeenCalled();
  await theNextPersonOpensTheList(first);
  await end(0, good);
  expect(box).not.toHaveBeenCalled();
  expect(Haptics.impactAsync).not.toHaveBeenCalled();
});

it('one person: a tick that fails puts the row back as it was', async () => {
  const end = late(jest.mocked(listsApi.updateItem));
  holds(row('a1', 'Oats'));
  await open();
  await screen.findByText('Oats');
  await fireEvent.press(screen.getByLabelText('Check Oats')); await wait();
  expect(screen.queryByLabelText('Check Oats')).toBeNull();
  await end(0, false);
  expect(screen.queryByLabelText('Check Oats')).not.toBeNull();
});
