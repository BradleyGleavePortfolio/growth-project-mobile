/**
 * TWO-STEP-M: the server's 401 for a session that has not passed the second step ends that session, once, and never
 * starts a renewal; and how the session that has passed is stored. The real axios instance of services/api; the network,
 * the sign-in service and the sign-out are stand-ins. Every token here is made up.
 */
import { AxiosError, type AxiosAdapter } from 'axios';

jest.mock('../realtime', () => ({ refreshRealtimeAuth: jest.fn() }));

import api, { __resetRefreshStateForTests, __setRefreshSessionForTests, __setSignOutForTests, authApi, lastingAccessToken, storePassedSession } from '../api';
import { secureStorage } from '../secureStorage';
import { sessionGeneration } from '../sessionFence';

const keychain = (jest.requireMock('expo-secure-store') as { __store: Map<string, string> }).__store;
const token = (name: string, seconds: number) => `${name}.${Buffer.from(JSON.stringify({ sub: 'coach-1', exp: Math.floor(Date.now() / 1000) + seconds })).toString('base64url')}.sig`;
let passedTokens: string[];
let sent: string[];
let onSend: () => void;
const network: AxiosAdapter = async (config) => {
  const auth = String(config.headers.Authorization);
  if (config.url !== '/account-deletion/receipt') sent.push(auth);
  onSend();
  if (passedTokens.includes(auth)) return { data: 'let in', status: 200, statusText: '', headers: {}, config };
  const response = { data: { statusCode: 401, code: 'SECOND_STEP_REQUIRED', message: 'Six digits needed' }, status: 401, statusText: '', headers: {}, config };
  throw new AxiosError('Request failed with status code 401', 'ERR_BAD_REQUEST', config, {}, response);
};
const renewal = jest.fn(async () => ({ data: { session: { access_token: 'made-up-renewed', refresh_token: 'made-up-renewed-r' } }, error: null }));
const signOut = jest.fn(async () => undefined);

beforeEach(() => {
  jest.clearAllMocks();
  __resetRefreshStateForTests();
  __setRefreshSessionForTests(renewal);
  __setSignOutForTests(signOut);
  api.defaults.adapter = network;
  sent = [];
  passedTokens = [];
  onSend = () => undefined;
  keychain.clear();
  keychain.set('supabase_token', 'made-up-first');
  keychain.set('supabase_refresh_token', 'made-up-first-r');
});

it('five requests refused at once: one sign-out, no renewal, none sent again', async () => {
  const all = await Promise.allSettled([1, 2, 3, 4, 5].map(() => authApi.me()));
  expect(all.every((one) => one.status === 'rejected')).toBe(true);
  expect(signOut).toHaveBeenCalledTimes(1);
  expect(renewal).not.toHaveBeenCalled();
  expect(sent).toHaveLength(5);
});

it('a request on its way while this phone itself passes the step goes once more, and the phone stays signed in', async () => {
  passedTokens = ['Bearer made-up-passed'];
  onSend = () => { keychain.set('supabase_token', 'made-up-passed'); };
  expect((await authApi.me()).data).toBe('let in');
  expect(sent).toEqual(['Bearer made-up-first', 'Bearer made-up-passed']);
  expect(signOut).not.toHaveBeenCalled();
});

it('the session that has passed is stored as the same session; after a sign-out it is not', async () => {
  const session = sessionGeneration();
  expect(await storePassedSession({ accessToken: 'made-up-passed', refreshToken: 'made-up-passed-r' }, session)).toBe(true);
  expect([keychain.get('supabase_token'), keychain.get('supabase_refresh_token')]).toEqual(['made-up-passed', 'made-up-passed-r']);
  expect(sessionGeneration()).toBe(session);
  await secureStorage.removeItem('supabase_token');
  expect(await storePassedSession({ accessToken: 'made-up-late', refreshToken: 'made-up-late-r' }, session)).toBe(false);
  expect(keychain.get('supabase_token')).toBeUndefined();
});

it('the token for the sign-in provider is renewed first when it ends within five minutes', async () => {
  const good = token('made-up-good', 3000);
  keychain.set('supabase_token', good);
  expect(await lastingAccessToken()).toBe(good);
  expect(renewal).not.toHaveBeenCalled();
  keychain.set('supabase_token', token('made-up-old', 60));
  expect(await lastingAccessToken()).toBe('made-up-renewed');
});
