/**
 * LIVE-RUN-PAGES: miles or kilometers, when the setting cannot be read. What this phone last knew stays true, and a choice
 * made without a signal is not lost: it goes to the server with the next answer.
 */
import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react-native';

const mockGet = jest.fn();
const mockPatch = jest.fn();
jest.mock('../../services/api', () => ({ preferencesApi: { get: () => mockGet(), patch: (body: unknown) => mockPatch(body) } }));
jest.mock('../../lib/userCache', () => ({ readUserCache: async () => ({ id: 'maya' }) }));

import { usePreferences } from '../usePreferences';

const dead = () => Promise.reject(Object.assign(new Error('Network Error'), { isAxiosError: true }));
let client: QueryClient;
const open = async () => {
  client = new QueryClient({ defaultOptions: { queries: { retryDelay: 1, gcTime: Infinity } } });
  return (await renderHook(() => usePreferences(), { wrapper: ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> })).result;
};
/** The app is closed and opened again: only what stands on the phone is left. */
const again = async () => { await cleanup(); client.clear(); return open(); };
beforeEach(async () => { jest.resetAllMocks(); await AsyncStorage.clear(); mockGet.mockResolvedValue({ data: { units: 'metric' } }); mockPatch.mockImplementation(async (body: object) => ({ data: { units: 'metric', ...body } })); });
afterEach(async () => { await cleanup(); client.clear(); });

it('kilometers stay kilometers when the setting cannot be read, also after the app was closed', async () => {
  const first = await open();
  await waitFor(() => expect(first.current.prefs.units).toBe('metric'));
  mockGet.mockImplementation(dead);
  await act(async () => { await client.refetchQueries({ queryKey: ['user', 'preferences'] }); });
  expect(first.current.prefs.units).toBe('metric');
  const later = await again();
  await waitFor(() => expect(later.current.prefs.units).toBe('metric'));
});

it('a choice made without a signal is shown at once, stays, and is sent with the next answer', async () => {
  mockGet.mockImplementation(dead);
  mockPatch.mockImplementation(dead);
  const first = await open();
  await act(async () => { first.current.updatePrefs({ units: 'metric' }); });
  await waitFor(() => expect(mockPatch).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(first.current.prefs.units).toBe('metric'));
  mockGet.mockResolvedValue({ data: { units: 'imperial' } });
  mockPatch.mockReset().mockResolvedValue({ data: { units: 'metric' } });
  const later = await again();
  await waitFor(() => expect(mockPatch).toHaveBeenCalledWith({ units: 'metric' }));
  await waitFor(() => expect(later.current.prefs.units).toBe('metric'));
});
