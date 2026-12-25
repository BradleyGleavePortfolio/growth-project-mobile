/**
 * SMALL-TRUTHS-2-M, on the drawn pages: what can be pressed in a box that is announced is reached by itself, and the step
 * count says how many pages really come. The pages, the stored notices, the saved join and the user cache are the real
 * ones; the server's answers, Apple and Google are stand-ins.
 */
import React from 'react';
import { AccessibilityInfo, Alert, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { reached, type Drawn } from '../../../testSupport/voiceOver';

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
async function inboxAnswer(answer: object): Promise<View> {
  mockApi.login.mockRejectedValue(answer);
  const view = await signUp();
  await fireEvent.press(await view.findByTestId('verify-check'));
  return view;
}
const refusedSignUp = (answer: object) => { mockApi.register.mockRejectedValue(answer); return signUp(); };


const pill = (view: View) => {
  const t = (view.getByTestId('signup-step-pill') as unknown as Drawn).children[0] as Drawn;
  return t.children.join('').replace('Step ', '');
};
const USER = { id: 'u1', email: EMAIL, role: 'student', coach_id: null };
const signedIn = { data: { access_token: 't', refresh_token: 'r', user: USER } };
const appleSays = (answer: object) => (jest.requireMock('../../../utils/appleAuth') as { signInWithApple: jest.Mock }).signInWithApple.mockResolvedValue(answer);

describe('LS: the count on Check your inbox goes by the sign-up that was sent', () => {
  it('a client without a code opens the join link of the coach while Check your inbox stands: the count still says a page comes', async () => {
    mockApi.login.mockResolvedValue(signedIn);
    const view = await signUp();
    await view.findByTestId('create-account-verify');
    expect(pill(view)).toBe('3 of 4');
    await view.rerender(<CreateAccountScreen navigation={nav as never} route={{ params: { invite_code: 'GP-TEST1' } }} />);
    const now = pill(view);
    await fireEvent.press(view.getByTestId('verify-check'));
    await waitFor(() => expect(nav.replace).toHaveBeenCalledTimes(1));
    expect(nav.replace.mock.calls[0][0]).toBe('RoleSelection'); // no coach, no code taken: Pair with your coach comes
    expect(now).toBe('3 of 4');
  });

  it('a second sign-up with another address: each count goes by its own', async () => {
    mockApi.signupWithCode.mockResolvedValueOnce({ data: { invite_attached: false, invite_attach_error: 'expired' } }).mockResolvedValue({ data: { invite_attached: true } });
    const view = await render(<CreateAccountScreen navigation={nav as never} />);
    await fireEvent.press(await view.findByTestId('role-choice-client'));
    await fireEvent.press(view.getByTestId('role-choice-continue'));
    await fireEvent.changeText(view.getByTestId('invite-code-input'), 'GP-TEST1');
    await fillAndSend(view);
    await view.findByTestId('create-account-verify');
    expect(pill(view)).toBe('3 of 4');
    await fireEvent.press(view.getByText('Use a different email'));
    expect(pill(view)).toBe('2 of 4');
    await fillAndSend(view);
    await view.findByTestId('create-account-verify');
    expect(pill(view)).toBe('3 of 3');
    await fireEvent.press(view.getByText('Use a different email'));
    await fireEvent.changeText(view.getByTestId('invite-code-input'), '');
    await fillAndSend(view);
    await view.findByTestId('create-account-verify');
    expect(pill(view)).toBe('3 of 4');
  });

  it('a coach whose request was not applied goes back and signs up as a client with a code that is taken', async () => {
    mockApi.register.mockResolvedValue({ data: { role: 'student' } });
    mockApi.signupWithCode.mockResolvedValue({ data: { invite_attached: true } });
    const view = await render(<CreateAccountScreen navigation={nav as never} />);
    await fireEvent.press(await view.findByTestId('role-choice-coach'));
    await fireEvent.press(view.getByTestId('role-choice-continue'));
    await fillAndSend(view);
    await view.findByTestId('create-account-verify');
    expect(pill(view)).toBe('3 of 4');
    await fireEvent.press(view.getByText('Use a different email'));
    await fireEvent.press(view.getByTestId('role-choice-change'));
    await fireEvent.press(view.getByTestId('role-choice-client'));
    await fireEvent.press(view.getByTestId('role-choice-continue'));
    await fireEvent.changeText(view.getByTestId('invite-code-input'), 'GP-TEST1');
    await fillAndSend(view);
    await view.findByTestId('create-account-verify');
    expect(pill(view)).toBe('3 of 3');
  });

  it('a typed code, then Back and coach: the count of the two pages', async () => {
    const view = await render(<CreateAccountScreen navigation={nav as never} />);
    await fireEvent.press(await view.findByTestId('role-choice-client'));
    await fireEvent.press(view.getByTestId('role-choice-continue'));
    await fireEvent.changeText(view.getByTestId('invite-code-input'), 'GP-TEST1');
    await fireEvent.press(view.getByLabelText('Back'));
    await fireEvent.press(view.getByTestId('role-choice-coach'));
    const role = pill(view);
    await fireEvent.press(view.getByTestId('role-choice-continue'));
    expect([role, pill(view), !!view.queryByText('Joining as a client')]).toEqual(['1 of 4', '2 of 4', true]);
  });

  it('a link that comes while the role question stands: no count of nought', async () => {
    const view = await render(<CreateAccountScreen navigation={nav as never} />);
    await view.findByTestId('role-choice-continue');
    const seen: string[] = [];
    await view.rerender(<CreateAccountScreen navigation={nav as never} route={{ params: { invite_code: 'GP-TEST1' } }} />);
    seen.push(pill(view));
    expect(seen).toEqual(['1 of 2']);
  });
});

describe('LS: the answer of a mistyped address stands alone', () => {
  it('Create account: after a fault of the server the mistyped address does not offer Contact support', async () => {
    const view = await refusedSignUp(refuse(500, 'Internal server error'));
    await view.findByTestId('signup-error-support');
    await fireEvent.changeText(view.getByLabelText('Email'), 'jane@gmail');
    await fireEvent.press(view.getByTestId('create-account-submit'));
    expect(view.getByText('Enter a valid email address.')).toBeTruthy();
    expect(view.queryByTestId('signup-error-support')).toBeNull();
  });
  it('Create account: after "this email already exists" a mistyped address: one answer on the page', async () => {
    const view = await refusedSignUp(refuse(409, 'Email already registered'));
    await view.findByTestId('signup-issue-email_exists');
    await fireEvent.changeText(view.getByLabelText('Email'), 'jane@gmail');
    await fireEvent.press(view.getByTestId('create-account-submit'));
    expect(view.getByText('Enter a valid email address.')).toBeTruthy();
    expect(view.queryByTestId('signup-issue-email_exists')).toBeNull();
  });
});

describe('LS: what an iPhone says', () => {
  const real = Platform.OS;
  let speak: jest.SpyInstance;
  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'ios' });
    speak = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  });
  afterEach(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => real }); });
  const words = () => speak.mock.calls.map(([w]) => String(w));

  it('Create account: Apple refuses, the alert says it, the page does not', async () => {
    appleSays({ success: false, error: 'server fault' });
    const view = await render(<CreateAccountScreen navigation={nav as never} />);
    await fireEvent.press(await view.findByTestId('role-choice-client'));
    await fireEvent.press(view.getByTestId('role-choice-continue'));
    await fireEvent.press(view.getByTestId('apple-button'));
    await waitFor(() => expect(Alert.alert).toHaveBeenCalledTimes(1));
    expect(words()).toEqual([]);
    // and the next answer of the form is said again
    await fireEvent.press(view.getByTestId('create-account-submit'));
    expect(words()).toEqual(['Please complete the required fields']);
  });

  it('Create account: Apple is cancelled, then typing says nothing', async () => {
    appleSays({ success: false, cancelled: true });
    const view = await render(<CreateAccountScreen navigation={nav as never} />);
    await fireEvent.press(await view.findByTestId('role-choice-client'));
    await fireEvent.press(view.getByTestId('role-choice-continue'));
    await fireEvent.press(view.getByTestId('apple-button'));
    await act(async () => undefined);
    await fireEvent.changeText(view.getByLabelText('Email'), 'jane@gmail');
    await fireEvent.changeText(view.getByTestId('invite-code-input'), 'GP');
    await fireEvent(view.getByTestId('invite-code-input'), 'blur');
    await act(async () => undefined);
    expect(words()).toEqual([]);
  });

  it('an older issue with a new error over it: the new error is said, and after it is gone the older is not said again', async () => {
    const view = await refusedSignUp(refuse(409, 'Email already registered'));
    await view.findByTestId('signup-issue-email_exists');
    expect(words()).toEqual(['An account with this email already exists.']);
    await fireEvent.changeText(view.getByLabelText('Password'), 'short');
    await fireEvent.press(view.getByTestId('create-account-submit'));
    expect(words()).toEqual(['An account with this email already exists.', 'Password must be at least 8 characters']);
  });

  it('Check your inbox: its answer is said once, also after the sign-up press found nothing to say', async () => {
    mockApi.login.mockRejectedValue(refuse(401, 'Invalid email or password'));
    const view = await signUp();
    await fireEvent.press(await view.findByTestId('verify-check'));
    const answer = await view.findByText(/^That email and password don.t match an account/);
    await fireEvent(answer, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 60 } } });
    await fireEvent(answer, 'layout', { nativeEvent: { layout: { x: 0, y: 4, width: 300, height: 60 } } });
    expect(words()).toHaveLength(1);
    // Use a different email: the old answer of the inbox on the form (as on main), said by nobody again
    await fireEvent.press(view.getByText('Use a different email'));
    await act(async () => undefined);
    expect(words()).toHaveLength(1);
    expect(view.queryByText(/^That email and password don.t match an account/)).toBeNull(); // LS note: stands on main too
  });

  it('Sign in: a coach notice whose way on fails: the answer is told', async () => {
    await rememberUnconfirmedCoachSignup('email', EMAIL);
    mockApi.login.mockResolvedValue({ data: { access_token: 't', refresh_token: 'r', user: { id: 'u1', email: EMAIL, role: 'student' } } });
    const view = await signIn();
    jest.spyOn(AsyncStorage, 'removeItem').mockRejectedValue(new Error('disk'));
    await fireEvent.press(await view.findByTestId('login-coach-retry-continue'));
    await act(async () => undefined);
    const stands = view.queryByTestId('login-error');
    jest.mocked(AsyncStorage.removeItem).mockRestore();
    expect([!!stands, words().length]).toEqual([true, 1]);
  });

  it('every box with a press on the drawn pages is outside an announced one: all pages, all states drawn here', async () => {
    const swallowed: string[] = [];
    const look = (name: string, view: View) => {
      const walk = (part: Drawn, inside: boolean) => {
        const p = part.props;
        const presses = p.accessibilityRole === 'button' || p.accessibilityRole === 'link' || typeof p.onClick === 'function';
        if (inside && presses) swallowed.push(`${name}: ${String(p.testID ?? p.accessibilityLabel)}`);
        const box = part.type !== 'Text' && p.accessible === true && !presses;
        part.children.forEach((c) => { if (typeof c !== 'string') walk(c, inside || box); });
      };
      walk(view.root as unknown as Drawn, false);
    };
    mockApi.login.mockRejectedValue(refuse(401, 'Email not confirmed'));
    look('sign in', await signIn());
    look('sign up, exists', await refusedSignUp(refuse(409, 'Email already registered')));
    look('sign up, 500', await refusedSignUp(refuse(500, 'x')));
    mockApi.register.mockResolvedValue({ data: {} });
    look('inbox', await inboxAnswer(refuse(500, 'x')));
    look('pair', await render(<RoleSelectionScreen navigation={nav as never} route={{ params: { inviteAttachError: 'expired', signupNotice: 'coach_request_not_applied' } } as never} />));
    expect(swallowed).toEqual([]);
    expect(reached).toBeTruthy();
    expect(appOpens).toHaveBeenCalledTimes(0);
  });
});
