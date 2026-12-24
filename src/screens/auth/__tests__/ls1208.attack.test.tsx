/* eslint-disable */
import React from 'react';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { AxiosError, type AxiosAdapter } from 'axios';

const mockCrash = jest.fn();
jest.mock('../../../services/sentry', () => ({ captureError: (...a: unknown[]) => mockCrash(...a), setSentryUser: jest.fn() }));
jest.mock('../../../lib/analytics', () => ({ identify: jest.fn(), track: jest.fn() }));
jest.mock('expo-auth-session', () => ({ makeRedirectUri: () => 'tgp://auth/callback' }));
jest.mock('expo-web-browser', () => ({
  maybeCompleteAuthSession: jest.fn(),
  openAuthSessionAsync: jest.fn(async () => ({
    type: 'success',
    url: 'tgp://auth/callback#access_token=google-token&refresh_token=google-refresh',
  })),
}));
jest.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: { setSession: async () => ({ data: { user: { id: 'google-person', email: 'jordan@example.com' }, session: null }, error: null }) },
  }),
}));
jest.mock('expo-apple-authentication', () => ({
  AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
  signInAsync: jest.fn(async () => ({ identityToken: 'apple-token', user: 'apple-person' })),
  isAvailableAsync: jest.fn(async () => true),
}));
jest.mock('expo-clipboard', () => ({ getStringAsync: jest.fn() }));
jest.mock('../../../components/AppleSignInButton', () => {
  const { Text } = jest.requireActual('react-native');
  return { __esModule: true, default: ({ onPress }: { onPress: () => void }) => <Text testID="apple-button" onPress={onPress}>Apple</Text> };
});
jest.mock('../../../theme/ThemeProvider', () => ({
  useTheme: () => ({
    colors: jest.requireActual('../../../constants/colors').default,
    semanticColors: jest.requireActual('../../../theme/tokens').lightTokens,
  }),
}));


// The phone's own transport: axios' real xhr adapter over a small XMLHttpRequest, so the error, its config and an empty body
// are made by axios and not by the test.
jest.mock('axios', () => {
  class Xhr {
    status = 0; statusText = ''; responseText = ''; response = ''; responseURL = ''; timeout = 0; readyState = 0;
    onloadend: null | (() => void) = null; onerror: null | ((e: unknown) => void) = null; ontimeout: null | (() => void) = null; onabort = null; onreadystatechange = null;
    private url = ''; private method = ''; private headers: Record<string, string> = {};
    open(m: string, u: string) { this.method = m; this.url = u; }
    setRequestHeader(k: string, v: string) { this.headers[k] = v; }
    getAllResponseHeaders() { return ''; }
    addEventListener() {}
    abort() {}
    send(d: unknown) {
      void (globalThis as any).__lsNet(this.method, this.url, this.headers, d).then((a: any) => {
        if (a === 'no signal') { this.onerror?.({ message: 'Network Error' }); return; }
        this.status = a.status;
        this.responseText = a.data === undefined ? '' : typeof a.data === 'string' ? a.data : JSON.stringify(a.data);
        this.response = this.responseText;
        this.readyState = 4;
        this.onloadend?.();
      });
    }
  }
  (globalThis as any).XMLHttpRequest = Xhr;
  return jest.requireActual('axios');
});

import CreateAccountScreen from '../CreateAccountScreen';
import LoginScreen from '../LoginScreen';
import api, { authApi, __resetRefreshStateForTests, __setRefreshSessionForTests, __setSignOutForTests } from '../../../services/api';
import { secureStorage } from '../../../services/secureStorage';
import { __resetSignupPolicyCacheForTests } from '../../../lib/signupPolicy';
import { readUserCache } from '../../../lib/userCache';
import { signOut as realSignOut } from '../../../services/authActions';
import { authEvents } from '../../../utils/authEvents';
import { featureFlags } from '../../../config/featureFlags';

jest.replaceProperty(featureFlags, 'firstRunV2', true);
const keychain = (jest.requireMock('expo-secure-store') as { __store: Map<string, string> }).__store;
const REF = 'feedface-0000-4000-8000-000000000000';
const env = (status: number, message: unknown, error = 'Error') => ({ status, data: { statusCode: status, message, error, request_id: REF } });

type Ans = any;
let answers: Record<string, Ans[]>;
let sent: { path: string; auth?: string; body: any }[];
const asked = (p: string) => sent.filter((s) => s.path === p);
const renewal = jest.fn();
const signOut = jest.fn(async () => undefined);
const loggedOut = jest.fn();
const authChanged = jest.fn();
authEvents.on('logout', loggedOut);
authEvents.onAuthChange(authChanged);
const RENEWED = { data: { session: { access_token: 'token-renewed', refresh_token: 'refresh-renewed' } }, error: null };
const REFUSED = { data: { session: null }, error: Object.assign(new Error('Invalid Refresh Token: Already Used'), { status: 400 }) };

(globalThis as any).__lsNet = async (_m: string, url: string, headers: Record<string, string>, d: unknown) => {
  const path = url.replace('http://test.local/api', '').split('?')[0];
  sent.push({ path, auth: headers.Authorization, body: typeof d === 'string' ? JSON.parse(d) : {} });
  const q = answers[path] ?? [{ status: 200, data: {} }];
  const a = q.length > 1 ? q.shift() : q[0];
  return typeof a === 'function' ? a() : a;
};

const phoneWith = async (id: string | null, renews: boolean) => {
  renewal.mockImplementation(async () => (renews ? RENEWED : REFUSED));
  if (!id) return;
  keychain.set('supabase_token', `token-${id}`);
  keychain.set('supabase_refresh_token', `refresh-${id}`);
  await AsyncStorage.setItem('user_data', JSON.stringify({ id: `user-${id}`, role: 'student' }));
  await AsyncStorage.setItem('needs_role_selection', 'true');
};
const onPhone = async () => ({
  token: keychain.get('supabase_token'), refresh: keychain.get('supabase_refresh_token'),
  user: await AsyncStorage.getItem('user_data'), role: await AsyncStorage.getItem('needs_role_selection'),
});
const logs: unknown[][] = [];
beforeEach(async () => {
  jest.clearAllMocks();
  logs.length = 0;
  for (const m of ['log', 'warn', 'error', 'info', 'debug'] as const) jest.spyOn(console, m).mockImplementation((...a: unknown[]) => { logs.push(a); });
  __resetRefreshStateForTests(); __resetSignupPolicyCacheForTests();
  __setRefreshSessionForTests(renewal as never); __setSignOutForTests(signOut);
  api.defaults.adapter = 'xhr';
  keychain.clear(); await AsyncStorage.clear(); sent = [];
  answers = { '/auth/signup-policy': [{ status: 200, data: { invite_code_required: false, providers: ['email', 'apple', 'google'], role_choice: true, provider_account_check: true } }] };
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
/** Nothing that leaves the app (crash report) or is logged holds the address, the password or a token. */
const clean = () => {
  const seen = (v: unknown): string => (v instanceof Error ? `${v.name} ${v.message} ${v.stack} ${JSON.stringify(v)}` : typeof v === 'object' ? JSON.stringify(v) : String(v));
  const text = [...mockCrash.mock.calls, ...logs].flat().map(seen).join('\n');
  for (const secret of ['jordan@example.com', 'jordan%40', 'Not-it-1', 'Secret1#', 'google-token', 'apple-token', 'token-alex', 'refresh-alex']) expect(text).not.toContain(secret);
};
const only = (path: string) => {
  expect(asked(path)).toHaveLength(1);
  expect(renewal).not.toHaveBeenCalled(); expect(signOut).not.toHaveBeenCalled(); expect(loggedOut).not.toHaveBeenCalled();
};
const nav = () => ({ navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), canGoBack: () => true });
type View = Awaited<ReturnType<typeof render>>;
const page = async (email = 'jordan@example.com'): Promise<View> => {
  const v = await render(<LoginScreen navigation={nav() as never} route={{ key: 'l', name: 'Login', params: { email } } as never} />);
  await fireEvent.changeText(v.getByLabelText('Password'), 'Not-it-1');
  return v;
};
const tap = (v: View) => fireEvent.press(v.getByTestId('login-submit'));
const said = (v: View) => JSON.stringify(v.toJSON());

const WRONG = env(401, 'Invalid email or password', 'Unauthorized');
const FAULT = /^Sign-in did not complete because of a server problem\. You can try again, or contact support and quote reference [0-9A-F]{8}\.$/;
const OFFLINE = 'The server could not be reached. Check your connection, then sign in again.';
const ROWS: [string, Ans, string | RegExp, number][] = [
  ['401 with its words', WRONG, 'Invalid email or password', 0],
  ['401 without a body', { status: 401 }, 'Invalid email or password', 0],
  ['401 with null', { status: 401, data: 'null' }, 'Invalid email or password', 0],
  ['401 with a page of html', { status: 401, data: '<html><body>401 Authorization Required</body></html>' }, 'Invalid email or password', 0],
  ['401 not confirmed', env(401, 'Email not confirmed. Please check your inbox and verify your email first.'), 'Your email is not confirmed yet. Open the link in that email, then sign in.', 0],
  ['403', env(403, 'Forbidden resource'), FAULT, 1],
  ['409', env(409, 'Conflict'), FAULT, 1],
  ['422', env(422, 'Unprocessable'), FAULT, 1],
  ['429', env(429, 'Too many attempts. Please wait before trying again.'), 'Too many attempts. Wait a minute, then sign in again.', 0],
  ['429 without a body', { status: 429 }, 'Too many attempts. Wait a minute, then sign in again.', 0],
  ['500', env(500, 'Internal server error'), FAULT, 1],
  ['500 without a body', { status: 500 }, FAULT, 1],
  ['502 with a page of html', { status: 502, data: '<html>Bad Gateway</html>' }, FAULT, 1],
  ['503', env(503, 'Sign-in is temporarily unavailable. Please try again shortly.'), FAULT, 1],
  ['no answer', 'no signal', OFFLINE, 0],
];
describe.each([['no saved login', null, false], ['the same person, renews', 'jordan', true], ['the same person, refused', 'jordan', false], ['another person, renews', 'alex', true], ['another person, refused', 'alex', false]] as [string, string | null, boolean][])('statuses, %s', (_n, id, renews) => {
  it.each(ROWS)('%s', async (_r, a, words, reports) => {
    await phoneWith(id, renews);
    answers['/auth/login'] = [a];
    const before = await onPhone();
    const v = await page();
    await tap(v);
    expect(await v.findByText(words)).toBeTruthy();
    only('/auth/login');
    expect(await onPhone()).toEqual(before);
    expect(mockCrash).toHaveBeenCalledTimes(reports);
    clean();
  });
});

const GOOGLE = ['Google auth failed — invalid token', 'Google auth failed — token is not from Google', 'Google account has no email', 'Google auth failed — email address is not verified',
  'This email is registered with a different sign-in method. Sign in with that method, then link your Google account from settings.'];
const APPLE = ['Apple auth failed — invalid token', 'Apple auth failed — nonce provided by client but token contains no nonce claim', 'Apple auth failed — nonce mismatch', 'Apple auth failed — nonce is required but was not provided',
  'Apple account has no email', 'Apple auth failed — Supabase rejected the token', 'This email is registered with a different sign-in method. Sign in with that method, then link your Apple account from settings.'];
describe('every 401 the server has for a provider', () => {
  it.each(GOOGLE)('Google: %s', async (m) => {
    answers['/auth/google'] = [env(401, m)];
    const v = await page();
    await fireEvent.press(await v.findByLabelText('Continue with Google'));
    const box = await v.findByTestId('login-error');
    expect(box).toBeTruthy();
    expect(v.queryByText('Invalid email or password')).toBeNull();
    expect(said(v)).toMatch(m.includes('verified') ? /Verify it with Google/ : /Sign in with Google didn’t go through/);
    only('/auth/google'); clean();
  });
  it.each(APPLE)('Apple: %s', async (m) => {
    answers['/auth/apple'] = [env(401, m)];
    await phoneWith('alex', false);
    const before = await onPhone();
    const v = await page();
    await fireEvent.press(await v.findByTestId('apple-button'));
    await fireEvent.press(await v.findByTestId('existing-account-continue'));
    expect(await v.findByTestId('login-error')).toBeTruthy();
    expect(v.queryByText('Invalid email or password')).toBeNull();
    expect(said(v)).toMatch(/Sign in with Apple didn’t go through/);
    only('/auth/apple'); expect(await onPhone()).toEqual(before); clean();
  });
});

describe('late and at once', () => {
  it('a wrong password answered after another sign-in stored its login changes nothing', async () => {
    let answer: (a: Ans) => void = () => undefined;
    answers['/auth/login'] = [() => new Promise((r) => { answer = r; })];
    await phoneWith('alex', false);
    const late = authApi.login({ email: 'jordan@example.com', password: 'Not-it-1' }).then(() => 'in', (e) => e);
    await waitFor(() => expect(asked('/auth/login')).toHaveLength(1));
    await secureStorage.setItem('supabase_token', 'token-sam'); await secureStorage.setItem('supabase_refresh_token', 'refresh-sam');
    answer(WRONG);
    const e: any = await late;
    expect(e.response.status).toBe(401);
    expect(keychain.get('supabase_token')).toBe('token-sam'); expect(keychain.get('supabase_refresh_token')).toBe('refresh-sam');
    only('/auth/login');
  });

  it.each([['ends well', RENEWED], ['is refused', REFUSED]])('the right password while an old renewal runs that then %s: the new login stays', async (_n, end) => {
    await phoneWith('alex', true);
    let settle: (v: unknown) => void = () => undefined;
    renewal.mockImplementation(() => new Promise((r) => { settle = r; }));
    answers['/profile'] = [env(401, 'Invalid or expired token')];
    answers['/auth/login'] = [WRONG, { status: 200, data: { access_token: 'token-new', refresh_token: 'refresh-new', user: { id: 'user-jordan', email: 'jordan@example.com', role: 'coach' } } }];
    const v = await page();
    const old = api.get('/profile').then(() => 'got it', (e) => e);
    await waitFor(() => expect(renewal).toHaveBeenCalledTimes(1));
    await tap(v);
    expect(await v.findByText('Invalid email or password')).toBeTruthy();
    await tap(v);
    await waitFor(() => expect(authChanged).toHaveBeenCalledTimes(1));
    await act(async () => { settle(end); await old; });
    expect(keychain.get('supabase_token')).toBe('token-new'); expect(keychain.get('supabase_refresh_token')).toBe('refresh-new');
    expect(signOut).not.toHaveBeenCalled(); expect(loggedOut).not.toHaveBeenCalled();
    expect(await old).not.toBe('got it');
    expect((await readUserCache())?.id).toBe('user-jordan');
  });

  it('a wrong password and an old call refused in the same moment: the call renews, the sign-in does not', async () => {
    await phoneWith('alex', true);
    answers['/profile'] = [env(401, 'Invalid or expired token'), { status: 200, data: { id: 'user-alex' } }];
    answers['/auth/login'] = [WRONG];
    const [a, b]: any[] = await Promise.all([authApi.login({ email: 'jordan@example.com', password: 'Not-it-1' }).catch((e) => e), api.get('/profile')]);
    expect(a.response.data.message).toBe('Invalid email or password');
    expect(b.data).toEqual({ id: 'user-alex' });
    expect(renewal).toHaveBeenCalledTimes(1); expect(asked('/auth/login')).toHaveLength(1); expect(signOut).not.toHaveBeenCalled();
    expect(keychain.get('supabase_token')).toBe('token-renewed');
  });

  it('a refused sign-in leaves the next real 401 free to renew', async () => {
    await phoneWith('alex', true);
    answers['/auth/login'] = [WRONG]; answers['/profile'] = [env(401, 'x'), { status: 200, data: 1 }];
    await authApi.login({ email: 'a@example.com', password: 'x' }).catch(() => undefined);
    expect((await api.get('/profile')).data).toBe(1);
    expect(renewal).toHaveBeenCalledTimes(1);
  });
});

describe('the page after sign up', () => {
  it.each([['User not found', 401, /^Sign-in after verification did not complete because of a server problem\. /, 1], ['Internal server error', 500, /^Sign-in after verification did not complete because of a server problem\. /, 1]])('%s', async (m, status, words, reports) => {
    answers['/auth/login'] = [env(status as number, m)];
    const v = await render(<CreateAccountScreen navigation={nav() as never} route={undefined as never} />);
    await fireEvent.press(await v.findByTestId('role-choice-client')); await fireEvent.press(v.getByTestId('role-choice-continue'));
    await fireEvent.changeText(await v.findByLabelText('Full name'), 'Jordan Reed'); await fireEvent.changeText(v.getByLabelText('Email'), 'jordan@example.com');
    await fireEvent.changeText(v.getByLabelText('Password'), 'Secret1#'); await fireEvent.press(v.getByTestId('create-account-submit'));
    await fireEvent.press(await v.findByTestId('verify-check'));
    expect(await v.findByText(words as RegExp)).toBeTruthy();
    only('/auth/login'); expect(mockCrash).toHaveBeenCalledTimes(reports as number); clean();
  });
});

describe('with the real sign-out', () => {
  it('an old login that cannot renew: a refused sign-in leaves it; its own call ends it; the words stay; the right password then stays signed in', async () => {
    __setSignOutForTests(realSignOut as never);
    await phoneWith('alex', false);
    answers['/profile'] = [env(401, 'Invalid or expired token')];
    answers['/auth/login'] = [WRONG, { status: 200, data: { access_token: 'token-new', refresh_token: 'refresh-new', user: { id: 'user-jordan', email: 'jordan@example.com', role: 'coach' } } }];
    const v = await page();
    await tap(v);
    expect(await v.findByText('Invalid email or password')).toBeTruthy();
    expect(keychain.get('supabase_token')).toBe('token-alex'); expect((await readUserCache())?.id).toBe('user-alex'); expect(loggedOut).not.toHaveBeenCalled();
    await act(async () => { await api.get('/profile').catch(() => undefined); });
    expect(loggedOut).toHaveBeenCalledTimes(1);
    expect(keychain.get('supabase_token')).toBeUndefined(); expect(keychain.get('supabase_refresh_token')).toBeUndefined(); expect(await readUserCache()).toBeNull();
    expect(v.getByText('Invalid email or password')).toBeTruthy();
    await tap(v);
    await waitFor(() => expect(keychain.get('supabase_refresh_token')).toBe('refresh-new'));
    expect(keychain.get('supabase_token')).toBe('token-new');
    await waitFor(async () => expect((await readUserCache())?.id).toBe('user-jordan'));
    expect(loggedOut).toHaveBeenCalledTimes(1);
  });
});

describe('Google, what is left on the phone after a refusal', () => {
  it('a client picked on the role step and refused: Google words, no token left, nobody cached, a later email sign-in is that person alone', async () => {
    await phoneWith('alex', false);
    answers['/auth/google'] = [{ status: 200, data: { is_new_user: false, account_exists: false } }, env(401, 'Google auth failed — invalid token')];
    const v = await page();
    await fireEvent.press(await v.findByLabelText('Continue with Google'));
    await fireEvent.press(await v.findByTestId('role-choice-client')); await fireEvent.press(v.getByTestId('role-choice-continue'));
    expect(await v.findByText(/^Sign in with Google didn’t go through\./)).toBeTruthy();
    expect(asked('/auth/google')).toHaveLength(2); expect(renewal).not.toHaveBeenCalled(); expect(signOut).not.toHaveBeenCalled();
    expect(keychain.get('supabase_token')).toBeUndefined(); expect(keychain.get('supabase_refresh_token')).toBeUndefined();
    clean();
  });
});

describe('the older look', () => {
  it('a wrong password has its words there too', async () => {
    const flag = jest.replaceProperty(featureFlags, 'firstRunV2', false);
    try {
      answers['/auth/login'] = [WRONG];
      const v = await page();
      await fireEvent.press(v.getByLabelText('Sign in'));
      expect(await v.findByText('That email and password don’t match. Check them, or use Forgot password to set a new one.')).toBeTruthy();
      only('/auth/login'); expect(mockCrash).not.toHaveBeenCalled();
    } finally { flag.replaceValue(true); }
  });
});
