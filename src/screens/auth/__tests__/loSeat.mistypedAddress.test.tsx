/* eslint-disable */
/**
 * SIGN-IN-WORDS-M: a refused sign-in says why, on the drawn page. The pages, the request code with its handlers
 * (services/api), the saved-login store and the Google and Apple helpers are the real ones. Only what lies outside the
 * app is a stand-in: the network (axios' adapter, and the sign-in service's renewal), the phone's sign-in windows and
 * the crash report. Older tests put a stand-in in place of authApi itself, so the handler that threw the answer away never ran.
 */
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

import CreateAccountScreen from '../CreateAccountScreen';
import LoginScreen from '../LoginScreen';
import api, { __resetRefreshStateForTests, __setRefreshSessionForTests, __setSignOutForTests } from '../../../services/api';
import { __resetSignupPolicyCacheForTests } from '../../../lib/signupPolicy';
import { authEvents } from '../../../utils/authEvents';
import { featureFlags } from '../../../config/featureFlags';

// The look that ships (C7 Style B).
jest.replaceProperty(featureFlags, 'firstRunV2', true);

const keychain = (jest.requireMock('expo-secure-store') as { __store: Map<string, string> }).__store;
const REF = 'feedface-0000-4000-8000-000000000000';

type Answer = { status: number; data?: unknown } | 'no signal';
const no = (status: number, message: string | string[], more: object = {}): Answer => ({ status, data: { statusCode: status, message, error: status === 401 ? 'Unauthorized' : 'Error', timestamp: '2026-12-24T17:00:00.000Z', path: '/v1', request_id: REF, ...more } });
/** What the server answers per path, in turn; the last answer stays. */
let answers: Record<string, Answer[]>;
let sent: { path: string; body: Record<string, unknown> }[];
const asked = (path: string) => sent.filter((s) => s.path === path);
const network: AxiosAdapter = async (config) => {
  const path = config.url ?? '';
  sent.push({ path, body: typeof config.data === 'string' ? JSON.parse(config.data) : {} });
  const queue = answers[path] ?? [{ status: 200, data: {} }];
  const answer = queue.length > 1 ? (queue.shift() as Answer) : queue[0];
  if (answer === 'no signal') throw new AxiosError('Network Error', 'ERR_NETWORK', config);
  const response = { data: answer.data ?? {}, status: answer.status, statusText: '', headers: {}, config };
  if (answer.status >= 400) throw new AxiosError(`Request failed with status code ${answer.status}`, 'ERR_BAD_REQUEST', config, {}, response);
  return response;
};

type Saved = { id: string; token: string; refresh: string } | null;
type Renewal = 'renews' | 'is refused';
const JORDAN: Saved = { id: 'user-jordan', token: 'token-jordan', refresh: 'refresh-jordan' };
const ALEX: Saved = { id: 'user-alex', token: 'token-alex', refresh: 'refresh-alex' };
const PHONES: [string, Saved, Renewal][] = [
  ['no saved login', null, 'is refused'],
  ['an old saved login of the same person that still renews', JORDAN, 'renews'],
  ['an old saved login of the same person that is refused', JORDAN, 'is refused'],
  ['a saved login of another person that still renews', ALEX, 'renews'],
  ['a saved login of another person that is refused', ALEX, 'is refused'],
];

const renewal = jest.fn();
const signOut = jest.fn(async () => undefined);
const loggedOut = jest.fn();
const authChanged = jest.fn();
authEvents.on('logout', loggedOut);
authEvents.onAuthChange(authChanged);

const RENEWED = { data: { session: { access_token: 'token-renewed', refresh_token: 'refresh-renewed' } }, error: null };
const REFUSED = { data: { session: null }, error: Object.assign(new Error('Invalid Refresh Token: Already Used'), { status: 400 }) };

/** The phone as it is when the page opens. A saved login stands beside this page only for someone who stopped at the role step. */
async function phoneWith(saved: Saved, renews: Renewal): Promise<void> {
  renewal.mockImplementation(async () => (renews === 'renews' ? RENEWED : REFUSED));
  if (!saved) return;
  keychain.set('supabase_token', saved.token);
  keychain.set('supabase_refresh_token', saved.refresh);
  await AsyncStorage.setItem('user_data', JSON.stringify({ id: saved.id, role: 'student' }));
  await AsyncStorage.setItem('needs_role_selection', 'true');
}
const onPhone = async () => ({
  token: keychain.get('supabase_token'),
  refresh: keychain.get('supabase_refresh_token'),
  user: await AsyncStorage.getItem('user_data'),
  roleStep: await AsyncStorage.getItem('needs_role_selection'),
});
/** Nobody was signed out, no session was renewed, and the server was asked once. */
function expectOnlyAnAnswer(path: string): void {
  expect(asked(path)).toHaveLength(1);
  expect(renewal).not.toHaveBeenCalled();
  expect(signOut).not.toHaveBeenCalled();
  expect(loggedOut).not.toHaveBeenCalled();
}

beforeEach(async () => {
  jest.clearAllMocks();
  __resetRefreshStateForTests();
  __resetSignupPolicyCacheForTests();
  __setRefreshSessionForTests(renewal);
  __setSignOutForTests(signOut);
  api.defaults.adapter = network;
  keychain.clear();
  await AsyncStorage.clear();
  sent = [];
  answers = {
    '/auth/signup-policy': [
      { status: 200, data: { invite_code_required: false, providers: ['email', 'apple', 'google'], role_choice: true, provider_account_check: true } },
    ],
  };
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});

const nav = () => ({ navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), canGoBack: () => true });
type View = Awaited<ReturnType<typeof render>>;
async function signInPage(): Promise<View> {
  const view = await render(
    <LoginScreen navigation={nav() as never} route={{ key: 'l', name: 'Login', params: { email: 'jordan@example.com' } } as never} />,
  );
  await fireEvent.changeText(view.getByLabelText('Password'), 'Not-it-1');
  return view;
}
const tapSignIn = (view: View) => fireEvent.press(view.getByTestId('login-submit'));


describe('LO: an address typed without its ending (the server answers 400, "email must be an email")', () => {
  it('Sign in does not call it a server problem and sends no crash report', async () => {
    answers['/auth/login'] = [no(400, ['email must be an email'], { error: 'Bad Request' })];
    const view = await render(<LoginScreen navigation={nav() as never} route={{ key: 'l', name: 'Login', params: { email: 'jordan@gmail' } } as never} />);
    await fireEvent.changeText(view.getByLabelText('Password'), 'The-right-1');
    await tapSignIn(view);
    await view.findByTestId('login-error');
    expect(asked('/auth/login')).toEqual([{ path: '/auth/login', body: { email: 'jordan@gmail', password: 'The-right-1' } }]);
    expect(view.queryByText(/server problem/)).toBeNull();
    expect(mockCrash).not.toHaveBeenCalled();
  });
});
