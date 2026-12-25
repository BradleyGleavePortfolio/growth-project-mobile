// LO lens, round 2 on growth-project-mobile#1234: every refusal of the form after every older answer, and the answer to the press itself.
import React from 'react';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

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
import { featureFlags } from '../../../config/featureFlags';
import { signInWithApple } from '../../../utils/appleAuth';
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

const OLD: [string, object, string, RegExp][] = [
  ['the address has an account', refuse(409, 'Email already registered'), 'signup-issue-email_exists', /already exists/],
  ['a sign-up that waits for its link', refuse(409, 'Pending', 'signup_pending'), 'signup-issue-signup_pending', /Check your email to finish/],
  ['a fault of the server', refuse(500, 'x'), 'signup-error-support', /could not be confirmed/],
];
const REFUSED: [string, [string, string][], string][] = [
  ['no name', [['Full name', '']], 'Please complete the required fields'],
  ['no address', [['Email', '']], 'Please complete the required fields'],
  ['no password', [['Password', '']], 'Please complete the required fields'],
  ['a mistyped address', [['Email', 'jordan@example']], 'Enter a valid email address.'],
  ['a short password', [['Password', 'Se1!']], 'Password must be at least 8 characters'],
  ['no capital', [['Password', 'secret1!']], 'Password must contain at least 1 uppercase letter'],
  ['no number', [['Password', 'Secrets!']], 'Password must contain at least 1 number'],
  ['no sign', [['Password', 'Secret12']], 'Password must contain at least 1 special character'],
];
const rest = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });

describe.each(OLD)('after %s', (_was, answer, old, words) => {
  it.each(REFUSED)('%s: the new line stands alone', async (_name, typed, says) => {
    mockApi.register.mockRejectedValue(answer);
    const view = await signUp();
    await view.findByTestId(old);
    for (const [box, text] of typed) await fireEvent.changeText(view.getByLabelText(box), text);
    await fireEvent.press(view.getByTestId('create-account-submit'));
    expect(await view.findByText(says)).toBeTruthy();
    expect(view.queryByTestId(old)).toBeNull();
    expect(view.queryByText(words)).toBeNull();
    expect(view.queryByTestId('signup-error-support')).toBeNull();
    expect(mockApi.register).toHaveBeenCalledTimes(1);
  });

  it('the same press again: its own answer stands and stays, also with a second tap on the way', async () => {
    mockApi.register.mockRejectedValue(answer);
    const view = await signUp();
    await view.findByTestId(old);
    let say!: () => void;
    mockApi.register.mockImplementationOnce(() => new Promise((_ok, no) => { say = () => no(answer); }));
    await fireEvent.press(view.getByTestId('create-account-submit'));
    await waitFor(() => expect(mockApi.register).toHaveBeenCalledTimes(2));
    expect(view.queryByTestId(old)).toBeNull(); // the older one is gone while the new one is on its way
    await fireEvent.press(view.getByTestId('create-account-submit'));
    await fireEvent.press(view.getByTestId('apple-button'));
    await act(async () => { say(); });
    expect(await view.findByTestId(old)).toBeTruthy();
    await rest();
    expect(view.getByTestId(old)).toBeTruthy();
    expect(view.getByText(words)).toBeTruthy();
    expect(mockApi.register).toHaveBeenCalledTimes(2);
  });

  it('Apple, and its sheet closed again: nothing of the older answer is left', async () => {
    mockApi.register.mockRejectedValue(answer);
    (signInWithApple as jest.Mock).mockResolvedValue({ success: false, cancelled: true });
    const view = await signUp();
    await view.findByTestId(old);
    await fireEvent.press(view.getByTestId('apple-button'));
    await rest();
    expect(signInWithApple).toHaveBeenCalledTimes(1);
    expect(view.queryByTestId(old)).toBeNull();
    expect(view.queryByText(words)).toBeNull();
  });
});
