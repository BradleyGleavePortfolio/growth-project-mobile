// LO lens, round 2 on growth-project-mobile#1234: a new goal saved on Edit profile, then the pages that show the day's number.
// The page, the shared read and its memory are the real ones; the server is the stand-in.
import React from 'react';
import { Alert, Text } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';

const mockUpdate = jest.fn();
const mockCurrent = jest.fn();
const mockBack = jest.fn();
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ goBack: mockBack }) }));
jest.mock('../../../theme/useTheme', () => ({ useTheme: () => ({ semanticColors: jest.requireActual('../../../theme/tokens').lightTokens }) }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'client', email: 'client@example.test', profile: {} }) }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: {}, profileApi: { update: (...a: unknown[]) => mockUpdate(...a) } }));
jest.mock('../../../api/macrosApi', () => ({ macrosApi: { currentForSelf: () => mockCurrent() } }));
jest.mock('../../../api/consultationApi', () => ({ consultationApi: { getState: async () => null } }));
jest.mock('../../../lib/userCache', () => ({
  patchUserCache: jest.fn(async () => undefined), onUserCacheChange: () => () => undefined,
  readUserCacheSync: () => ({ id: 'client' }), readUserCache: async () => ({ id: 'client' }),
}));
jest.mock('../../../services/queryClient', () => {
  const { QueryClient } = jest.requireActual('@tanstack/react-query');
  return { queryClient: new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: false } } }) };
});
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: new Proxy({}, { get: () => jest.fn() }) }));

import EditProfileScreen from '../EditProfileScreen';
import { useCurrentMacrosForSelf } from '../../../hooks/useMacros';
import { queryClient } from '../../../services/queryClient';

/** Macros, the meal plan and the food week each read the number like this. */
function Reader({ id }: { id: string }) {
  const { data } = useCurrentMacrosForSelf();
  return <Text testID={id}>{data ? String(data.calories_kcal) : 'none'}</Text>;
}
const inApp = (page: React.ReactNode) => <QueryClientProvider client={queryClient}>{page}</QueryClientProvider>;
let kcal = 1800;
beforeEach(() => {
  jest.clearAllMocks();
  queryClient.clear();
  kcal = 1800;
  mockCurrent.mockImplementation(async () => ({ data: { id: 'auto-1', coach_id: null, calories_kcal: kcal } }));
});
afterEach(() => queryClient.clear());

const readOnce = async (says: string) => {
  const page = await render(inApp(<Reader id="later" />));
  await waitFor(() => expect(page.getByTestId('later').props.children).toBe(says));
  await page.unmount();
};

it('a saved goal: the page under Edit profile and the page opened after it show the new number', async () => {
  await readOnce('1800');
  const page = await render(inApp(<><Reader id="under" /><EditProfileScreen /></>));
  await waitFor(() => expect(page.getByTestId('under').props.children).toBe('1800'));
  expect(mockCurrent).toHaveBeenCalledTimes(1); // held for five minutes
  mockUpdate.mockImplementation(async () => { kcal = 2400; return { data: {} }; });
  await fireEvent.press(page.getByLabelText('Build muscle'));
  await act(async () => { await fireEvent.press(page.getByLabelText('Save profile')); });
  await waitFor(() => expect(page.getByTestId('under').props.children).toBe('2400'));
  expect(mockBack).toHaveBeenCalledTimes(1);
  await page.unmount();
  await readOnce('2400');
});

it('saved with none of those pages open: the next one asks', async () => {
  await readOnce('1800');
  const page = await render(inApp(<EditProfileScreen />));
  mockUpdate.mockImplementation(async () => { kcal = 2400; return { data: {} }; });
  await fireEvent.press(page.getByLabelText('Build muscle'));
  await act(async () => { await fireEvent.press(page.getByLabelText('Save profile')); });
  await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
  await page.unmount();
  await readOnce('2400');
});

it('without a signal: it says that nothing was saved, and the number that stands is not thrown away', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await readOnce('1800');
  const page = await render(inApp(<><Reader id="under" /><EditProfileScreen /></>));
  mockUpdate.mockRejectedValue(Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' }));
  mockCurrent.mockRejectedValue(new Error('Network Error'));
  await fireEvent.press(page.getByLabelText('Build muscle'));
  await act(async () => { await fireEvent.press(page.getByLabelText('Save profile')); });
  await waitFor(() => expect(alert).toHaveBeenCalledWith("Couldn't save", expect.any(String)));
  expect(page.getByTestId('under').props.children).toBe('1800');
  expect(mockCurrent).toHaveBeenCalledTimes(1);
  expect(mockBack).not.toHaveBeenCalled();
  alert.mockRestore();
});
