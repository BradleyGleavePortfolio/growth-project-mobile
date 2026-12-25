// Review of growth-project-mobile#1234, round 2, LS lens, points 6 and 7: Edit profile saved with a new goal, then the pages
// that read the numbers of the day. The query client, the read they share and the Macros page are the real ones.
import React from 'react';
import { Alert, Text } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';

const mockGet = jest.fn();
const mockUpdate = jest.fn();
const mockCache = { id: 'client' as string };
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ goBack: jest.fn() }) }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'client', email: 'client@example.test', profile: {} }) }));
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a) },
  profileApi: { update: (...a: unknown[]) => mockUpdate(...a) },
}));
jest.mock('../../../api/consultationApi', () => ({ consultationApi: { getState: async () => null } }));
jest.mock('../../../lib/userCache', () => ({
  patchUserCache: jest.fn(), onUserCacheChange: () => () => undefined,
  readUserCacheSync: () => ({ id: mockCache.id }), readUserCache: async () => ({ id: mockCache.id }),
}));
jest.mock('../../../services/queryClient', () => {
  const { QueryClient } = jest.requireActual('@tanstack/react-query');
  return { queryClient: new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000, gcTime: Infinity } } }) };
});
jest.mock('../../../hooks/useApi', () => ({ useTodayLog: () => ({ data: { total_calories: 600 }, isError: false, isLoading: false, refetch: jest.fn() }) }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: { warning: jest.fn(), success: jest.fn(), error: jest.fn(), selection: jest.fn() } }));

import ClientMacrosScreen from '../ClientMacrosScreen';
import EditProfileScreen from '../EditProfileScreen';
import { useCurrentMacrosForSelf } from '../../../hooks/useMacros';
import { queryClient } from '../../../services/queryClient';

let row: Record<string, unknown> | null;
const target = (over: object) => ({ id: 'auto-1', client_id: 'client', coach_id: 'c1', calories_kcal: 2400, protein_g: 150, carbs_g: 220, fats_g: 70, fiber_g: 30,
  notes: 'Worked out from your profile.', effective_from: '2026-12-01T00:00:00Z', ...over });
const asks = () => mockGet.mock.calls.filter(([url]) => url === '/me/macros/current').length;
const Reader = () => <Text testID="number">{String(useCurrentMacrosForSelf().data?.calories_kcal)}</Text>;
const draw = (what: React.ReactElement) => render(<QueryClientProvider client={queryClient}>{what}</QueryClientProvider>);

beforeEach(() => {
  jest.clearAllMocks();
  queryClient.clear();
  mockCache.id = 'client';
  row = target({});
  mockGet.mockImplementation(async (url: string) => {
    if (url === '/me/macros/current') return { data: row };
    if (url === '/v1/clients/me/coach') return { data: { id: 'c1', name: 'Sam Lee' } };
    throw new Error(`no answer for ${url}`);
  });
  mockUpdate.mockImplementation(async () => { row = target({ id: 'auto-2', calories_kcal: 1900 }); return {}; });
});
const save = async (v: Awaited<ReturnType<typeof draw>>) => {
  await fireEvent.press(v.getByLabelText('Lose weight'));
  await act(async () => { fireEvent.press(v.getByLabelText('Save profile')); await new Promise((r) => setTimeout(r, 30)); });
};

it('a page that is open behind Edit profile has the new number at once', async () => {
  const v = await draw(<><Reader /><EditProfileScreen /></>);
  await waitFor(() => expect(v.getByTestId('number').props.children).toBe('2400'));
  await save(v);
  await waitFor(() => expect(v.getByTestId('number').props.children).toBe('1900'));
  expect(asks()).toBe(2);
});

it('a page opened after it, inside the five minutes, asks again', async () => {
  const first = await draw(<ClientMacrosScreen />);
  await waitFor(() => expect(first.getByText('2,400')).toBeTruthy());
  await first.unmount();
  const edit = await draw(<EditProfileScreen />);
  await save(edit);
  await edit.unmount();
  const again = await draw(<ClientMacrosScreen />);
  await waitFor(() => expect(again.getByText('1,900')).toBeTruthy());
});

it('saved without a signal: nothing is asked again, and the number stays', async () => {
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  mockUpdate.mockRejectedValue(new Error('Network Error'));
  const v = await draw(<><Reader /><EditProfileScreen /></>);
  await waitFor(() => expect(v.getByTestId('number').props.children).toBe('2400'));
  await save(v);
  expect(Alert.alert).toHaveBeenCalled();
  expect(asks()).toBe(1);
  expect(v.getByTestId('number').props.children).toBe('2400');
});

it.each<[string, object, string, string]>([
  ["the coach's own number", { id: '0b0e8d3e-6c1f-4f0e-9d58-0d3f5a1c2b3d', notes: 'Eat well.' }, 'Set by Sam', 'Note from your coach'],
  ['a number of the server, with a coach', { id: 'auto-0b0e8d3e' }, 'Your target', 'Target note'],
  ['a number of the server that stands under somebody else', { id: 'auto-0b0e8d3e', coach_id: 'owner' }, 'Your target', 'Target note'],
  ["the profile's number, without a row", { id: null, coach_id: null, notes: 'x' }, 'Your target', 'Target note'],
])('%s', async (_name, over, eyebrow, note) => {
  row = target(over);
  const v = await draw(<ClientMacrosScreen />);
  await waitFor(() => expect(v.getByText('2,400')).toBeTruthy());
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  expect(v.getByText(eyebrow)).toBeTruthy();
  expect(v.getByText(note)).toBeTruthy();
});
