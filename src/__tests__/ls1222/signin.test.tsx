/**
 * Review seat LS on growth-project-mobile#1208, round 1: three refusals that still say something untrue. Each is so on main as
 * well. The pages, the request code and the Google helper are the real ones; the network, Google's window and the crash report
 * are stand-ins, as in signInAnswers.realRequest.test.tsx. Red at 3cd6b13773.
 */
import React from 'react';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { AxiosError, type AxiosAdapter } from 'axios';

const mockCrash = jest.fn();
jest.mock('../../services/sentry', () => ({ captureError: (...a: unknown[]) => mockCrash(...a), setSentryUser: jest.fn() }));
jest.mock('../../lib/analytics', () => ({ identify: jest.fn(), track: jest.fn() }));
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
jest.mock('../../components/AppleSignInButton', () => {
  const { Text } = jest.requireActual('react-native');
  return { __esModule: true, default: ({ onPress }: { onPress: () => void }) => <Text testID="apple-button" onPress={onPress}>Apple</Text> };
});
jest.mock('../../theme/ThemeProvider', () => ({
  useTheme: () => ({
    colors: jest.requireActual('../../constants/colors').default,
    semanticColors: jest.requireActual('../../theme/tokens').lightTokens,
  }),
}));

import CreateAccountScreen from '../../screens/auth/CreateAccountScreen';
import LoginScreen from '../../screens/auth/LoginScreen';
import api, { __resetRefreshStateForTests } from '../../services/api';
import { __resetSignupPolicyCacheForTests } from '../../lib/signupPolicy';
import { featureFlags } from '../../config/featureFlags';

jest.replaceProperty(featureFlags, 'firstRunV2', true);
const keychain = (jest.requireMock('expo-secure-store') as { __store: Map<string, string> }).__store;

type Answer = { status: number; data: unknown };
/** The shape of the server's filter (src/filters/http-exception.filter.ts). */
const no = (status: number, message: unknown): Answer => ({
  status,
  data: { statusCode: status, message, error: 'Refused', request_id: 'feedface-0000-4000-8000-000000000000' },
});
/** LoginDto and RegisterDto: `@IsEmail()`; the pipe answers with a list. */
const NOT_AN_ADDRESS = no(400, ['email must be an email']);
const NOT_VERIFIED = no(401, 'Google auth failed \u2014 email address is not verified');
let answers: Record<string, Answer[]>;
const network: AxiosAdapter = async (config) => {
  const queue = answers[config.url ?? ''] ?? [{ status: 200, data: {} }];
  const answer = queue.length > 1 ? (queue.shift() as Answer) : queue[0];
  const response = { ...answer, statusText: '', headers: {}, config };
  if (answer.status >= 400) throw new AxiosError(`Request failed with status code ${answer.status}`, 'ERR_BAD_REQUEST', config, {}, response);
  return response;
};

beforeEach(async () => {
  jest.clearAllMocks();
  __resetRefreshStateForTests();
  __resetSignupPolicyCacheForTests();
  api.defaults.adapter = network;
  keychain.clear();
  await AsyncStorage.clear();
  answers = {
    '/auth/signup-policy': [
      { status: 200, data: { invite_code_required: false, providers: ['email', 'apple', 'google'], role_choice: true, provider_account_check: true } },
    ],
  };
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});

const nav = () => ({ navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), canGoBack: () => true });
type View = Awaited<ReturnType<typeof render>>;
const signInPage = (email: string): Promise<View> =>
  render(<LoginScreen navigation={nav() as never} route={{ key: 'l', name: 'Login', params: { email } } as never} />);
async function createAccountPage(role: 'client' | 'coach'): Promise<View> {
  const view = await render(<CreateAccountScreen navigation={nav() as never} route={undefined as never} />);
  await fireEvent.press(await view.findByTestId(`role-choice-${role}`));
  await fireEvent.press(view.getByTestId('role-choice-continue'));
  await view.findByLabelText('Continue with Google');
  return view;
}

const UNSURE = /may or may not have been created/;
async function coachWithGoogle(answer: Answer | 'no signal') {
  answers['/auth/google'] = answer === 'no signal' ? [] : [answer];
  if (answer === 'no signal') {
    api.defaults.adapter = async (config) => {
      if (config.url === '/auth/google') throw new AxiosError('Network Error', 'ERR_NETWORK', config, {});
      return network(config);
    };
  }
  const view = await createAccountPage('coach');
  await fireEvent.press(view.getByTestId('create-account-coach-terms'));
  await fireEvent.press(view.getByLabelText('Continue with Google'));
  await waitFor(() => expect(view.queryAllByText(/\.$/).length).toBeGreaterThan(0));
  await new Promise((r) => setTimeout(r, 50));
  return view;
}
const alertText = () => JSON.stringify((Alert.alert as jest.Mock).mock.calls);

it.each([['no answer after the account may have been made', 'no signal'], ['a server in trouble', no(500, 'Internal server error')], ['a bad gateway', no(502, 'x')]] as Array<[string, Answer | 'no signal']>)(
  'a coach with Google, %s: still told that it is not known', async (_n, answer) => {
    const view = await coachWithGoogle(answer);
    await waitFor(() => expect(view.queryByText(UNSURE) ?? (UNSURE.test(alertText()) || null)).toBeTruthy());
  });

it.each([['refused', no(401, 'Google auth failed')], ['too often', no(429, 'ThrottlerException: Too Many Requests')], ['a conflict', no(409, 'Account exists')], ['closed', no(403, 'Account disabled')]])(
  'a coach with Google, %s: not told that an account may have been made', async (_n, answer) => {
    const view = await coachWithGoogle(answer as Answer);
    expect(view.queryByText(UNSURE)).toBeNull();
    expect(alertText()).not.toMatch(UNSURE);
  });

it.each([['the address', ['email must be an email'], true], ['the address and something else', ['email must be an email', 'password must be a string'], true],
  ['only something else', ['password must be a string'], false], ['the right pair is wrong', 'Invalid credentials', false], ['a word with email in it', 'This email is not confirmed', false]])(
  'Sign in, the server names %s', async (_n, message, isAddress) => {
    answers['/auth/login'] = [no(message === 'Invalid credentials' ? 401 : 400, message)];
    const view = await signInPage('jordan@examplecom');
    await fireEvent.changeText(view.getByLabelText('Password'), 'The-right-1');
    await fireEvent.press(view.getByTestId('login-submit'));
    const said = await view.findByTestId('login-error');
    expect({ address: !!view.queryByText('Enter a valid email address.'), crash: mockCrash.mock.calls.length > 0 && isAddress })
      .toEqual({ address: isAddress, crash: false });
    expect(said).toBeTruthy();
  });
