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
import api, { __resetRefreshStateForTests } from '../../../services/api';
import { __resetSignupPolicyCacheForTests } from '../../../lib/signupPolicy';
import { featureFlags } from '../../../config/featureFlags';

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

describe('C1: an address with a slip in it is refused by the server with 400, not by a fault of the server', () => {
  it('Sign in', async () => {
    answers['/auth/login'] = [NOT_AN_ADDRESS];
    const view = await signInPage('jordan@examplecom');
    await fireEvent.changeText(view.getByLabelText('Password'), 'The-right-1');
    await fireEvent.press(view.getByTestId('login-submit'));
    expect(await view.findByTestId('login-error')).toBeTruthy();
    expect(view.queryByText(/server problem/)).toBeNull();
    expect(mockCrash).not.toHaveBeenCalled();
  });

  it('Create account', async () => {
    answers['/auth/register'] = [NOT_AN_ADDRESS];
    const view = await createAccountPage('client');
    await fireEvent.changeText(view.getByLabelText('Full name'), 'Jordan Reed');
    await fireEvent.changeText(view.getByLabelText('Email'), 'jordan@examplecom');
    await fireEvent.changeText(view.getByLabelText('Password'), 'Secret1#');
    await fireEvent.press(view.getByTestId('create-account-submit'));
    // The words that stand in utils/authErrorMessage.ts for it.
    expect(await view.findByText('Enter a valid email address.')).toBeTruthy();
    expect(mockCrash).not.toHaveBeenCalled();
  });
});

describe('C2: a coach whom the server refuses with Google was not made, and is told why', () => {
  const WHY = 'Your Google account\u2019s email is not verified. Verify it with Google, or sign up with email.';

  it('Create account', async () => {
    answers['/auth/google'] = [NOT_VERIFIED];
    const view = await createAccountPage('coach');
    await fireEvent.press(view.getByTestId('create-account-coach-terms'));
    await fireEvent.press(view.getByLabelText('Continue with Google'));
    await waitFor(() => expect(view.queryByText(/not verified|may or may not have been created/)).toBeTruthy());
    expect(view.queryByText(/may or may not have been created/)).toBeNull();
    expect(view.getByText(WHY)).toBeTruthy();
  });

  it('the role step of Sign in', async () => {
    answers['/auth/google'] = [{ status: 200, data: { is_new_user: false, account_exists: false } }, NOT_VERIFIED];
    const view = await signInPage('');
    await fireEvent.press(await view.findByLabelText('Continue with Google'));
    await fireEvent.press(await view.findByTestId('role-choice-coach'));
    await fireEvent.press(view.getByTestId('login-google-coach-terms'));
    await fireEvent.press(view.getByTestId('role-choice-continue'));
    expect(await view.findByTestId('login-error')).toBeTruthy();
    expect(view.queryByText(/may or may not have been created/)).toBeNull();
    expect(view.getByText(WHY)).toBeTruthy();
  });
});
