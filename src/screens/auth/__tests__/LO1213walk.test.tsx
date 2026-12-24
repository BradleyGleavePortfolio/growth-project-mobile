/** LO lens, growth-project-mobile#1213: the sign-up walked with the real pages, from Create account to Home, on the tree joined with main. */
import React from 'react';
import { Alert, Dimensions, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

const mockSay = { policy: jest.fn(), preview: jest.fn(), withCode: jest.fn(), register: jest.fn(), login: jest.fn(), google: jest.fn(), apple: jest.fn(), me: jest.fn(), selectRole: jest.fn(), attach: jest.fn() };
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { post: (url: string, body: unknown) => (url === '/auth/apple' ? mockSay.apple(body) : Promise.reject(new Error(url))) },
  authApi: {
    getSignupPolicy: () => mockSay.policy(), getInvitePreview: (c: string) => mockSay.preview(c), signupWithCode: (b: unknown) => mockSay.withCode(b),
    register: (b: unknown) => mockSay.register(b), login: (b: unknown) => mockSay.login(b), googleAuth: (...a: unknown[]) => mockSay.google(...a),
    me: () => mockSay.me(), selectRole: (...a: unknown[]) => mockSay.selectRole(...a), attachInviteCode: (...a: unknown[]) => mockSay.attach(...a), resendVerification: jest.fn(),
  },
}));
jest.mock('expo-auth-session', () => ({ makeRedirectUri: () => 'tgp://auth/callback' }));
jest.mock('expo-web-browser', () => ({ maybeCompleteAuthSession: jest.fn(), openAuthSessionAsync: jest.fn(async () => ({ type: 'success', url: 'tgp://auth/callback#access_token=tok&refresh_token=ref' })) }));
jest.mock('@supabase/supabase-js', () => ({ createClient: () => ({ auth: { setSession: async () => ({ data: { user: { id: 'supa-1', email: 'ada.mail.test', user_metadata: {} } }, error: null }) } }) }));
jest.mock('expo-apple-authentication', () => ({ AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 }, isAvailableAsync: async () => true, signInAsync: async () => ({ identityToken: 'a.b.c', user: 'apple-1', fullName: null, email: null }) }));
jest.mock('../../../components/AppleSignInButton', () => {
  const { Pressable } = jest.requireActual('react-native');
  return { __esModule: true, default: ({ onPress }: { onPress: () => void }) => <Pressable testID="apple-button" onPress={onPress} /> };
});
const mockTokens = new Map<string, string>();
jest.mock('../../../services/secureStorage', () => ({ secureStorage: { setItem: async (k: string, v: string) => void mockTokens.set(k, v), getItem: async (k: string) => mockTokens.get(k) ?? null, removeItem: async (k: string) => void mockTokens.delete(k) } }));
jest.mock('../../../services/queryClient', () => ({ purgePersistedQueryCacheForAllUsers: jest.fn(async () => undefined) }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));
jest.mock('../../../lib/analytics', () => ({ ...jest.requireActual('../../../lib/analytics'), track: jest.fn(), identify: jest.fn() }));
jest.mock('@expo/vector-icons', () => {
  const R = jest.requireActual('react');
  const { View: V } = jest.requireActual('react-native');
  const Ionicons = ({ name, size }: { name: string; size: number }) => R.createElement(V, { testID: `icon-${name}`, style: { width: size, height: size } });
  Ionicons.glyphMap = {};
  return { Ionicons, FontAwesome: Ionicons, MaterialIcons: Ionicons, Feather: Ionicons };
});
jest.mock('../../join/JoinPackageScreen', () => {
  const { Text: T } = jest.requireActual('react-native');
  return { __esModule: true, default: ({ join, onClose, resumed }: { join: { package: { name: string }; coach: { first_name: string } }; onClose: () => void; resumed?: boolean }) => <T testID="package-page" accessibilityHint={resumed ? 'resumed' : 'fresh'} onPress={onClose}>{`${join.coach.first_name}: ${join.package.name}`}</T> };
});

import { authEvents } from '../../../utils/authEvents';
import FinishJoining from '../../../components/join/FinishJoining';
import JoinPackageHost from '../../../components/join/JoinPackageHost';
import { clearPendingJoin, presentJoinFrom, takePresentedJoin } from '../../../lib/joinPackage';
import { resetCoachSharingNoticeForTests } from '../../../lib/coachSharingNotice';
import { __resetSignupPolicyCacheForTests } from '../../../lib/signupPolicy';
import { clearUserCache, readUserCache, setUserCache } from '../../../lib/userCache';
import { onPhone, type Part } from '../../../testSupport/phoneScreen';
import { lightTokens } from '../../../theme/tokens';
import CreateAccountScreen from '../CreateAccountScreen';
import New from '../RoleSelectionScreen';
import OfMain from '../RoleSelectionScreenOfMain';

jest.setTimeout(120000);
const pkg = { id: 'pkg-1', name: 'Strength coaching', amount_cents: 4900, currency: 'usd', billing_type: 'recurring', interval: 'month', interval_count: 1, recurring_amount_cents: null, recurring_interval: null, recurring_interval_count: null, trial_days: 0, is_free: false };
const PAID = { status: 'checkout_required', grant_mode: 'none', package: pkg, coach: { id: 'coach-1', first_name: 'Sam' }, code: 'GP-TEST1' };
const GIVEN = (grant_mode: 'free' | 'prepaid') => ({ ...PAID, status: 'granted', grant_mode });
const who = (id: string, coach_id: string | null = null) => ({ id, email: 'ada.mail.test', name: 'Ada', role: 'student', coach_id, profile: null });
type Kind = 'paid' | 'free' | 'prepaid' | 'refused' | 'none';
type Way = 'email' | 'Google' | 'Apple';
/** What the server answers (auth.service.ts at 3f0a73fa): the sign-up, then the sign-in after the inbox. */
function server(kind: Kind, id = 'client-A') {
  const coach = kind === 'free' || kind === 'prepaid' ? 'coach-1' : null;
  const join = kind === 'paid' ? { invite_attached: false, invite_join: PAID } : coach ? { invite_attached: true, invite_join: GIVEN(kind as 'free') } : kind === 'refused' ? { invite_attached: false, invite_attach_error: 'max_uses_reached' } : { invite_attached: false };
  mockSay.withCode.mockResolvedValue({ data: { requires_verification: true, user_id: id, email: 'ada.mail.test', role: 'student', ...join } });
  mockSay.register.mockResolvedValue({ data: { requires_verification: true, user_id: id, role: 'student' } });
  mockSay.login.mockResolvedValue({ data: { access_token: 't', refresh_token: 'r', user: who(id, coach) } });
  mockSay.google.mockResolvedValue({ data: { access_token: 't', is_new_user: true, ...join, user: who(id, coach) } });
  mockSay.apple.mockResolvedValue({ data: { access_token: 't', refresh_token: 'r', is_new_user: true, ...join, user: who(id, coach) } });
  mockSay.me.mockResolvedValue({ data: who(id, coach) });
}
const wait = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
let entered: number;
let off: () => void;
beforeEach(async () => {
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  Object.values(mockSay).forEach((m) => m.mockReset());
  mockSay.policy.mockResolvedValue({ data: { invite_code_required: false, providers: ['email', 'google', 'apple'] } });
  mockSay.preview.mockResolvedValue({ data: { valid: true, coach_name: 'Sam Carter' } });
  mockSay.selectRole.mockResolvedValue({ data: { role: 'student' } });
  mockTokens.clear(); takePresentedJoin(); __resetSignupPolicyCacheForTests(); resetCoachSharingNoticeForTests();
  await clearUserCache(); await clearPendingJoin(); await AsyncStorage.clear();
  entered = 0;
  off = authEvents.onAuthChange(() => { entered += 1; });
});
afterEach(() => { off(); jest.restoreAllMocks(); });

/** Create account, typed code or from a link, up to where it hands the client to the role step. */
async function signUp(way: Way, code: string, from: 'link' | 'typed') {
  const nav = { replace: jest.fn(), navigate: jest.fn() };
  const view = await render(<CreateAccountScreen navigation={nav as never} route={{ key: 'c', name: 'CreateAccount', params: from === 'link' ? { invite_code: code } : undefined } as never} />);
  await wait();
  if (from === 'typed' && code) {
    if (!view.queryByTestId('invite-code-input')) { const more = view.queryByText(/invite code/i); if (more) await fireEvent.press(more); }
    await fireEvent.changeText(view.getByTestId('invite-code-input'), code);
  }
  if (way === 'email') {
    await fireEvent.changeText(view.getByLabelText('Full name'), 'Ada');
    await fireEvent.changeText(view.getByLabelText('Email'), 'ada.mail.test');
    await fireEvent.changeText(view.getByLabelText('Password'), 'Secret123$');
    await fireEvent.press(view.getByTestId('create-account-submit'));
    await fireEvent.press(await view.findByTestId('verify-check'));
  } else await fireEvent.press(way === 'Google' ? await view.findByLabelText('Continue with Google') : view.getByTestId('apple-button'));
  await waitFor(() => expect(nav.replace).toHaveBeenCalledTimes(1));
  const [name, params] = nav.replace.mock.calls[0];
  expect(name).toBe('RoleSelection');
  expect(await AsyncStorage.getItem('needs_role_selection')).toBe('true');
  await view.unmount();
  return params as object | undefined;
}
const step = (Page: typeof New, params?: object) => render(<Page navigation={{ navigate: jest.fn() } as never} route={{ key: 'k', name: 'RoleSelection', params } as never} />);
const home = () => render(<><FinishJoining /><JoinPackageHost /></>);

const WALKS: [Way, Kind, 'link' | 'typed'][] = [['email', 'paid', 'link'], ['email', 'paid', 'typed'], ['Google', 'paid', 'link'], ['Google', 'paid', 'typed'], ['Apple', 'paid', 'link'], ['Apple', 'paid', 'typed'], ['email', 'free', 'link'], ['Google', 'prepaid', 'link'], ['Apple', 'free', 'typed']];
it.each(WALKS)('%s, %s code, %s: Create account, then the app by itself; the package page once; then Home', async (way, kind, from) => {
  server(kind);
  const view = await step(New, await signUp(way, 'GP-TEST1', from));
  await waitFor(() => expect(entered).toBe(1));
  expect(view.queryByText('Pair with your coach')).toBeNull();
  expect([await AsyncStorage.getItem('needs_role_selection'), await AsyncStorage.getItem('needs_role_selection_owner')]).toEqual([null, null]);
  expect(mockSay.selectRole).not.toHaveBeenCalled();
  expect(mockSay.attach).not.toHaveBeenCalled();
  await view.unmount();
  const at = await home();
  await wait();
  expect(at.getAllByTestId('package-page').map((p) => [p.props.children, p.props.accessibilityHint])).toEqual([['Sam: Strength coaching', 'fresh']]);
  await fireEvent.press(at.getByTestId('package-page')); // Not now, or Start
  await wait();
  expect(at.queryByTestId('package-page')).toBeNull();
  expect(!!at.queryByText('Finish joining Sam')).toBe(kind === 'paid');
  await at.unmount();
  const again = await home(); // the tabs mount again: it does not come a second time by itself
  await wait();
  expect(again.queryByTestId('package-page')).toBeNull();
  if (kind === 'paid') { await fireEvent.press(again.getByTestId('finish-joining-row')); expect(again.getByTestId('package-page').props.accessibilityHint).toBe('resumed'); }
});

it.each(['email', 'Google', 'Apple'] as Way[])('red on the page of main: %s with a paid code is asked for the code again', async (way) => {
  server('paid');
  const view = await step(OfMain as typeof New, await signUp(way, 'GP-TEST1', 'link'));
  await wait(200);
  expect(view.getByText('Pair with your coach')).toBeTruthy();
  expect(view.getByTestId('role-invite-code-input').props.value).toBe('');
  expect(entered).toBe(0);
});

it.each(['email', 'Google', 'Apple'] as Way[])('a refused or used up code, %s: the form with its reason and the code in it; a right paid code there goes on', async (way) => {
  server('refused');
  const view = await step(New, await signUp(way, 'GP-TEST1', 'link'));
  expect(view.getByTestId('invite-attach-retry-banner')).toHaveTextContent(/used up/);
  expect(view.getByTestId('role-invite-code-input').props.value).toBe('GP-TEST1');
  await wait(50);
  expect(entered).toBe(0);
  mockSay.attach.mockResolvedValue({ data: { role: 'student', coach_id: null, already_attached: false, join: { ...PAID, code: 'GP-RIGHT' } } });
  await fireEvent.changeText(view.getByTestId('role-invite-code-input'), 'GP-RIGHT');
  await fireEvent.press(view.getByTestId('role-continue'));
  await waitFor(() => expect(entered).toBe(1));
  expect(mockSay.attach).toHaveBeenCalledTimes(1);
  await view.unmount();
  const at = await home();
  await wait();
  expect(at.getAllByTestId('package-page')).toHaveLength(1);
});

it.each(['email', 'Google', 'Apple'] as Way[])('no code, %s: the form, no wheel at any time, and Continue goes on', async (way) => {
  server('none');
  const view = await step(New, await signUp(way, '', 'typed'));
  const from = Date.now();
  await view.findByText('Pair with your coach');
  expect(Date.now() - from).toBeLessThan(250);
  expect(view.container.queryAll((n) => n.type === 'ActivityIndicator')).toHaveLength(0);
  expect(view.getByText('Pair with your coach').props.accessibilityRole).toBe('header');
  await wait(400);
  expect(entered).toBe(0);
  await fireEvent.press(view.getByTestId('role-continue'));
  await waitFor(() => expect(entered).toBe(1));
  await view.unmount();
  const at = await home();
  await wait();
  expect([at.queryByTestId('package-page'), at.queryByTestId('finish-joining')]).toEqual([null, null]);
});

it('a wrong address: the paid code twice, for two accounts. The second one is known, the first is not taken for it', async () => {
  server('paid', 'client-typo');
  presentJoinFrom((await mockSay.withCode()).data);
  server('paid', 'client-A');
  const view = await step(New, await signUp('email', 'GP-TEST1', 'link'));
  await waitFor(() => expect(entered).toBe(1));
  expect((await readUserCache())?.id).toBe('client-A');
  await view.unmount();
});

it('a paid code, then another address without a code: the form for the second person', async () => {
  server('paid', 'client-typo');
  presentJoinFrom((await mockSay.withCode()).data);
  server('none', 'client-B');
  const view = await step(New, await signUp('email', '', 'typed'));
  expect(await view.findByText('Pair with your coach')).toBeTruthy();
  await wait(100);
  expect(entered).toBe(0);
});

describe('the wait', () => {
  const paid = async () => { await setUserCache(who('client-A') as never); await AsyncStorage.setItem('needs_role_selection', 'true'); presentJoinFrom({ user_id: 'client-A', invite_join: PAID }); };
  it('nothing answers at all: on after four seconds, without a form', async () => {
    await paid();
    mockSay.me.mockReturnValue(new Promise(() => undefined));
    mockSay.policy.mockReturnValue(new Promise(() => undefined));
    const from = Date.now();
    const view = await step(New);
    await waitFor(() => expect(entered).toBe(1), { timeout: 9000 });
    expect(Date.now() - from).toBeLessThan(5500);
    expect(view.queryByText('Pair with your coach')).toBeNull();
  });
  it('the app does not open: the form is back after eight seconds and works; the wheel is gone', async () => {
    await paid();
    server('paid');
    const view = await step(New);
    await waitFor(() => expect(entered).toBe(1));
    await wait(7000);
    expect(view.queryByText('Pair with your coach')).toBeNull();
    await view.findByText('Pair with your coach', undefined, { timeout: 3000 });
    expect(view.container.queryAll((n) => n.type === 'ActivityIndicator')).toHaveLength(0);
    await fireEvent.press(view.getByTestId('role-continue'));
    await waitFor(() => expect(entered).toBe(2));
  });
  it('Back on the wheel: the step still finishes, once, and nothing comes later', async () => {
    await paid();
    let answer: (v: unknown) => void = () => undefined;
    mockSay.me.mockReturnValue(new Promise((r) => { answer = r; }));
    const view = await step(New);
    await wait(400);
    const wheel = view.container.queryAll((n) => n.type === 'ActivityIndicator');
    expect(wheel).toHaveLength(1);
    console.log('WHEEL', JSON.stringify({ a: wheel[0].props.accessible, l: wheel[0].props.accessibilityLabel, r: wheel[0].props.accessibilityRole, h: wheel[0].props.accessibilityElementsHidden }));
    await view.unmount();
    answer({ data: who('client-A') });
    await waitFor(() => expect(entered).toBe(1));
    expect(await AsyncStorage.getItem('needs_role_selection')).toBeNull();
    await wait(200);
    expect(entered).toBe(1);
  });
});

describe('where it stands, by the phone\'s own layout engine', () => {
  const real = Dimensions.get('window');
  afterEach(() => Dimensions.set({ window: real }));
  const PHONES = [[320, 568, 1], [320, 568, 1.3], [320, 568, 2], [375, 667, 2], [390, 844, 1], [360, 640, 2]] as const;
  const show = async (Page: typeof New, [width, height, fontScale]: readonly [number, number, number], params?: object) => {
    Dimensions.set({ window: { width, height, scale: 3, fontScale } });
    const view = await render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width, height }, insets: { top: 20, bottom: 0, left: 0, right: 0 } }}><Page navigation={{ navigate: jest.fn() } as never} route={{ key: 'k', name: 'RoleSelection', params } as never} /></SafeAreaProvider>);
    await wait(60);
    return view;
  };
  const lay = (view: { toJSON: () => unknown }, [width, height, fontScale]: readonly [number, number, number]) => { const tree = view.toJSON() as Part | Part[]; return onPhone(Array.isArray(tree) ? tree : [tree], { width, height, fontScale }); };
  const plain = (view: { toJSON: () => unknown }) => JSON.stringify(view.toJSON());
  it.each(PHONES.map((p) => [`${p[0]} by ${p[1]} at ${p[2]}`, p] as const))('the form equals the one of main in every part and place, %s', async (_n, p) => {
    await setUserCache(who('client-A') as never);
    for (const params of [undefined, { signupNotice: 'new_account_from_sign_in' }, { inviteAttachError: 'expired', inviteCode: 'GP-OLD1' }]) {
      const a = await show(New, p, params); const na = plain(a); const la = lay(a, p).map(({ x, y, width, height }) => [x, y, width, height]); await a.unmount();
      const b = await show(OfMain as typeof New, p, params); const nb = plain(b); const lb = lay(b, p).map(({ x, y, width, height }) => [x, y, width, height]); await b.unmount();
      expect(na).toBe(nb);
      expect(la).toEqual(lb);
      for (const [x, , w] of la) if (w > 0) expect(x + w).toBeLessThanOrEqual(p[0] + 0.5);
    }
  });
  it.each(PHONES.map((p) => [`${p[0]} by ${p[1]} at ${p[2]}`, p] as const))('the ring stands in the middle and whole, the green from edge to edge, %s', async (_n, p) => {
    await setUserCache(who('client-A') as never);
    presentJoinFrom({ user_id: 'client-A', invite_join: PAID });
    mockSay.me.mockReturnValue(new Promise(() => undefined));
    const view = await show(New, p);
    await wait(400);
    const places = lay(view, p);
    const spin = places.find((q) => q.part.type === 'Spinner')!;
    const ring = places.find((q) => q.part.type === 'View' && q.width === 72 && q.height === 72)!;
    expect(Math.abs(spin.x + spin.width / 2 - p[0] / 2)).toBeLessThan(1);
    expect(Math.abs(ring.x + 36 - p[0] / 2)).toBeLessThan(1);
    expect(Math.abs(ring.y + 36 - p[1] / 2)).toBeLessThan(40);
    const green = places.find((q) => (StyleSheet.flatten(q.part.props.style as object) as { backgroundColor?: string } | undefined)?.backgroundColor === lightTokens.surface.forestBand)!;
    expect([green.x, green.width, green.height]).toEqual([0, p[0], p[1]]);
  });
  it('Before you continue: the words and Continue on the screen at 200 percent on a small phone', async () => {
    const p = [375, 667, 2] as const;
    await setUserCache(who('client-A') as never);
    presentJoinFrom({ user: { id: 'client-A' }, invite_join: PAID });
    const view = await show(New, p, { signupNotice: 'existing_account' });
    const go = lay(view, p).find((q) => q.part.props.testID === 'signup-role-notice-acknowledge')!;
    expect(go.y + go.height).toBeLessThanOrEqual(667);
    expect(view.getByText('Before you continue')).toBeTruthy();
  });
});
