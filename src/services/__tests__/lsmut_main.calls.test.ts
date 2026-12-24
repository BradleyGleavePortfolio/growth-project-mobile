/**
 * SIGN-IN-WORDS-M: which calls of the sign-in part read a 401 as the server's own answer, and which as "renew the
 * session". The real axios instance of services/api with its handlers; only the network, the sign-in service's renewal
 * and the sign-out are stand-ins.
 */
import { AxiosError, type AxiosAdapter } from 'axios';

jest.mock('../realtime', () => ({ refreshRealtimeAuth: jest.fn() }));

import api, {
  __resetRefreshStateForTests,
  __setRefreshSessionForTests,
  __setSignOutForTests,
  authApi,
  deletionApi,
} from '../api';

const keychain = (jest.requireMock('expo-secure-store') as { __store: Map<string, string> }).__store;
(globalThis as any).__LS_DROP='ALL';(globalThis as any).__LS_NOACC=true;
const REFUSAL = 'The words of the server';
let sent: { path: string; authorization: unknown }[];
/** Refuses the saved token, and every call that carries none of the renewed one. */
const network: AxiosAdapter = async (config) => {
  const authorization = config.headers.Authorization;
  sent.push({ path: config.url ?? '', authorization });
  if (authorization === 'Bearer token-renewed') return { data: 'after the renewal', status: 200, statusText: '', headers: {}, config };
  const response = { data: { statusCode: 401, message: REFUSAL }, status: 401, statusText: '', headers: {}, config };
  throw new AxiosError('Request failed with status code 401', 'ERR_BAD_REQUEST', config, {}, response);
};
const renewal = jest.fn(async () => ({
  data: { session: { access_token: 'token-renewed', refresh_token: 'refresh-renewed' } },
  error: null,
}));
const signOut = jest.fn(async () => undefined);

beforeEach(() => {
  jest.clearAllMocks();
  __resetRefreshStateForTests();
  __setRefreshSessionForTests(renewal);
  __setSignOutForTests(signOut);
  api.defaults.adapter = network;
  sent = [];
  keychain.clear();
});
const saveLogin = () => {
  keychain.set('supabase_token', 'token-saved');
  keychain.set('supabase_refresh_token', 'refresh-saved');
};
const caught = (call: Promise<unknown>) => call.then(() => 'no refusal', (err: unknown) => err);

/** Every call that makes a session; the server refuses each with a 401 of its own (auth.service login, googleAuth, appleAuth). */
const SIGN_IN: [string, string, () => Promise<unknown>][] = [
  ['login', '/auth/login', () => authApi.login({ email: 'jordan@example.com', password: 'Not-it-1' })],
  ['googleAuth', '/auth/google', () => authApi.googleAuth('google-token')],
  ['googleAuth, the account check', '/auth/google', () => authApi.googleAuth('google-token', undefined, undefined, undefined, false)],
  ['googleAuth, a coach signing up', '/auth/google', () => authApi.googleAuth('google-token', undefined, 'coach')],
  ['appleAuth', '/auth/apple', () => authApi.appleAuth('apple-token')],
  ['the Apple helper (utils/appleAuth)', '/auth/apple', () => api.post('/auth/apple', { token: 'apple-token' })],
];

describe.each([['no saved login', false], ['a saved login', true]])('with %s', (_name, saved) => {
  it.each(SIGN_IN)('%s: the caller gets the answer of the server, asked once', async (_call, path, call) => {
    if (saved) saveLogin();
    const before = new Map(keychain);
    const err = (await caught(call())) as AxiosError<{ message: string }>;
    expect(err.response?.status).toBe(401);
    expect(err.response?.data.message).toBe(REFUSAL);
    expect(sent.map((s) => s.path)).toEqual([path]);
    expect(renewal).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
    expect(keychain).toEqual(before);
  });
});

describe('a call that runs with a session keeps the renewal', () => {
  it.each<[string, string, () => Promise<{ data: unknown }>]>([
    ['me', '/auth/me', () => authApi.me()],
    ['selectRole', '/auth/select-role', () => authApi.selectRole('student')],
    ['attachInviteCode', '/auth/attach-invite-code', () => authApi.attachInviteCode('GP-TEST1')],
  ])('%s', async (_call, path, call) => {
    saveLogin();
    expect((await call()).data).toBe('after the renewal');
    expect(renewal).toHaveBeenCalledTimes(1);
    expect(sent).toEqual([
      { path, authorization: 'Bearer token-saved' },
      { path, authorization: 'Bearer token-renewed' },
    ]);
    expect(signOut).not.toHaveBeenCalled();
  });

  it('and the password asked for again inside the app answers for itself, as before', async () => {
    saveLogin();
    const err = (await caught(deletionApi.issueRecentAuthToken({ password: 'Not-it-1' }))) as AxiosError;
    expect(err.response?.status).toBe(401);
    expect(renewal).not.toHaveBeenCalled();
  });
});
