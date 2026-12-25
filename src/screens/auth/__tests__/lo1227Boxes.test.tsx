/** LO attack: each page of point 1 before and after: what is reached on the WHOLE page, and where every part stands on the phone. */
import React from 'react';
import { Alert, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part } from '../../../testSupport/phoneScreen';
const mockApi: Record<string, jest.Mock> = Object.fromEntries(['getSignupPolicy', 'getInvitePreview', 'register', 'signupWithCode', 'login', 'selectRole'].map((n) => [n, jest.fn()]));
jest.mock('../../../services/api', () => ({ authApi: new Proxy({}, { get: (_t, name: string) => (...a: unknown[]) => (mockApi[name] ?? (() => Promise.reject(new Error('no answer'))))(...a) }) }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));
jest.mock('../../../lib/analytics', () => ({ identify: jest.fn(), track: jest.fn() }));
jest.mock('../../../utils/appleAuth', () => ({ signInWithApple: jest.fn() }));
jest.mock('../../../utils/googleAuth', () => ({ signInWithGoogle: jest.fn(), cancelGoogleSignup: jest.fn(), completeGoogleSignup: jest.fn() }));
jest.mock('../../../utils/idempotency', () => ({ ...jest.requireActual('../../../utils/idempotency'), randomUuid: () => 'feedface-0000-4000-8000-000000000000' }));
jest.mock('../../../components/AppleSignInButton', () => {
  const { Pressable } = jest.requireActual('react-native');
  return { __esModule: true, default: ({ onPress, style }: { onPress: () => void; style: object }) => <Pressable testID="apple-button" accessibilityLabel="Apple" onPress={onPress} style={[{ width: '100%', height: 48 }, style]} /> };
});
jest.mock('@expo/vector-icons', () => { const { View: Box } = jest.requireActual('react-native'); return { Ionicons: ({ size }: { size: number }) => <Box style={{ width: size, height: size }} /> }; });
import NewCreate from '../CreateAccountScreen';
import NewLogin from '../LoginScreen';
import NewRole from '../RoleSelectionScreen';
import OldCreate from '../LoBeforeCreateAccountScreen';
import OldLogin from '../LoBeforeLoginScreen';
import OldRole from '../LoBeforeRoleSelectionScreen';
import { featureFlags } from '../../../config/featureFlags';
import { rememberUnconfirmedCoachSignup } from '../../../lib/coachSignupAttempt';
import { __resetSignupPolicyCacheForTests } from '../../../lib/signupPolicy';
jest.replaceProperty(featureFlags, 'firstRunV2', true);
jest.setTimeout(300_000);
type View = Awaited<ReturnType<typeof render>>;
const EMAIL = 'jordan@example.com';
const refuse = (status: number, message: string, code?: string) => ({ response: { status, data: { message, code, request_id: 'feedface-0000-4000-8000-000000000000' } } });
let nav: Record<string, jest.Mock>;
const fresh = async () => {
  jest.clearAllMocks(); __resetSignupPolicyCacheForTests(); await AsyncStorage.clear();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  nav = { navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn(), canGoBack: jest.fn(() => true) };
  mockApi.getSignupPolicy.mockResolvedValue({ data: { invite_code_required: false, providers: ['email', 'apple', 'google'], role_choice: true } });
  mockApi.register.mockResolvedValue({ data: {} }); mockApi.selectRole.mockResolvedValue({ data: { role: 'student' } });
};
type Set = { Login: typeof NewLogin; Create: typeof NewCreate; Role: typeof NewRole };
const AFTER: Set = { Login: NewLogin, Create: NewCreate, Role: NewRole };
const BEFORE = { Login: OldLogin, Create: OldCreate, Role: OldRole } as unknown as Set;
const on = (page: React.ReactElement) => render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 375, height: 667 }, insets: { top: 20, bottom: 0, left: 0, right: 0 } }}>{page}</SafeAreaProvider>);
const signIn = async (P: Set) => {
  const view = await on(<P.Login navigation={nav as never} route={{ params: { email: EMAIL } } as never} />);
  await fireEvent.changeText(view.getByLabelText('Password'), 'Secret1!');
  await fireEvent.press(view.getByTestId('login-submit'));
  return view;
};
const signUp = async (P: Set, role = 'client') => {
  const view = await on(<P.Create navigation={nav as never} />);
  await fireEvent.press(await view.findByTestId(`role-choice-${role}`));
  await fireEvent.press(view.getByTestId('role-choice-continue'));
  await fireEvent.changeText(view.getByLabelText('Full name'), 'Jordan Reed');
  await fireEvent.changeText(view.getByLabelText('Email'), EMAIL);
  await fireEvent.changeText(view.getByLabelText('Password'), 'Secret1!');
  if (role === 'coach') await fireEvent.press(view.getByTestId('create-account-coach-terms'));
  await fireEvent.press(view.getByTestId('create-account-submit'));
  return view;
};
const inbox = async (P: Set, answer: object) => { mockApi.login.mockRejectedValue(answer); const view = await signUp(P); await fireEvent.press(await view.findByTestId('verify-check')); return view; };
const user = { id: 'u1', email: EMAIL, role: 'student' };
/** page, how a person comes to it, words that must be there, unreachable before */
const PAGES: [string, (P: Set) => Promise<View>, RegExp, string[]][] = [
  ['coach sign-up not applied', async (P) => { await rememberUnconfirmedCoachSignup('email', EMAIL); mockApi.login.mockResolvedValue({ data: { access_token: 't', refresh_token: 'r', user } }); return signIn(P); }, /^Coach sign-up was not applied to this/, ['Continue as a client', 'Contact support']],
  ['already have an account', async (P) => { const view = await on(<P.Login navigation={nav as never} />); await fireEvent.press(await view.findByTestId('apple-button')); return view; }, /^Already have an account\?$/, ['Sign in to existing account', 'Create a new account']],
  ['email not confirmed', (P) => { mockApi.login.mockRejectedValue(refuse(401, 'Email not confirmed')); return signIn(P); }, /^Your email is not confirmed yet/, ['Send a new link']],
  ['wrong password', (P) => { mockApi.login.mockRejectedValue(refuse(401, 'Invalid email or password')); return signIn(P); }, /^Invalid email or password$/, []],
  ['sign in, server fault', (P) => { mockApi.login.mockRejectedValue(refuse(500, 'x')); return signIn(P); }, /^Sign-in did not complete/, []],
  ['inbox, other password', (P) => inbox(P, refuse(401, 'Invalid email or password')), /^That email and password/, ['Log in']],
  ['inbox, server fault', (P) => inbox(P, refuse(500, 'x')), /^Sign-in after verification/, ['Contact support']],
  ['inbox, coach request not applied', (P) => { mockApi.register.mockResolvedValue({ data: { role: 'student' } }); return signUp(P, 'coach'); }, /^Coach sign-up was not applied/, []],
  ['address has an account', (P) => { mockApi.register.mockRejectedValue(refuse(409, 'Email already registered')); return signUp(P); }, /^An account with this email already/, ['Log in', 'Reset password']],
  ['same after a coach attempt', async (P) => { await rememberUnconfirmedCoachSignup('email', EMAIL); mockApi.register.mockRejectedValue(refuse(409, 'Email already registered')); return signUp(P); }, /earlier/, ['Log in', 'Contact support']],
  ['sign-up waits', (P) => { mockApi.register.mockRejectedValue(refuse(409, 'P', 'signup_pending')); return signUp(P); }, /^Check your email to finish/, ['Reset password', 'Back']],
  ['create, server fault', (P) => { mockApi.register.mockRejectedValue(refuse(500, 'x')); return signUp(P); }, /^Account creation could not be confirmed/, ['Contact support']],
  ['pairing, notice', (P) => on(<P.Role navigation={nav as never} route={{ params: { signupNotice: 'coach_request_not_applied' } } as never} />), /^Coach sign-up was not applied/, ['Contact support']],
  ['pairing, code refused', (P) => on(<P.Role navigation={nav as never} route={{ params: { inviteAttachError: 'expired' } } as never} />), /^Pair with your coach$/, []],
  ['before you continue', async (P) => { await AsyncStorage.setItem('user_data', JSON.stringify({ ...user, coach_id: 'c1' })); return on(<P.Role navigation={nav as never} route={{ params: { signupNotice: 'coach_request_not_applied' } } as never} />); }, /^Before you continue$/, ['Contact support']],
];
interface Host { type: string; props: Record<string, unknown>; children: (Host | string)[] }
const words = (h: Host): string => h.children.map((c) => (typeof c === 'string' ? c : words(c))).join('');
/** All that can be pressed on the page and stands inside an accessible element: VoiceOver never comes to it. */
function shut(h: Host, box = false): string[] {
  const p = h.props;
  const press = typeof p.onClick === 'function' || typeof p.onPress === 'function' || ['button', 'link'].includes(String(p.accessibilityRole));
  const mine = press && box ? [String(p.accessibilityLabel ?? words(h))] : [];
  return [...mine, ...h.children.flatMap((c) => (typeof c === 'string' ? [] : shut(c, box || p.accessible === true)))];
}
const said = (part: Part): string => (part.children ?? []).map((c) => (typeof c === 'string' ? c : said(c))).join('');
/** Jest's hairline is half a point, which is no whole pixel on a phone of three pixels a point; there it is a third. */
const thin = (part: Part): Part => {
  const style = Object.fromEntries(Object.entries((StyleSheet.flatten(part.props.style as object) ?? {}) as object).map(([k, v]) => [k, /^border.*Width$/.test(k) && v === StyleSheet.hairlineWidth ? 1 / 3 : v]));
  return { ...part, props: { ...part.props, style }, children: (part.children ?? []).map((c) => (typeof c === 'string' ? c : thin(c))) };
};
/** Every text and every part with a test id or a label, with its place. The count itself differs on purpose. */
const places = (view: View, width: number, height: number, fontScale: number) =>
  onPhone([thin(view.toJSON() as unknown as Part)], { width, height, fontScale, insets: { top: 20, bottom: 0, left: 0, right: 0 } })
    .filter(({ part }) => (part.type === 'Text' || part.props.testID || part.props.accessibilityLabel) && !/^(login-error|signup-error|signup-step-pill|signup-step-bars)$/.test(String(part.props.testID)))
    .map(({ part, x, y, width: w, height: h }) => `${part.type === 'Text' ? said(part).replace(/^Step (\d) of \d$/, 'Step $1') : String(part.props.testID ?? part.props.accessibilityLabel)} ${[x, y, h].map((n) => n.toFixed(2)).join(' ')}${/^Step/.test(said(part)) ? '' : ` ${w.toFixed(2)}`}`);

it.each(PAGES)('%s', async (_name, draw, there, before) => {
  const seen: Record<string, { shut: string[]; at: string[][]; asText: string }> = {};
  for (const [name, P] of [['before', BEFORE], ['after', AFTER]] as const) {
    await fresh();
    const view = await draw(P);
    await view.findByText(there);
    const at = [[375, 667], [320, 568], [390, 844]].flatMap(([w, h]) => [1, 1.3, 2].map((t) => places(view, w, h, t)));
    seen[name] = { shut: shut(view.root as unknown as Host), at, asText: '' };
    await view.unmount();
  }
  expect(seen.before.shut).toEqual(before);
  expect(seen.after.shut).toEqual([]);
  expect(seen.after.at[0].length).toBeGreaterThan(3);
  expect(seen.after.at).toEqual(seen.before.at);
});
