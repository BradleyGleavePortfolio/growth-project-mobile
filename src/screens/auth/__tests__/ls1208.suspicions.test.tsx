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

// SUSPICIONS: each says what a person ought to read.
describe('suspicions', () => {
  it('S1 an address with a slip in it is not called a server problem', async () => {
    answers['/auth/login'] = [env(400, ['email must be an email'], 'Bad Request')];
    const v = await page('jordan@examplecom');
    await tap(v);
    const box = await v.findByTestId('login-error');
    expect(box).toBeTruthy();
    expect(v.queryByText(/server problem/)).toBeNull();
    expect(mockCrash).not.toHaveBeenCalled();
  });
  it('S1b the same on Create account has its own words', async () => {
    answers['/auth/register'] = [env(400, ['email must be an email'], 'Bad Request')];
    const v = await render(<CreateAccountScreen navigation={nav() as never} route={undefined as never} />);
    await fireEvent.press(await v.findByTestId('role-choice-client')); await fireEvent.press(v.getByTestId('role-choice-continue'));
    await fireEvent.changeText(await v.findByLabelText('Full name'), 'Jordan Reed'); await fireEvent.changeText(v.getByLabelText('Email'), 'jordan@examplecom');
    await fireEvent.changeText(v.getByLabelText('Password'), 'Secret1#'); await fireEvent.press(v.getByTestId('create-account-submit'));
    expect(await v.findByText('Enter a valid email address.')).toBeTruthy();
  });
  it('S2 a 403 page that says Access denied is not silent', async () => {
    answers['/auth/login'] = [{ status: 403, data: '<html><title>Access denied</title></html>' }];
    const v = await page();
    await tap(v);
    expect(await v.findByTestId('login-error')).toBeTruthy();
    expect(said(v)).toMatch(/server problem/);
  });
  it.each(['Google auth failed — email address is not verified', 'This email is registered with a different sign-in method. Sign in with that method, then link your Google account from settings.'])(
    'S3 a coach signing up with Google whom the server refuses is not told an account may have been made: %s', async (m) => {
      answers['/auth/google'] = [env(401, m)];
      const v = await render(<CreateAccountScreen navigation={nav() as never} route={undefined as never} />);
      await fireEvent.press(await v.findByTestId('role-choice-coach')); await fireEvent.press(v.getByTestId('role-choice-continue'));
      const terms = v.queryByTestId('create-account-coach-terms');
      if (terms) await fireEvent.press(terms);
      await fireEvent.press(await v.findByLabelText(/Google/));
      await waitFor(() => expect(asked('/auth/google')).toHaveLength(1));
      await waitFor(() => expect(said(v)).toMatch(/Google|confirmed/));
      expect(said(v)).not.toMatch(/may or may not have been created/);
    });
  it('S4 the same on the role step of Sign in', async () => {
    answers['/auth/google'] = [{ status: 200, data: { is_new_user: false, account_exists: false } }, env(401, 'Google auth failed — email address is not verified')];
    const v = await page();
    await fireEvent.press(await v.findByLabelText('Continue with Google'));
    await fireEvent.press(await v.findByTestId('role-choice-coach'));
    const box = v.queryByTestId('login-google-coach-terms'); if (box) await fireEvent.press(box);
    await fireEvent.press(v.getByTestId('role-choice-continue'));
    await waitFor(() => expect(asked('/auth/google').length).toBeGreaterThan(1));
    expect(await v.findByTestId('login-error')).toBeTruthy();
    expect(said(v)).not.toMatch(/may or may not have been created/);
  });
});
