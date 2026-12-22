/**
 * LS lens, round 1 on growth-project-mobile#1133, a follow-up and not a finding against it (older than it, same on main):
 * the Grocery list has one key for the phone. The first person ticks an item on a slow line and signs out, the next one
 * signs in and opens the list, then the tick fails: the page puts the first person's whole list back.
 */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { listsApi } from '../../../services/api';
import { queryClient, settleAndClearQueryCache } from '../../../services/queryClient';
import GroceryListScreen from '../GroceryListScreen';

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
const holds = (item: object) => jest.mocked(listsApi.getList).mockImplementation((type) => Promise.resolve({ data: type === 'grocery' ? [item] : [] } as unknown as ListResponse));
const open = () => render(<QueryClientProvider client={queryClient}><GroceryListScreen /></QueryClientProvider>);
const wait = () => act(async () => { await new Promise((r) => setTimeout(r, 40)); });

it('a tick of the first person that fails late never puts that person\'s list on the next one\'s page', async () => {
  let fails: (e: Error) => void = () => undefined;
  jest.mocked(listsApi.updateItem).mockImplementation(() => new Promise((_ok, no) => { fails = no; }) as never);
  holds(row('a1', 'Oats of the first person'));
  const first = await open();
  await screen.findByText('Oats of the first person');
  await fireEvent.press(screen.getByLabelText('Check Oats of the first person')); await wait();
  expect(listsApi.updateItem).toHaveBeenCalledTimes(1);
  await first.unmount();
  await settleAndClearQueryCache(); // what sign-out does with the lists in memory
  holds(row('b1', 'Rice of the next person'));
  await open();
  await screen.findByText('Rice of the next person');
  jest.mocked(listsApi.getList).mockImplementation(() => new Promise(() => undefined) as never); // the re-read is still on its way
  await act(async () => { fails(new Error('Network Error')); }); await wait();
  expect(screen.queryByText('Oats of the first person')).toBeNull();
  expect(screen.queryByText('Rice of the next person')).not.toBeNull();
});
afterEach(() => { queryClient.clear(); });
