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


const WRONG = no(401, 'Invalid email or password');
const UNCONFIRMED = no(401, 'Email not confirmed. Please check your inbox and verify your email first.');
const GOOGLE_REF = 'Sign in with Google didn’t go through. You can use your email instead, or contact support and quote reference FEEDFACE.';
const APPLE_REF = 'Sign in with Apple didn’t go through. You can use your email instead, or contact support and quote reference FEEDFACE.';
const ALEX_PHONE = async () => { await phoneWith(ALEX, 'is refused'); };

describe('LO: every refusal the server can write to a provider sign-in, on the Sign in page', () => {
  it.each([
    'Google auth failed — invalid token',
    'Google auth failed — token is not from Google',
    'Google account has no email',
    'This email is registered with a different sign-in method. Sign in with that method, then link your Google account from settings.',
  ])('Google: %s', async (words) => {
    answers['/auth/google'] = [no(401, words)];
    const view = await signInPage();
    await fireEvent.press(await view.findByLabelText('Continue with Google'));
    expect(await view.findByText(GOOGLE_REF)).toBeTruthy();
    expect(view.queryByText('Invalid email or password')).toBeNull();
    expect(view.queryByTestId('login-resend-button')).toBeNull();
    expect(view.getByTestId('login-support')).toBeTruthy();
    expectOnlyAnAnswer('/auth/google');
  });
  it.each<[number, string]>([
    [401, 'Apple auth failed — invalid token'],
    [401, 'Apple auth failed — nonce provided by client but token contains no nonce claim'],
    [401, 'Apple auth failed — nonce mismatch'],
    [401, 'Apple auth failed — nonce is required but was not provided'],
    [401, 'Apple account has no email'],
    [401, 'This email is registered with a different sign-in method. Sign in with that method, then link your Apple account from settings.'],
    [503, 'Sign in with Apple is not configured on this server'],
  ])('Apple: %s %s', async (status, words) => {
    answers['/auth/apple'] = [no(status, words)];
    const view = await signInPage();
    await fireEvent.press(await view.findByTestId('apple-button'));
    await fireEvent.press(await view.findByTestId('existing-account-continue'));
    expect(await view.findByText(APPLE_REF)).toBeTruthy();
    expect(view.queryByText('Invalid email or password')).toBeNull();
    expect(view.queryByTestId('login-resend-button')).toBeNull();
    expectOnlyAnAnswer('/auth/apple');
  });
});

describe('LO: one person, one evening', () => {
  it('signs up, taps too early, asks for a new link, goes to Sign in, is refused, opens the link, is in', async () => {
    answers['/auth/login'] = [UNCONFIRMED];
    const n = nav();
    const view = await render(<CreateAccountScreen navigation={n as never} route={undefined as never} />);
    await fireEvent.press(await view.findByTestId('role-choice-client'));
    await fireEvent.press(view.getByTestId('role-choice-continue'));
    await fireEvent.changeText(await view.findByLabelText('Full name'), 'Jordan Reed');
    await fireEvent.changeText(view.getByLabelText('Email'), 'jordan@example.com');
    await fireEvent.changeText(view.getByLabelText('Password'), 'Secret1#');
    await fireEvent.press(view.getByTestId('create-account-submit'));
    await fireEvent.press(await view.findByTestId('verify-check'));
    expect(await view.findByText('Your email is not verified yet. Open the link sent to this address, then tap I verified my email.')).toBeTruthy();
    expect(view.queryByTestId('verify-error-log-in')).toBeNull();
    expect(view.queryByTestId('signup-error-support')).toBeNull();
    await fireEvent.press(view.getByTestId('resend-verification-button'));
    expect(await view.findByText('Request sent. Check your inbox and your spam folder.')).toBeTruthy();
    await view.unmount();

    const page = await signInPage();
    await tapSignIn(page);
    expect(await page.findByText('Your email is not confirmed yet. Open the link in that email, then sign in.')).toBeTruthy();
    expect(page.queryByText('Check the email and password, or reset your password.')).toBeNull();
    expect(page.getByTestId('login-resend-button')).toBeTruthy();
    answers['/auth/login'] = [{ status: 200, data: { access_token: 't-j', refresh_token: 'r-j', user: { id: 'user-jordan', email: 'jordan@example.com', role: 'student' } } }];
    await tapSignIn(page);
    await waitFor(async () => expect((await onPhone()).token).toBe('t-j'));
    await waitFor(() => expect(page.queryByTestId('login-error')).toBeNull());
    expect(mockCrash).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
    expect(renewal).not.toHaveBeenCalled();
  });

  it('each new refusal takes the place of the old one: not confirmed, wrong, no signal, wrong', async () => {
    answers['/auth/login'] = [UNCONFIRMED, WRONG, 'no signal', WRONG];
    const view = await signInPage();
    await tapSignIn(view);
    expect(await view.findByTestId('login-resend-button')).toBeTruthy();
    await tapSignIn(view);
    expect(await view.findByText('Invalid email or password')).toBeTruthy();
    expect(view.queryByTestId('login-resend-button')).toBeNull();
    await tapSignIn(view);
    expect(await view.findByText('The server could not be reached. Check your connection, then sign in again.')).toBeTruthy();
    expect(view.queryByText('Check the email and password, or reset your password.')).toBeNull();
    await tapSignIn(view);
    expect(await view.findByText('Check the email and password, or reset your password.')).toBeTruthy();
  });

  it('the page of somebody signed out leads on: Forgot password is there beside a wrong password', async () => {
    answers['/auth/login'] = [WRONG];
    const n = nav();
    const view = await render(<LoginScreen navigation={n as never} route={{ key: 'l', name: 'Login', params: { email: 'jordan@example.com' } } as never} />);
    await fireEvent.changeText(view.getByLabelText('Password'), 'Not-it-1');
    await tapSignIn(view);
    await view.findByText('Invalid email or password');
    await fireEvent.press(view.getByText('Forgot password?'));
    expect(n.navigate).toHaveBeenCalledWith('ForgotPassword');
  });
});

describe('LO: a coach comes back on a phone where a client was signed in', () => {
  it('a wrong password touches nothing of the client, the right one leaves nothing of the client', async () => {
    await ALEX_PHONE();
    await AsyncStorage.setItem('needs_role_selection_owner', 'user-alex');
    answers['/auth/login'] = [WRONG, WRONG, { status: 200, data: { access_token: 't-coach', refresh_token: 'r-coach', user: { id: 'user-coach', email: 'jordan@example.com', role: 'coach' } } }];
    const before = await onPhone();
    const view = await signInPage();
    await tapSignIn(view);
    expect(await view.findByText('Invalid email or password')).toBeTruthy();
    expect(await onPhone()).toEqual(before);
    await tapSignIn(view);
    await waitFor(() => expect(asked('/auth/login')).toHaveLength(2));
    await waitFor(() => expect(view.queryByText('Invalid email or password')).toBeTruthy());
    await tapSignIn(view);
    await waitFor(() => expect(authChanged).toHaveBeenCalledTimes(1));
    const after = await onPhone();
    expect(after).toMatchObject({ token: 't-coach', refresh: 'r-coach', roleStep: null });
    expect(JSON.stringify([...keychain.values()])).not.toContain('alex');
    expect(await (jest.requireActual('../../../lib/userCache') as typeof import('../../../lib/userCache')).readUserCache()).toMatchObject({ id: 'user-coach', role: 'coach' });
    expect(signOut).not.toHaveBeenCalled();
  });

  it('with the real renewal and the real sign-out in place, a wrong password starts neither', async () => {
    await ALEX_PHONE();
    __setRefreshSessionForTests(null);
    __setSignOutForTests(null);
    answers['/auth/login'] = [WRONG];
    const before = await onPhone();
    const view = await signInPage();
    await tapSignIn(view);
    expect(await view.findByText('Invalid email or password')).toBeTruthy();
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(await onPhone()).toEqual(before);
    expect(loggedOut).not.toHaveBeenCalled();
    expect(sent.map((s) => s.path).filter((p) => p !== '/auth/signup-policy')).toEqual(['/auth/login']);
  });
});

describe('LO: I verified my email, the other answers', () => {
  it.each<[string, Answer, string, number]>([
    ['too many tries', no(429, 'Too many attempts. Please wait before trying again.'), 'Too many attempts. Wait a minute, then sign in again.', 0],
    ['no signal', 'no signal', 'The server could not be reached. Check your connection, then sign in again.', 0],
    ['a fault', no(500, 'Internal server error'), 'Sign-in after verification did not complete because of a server problem. You can try again, or contact support and quote reference FEEDFACE.', 1],
    ['no account', no(401, 'User not found'), 'Sign-in after verification did not complete because of a server problem. You can try again, or contact support and quote reference FEEDFACE.', 1],
  ])('%s', async (_n, answer, words, reports) => {
    answers['/auth/login'] = [answer];
    const view = await render(<CreateAccountScreen navigation={nav() as never} route={undefined as never} />);
    await fireEvent.press(await view.findByTestId('role-choice-client'));
    await fireEvent.press(view.getByTestId('role-choice-continue'));
    await fireEvent.changeText(await view.findByLabelText('Full name'), 'Jordan Reed');
    await fireEvent.changeText(view.getByLabelText('Email'), 'jordan@example.com');
    await fireEvent.changeText(view.getByLabelText('Password'), 'Secret1#');
    await fireEvent.press(view.getByTestId('create-account-submit'));
    await fireEvent.press(await view.findByTestId('verify-check'));
    expect(await view.findByText(words)).toBeTruthy();
    expect(mockCrash).toHaveBeenCalledTimes(reports);
  });
});

describe('LO: a coach signs up with a provider that is refused', () => {
  async function coachForm(): Promise<View> {
    const view = await render(<CreateAccountScreen navigation={nav() as never} route={undefined as never} />);
    await fireEvent.press(await view.findByTestId('role-choice-coach'));
    await fireEvent.press(view.getByTestId('role-choice-continue'));
    await fireEvent.press(await view.findByTestId('create-account-coach-terms'));
    return view;
  }
  it('Apple 401: refused, never "could not be confirmed"', async () => {
    answers['/auth/apple'] = [no(401, 'Apple auth failed — invalid token')];
    const view = await coachForm();
    await fireEvent.press(await view.findByTestId('apple-button'));
    expect(await view.findByText(APPLE_REF)).toBeTruthy();
    expect(view.queryByText(/could not be confirmed/)).toBeNull();
    expectOnlyAnAnswer('/auth/apple');
  });
  it('Google 401 (address not verified): what the page says today', async () => {
    answers['/auth/google'] = [no(401, 'Google auth failed — email address is not verified')];
    const view = await coachForm();
    await fireEvent.press(await view.findByLabelText('Continue with Google'));
    expect(await view.findByText(/^Your coach account could not be confirmed, so you are not signed in\./)).toBeTruthy();
    expectOnlyAnAnswer('/auth/google');
  });
});

describe('LO: the look that stood before (switch off) says the same things', () => {
  beforeEach(() => { jest.replaceProperty(featureFlags, 'firstRunV2', false); });
  afterEach(() => { jest.replaceProperty(featureFlags, 'firstRunV2', true); });
  it('wrong password', async () => {
    answers['/auth/login'] = [WRONG];
    const view = await render(<LoginScreen navigation={nav() as never} route={{ key: 'l', name: 'Login', params: { email: 'jordan@example.com' } } as never} />);
    await fireEvent.changeText(view.getByLabelText('Password'), 'Not-it-1');
    await fireEvent.press(view.getByLabelText('Sign in'));
    expect(await view.findByText('That email and password don’t match. Check them, or use Forgot password to set a new one.')).toBeTruthy();
    expect(view.queryByTestId('login-error-support')).toBeNull();
  });
});
