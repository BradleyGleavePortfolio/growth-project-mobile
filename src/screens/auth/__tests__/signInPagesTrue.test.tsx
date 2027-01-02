/**
 * SMALL-TRUTHS-2-M, on the drawn pages: what can be pressed in a box that is announced is reached by itself, and the step
 * count says how many pages really come. The pages, the stored notices, the saved join and the user cache are the real
 * ones; the server's answers, Apple and Google are stand-ins.
 */
import React from 'react';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { around, reached, type Drawn } from '../../../testSupport/voiceOver';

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

describe('a box that is announced: its words are one element, and what can be pressed in it is reached by itself', () => {
  type Box = { words: RegExp; live?: 'assertive'; testID?: string; pressed: string[]; last: string };
  /** The box, how a person comes to it; how its words begin, what can be pressed in it, and the test id of the last of that. */
  const BOXES: [string, () => Promise<View>, Box][] = [
    ['Sign in: coach sign-up was not applied', async () => {
      await rememberUnconfirmedCoachSignup('email', EMAIL);
      mockApi.login.mockResolvedValue({ data: { access_token: 't', refresh_token: 'r', user: { id: 'u1', email: EMAIL, role: 'student' } } });
      return signIn();
    }, { words: /^Coach sign-up was not applied to this account/, testID: 'login-coach-retry-notice', pressed: ['Continue as a client', 'Contact support'], last: 'login-coach-retry-support' }],
    ['Sign in: Already have an account?', async () => {
      const view = await drawSignIn();
      await fireEvent.press(await view.findByTestId('apple-button'));
      return view;
    }, { words: /^Already have an account\?/, testID: 'existing-account-confirm', pressed: ['Sign in to existing account', 'Create a new account'], last: 'existing-account-create' }],
    ['Sign in: the email is not confirmed', () => { mockApi.login.mockRejectedValue(refuse(401, 'Email not confirmed')); return signIn(); },
      { words: /^Your email is not confirmed yet/, live: 'assertive', testID: 'login-error', pressed: ['Send a new link'], last: 'login-resend-button' }],
    ['Check your inbox: another password', () => inboxAnswer(refuse(401, 'Invalid email or password')),
      { words: /^That email and password don.t match an account/, live: 'assertive', pressed: ['Log in'], last: 'verify-error-log-in' }],
    ['Check your inbox: a fault of the server', () => inboxAnswer(refuse(500, 'Internal server error')),
      { words: /^Sign-in after verification did not complete/, live: 'assertive', pressed: ['Contact support'], last: 'signup-error-support' }],
    ['Create account: the address has an account', () => refusedSignUp(refuse(409, 'Email already registered')),
      { words: /^An account with this email already exists/, live: 'assertive', testID: 'signup-issue-email_exists', pressed: ['Log in', 'Reset password'], last: 'signup-issue-reset-password' }],
    ['Create account: the same after a coach sign-up that nobody confirmed', async () => {
      await rememberUnconfirmedCoachSignup('email', EMAIL);
      return refusedSignUp(refuse(409, 'Email already registered'));
    }, { words: /earlier/, live: 'assertive', testID: 'signup-issue-email_exists_after_coach', pressed: ['Log in', 'Contact support'], last: 'signup-issue-support' }],
    ['Create account: a sign-up that waits for its link', () => refusedSignUp(refuse(409, 'Pending', 'signup_pending')),
      { words: /^Check your email to finish signing up/, live: 'assertive', testID: 'signup-issue-signup_pending', pressed: ['Reset password', 'Back'], last: 'signup-issue-back' }],
    ['Create account: a fault of the server', () => refusedSignUp(refuse(500, 'Internal server error')),
      { words: /^Account creation could not be confirmed/, live: 'assertive', pressed: ['Contact support'], last: 'signup-error-support' }],
    ['Pair with your coach: the notice of the sign-up', () => render(<RoleSelectionScreen navigation={nav as never} route={{ params: { signupNotice: 'coach_request_not_applied' } } as never} />),
      { words: /^Coach sign-up was not applied to this account/, testID: 'signup-role-notice', pressed: ['Contact support'], last: 'signup-role-notice-support' }],
  ];

  it.each(BOXES)('%s', async (_name, draw, { words, live, testID, pressed, last }) => {
    const view = await draw();
    const box = around((await view.findByText(words)) as unknown as Drawn, view.getByTestId(last) as unknown as Drawn);
    const all = reached(box);
    expect(all.map((e) => e.says)).toEqual([expect.stringMatching(words), ...pressed]);
    expect([all[0].role, all[0].live]).toEqual(['alert', live]);
    if (testID) expect(reached(view.getByTestId(testID) as unknown as Drawn)).toEqual(all); // the test id stays on the box
  });
});

describe('the step count on Check your inbox says what comes after it', () => {
  const JOIN = {
    status: 'checkout_required', grant_mode: 'none', code: 'GP-TEST1', coach: { id: 'c1', first_name: 'Sam' },
    package: { id: 'p1', name: 'Monthly', amount_cents: 100, currency: 'usd', billing_type: 'recurring', interval: 'month', interval_count: 1, recurring_amount_cents: null, recurring_interval: null, recurring_interval_count: null, trial_days: 0, is_free: false },
  };
  type Path = { link?: true; asksCode?: true; noRole?: true; pick?: 'client' | 'coach'; code?: true; answer?: object; user?: object };
  const PAIRED = { coach_id: 'c1' };
  /** Who; the count of the role question (once picked), the account and the inbox; is there a page after it? */
  const PATHS: [string, Path, [string | null, string, string], boolean][] = [
    ['a client without a code', { pick: 'client' }, ['1 of 4', '2 of 4', '3 of 4'], true],
    ['a client whose typed code was taken', { pick: 'client', code: true, user: PAIRED }, ['1 of 4', '2 of 4', '3 of 3'], false],
    ['a client whose paid code was taken', { pick: 'client', code: true, answer: { user_id: 'u1', invite_attached: false, invite_join: JOIN } }, ['1 of 4', '2 of 4', '3 of 3'], false],
    ['a client whose code was not taken', { pick: 'client', code: true, answer: { invite_attached: false, invite_attach_error: 'expired' } }, ['1 of 4', '2 of 4', '3 of 4'], true],
    ['a coach', { pick: 'coach', answer: { role: 'coach' }, user: { role: 'coach' } }, ['1 of 3', '2 of 3', '3 of 3'], false],
    ['a coach whose request was not applied', { pick: 'coach', answer: { role: 'student' } }, ['1 of 3', '2 of 3', '3 of 4'], true],
    ['from a link with a code', { link: true, user: PAIRED }, [null, '1 of 2', '2 of 2'], false],
    ['from a link whose code was not taken', { link: true, answer: { invite_attached: false } }, [null, '1 of 2', '2 of 3'], true],
    ['no role question, no code', { noRole: true }, [null, '1 of 3', '2 of 3'], true],
    ['no role question, a typed code that was taken', { noRole: true, code: true, user: PAIRED }, [null, '1 of 3', '2 of 2'], false],
    ['the policy asks for a code', { asksCode: true, pick: 'client', code: true, user: PAIRED }, ['1 of 3', '2 of 3', '3 of 3'], false],
    ['the policy asks for a code and not for the role', { asksCode: true, noRole: true, code: true, user: PAIRED }, [null, '1 of 2', '2 of 2'], false],
  ];
  const count = (view: View) => {
    const pill = (view.getByTestId('signup-step-pill') as unknown as Drawn).children[0] as Drawn;
    const said = pill.children.join('');
    expect(view.getByTestId('signup-step-bars', { includeHiddenElements: true }).children).toHaveLength(Number(said.slice(-1)));
    return said.replace(/^(Account, step|Step) /, '');
  };

  it.each(PATHS)('%s', async (_name, path, [role, account, inbox], more) => {
    mockApi.getSignupPolicy.mockResolvedValue({ data: { invite_code_required: !!path.asksCode, providers: ['email'], role_choice: !path.noRole } });
    const answer = { data: path.answer ?? {} };
    mockApi.register.mockResolvedValue(answer);
    mockApi.signupWithCode.mockResolvedValue(answer);
    mockApi.login.mockResolvedValue({ data: { access_token: 't', refresh_token: 'r', user: { id: 'u1', email: EMAIL, role: 'student', coach_id: null, ...path.user } } });
    const view = await render(<CreateAccountScreen navigation={nav as never} route={path.link ? { params: { invite_code: 'GP-TEST1' } } : undefined} />);
    if (path.pick) {
      await view.findByTestId('role-choice-continue');
      // Nobody has picked yet: a count only when both paths are as long (COACH-MENDS-M).
      if (path.asksCode) expect(count(view)).toBe('1 of 3');
      else expect(view.queryByTestId('signup-step-pill')).toBeNull();
      await fireEvent.press(view.getByTestId(`role-choice-${path.pick}`));
      expect(count(view)).toBe(role);
      await fireEvent.press(view.getByTestId('role-choice-continue'));
    }
    await view.findByTestId('create-account-register');
    expect(count(view)).toBe(account);
    if (path.code) {
      const closed = view.queryByTestId('invite-code-open'); // open from the start when the rules ask for a code
      if (closed) await fireEvent.press(closed);
      await fireEvent.changeText(view.getByTestId('invite-code-input'), 'GP-TEST1');
    }
    expect(count(view)).toBe(account); // it never changes while a code is typed
    await fillAndSend(view);
    await view.findByTestId('create-account-verify');
    expect(count(view)).toBe(inbox);
    const [at, of] = inbox.split(' of ').map(Number);
    expect(of - at).toBe(more ? 1 : 0);

    // The page that really comes: the pairing page, or the app.
    await fireEvent.press(view.getByTestId('verify-check'));
    await waitFor(() => expect(nav.replace.mock.calls.length + appOpens.mock.calls.length).toBeGreaterThan(0));
    const [to] = nav.replace.mock.calls;
    await cleanup();
    if (to) {
      const next = await render(<RoleSelectionScreen navigation={nav as never} route={{ params: to[1] } as never} />);
      if (more) expect(await next.findByText('Pair with your coach')).toBeTruthy();
      else await waitFor(() => expect(appOpens).toHaveBeenCalledTimes(1));
    }
    expect(appOpens).toHaveBeenCalledTimes(more ? 0 : 1);
  });

  it('a coach who goes back and picks client is counted as a client', async () => {
    const view = await render(<CreateAccountScreen navigation={nav as never} />);
    await fireEvent.press(await view.findByTestId('role-choice-coach'));
    await fireEvent.press(view.getByTestId('role-choice-continue'));
    expect(count(view)).toBe('2 of 3');
    await fireEvent.press(view.getByLabelText('Back'));
    expect(count(view)).toBe('1 of 3');
    await fireEvent.press(view.getByTestId('role-choice-client'));
    expect(count(view)).toBe('1 of 4');
    await fireEvent.press(view.getByTestId('role-choice-continue'));
    expect(count(view)).toBe('2 of 4');
  });

  it('a coach who opens the other form with its link is counted as a client at once', async () => {
    const view = await render(<CreateAccountScreen navigation={nav as never} />);
    await fireEvent.press(await view.findByTestId('role-choice-coach'));
    await fireEvent.press(view.getByTestId('role-choice-continue'));
    await fireEvent.press(view.getByTestId('role-choice-change'));
    expect(count(view)).toBe('2 of 4');
  });
});

// SMALL-TRUTHS-3-M, 9: the answer to the last press stands alone.
describe('Create account: a mistyped address after another answer', () => {
  it.each([
    ['the address has an account', refuse(409, 'Email already registered'), 'signup-issue-email_exists'],
    ['a fault of the server', refuse(500, 'x'), 'signup-error-support'],
  ])('%s', async (_name, answer, old) => {
    mockApi.register.mockRejectedValue(answer);
    const view = await signUp();
    await view.findByTestId(old);
    await fireEvent.changeText(view.getByLabelText('Email'), 'jordan@example');
    await fireEvent.press(view.getByTestId('create-account-submit'));
    expect(await view.findByText('Enter a valid email address.')).toBeTruthy();
    expect(view.queryByTestId(old)).toBeNull();
  });
});

// FIRST-WEEK-M: one try tells all that a password still needs.
describe('Create account: a password that is too weak', () => {
  it.each([
    ['garden', 'at least 8 characters, 1 uppercase letter, 1 number and 1 special character, such as # or ?'],
    ['garden62', '1 uppercase letter and 1 special character, such as # or ?'],
    ['Gardening', '1 number and 1 special character, such as # or ?'],
    ['Garden6?', null],
    ['garden6?', '1 uppercase letter'],
  ])('%s', async (password, needs) => {
    mockApi.register.mockRejectedValue(refuse(409, 'Email already registered'));
    const view = await signUp();
    await view.findByTestId('signup-issue-email_exists');
    mockApi.register.mockClear();
    await fireEvent.changeText(view.getByLabelText('Password'), password);
    await fireEvent.press(view.getByTestId('create-account-submit'));
    if (needs) expect(await view.findByText(`Password needs ${needs}.`)).toBeTruthy();
    else await waitFor(() => expect(mockApi.register).toHaveBeenCalledTimes(1));
    expect(mockApi.register).toHaveBeenCalledTimes(needs ? 0 : 1);
  });
});

// Round 1 of growth-project-mobile#1234: the same, whatever the form refuses and whichever button was pressed.
describe('Create account: the older answer goes away with the next press', () => {
  const old = 'signup-issue-email_exists';
  it.each<[string, string, string, string]>([
    ['another address and a password that is too weak', 'Password', 'short', 'Password needs at least 8 characters, 1 uppercase letter, 1 number and 1 special character, such as # or ?.'],
    ['another address and no name', 'Full name', '', 'Please complete the required fields'],
  ])('%s', async (_name, box, text, says) => {
    mockApi.register.mockRejectedValue(refuse(409, 'Email already registered'));
    const view = await signUp();
    await view.findByTestId(old);
    await fireEvent.changeText(view.getByLabelText('Email'), 'jordan.reed@example.com');
    await fireEvent.changeText(view.getByLabelText(box), text);
    await fireEvent.press(view.getByTestId('create-account-submit'));
    expect(await view.findByText(says)).toBeTruthy();
    expect(view.queryByTestId(old)).toBeNull();
  });
  it.each<[string, (view: View) => Parameters<typeof fireEvent.press>[0], string]>([
    ['Create account', (view) => view.getByTestId('create-account-submit'), 'An invite code from your coach is required to join.'],
    ['Apple', (view) => view.getByTestId('apple-button'), 'Enter your coach invite code before continuing with Apple.'],
    ['Google', (view) => view.getByLabelText('Continue with Google'), 'Enter your coach invite code before continuing with Google.'],
  ])('%s without the code that is asked for', async (_name, button, says) => {
    mockApi.getSignupPolicy.mockResolvedValue({ data: { invite_code_required: true, providers: ['email', 'apple', 'google'], role_choice: false } });
    mockApi.signupWithCode.mockRejectedValue(refuse(409, 'Email already registered'));
    const view = await render(<CreateAccountScreen navigation={nav as never} />);
    await fireEvent.changeText(await view.findByTestId('invite-code-input'), 'GP-TEST1');
    await fillAndSend(view);
    await view.findByTestId(old);
    await fireEvent.changeText(view.getByTestId('invite-code-input'), '');
    await fireEvent.press(button(view));
    expect(await view.findByText(says)).toBeTruthy();
    expect(view.queryByTestId(old)).toBeNull();
  });
});
