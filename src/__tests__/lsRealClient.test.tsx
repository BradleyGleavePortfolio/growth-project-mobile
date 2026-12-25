/** LS: the real HTTP client (interceptors, renewing the sign-in) under the real section. Only the transport is doubled. */
const mockSecure: Record<string, string | null> = {};
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => mockSecure[k] ?? null,
  setItemAsync: async (k: string, v: string) => { mockSecure[k] = v; },
  deleteItemAsync: async (k: string) => { delete mockSecure[k]; },
}));
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import api, { __resetRefreshStateForTests, __setRefreshSessionForTests, __setSignOutForTests } from '../services/api';
import { secureStorage } from '../services/secureStorage';
import CoachAiSection from '../components/coach/CoachAiSection';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: mockNavigate }) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../theme/ThemeProvider', () => ({ useTheme: () => ({
  colors: jest.requireActual('../screens/client/wearables/recoveryTestColors').testColors,
  tokens: jest.requireActual('../theme/tokens').default,
  semanticColors: jest.requireActual('../theme/tokens').lightTokens,
}) }));

const UNREACHED = 'The service could not be reached. Check your connection and try again.';
const BUSY = 'The service is temporarily unavailable. Try again in a moment.';
const TOO_LONG = 'This program is too long to write in one go. Choose fewer weeks or fewer days a week, then generate again.';
type Config = InternalAxiosRequestConfig;
const answer = (config: Config, status: number, data: unknown) => ({ status, statusText: '', data, headers: {}, config, request: { status } });
const refusal = (config: Config, status: number, data: unknown = {}) => {
  const response = answer(config, status, data);
  return new AxiosError(`Request failed with status code ${status}`, status >= 500 ? 'ERR_BAD_RESPONSE' : 'ERR_BAD_REQUEST', config, response.request, response as never);
};
const later = (ms: number) => new Promise((r) => { setTimeout(r, ms); });
let pending: object[] = [];
let sends = 0;
const tick = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

async function ask(after: number, end: (config: Config, nth: number) => unknown) {
  api.defaults.adapter = async (config) => {
    if (config.url === '/coach/ai/status') return answer(config, 200, { ready: true }) as never;
    if (config.method === 'get') return answer(config, 200, pending) as never;
    sends += 1;
    const nth = sends;
    await later(nth === 1 ? after * 1000 : 3000);
    const got = end(config, nth);
    if (got instanceof Error) throw got;
    return got as never;
  };
  const v = await render(<CoachAiSection clientId="c1" clientName="Sam Lee" />);
  await tick(100);
  await fireEvent.press(v.getByTestId('coach-ai-cta-workout'));
  await act(async () => { void fireEvent.press(v.getByText('Generate')); });
  await tick(after * 1000 + 500);
  return v;
}
beforeEach(async () => {
  jest.useFakeTimers({ now: Date.parse('2026-12-25T12:00:00.000Z') });
  __resetRefreshStateForTests();
  mockNavigate.mockReset();
  sends = 0;
  pending = [{ id: 'old', type: 'WORKOUT_PROGRAM', createdAt: '2026-12-16T12:00:00.000Z' }];
  await secureStorage.setItem('supabase_token', 'token-1');
  await secureStorage.setItem('supabase_refresh_token', 'renew-1');
  __setSignOutForTests(async () => undefined);
});
afterEach(() => { __resetRefreshStateForTests(); jest.clearAllTimers(); jest.useRealTimers(); });

it.each([
  ['the 120 seconds on an iPhone', 120, 'ECONNABORTED', 'timeout of 120000ms exceeded'],
  ['the 120 seconds on Android, which come as a broken connection', 120, 'ERR_NETWORK', 'Network Error'],
  ['a connection broken at second 60', 60, 'ERR_NETWORK', 'Network Error'],
])('%s: the look starts and finds the asked program', async (_, after, code, message) => {
  const v = await ask(after, (config) => new AxiosError(message, code, config, { status: 0 }));
  expect([v.queryByTestId('coach-ai-timeout-banner') !== null, v.queryByTestId('coach-ai-draft-ready-banner') !== null]).toEqual([true, false]);
  pending = [{ id: 'asked', type: 'WORKOUT_PROGRAM', createdAt: '2026-12-25T12:02:10.000Z' }, ...pending];
  await tick(10_000);
  await fireEvent.press(v.getByTestId('coach-ai-draft-ready-banner'));
  expect(mockNavigate).toHaveBeenCalledWith('AIWorkoutDraft', { draftId: 'asked', clientId: 'c1', clientName: 'Sam Lee' });
});

it.each<[string, number, (config: Config) => Error, string]>([
  ['no signal, at second 2', 2, (c) => new AxiosError('Network Error', 'ERR_NETWORK', c, { status: 0 }), UNREACHED],
  ['504 of the host at second 60', 60, (c) => refusal(c, 504, '<html>'), BUSY],
  ['422 of the server half', 1, (c) => refusal(c, 422, { code: 'ai_program_too_long', message: TOO_LONG }), TOO_LONG],
])('%s: no look, the words of today', async (_, after, end, words) => {
  const v = await ask(after, end);
  expect([v.queryByText(words) !== null, v.queryByTestId('coach-ai-timeout-banner') !== null]).toEqual([true, false]);
});

it('401 at second 60 and the sign-in service gives no answer: no look, nothing was asked', async () => {
  __setRefreshSessionForTests(async () => ({ data: { session: null }, error: { name: 'AuthRetryableFetchError', status: 0 } }));
  const v = await ask(60, (config) => refusal(config, 401));
  await tick(5000);
  expect([sends, v.queryByText(UNREACHED) !== null, v.queryByTestId('coach-ai-timeout-banner') !== null]).toEqual([1, true, false]);
});

it('401, renewed, sent again, and that one breaks: the look starts', async () => {
  __setRefreshSessionForTests(async () => ({ data: { session: { access_token: 'token-2', refresh_token: 'renew-2' } }, error: null }));
  const v = await ask(12, (config, nth) => (nth === 1 ? refusal(config, 401) : new AxiosError('Network Error', 'ERR_NETWORK', config, { status: 0 })));
  await tick(6000);
  expect([sends, v.queryByTestId('coach-ai-timeout-banner') !== null]).toEqual([2, true]);
});
