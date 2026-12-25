/** LS seat: the ten boxes of point 1 laid out by the phone's own engine, main's pages against this change, part for part. */
import React from 'react';
import { Alert, Platform, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part } from '../../../testSupport/phoneScreen';

const mockApi: Record<string, jest.Mock> = Object.fromEntries(['getSignupPolicy', 'getInvitePreview', 'register', 'signupWithCode', 'login', 'selectRole', 'forgotPassword'].map((n) => [n, jest.fn()]));
jest.mock('../../../services/api', () => ({ authApi: new Proxy({}, { get: (_t, name: string) => (...a: unknown[]) => (mockApi[name] ?? (() => Promise.reject(new Error('no answer'))))(...a) }) }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));
jest.mock('../../../lib/analytics', () => ({ identify: jest.fn(), track: jest.fn() }));
jest.mock('../../../utils/idempotency', () => ({ ...jest.requireActual('../../../utils/idempotency'), randomUuid: () => 'feedface-0000-4000-8000-000000000000' }));
jest.mock('../../../utils/googleAuth', () => ({ signInWithGoogle: jest.fn(), cancelGoogleSignup: jest.fn(), completeGoogleSignup: jest.fn() }));
jest.mock('../../../utils/appleAuth', () => ({ signInWithApple: jest.fn() }));
jest.mock('../../../components/AppleSignInButton', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { __esModule: true, default: ({ style, onPress }: { style: object; onPress: () => void }) => <Box testID="apple-button" onStartShouldSetResponder={() => true} onClick={onPress} style={[{ width: '100%', height: 48 }, style]} /> };
});
jest.mock('@expo/vector-icons', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Ionicons: ({ size, style }: { size: number; style: object }) => <Box style={[{ width: size, height: size }, style]} /> };
});

import * as HeadCreate from '../CreateAccountScreen';
import * as HeadLogin from '../LoginScreen';
import * as HeadRole from '../RoleSelectionScreen';
import * as HeadForgot from '../ForgotPasswordScreen';
import * as HeadReset from '../ResetPasswordScreen';
import * as MainCreate from '../../authmain/CreateAccountScreen';
import * as MainLogin from '../../authmain/LoginScreen';
import * as MainRole from '../../authmain/RoleSelectionScreen';
import * as MainForgot from '../../authmain/ForgotPasswordScreen';
import * as MainReset from '../../authmain/ResetPasswordScreen';
import { featureFlags } from '../../../config/featureFlags';
import { rememberUnconfirmedCoachSignup } from '../../../lib/coachSignupAttempt';
import { __resetSignupPolicyCacheForTests } from '../../../lib/signupPolicy';

jest.replaceProperty(featureFlags, 'firstRunV2', true);
jest.setTimeout(600_000);
const SIDES = {
  main: { Create: MainCreate.default, Login: MainLogin.default, Role: MainRole.default, Forgot: MainForgot.default, Reset: MainReset.default },
  head: { Create: HeadCreate.default, Login: HeadLogin.default, Role: HeadRole.default, Forgot: HeadForgot.default, Reset: HeadReset.default },
};
type Pages = (typeof SIDES)['head'];
type View = Awaited<ReturnType<typeof render>>;
const PHONES = {
  '375 by 667': { os: 'ios', width: 375, height: 667, top: 20, bottom: 0 },
  '320 by 568': { os: 'ios', width: 320, height: 568, top: 20, bottom: 0 },
  '390 by 844': { os: 'ios', width: 390, height: 844, top: 47, bottom: 34 },
  'Android 360 by 640': { os: 'android', width: 360, height: 640, top: 24, bottom: 48 },
};
const EMAIL = 'jordan@example.com';
const refuse = (status: number, message: string, code?: string) => ({ response: { status, data: { message, code } } });
const nav = () => ({ navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn(), canGoBack: () => true }) as never;
let phone: (typeof PHONES)[keyof typeof PHONES];
const draw = (page: React.ReactElement) => render(
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: phone.width, height: phone.height }, insets: { top: phone.top, bottom: phone.bottom, left: 0, right: 0 } }}>{page}</SafeAreaProvider>,
);
const settle = () => act(async () => { await new Promise((done) => setTimeout(done, 15)); });
async function signIn(p: Pages) {
  const { Login } = p;
  const view = await draw(<Login navigation={nav()} route={{ params: { email: EMAIL } } as never} />);
  await fireEvent.changeText(view.getByLabelText('Password'), 'Secret1!');
  await fireEvent.press(view.getByTestId('login-submit'));
  return view;
}
async function signUp(p: Pages) {
  const { Create } = p;
  const view = await draw(<Create navigation={nav()} />);
  await fireEvent.press(await view.findByTestId('role-choice-client'));
  await fireEvent.press(view.getByTestId('role-choice-continue'));
  await fireEvent.changeText(view.getByLabelText('Full name'), 'Jordan Reed');
  await fireEvent.changeText(view.getByLabelText('Email'), EMAIL);
  await fireEvent.changeText(view.getByLabelText('Password'), 'Secret1!');
  await fireEvent.press(view.getByTestId('create-account-submit'));
  return view;
}
const inbox = async (p: Pages, answer: object) => {
  mockApi.login.mockRejectedValue(answer);
  const view = await signUp(p);
  await fireEvent.press(await view.findByTestId('verify-check'));
  return view;
};
async function tooShort(p: Pages) {
  const { Reset } = p;
  const params = { access_token: 'a', refresh_token: 'r' };
  const view = await draw(<Reset navigation={nav()} route={{ params } as never} />);
  await fireEvent.changeText(view.getByLabelText('New password'), 'a');
  await fireEvent.press(view.getByTestId('reset-submit'));
  return view;
}
const STATES: Record<string, (p: Pages) => Promise<View>> = {
  'coach sign-up was not applied': async (p) => {
    await rememberUnconfirmedCoachSignup('email', EMAIL);
    mockApi.login.mockResolvedValue({ data: { access_token: 't', refresh_token: 'r', user: { id: 'u1', email: EMAIL, role: 'student' } } });
    return signIn(p);
  },
  'already have an account': async (p) => {
    const { Login } = p;
    const view = await draw(<Login navigation={nav()} route={{ params: { email: EMAIL } } as never} />);
    await fireEvent.press(await view.findByLabelText('Continue with Google'));
    return view;
  },
  'sign in, wrong password': (p) => { mockApi.login.mockRejectedValue(refuse(401, 'Invalid email or password')); return signIn(p); },
  'sign in, not confirmed': (p) => { mockApi.login.mockRejectedValue(refuse(401, 'Email not confirmed')); return signIn(p); },
  'sign in, server fault': (p) => { mockApi.login.mockRejectedValue(refuse(500, 'x')); return signIn(p); },
  'inbox, another password': (p) => inbox(p, refuse(401, 'Invalid email or password')),
  'inbox, server fault': (p) => inbox(p, refuse(500, 'x')),
  'create, exists': (p) => { mockApi.register.mockRejectedValue(refuse(409, 'Email already registered')); return signUp(p); },
  'create, exists after a coach try': async (p) => { await rememberUnconfirmedCoachSignup('email', EMAIL); mockApi.register.mockRejectedValue(refuse(409, 'Email already registered')); return signUp(p); },
  'create, pending': (p) => { mockApi.register.mockRejectedValue(refuse(409, 'x', 'signup_pending')); return signUp(p); },
  'create, server fault': (p) => { mockApi.register.mockRejectedValue(refuse(500, 'x')); return signUp(p); },
  'pair, the notice': (p) => draw(<p.Role navigation={nav()} route={{ params: { signupNotice: 'coach_request_not_applied' } } as never} />),
  'reset password, sent': async (p) => { const v = await draw(<p.Forgot navigation={nav()} />); await fireEvent.changeText(v.getByLabelText('Email'), EMAIL); await fireEvent.press(v.getByTestId('forgot-send')); return v; },
  'reset password, mistyped': async (p) => { const v = await draw(<p.Forgot navigation={nav()} />); await fireEvent.changeText(v.getByLabelText('Email'), 'jane@gmail'); await fireEvent.press(v.getByTestId('forgot-send')); return v; },
  'set a new password': (p) => tooShort(p),
};
const said = (part: Part): string => (part.children ?? []).map((c) => (typeof c === 'string' ? c : said(c))).join('');
/** Every text, every part that is painted and every part that has an id or can be pressed, with its place. */
const laid = (view: View, fontScale: number) => onPhone([view.toJSON() as unknown as Part], { ...phone, fontScale, insets: { top: phone.top, bottom: phone.bottom, left: 0, right: 0 } }).flatMap((p) => {
  const look = (StyleSheet.flatten(p.part.props.style as never) ?? {}) as Record<string, unknown>;
  const painted = Object.keys(look).some((k) => /^border.*Width$|^backgroundColor$/.test(k));
  const id = String(p.part.props.testID ?? '');
  const text = p.part.type === 'Text' ? said(p.part) : '';
  if (/^Step \d of \d$/.test(text) || /^signup-step/.test(id) || (painted && p.height === 4)) return []; // the count, which is to change
  if (!text && !painted && /^(signup|forgot|reset)-error$/.test(id)) return [];
  if (!text && !painted && !id && !p.part.props.accessibilityRole) return [];
  if (!text && !painted && !id && p.part.props.accessibilityRole === 'alert') return []; // the new element around two lines of words
  const at = [p.x, p.y, p.width, p.height].map((n) => Math.round(n * 100) / 100).join(' ');
  return [`${text || (painted ? 'painted' : id) || String(p.part.props.accessibilityLabel ?? 'painted')} @ ${at}`];
});
const realOS = Platform.OS;
beforeEach(() => { jest.spyOn(Alert, 'alert').mockImplementation(() => undefined); });
afterEach(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS }); });

async function drawn(state: string, side: 'main' | 'head'): Promise<string[][]> {
  __resetSignupPolicyCacheForTests();
  await AsyncStorage.clear();
  Object.values(mockApi).forEach((m) => m.mockReset());
  mockApi.getSignupPolicy.mockResolvedValue({ data: { invite_code_required: false, providers: ['email', 'apple', 'google'], role_choice: true } });
  mockApi.register.mockResolvedValue({ data: {} });
  mockApi.forgotPassword.mockResolvedValue({ data: {} });
  const view = await STATES[state](SIDES[side] as Pages);
  await settle();
  const all = [1, 1.3, 2].map((text) => laid(view, text));
  await view.unmount();
  return all;
}
const split = (w: string) => { const at = w.lastIndexOf(' @ '); return { name: w.slice(0, at), nums: w.slice(at + 3).split(' ').map(Number) }; };
let most = 0;
const difference = (name: string, main: string[][], head: string[][]) => [1, 1.3, 2].flatMap((text, i) => {
  const [was, is] = [main[i].map(split), head[i].map(split)];
  if (was.length < 6 || was.length !== is.length) return [`${name} ${text}: ${was.length} parts on main, ${is.length} at head`];
  return was.flatMap((w, k) => {
    const far = Math.max(...w.nums.map((n, j) => Math.abs(n - is[k].nums[j])));
    most = Math.max(most, far);
    return w.name !== is[k].name || far > 0.34 ? [`${name} ${text}: ${w.name} ${w.nums} | ${is[k].name} ${is[k].nums}`] : [];
  });
});
afterAll(() => { console.log(`MOST ${most}`); });
const CASES = Object.keys(STATES).flatMap((state) => Object.keys(PHONES).map((name) => [state, name] as [string, keyof typeof PHONES]));
it.each(CASES)('%s, %s: nothing drawn moved, at three text sizes', async (state, name) => {
  phone = PHONES[name];
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => phone.os });
  const main = await drawn(state, 'main');
  const head = await drawn(state, 'head');
  expect(difference(name, main, head)).toEqual([]);
});
