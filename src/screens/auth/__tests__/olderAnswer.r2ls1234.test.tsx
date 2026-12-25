// Review of growth-project-mobile#1234, round 2, LS lens, point 5: every refusal of the form, and the answer to this very press.
import React from 'react';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { signInWithApple } from '../../../utils/appleAuth';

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

const EXISTS = 'signup-issue-email_exists';
const FAULT = 'signup-error-support';
const submit = (view: View) => fireEvent.press(view.getByTestId('create-account-submit'));

describe.each([
  ['the address has an account', refuse(409, 'Email already registered'), EXISTS],
  ['a fault of the server, with Contact support', refuse(500, 'x'), FAULT],
])('after "%s"', (_name, answer, old) => {
  it.each<[string, string, string, string]>([
    ['no name', 'Full name', '', 'Please complete the required fields'],
    ['no email', 'Email', '', 'Please complete the required fields'],
    ['no password', 'Password', '', 'Please complete the required fields'],
    ['a mistyped email', 'Email', 'jordan@example', 'Enter a valid email address.'],
    ['a short password', 'Password', 'short', 'Password must be at least 8 characters'],
    ['a password without a capital', 'Password', 'secret1!', 'Password must contain at least 1 uppercase letter'],
    ['a password without a number', 'Password', 'Secretttt!', 'Password must contain at least 1 number'],
  ])('%s: only the new answer stands', async (_what, box, text, says) => {
    mockApi.register.mockRejectedValue(answer);
    const view = await signUp();
    await view.findByTestId(old);
    await fireEvent.changeText(view.getByLabelText(box), text);
    await submit(view);
    expect(await view.findByText(says)).toBeTruthy();
    expect(view.queryByTestId(old)).toBeNull();
    expect(mockApi.register).toHaveBeenCalledTimes(1);
  });

  it('the same answer to a second press stands again', async () => {
    mockApi.register.mockRejectedValue(answer);
    const view = await signUp();
    await view.findByTestId(old);
    await submit(view);
    await waitFor(() => expect(mockApi.register).toHaveBeenCalledTimes(2));
    expect(await view.findByTestId(old)).toBeTruthy();
  });

  it('pressed twice while the first is on its way: one request, and its answer is not wiped', async () => {
    let no!: () => void;
    mockApi.register.mockImplementation(() => new Promise((_yes, fail) => { no = () => fail(answer); }));
    const view = await signUp();
    await waitFor(() => expect(mockApi.register).toHaveBeenCalledTimes(1));
    const button = view.queryByTestId('create-account-submit');
    if (button) await fireEvent.press(button);
    if (view.queryByTestId('apple-button')) await fireEvent.press(view.getByTestId('apple-button'));
    await act(async () => { no(); });
    expect(await view.findByTestId(old)).toBeTruthy();
    expect(mockApi.register).toHaveBeenCalledTimes(1);
  });

  it('Apple is pressed and closed again: nothing old stands', async () => {
    mockApi.register.mockRejectedValue(answer);
    jest.mocked(signInWithApple).mockResolvedValue({ success: false, cancelled: true } as never);
    const view = await signUp();
    await view.findByTestId(old);
    await fireEvent.press(view.getByTestId('apple-button'));
    await waitFor(() => expect(signInWithApple).toHaveBeenCalledTimes(1));
    expect(view.queryByTestId(old)).toBeNull();
  });

  it('Apple is refused by the server: its own answer stands, with Contact support', async () => {
    mockApi.register.mockRejectedValue(answer);
    jest.mocked(signInWithApple).mockResolvedValue({ success: false, error: 'x', error_detail: refuse(500, 'x') } as never);
    const view = await signUp();
    await view.findByTestId(old);
    await fireEvent.press(view.getByTestId('apple-button'));
    expect(await view.findByTestId(FAULT)).toBeTruthy();
    expect(view.queryByTestId(EXISTS)).toBeNull();
  });
});
