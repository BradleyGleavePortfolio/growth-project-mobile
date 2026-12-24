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

import CreateAccountScreen from '../CreateAccountScreenBrk24';
import ForgotPasswordScreen from '../ForgotPasswordScreenBrk24';
import LoginScreen from '../LoginScreenBrk24';
import api, { __resetRefreshStateForTests, __setRefreshSessionForTests, __setSignOutForTests } from '../../../services/api';
import { __resetSignupPolicyCacheForTests } from '../../../lib/signupPolicy';
import { authEvents } from '../../../utils/authEvents';
import { featureFlags } from '../../../config/featureFlags';

// The look that ships (C7 Style B).
jest.replaceProperty(featureFlags, 'firstRunV2', true);

const keychain = (jest.requireMock('expo-secure-store') as { __store: Map<string, string> }).__store;
const REF = 'feedface-0000-4000-8000-000000000000';

type Answer = { status: number; data?: unknown } | 'no signal';
const no = (status: number, message: string): Answer => ({ status, data: { statusCode: status, message, request_id: REF } });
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
const SERVER_FAULT = /^Sign-in did not complete because of a server problem\. You can try again, or contact support and quote reference FEEDFACE\.$/;
const ROWS: [string, Answer, string | RegExp, number][] = [
  ['a wrong password', WRONG, 'Invalid email or password', 0],
  ['an email that is not confirmed', UNCONFIRMED, 'Your email is not confirmed yet. Open the link in that email, then sign in.', 0],
  ['too many tries', no(429, 'Too many attempts. Please wait before trying again.'), 'Too many attempts. Wait a minute, then sign in again.', 0],
  ['a fault of the server', no(500, 'Internal server error'), SERVER_FAULT, 1],
  ['no signal', 'no signal', 'The server could not be reached. Check your connection, then sign in again.', 0],
];

describe.each(PHONES)('Sign in, on a phone with %s', (_phone, saved, renews) => {
  it.each(ROWS)('%s has its own words, and nothing on the phone changes', async (_name, answer, words, reports) => {
    await phoneWith(saved, renews);
    answers['/auth/login'] = [answer];
    const before = await onPhone();
    const view = await signInPage();
    await tapSignIn(view);
    expect(await view.findByText(words)).toBeTruthy();
    for (const [, , other] of ROWS) if (other !== words) expect(view.queryByText(other)).toBeNull();
    expectOnlyAnAnswer('/auth/login');
    expect(await onPhone()).toEqual(before);
    expect(mockCrash).toHaveBeenCalledTimes(reports);
  });
});

describe('Sign in, the ways on from a refusal', () => {
  it('not confirmed: the page sends the link again', async () => {
    answers['/auth/login'] = [UNCONFIRMED];
    const view = await signInPage();
    await tapSignIn(view);
    await fireEvent.press(await view.findByTestId('login-resend-button'));
    expect(await view.findByText('Request sent. Check your inbox and your spam folder.')).toBeTruthy();
    expect(asked('/auth/resend-verification')).toEqual([{ path: '/auth/resend-verification', body: { email: 'jordan@example.com' } }]);
  });

  it('the right password after three wrong ones signs in', async () => {
    answers['/auth/login'] = [WRONG, WRONG, WRONG, {
      status: 200,
      data: { access_token: 'token-new', refresh_token: 'refresh-new', user: { id: 'user-jordan', email: 'jordan@example.com', role: 'coach' } },
    }];
    const view = await signInPage();
    for (let tries = 1; tries <= 3; tries += 1) {
      await tapSignIn(view);
      expect(await view.findByText('Invalid email or password')).toBeTruthy();
      expect(asked('/auth/login')).toHaveLength(tries);
    }
    expect(authChanged).not.toHaveBeenCalled();
    await fireEvent.changeText(view.getByLabelText('Password'), 'The-right-1');
    await tapSignIn(view);
    await waitFor(() => expect(authChanged).toHaveBeenCalledTimes(1));
    expect(asked('/auth/login')[3].body).toEqual({ email: 'jordan@example.com', password: 'The-right-1' });
    expect(await onPhone()).toMatchObject({ token: 'token-new', refresh: 'refresh-new' });
    expect(view.queryByTestId('login-error')).toBeNull();
    expect(signOut).not.toHaveBeenCalled();
  });

  it('two quick taps: one set of words, no renewal, nobody signed out', async () => {
    await phoneWith(ALEX, 'is refused');
    answers['/auth/login'] = [WRONG];
    const view = await signInPage();
    const tap = view.getByTestId('login-submit').props.onClick as (e: unknown) => void;
    await act(async () => { for (let i = 0; i < 2; i += 1) tap({ stopPropagation() {}, preventDefault() {} }); }); // one frame
    expect(await view.findAllByText('Invalid email or password')).toHaveLength(1);
    expect(asked('/auth/login').length).toBeLessThanOrEqual(2);
    expect(renewal).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
    expect(await onPhone()).toMatchObject({ token: 'token-alex', refresh: 'refresh-alex' });
  });

  it.each([
    ['ends well', RENEWED, { id: 'user-alex' }, 'token-renewed', 0],
    ['is refused', REFUSED, 'refused', 'token-alex', 1],
  ])('a wrong password while an old session is being renewed: the words come at once, and stay when the renewal %s', async (_n, end, profile, token, ended) => {
    await phoneWith(ALEX, 'renews');
    let settle: (v: unknown) => void = () => undefined;
    renewal.mockImplementation(() => new Promise((r) => { settle = r; }));
    answers['/profile'] = [no(401, 'Invalid or expired token'), { status: 200, data: { id: 'user-alex' } }];
    answers['/auth/login'] = [WRONG];
    const view = await signInPage();
    const old = api.get('/profile').then((r) => r.data, () => 'refused');
    await waitFor(() => expect(renewal).toHaveBeenCalledTimes(1));
    await tapSignIn(view);
    expect(await view.findByText('Invalid email or password')).toBeTruthy();
    expect(signOut).not.toHaveBeenCalled();
    await act(async () => { settle(end); await old; });
    expect(await old).toEqual(profile);
    expect(view.getByText('Invalid email or password')).toBeTruthy();
    expect(asked('/auth/login')).toHaveLength(1);
    expect(renewal).toHaveBeenCalledTimes(1);
    expect((await onPhone()).token).toBe(token);
    // A refused renewal ends the old session as it always did: by its own call, never by the sign-in.
    expect(signOut).toHaveBeenCalledTimes(ended);
    expect(mockCrash).not.toHaveBeenCalled();
  });

  it('the right password for a login without an account is a fault on the server, never a wrong password', async () => {
    answers['/auth/login'] = [no(401, 'User not found')];
    const view = await signInPage();
    await tapSignIn(view);
    expect(await view.findByText(SERVER_FAULT)).toBeTruthy();
    expect(mockCrash).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ status: 401, reference: REF }));
    expectOnlyAnAnswer('/auth/login');
  });
});

describe.each(PHONES)('a refused provider, on a phone with %s', (_phone, saved, renews) => {
  it('Google: the unverified address is named, asked once, nobody signed out', async () => {
    await phoneWith(saved, renews);
    answers['/auth/google'] = [no(401, 'Google auth failed — email address is not verified')];
    const view = await signInPage();
    await fireEvent.press(await view.findByLabelText('Continue with Google'));
    expect(await view.findByText('Your Google account’s email is not verified. Verify it with Google, or sign up with email.')).toBeTruthy();
    expectOnlyAnAnswer('/auth/google');
    expect(mockCrash).not.toHaveBeenCalled();
  });

  it('Apple: the page says it did not go through, asked once, nothing on the phone changes', async () => {
    await phoneWith(saved, renews);
    answers['/auth/apple'] = [no(401, 'Apple auth failed — Supabase rejected the token')];
    const before = await onPhone();
    const view = await signInPage();
    await fireEvent.press(await view.findByTestId('apple-button'));
    await fireEvent.press(await view.findByTestId('existing-account-continue'));
    expect(
      await view.findByText('Sign in with Apple didn’t go through. You can use your email instead, or contact support and quote reference FEEDFACE.'),
    ).toBeTruthy();
    expectOnlyAnAnswer('/auth/apple');
    expect(await onPhone()).toEqual(before);
    // The words hand over a reference, so the report holds it, with the 401 it was.
    expect(mockCrash.mock.calls).toEqual([[expect.any(Error), expect.objectContaining({ provider: 'apple', status: 401, reference: REF })]]);
  });
});

describe('Create account', () => {
  async function form(code?: string): Promise<View> {
    const view = await render(
      <CreateAccountScreen navigation={nav() as never} route={(code ? { params: { invite_code: code } } : undefined) as never} />,
    );
    if (!code) {
      await fireEvent.press(await view.findByTestId('role-choice-client'));
      await fireEvent.press(view.getByTestId('role-choice-continue'));
    }
    await fireEvent.changeText(await view.findByLabelText('Full name'), 'Jordan Reed');
    await fireEvent.changeText(view.getByLabelText('Email'), 'jordan@example.com');
    await fireEvent.changeText(view.getByLabelText('Password'), 'Secret1#');
    await fireEvent.press(view.getByTestId('create-account-submit'));
    return view;
  }

  it.each([
    ['the link was not opened yet', UNCONFIRMED, 'Your email is not verified yet. Open the link sent to this address, then tap I verified my email.'],
    [
      'another password than the account has',
      WRONG,
      'That email and password don’t match an account. Log in with the password you use for this email, or reset it with Forgot password.',
    ],
  ])('I verified my email, %s: the page says so', async (_name, answer, words) => {
    answers['/auth/login'] = [answer];
    const view = await form();
    await fireEvent.press(await view.findByTestId('verify-check'));
    expect(await view.findByText(words)).toBeTruthy();
    expectOnlyAnAnswer('/auth/login');
    expect(mockCrash).not.toHaveBeenCalled();
  });

  it('an invite code with an address that has an account: Log in and Reset password are offered', async () => {
    await phoneWith(ALEX, 'is refused');
    answers['/invite/GP-TEST1/preview'] = [{ status: 200, data: { valid: true, coach_name: 'Sam' } }];
    answers['/auth/signup-with-code'] = [no(409, 'Email already registered')];
    const before = await onPhone();
    const view = await form('GP-TEST1');
    expect(await view.findByText('An account with this email already exists.')).toBeTruthy();
    expect(view.getByTestId('signup-issue-log-in')).toBeTruthy();
    expect(view.getByTestId('signup-issue-reset-password')).toBeTruthy();
    expectOnlyAnAnswer('/auth/signup-with-code');
    expect(await onPhone()).toEqual(before);
    expect(mockCrash).not.toHaveBeenCalled();
  });
});

/** SMALL-TRUTHS-2-M: the pages where an address is typed. Each: its path, the page filled in, its button. */
describe('A mistyped email', () => {
  const MISTYPED = 'Enter a valid email address.';
  const LIST: Answer = { status: 400, data: { statusCode: 400, message: ['email must be an email'], error: 'Bad Request', request_id: REF } };
  const signUp = (code?: string) => async (email: string) => {
    if (code) answers['/invite/GP-TEST1/preview'] = [{ status: 200, data: { valid: true, coach_name: 'Sam' } }];
    const view = await render(<CreateAccountScreen navigation={nav() as never} route={(code ? { params: { invite_code: code } } : undefined) as never} />);
    if (!code) {
      await fireEvent.press(await view.findByTestId('role-choice-client'));
      await fireEvent.press(view.getByTestId('role-choice-continue'));
    }
    await fireEvent.changeText(await view.findByLabelText('Full name'), 'Jordan Reed');
    await fireEvent.changeText(view.getByLabelText('Email'), email);
    await fireEvent.changeText(view.getByLabelText('Password'), 'Secret1#');
    return view;
  };
  const PAGES: [string, string, (email: string) => Promise<View>, string][] = [
    ['Sign in', '/auth/login', async (email) => { const view = await signInPage(); await fireEvent.changeText(view.getByLabelText('Email'), email); return view; }, 'login-submit'],
    ['Create account', '/auth/register', signUp(), 'create-account-submit'],
    ['Create account from a link', '/auth/signup-with-code', signUp('GP-TEST1'), 'create-account-submit'],
    ['Reset password', '/auth/forgot-password', async (email) => { const view = await render(<ForgotPasswordScreen navigation={nav() as never} />); await fireEvent.changeText(view.getByLabelText('Email'), email); return view; }, 'forgot-send'],
  ];

  it.each(PAGES)('%s: an address without an ending is said before anything is sent; mended, it goes', async (_name, path, filled, button) => {
    const view = await filled(' jane@gmail ');
    const before = sent.length;
    await fireEvent.press(view.getByTestId(button));
    expect(await view.findByText(MISTYPED)).toBeTruthy();
    expect(sent.slice(before)).toEqual([]);
    // A space before and after it, and capital letters, are no mistake.
    await fireEvent.changeText(view.getByLabelText('Email'), ' JANE@Example.com ');
    await fireEvent.press(view.getByTestId(button));
    await waitFor(() => expect(asked(path)).toHaveLength(1));
    expect(asked(path)[0].body.email).toBe('JANE@Example.com');
    expect(view.queryByText(MISTYPED)).toBeNull();
  });

  it.each(PAGES)('%s: said as plainly when only the server sees it, with no reference and no report', async (_name, path, filled, button) => {
    answers[path] = [LIST];
    const view = await filled('jane@gmail.c'); // an ending of one letter: the page lets it pass, the server does not
    await fireEvent.press(view.getByTestId(button));
    expect(await view.findByText(MISTYPED)).toBeTruthy();
    expect(asked(path)).toHaveLength(1);
    expect(view.queryByText(/reference|server problem|must be/)).toBeNull();
    expect(mockCrash).not.toHaveBeenCalled();
  });

  it('Sign in: after an unconfirmed address the new link is not offered to a mistyped one', async () => {
    answers['/auth/login'] = [UNCONFIRMED];
    const view = await signInPage();
    await tapSignIn(view);
    await view.findByTestId('login-resend-button');
    await fireEvent.changeText(view.getByLabelText('Email'), 'jordan@example');
    await tapSignIn(view);
    expect(view.getByText(MISTYPED)).toBeTruthy();
    expect(view.queryByTestId('login-resend-button')).toBeNull();
  });

  it.each<[string, Answer, string]>([
    ['too many tries', no(429, 'ThrottlerException: Too Many Requests'), 'Too many attempts. Try again in a moment.'],
    ['no signal', 'no signal', 'The server could not be reached. Check your connection and try again.'],
    ['a fault of the server', no(500, 'connect ECONNREFUSED 10.0.0.7:587'), 'Could not send reset email. Please try again.'],
    ['a bare list', { status: 400, data: { message: ['redirect must be a string', 'property x should not exist'] } }, 'Could not send reset email. Please try again.'],
  ])('Reset password, %s: known words only, never the server\'s own', async (_name, answer, words) => {
    answers['/auth/forgot-password'] = [answer];
    const view = await render(<ForgotPasswordScreen navigation={nav() as never} />);
    await fireEvent.changeText(view.getByLabelText('Email'), 'jordan@example.com');
    await fireEvent.press(view.getByTestId('forgot-send'));
    expect(await view.findByText(words)).toBeTruthy();
    expect(view.queryByText(/ECONN|must be|should not|Throttler/)).toBeNull();
    expect(view.queryByText('Reset request submitted')).toBeNull();
  });
});
