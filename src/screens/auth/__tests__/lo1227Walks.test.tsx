/** LO attack: the count against what comes, off the straight road; old answers beside new ones. */
import React from 'react';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
const mockApi: Record<string, jest.Mock> = Object.fromEntries(['getSignupPolicy', 'getInvitePreview', 'register', 'signupWithCode', 'login', 'selectRole'].map((n) => [n, jest.fn()]));
jest.mock('../../../services/api', () => ({ authApi: new Proxy({}, { get: (_t, name: string) => (...a: unknown[]) => (mockApi[name] ?? (() => Promise.reject(new Error('no answer'))))(...a) }) }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));
jest.mock('../../../lib/analytics', () => ({ identify: jest.fn(), track: jest.fn() }));
jest.mock('../../../utils/appleAuth', () => ({ signInWithApple: jest.fn(), isAppleAuthAvailable: async () => true }));
jest.mock('../../../utils/googleAuth', () => ({ signInWithGoogle: jest.fn(), cancelGoogleSignup: jest.fn(), completeGoogleSignup: jest.fn() }));
import CreateAccountScreen from '../CreateAccountScreen';
import LoginScreen from '../LoginScreen';
import RoleSelectionScreen from '../RoleSelectionScreen';
import { featureFlags } from '../../../config/featureFlags';
import { rememberUnconfirmedCoachSignup } from '../../../lib/coachSignupAttempt';
import { __resetSignupPolicyCacheForTests } from '../../../lib/signupPolicy';
import { authEvents } from '../../../utils/authEvents';
jest.replaceProperty(featureFlags, 'firstRunV2', true);
type View = Awaited<ReturnType<typeof render>>;
const EMAIL = 'jordan@example.com';
const appOpens = jest.fn();
authEvents.onAuthChange(appOpens);
let nav: Record<string, jest.Mock>;
const student = (more: object = {}) => ({ data: { access_token: 't', refresh_token: 'r', user: { id: 'u1', email: EMAIL, role: 'student', coach_id: null, ...more } } });
beforeEach(async () => {
  jest.clearAllMocks(); __resetSignupPolicyCacheForTests(); await AsyncStorage.clear();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  nav = { navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn(), canGoBack: jest.fn(() => true) };
  mockApi.getSignupPolicy.mockResolvedValue({ data: { invite_code_required: false, providers: ['email', 'apple'], role_choice: true } });
  mockApi.getInvitePreview.mockResolvedValue({ data: { valid: true, coach_name: 'Sam' } });
  mockApi.register.mockResolvedValue({ data: {} }); mockApi.signupWithCode.mockResolvedValue({ data: {} });
  mockApi.login.mockResolvedValue(student()); mockApi.selectRole.mockResolvedValue({ data: { role: 'student' } });
});
const count = (view: View) => String((view.getByTestId('signup-step-pill').children[0] as unknown as { children: string[] }).children.join(''));
const pick = async (view: View, role: string) => { await fireEvent.press(await view.findByTestId(`role-choice-${role}`)); await fireEvent.press(view.getByTestId('role-choice-continue')); };
const send = async (view: View, email = EMAIL) => {
  await fireEvent.changeText(view.getByLabelText('Full name'), 'Jordan Reed');
  await fireEvent.changeText(view.getByLabelText('Email'), email);
  await fireEvent.changeText(view.getByLabelText('Password'), 'Secret1!');
  const box = view.queryByTestId('create-account-coach-terms');
  if (box && !(box.props.accessibilityState as { checked?: boolean } | undefined)?.checked) await fireEvent.press(box);
  await fireEvent.press(view.getByTestId('create-account-submit'));
};
/** Presses "I verified my email"; true when the pairing page is what comes. */
const pairs = async (view: View) => {
  await fireEvent.press(view.getByTestId('verify-check'));
  await waitFor(() => expect(nav.replace.mock.calls.length + appOpens.mock.calls.length).toBeGreaterThan(0));
  const [to] = nav.replace.mock.calls;
  await cleanup();
  if (!to) return false;
  const next = await render(<RoleSelectionScreen navigation={nav as never} route={{ params: to[1] } as never} />);
  await waitFor(() => expect(appOpens.mock.calls.length + (next.queryByText('Pair with your coach') ? 1 : 0)).toBeGreaterThan(0));
  return appOpens.mock.calls.length === 0;
};
const honest = async (view: View) => { const [n, of] = count(view).match(/\d/g)!.map(Number); const c = count(view); const more = await pairs(view); return { c, says: of - n, comes: more ? 1 : 0 }; };

it('no code sent; the coach\'s join link is opened while the inbox page waits: the count still says what comes', async () => {
  const view = await render(<CreateAccountScreen navigation={nav as never} route={{ params: undefined } as never} />);
  await pick(view, 'client'); await send(view);
  await view.findByTestId('create-account-verify');
  expect(count(view)).toBe('Step 3 of 4');
  await view.rerender(<CreateAccountScreen navigation={nav as never} route={{ params: { invite_code: 'GP-LINK1' } }} />);
  await waitFor(() => expect(mockApi.getInvitePreview).toHaveBeenCalled());
  const r = await honest(view);
  expect(r.says).toBe(r.comes);
});
it('a coach whose request was not applied uses another email as a client with a code that is taken', async () => {
  const view = await render(<CreateAccountScreen navigation={nav as never} />);
  mockApi.register.mockResolvedValue({ data: { role: 'student' } });
  await pick(view, 'coach'); await send(view);
  await view.findByTestId('create-account-verify');
  expect(count(view)).toBe('Step 3 of 4');
  await fireEvent.press(view.getByText('Use a different email'));
  await fireEvent.press(await view.findByTestId('role-choice-change')); await pick(view, 'client');
  await fireEvent.changeText(view.getByTestId('invite-code-input'), 'GP-TEST1');
  mockApi.login.mockResolvedValue(student({ coach_id: 'c1' }));
  await send(view, 'jordan2@example.com');
  await view.findByTestId('create-account-verify');
  const stale = view.queryByTestId('coach-request-not-applied-notice') !== null;
  const r = await honest(view);
  expect(r.c).toBe('Step 3 of 3'); expect(r.says).toBe(r.comes);
  expect(stale).toBe(false);
});
it('a code that was not taken, then another email without a code', async () => {
  const view = await render(<CreateAccountScreen navigation={nav as never} />);
  mockApi.signupWithCode.mockResolvedValue({ data: { invite_attached: false, invite_attach_error: 'expired' } });
  await pick(view, 'client'); await fireEvent.changeText(view.getByTestId('invite-code-input'), 'GP-TEST1'); await send(view);
  await view.findByTestId('create-account-verify'); expect(count(view)).toBe('Step 3 of 4');
  await fireEvent.press(view.getByText('Use a different email'));
  await fireEvent.changeText(await view.findByTestId('invite-code-input'), '');
  await send(view, 'jordan2@example.com'); await view.findByTestId('create-account-verify');
  expect(view.queryByTestId('invite-attach-pending-notice')).toBeNull();
  const r = await honest(view); expect(r.c).toBe('Step 3 of 4'); expect(r.says).toBe(r.comes);
});
it('a coach account, then another email as a client without a code', async () => {
  const view = await render(<CreateAccountScreen navigation={nav as never} />);
  mockApi.register.mockResolvedValue({ data: { role: 'coach' } });
  await pick(view, 'coach'); await send(view); await view.findByTestId('create-account-verify'); expect(count(view)).toBe('Step 3 of 3');
  await fireEvent.press(view.getByText('Use a different email'));
  mockApi.register.mockResolvedValue({ data: { role: 'student' } });
  await fireEvent.press(await view.findByTestId('role-choice-change')); await pick(view, 'client'); expect(count(view)).toBe('Step 2 of 4');
  await send(view, 'jordan2@example.com'); await view.findByTestId('create-account-verify');
  const r = await honest(view); expect(r.c).toBe('Step 3 of 4'); expect(r.says).toBe(r.comes);
});
it('from a link, the code is wiped from the box before the sign-up', async () => {
  const view = await render(<CreateAccountScreen navigation={nav as never} route={{ params: { invite_code: 'GP-LINK1' } }} />);
  await fireEvent.changeText(await view.findByTestId('invite-code-input'), ''); expect(count(view)).toBe('Step 1 of 2');
  await send(view); await view.findByTestId('create-account-verify');
  const r = await honest(view); expect(r.c).toBe('Step 2 of 3'); expect(r.says).toBe(r.comes);
});
it('Create account: a new "Enter a valid email address." stands alone, without the last address\'s box', async () => {
  const view = await render(<CreateAccountScreen navigation={nav as never} />);
  mockApi.register.mockRejectedValue({ response: { status: 409, data: { message: 'Email already registered' } } });
  await pick(view, 'client'); await send(view); await view.findByTestId('signup-issue-email_exists');
  await fireEvent.changeText(view.getByLabelText('Email'), 'jordan@example'); await fireEvent.press(view.getByTestId('create-account-submit'));
  expect(await view.findByText('Enter a valid email address.')).toBeTruthy();
  expect(view.queryByText('An account with this email already exists.')).toBeNull();
});
it('Create account: after a fault of the server a mistyped email does not keep Contact support', async () => {
  const view = await render(<CreateAccountScreen navigation={nav as never} />);
  mockApi.register.mockRejectedValue({ response: { status: 500, data: { message: 'x' } } });
  await pick(view, 'client'); await send(view); await view.findByTestId('signup-error-support');
  await fireEvent.changeText(view.getByLabelText('Email'), 'jordan@example'); await fireEvent.press(view.getByTestId('create-account-submit'));
  expect(await view.findByText('Enter a valid email address.')).toBeTruthy();
  expect(view.queryByTestId('signup-error-support')).toBeNull();
});
it('a coach whose sign-up was not applied gets off the page by both ways', async () => {
  for (const way of ['support', 'continue']) {
    await AsyncStorage.clear(); await rememberUnconfirmedCoachSignup('email', EMAIL);
    const view = await render(<LoginScreen navigation={nav as never} route={{ params: { email: EMAIL } } as never} />);
    await fireEvent.changeText(view.getByLabelText('Password'), 'Secret1!'); await fireEvent.press(view.getByTestId('login-submit'));
    await fireEvent.press(await view.findByTestId(`login-coach-retry-${way}`));
    if (way === 'support') expect(nav.navigate).toHaveBeenCalledWith('SupportInbox');
    else await waitFor(() => expect(appOpens.mock.calls.length + nav.replace.mock.calls.length).toBe(1));
    await view.unmount();
  }
});
