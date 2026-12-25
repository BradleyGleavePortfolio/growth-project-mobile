/**
 * Review of growth-project-mobile#1234, LS lens, point 9: the answer to the last press stands alone, whatever the form
 * refuses. The mend is in the branch of a mistyped address only; the checks beside it leave the older answer there.
 */
import React from 'react';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render } from '@testing-library/react-native';

const mockApi: Record<string, jest.Mock> = Object.fromEntries(
  ['getSignupPolicy', 'getInvitePreview', 'register', 'signupWithCode', 'login', 'selectRole'].map((name) => [name, jest.fn()]),
);
jest.mock('../../../services/api', () => ({ authApi: new Proxy({}, { get: (_t, name: string) => (...a: unknown[]) => (mockApi[name] ?? (() => Promise.reject(new Error('no answer'))))(...a) }) }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));
jest.mock('../../../lib/analytics', () => ({ identify: jest.fn(), track: jest.fn() }));
jest.mock('../../../utils/appleAuth', () => ({ signInWithApple: jest.fn() }));
jest.mock('../../../utils/googleAuth', () => ({ signInWithGoogle: jest.fn(), cancelGoogleSignup: jest.fn(), completeGoogleSignup: jest.fn() }));
jest.mock('../../../components/AppleSignInButton', () => {
  const { Text } = jest.requireActual('react-native');
  return { __esModule: true, default: ({ onPress }: { onPress: () => void }) => <Text testID="apple-button" onPress={onPress}>Apple</Text> };
});

import CreateAccountScreen from '../CreateAccountScreen';
import LoginScreen from '../LoginScreen';
import RoleSelectionScreen from '../RoleSelectionScreen';
import { featureFlags } from '../../../config/featureFlags';
import { rememberUnconfirmedCoachSignup } from '../../../lib/coachSignupAttempt';
import { __resetSignupPolicyCacheForTests } from '../../../lib/signupPolicy';
import { authEvents } from '../../../utils/authEvents';

jest.replaceProperty(featureFlags, 'firstRunV2', true); // the look that ships

type View = Awaited<ReturnType<typeof render>>;
const EMAIL = 'jordan@example.com';
const refuse = (status: number, message: string, code?: string) => ({ response: { status, data: { message, code } } });
const appOpens = jest.fn();
authEvents.onAuthChange(appOpens);
let nav: Record<string, jest.Mock>;

beforeEach(async () => {
  jest.clearAllMocks();
  __resetSignupPolicyCacheForTests();
  await AsyncStorage.clear();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  nav = { navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn(), canGoBack: jest.fn(() => true) };
  mockApi.getSignupPolicy.mockResolvedValue({ data: { invite_code_required: false, providers: ['email', 'apple'], role_choice: true } });
  mockApi.getInvitePreview.mockResolvedValue({ data: { valid: true, coach_name: 'Sam' } });
  mockApi.register.mockResolvedValue({ data: {} });
  mockApi.selectRole.mockResolvedValue({ data: { role: 'student' } });
});

const drawSignIn = () => render(<LoginScreen navigation={nav as never} route={{ params: { email: EMAIL } } as never} />);
async function signIn(): Promise<View> {
  const view = await drawSignIn();
  await fireEvent.changeText(view.getByLabelText('Password'), 'Secret1!');
  await fireEvent.press(view.getByTestId('login-submit'));
  return view;
}
async function fillAndSend(view: View): Promise<View> {
  await fireEvent.changeText(view.getByLabelText('Full name'), 'Jordan Reed');
  await fireEvent.changeText(view.getByLabelText('Email'), EMAIL);
  await fireEvent.changeText(view.getByLabelText('Password'), 'Secret1!');
  if (view.queryByTestId('create-account-coach-terms')) await fireEvent.press(view.getByTestId('create-account-coach-terms'));
  await fireEvent.press(view.getByTestId('create-account-submit'));
  return view;
}
async function signUp(): Promise<View> {
  const view = await render(<CreateAccountScreen navigation={nav as never} />);
  await fireEvent.press(await view.findByTestId('role-choice-client'));
  await fireEvent.press(view.getByTestId('role-choice-continue'));
  return fillAndSend(view);
}

it.each<[string, string, string, RegExp]>([
  ['a password that is too weak', 'Password', 'short', /at least 8 characters/],
  ['no name', 'Full name', '', /complete the required fields/],
])('another address and %s: "An account with this email already exists" of the last address is gone', async (_name, box, text, says) => {
  mockApi.register.mockRejectedValue(refuse(409, 'Email already registered'));
  const view = await signUp();
  await view.findByTestId('signup-issue-email_exists');
  await fireEvent.changeText(view.getByLabelText('Email'), 'jordan.reed@example.com');
  await fireEvent.changeText(view.getByLabelText(box), text);
  await fireEvent.press(view.getByTestId('create-account-submit'));
  expect(await view.findByText(says)).toBeTruthy();
  expect(view.queryByTestId('signup-issue-email_exists')).toBeNull();
});
