/** LO attack: the count against what comes, off the straight road; old answers beside new ones. */
import React from 'react';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
const mockApi: Record<string, jest.Mock> = Object.fromEntries(['getSignupPolicy', 'getInvitePreview', 'register', 'signupWithCode', 'login', 'selectRole', 'forgotPassword'].map((n) => [n, jest.fn()]));
jest.mock('../../../services/api', () => ({ authApi: new Proxy({}, { get: (_t, name: string) => (...a: unknown[]) => (mockApi[name] ?? (() => Promise.reject(new Error('no answer'))))(...a) }) }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));
jest.mock('../../../lib/analytics', () => ({ identify: jest.fn(), track: jest.fn() }));
jest.mock('../../../utils/appleAuth', () => ({ signInWithApple: jest.fn(), isAppleAuthAvailable: async () => true }));
jest.mock('../../../utils/googleAuth', () => ({ signInWithGoogle: jest.fn(), cancelGoogleSignup: jest.fn(), completeGoogleSignup: jest.fn() }));
import CreateAccountScreen from '../CreateAccountScreen';
import OldCreate from '../LoBeforeCreateAccountScreen';
import OldLogin from '../LoBeforeLoginScreen';
import OldForgot from '../LoBeforeForgotPasswordScreen';
import OldReset from '../LoBeforeResetPasswordScreen';
import ForgotPasswordScreen from '../ForgotPasswordScreen';
import ResetPasswordScreen from '../ResetPasswordScreen';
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

const r = (status: number, message: unknown) => ({ response: { status, data: { message } } });
it('main too: the join link on the inbox page', async () => {
  const Old = OldCreate as unknown as typeof CreateAccountScreen;
  const view = await render(<Old navigation={nav as never} route={{ params: undefined } as never} />);
  await pick(view, 'client'); await send(view); await view.findByTestId('create-account-verify');
  await view.rerender(<Old navigation={nav as never} route={{ params: { invite_code: 'GP-LINK1' } }} />);
  await waitFor(() => expect(mockApi.getInvitePreview).toHaveBeenCalled());
  const got = await honest(view); expect(got).toEqual({ c: 'Step 2 of 2', says: 0, comes: 1 });
});
it('main too: the box of the last address goes away when a mistyped one is sent', async () => {
  const Old = OldCreate as unknown as typeof CreateAccountScreen;
  const view = await render(<Old navigation={nav as never} />);
  mockApi.register.mockRejectedValue(r(409, 'Email already registered'));
  await pick(view, 'client'); await send(view); await view.findByTestId('signup-issue-email_exists');
  mockApi.register.mockRejectedValue(r(400, ['email must be an email']));
  await fireEvent.changeText(view.getByLabelText('Email'), 'jordan@example'); await fireEvent.press(view.getByTestId('create-account-submit'));
  await view.findByText('Enter a valid email address.');
  expect(view.queryByText('An account with this email already exists.')).toBeNull();
});
const GENERIC = 'Could not send reset email. Please try again.';
it.each<[string, unknown, string]>([
  ['400 list', r(400, ['email must be an email']), 'Enter a valid email address.'], ['422 list', r(422, ['email must be an email']), 'Enter a valid email address.'],
  ['400 other', r(400, 'nope'), GENERIC], ['401', r(401, 'x'), GENERIC], ['403', r(403, 'x'), GENERIC], ['409', r(409, 'Email already registered'), GENERIC],
  ['400 about a code', r(400, 'invite code expired'), GENERIC], ['400 about a password', r(400, 'password is weak'), GENERIC],
  ['429', r(429, 'Too many attempts. Please wait before trying again.'), 'Too many attempts. Try again in a moment.'], ['500', r(500, 'Internal server error'), GENERIC], ['503', r(503, 'x'), GENERIC],
  ['no answer', new Error('Cannot reach server. Please check your connection and try again.'), 'The server could not be reached. Check your connection and try again.'], ['a fault without words', {}, GENERIC],
])('Reset password, %s', async (_n, answer, wordsNow) => {
  mockApi.forgotPassword.mockRejectedValue(answer);
  const view = await render(<ForgotPasswordScreen navigation={nav as never} />);
  await fireEvent.changeText(view.getByLabelText('Email'), EMAIL); await fireEvent.press(view.getByTestId('forgot-send'));
  expect((await view.findByTestId('forgot-error')).children).toEqual([wordsNow]);
});
const bare = (n: unknown): unknown => (typeof n === 'string' || !n ? n : Array.isArray(n) ? n.map(bare) : { t: (n as { type: string }).type, s: JSON.stringify((n as { props: { style?: unknown } }).props.style ?? null), a: (n as { props: Record<string, unknown> }).props.accessible, w: (n as { props: Record<string, unknown> }).props.accessibilityLabel, c: bare((n as { children: unknown }).children) });
it('the old layouts, switch off: drawn as on main, no count', async () => {
  jest.replaceProperty(featureFlags, 'firstRunV2', false);
  try {
    for (const [Now, Was] of [[LoginScreen, OldLogin], [ForgotPasswordScreen, OldForgot], [ResetPasswordScreen, OldReset], [CreateAccountScreen, OldCreate]] as unknown as [React.ComponentType<object>, React.ComponentType<object>][]) {
      const trees: unknown[] = [];
      for (const P of [Now, Was]) { const v = await render(<P {...{ navigation: nav, route: { params: { access_token: 'a', refresh_token: 'b' } } }} />); await waitFor(() => expect(v.toJSON()).toBeTruthy()); await new Promise((d) => setTimeout(d, 30)); expect(v.queryByTestId('signup-step-pill')).toBeNull(); trees.push(bare(v.toJSON())); await v.unmount(); }
      expect(trees[0]).toEqual(trees[1]);
    }
  } finally { jest.replaceProperty(featureFlags, 'firstRunV2', true); }
});
