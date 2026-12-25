/**
 * SMALL-TRUTHS-2-M, point 2: on Sign in, Create account, Reset password and Set a new password the button stands in a
 * foot that stays and its answer in the part that scrolls. Each page is laid out by the phone's own engine (phoneScreen),
 * with the keyboard down and up, before and after the press; the page scrolls here as a phone scrolls it.
 */
import React from 'react';
import { AccessibilityInfo, Alert, DeviceEventEmitter, Keyboard, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';

const mockApi = { login: jest.fn(), register: jest.fn(), forgotPassword: jest.fn(), withCode: jest.fn() };
const mockPolicy: { more: object } = { more: {} };
jest.mock('../../../services/api', () => ({
  authApi: {
    getSignupPolicy: async () => ({ data: { invite_code_required: false, providers: ['email', 'apple', 'google'], role_choice: true, provider_account_check: true, ...mockPolicy.more } }),
    getInvitePreview: async () => ({ data: { valid: true, coach_name: 'Samantha Montgomery' } }), signupWithCode: () => mockApi.withCode(),
    login: () => mockApi.login(), register: () => mockApi.register(), forgotPassword: () => mockApi.forgotPassword(),
  },
}));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));
const mockGoogle = jest.fn();
jest.mock('../../../utils/googleAuth', () => ({ signInWithGoogle: () => mockGoogle(), cancelGoogleSignup: jest.fn(), completeGoogleSignup: jest.fn() }));
jest.mock('../../../utils/appleAuth', () => ({ signInWithApple: jest.fn() }));
jest.mock('expo-clipboard', () => ({ getStringAsync: async () => '' }));
// Apple's own button and the icons, each as large as on the phone.
jest.mock('../../../components/AppleSignInButton', () => {
  const { View: Box, Platform: Phone } = jest.requireActual('react-native');
  return { __esModule: true, default: ({ style }: { style: object }) => (Phone.OS === 'ios' ? <Box style={[{ width: '100%', height: 48 }, style]} /> : null) };
});
jest.mock('@expo/vector-icons', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Ionicons: ({ size }: { size: number }) => <Box style={{ width: size, height: size }} /> };
});

import CreateAccountScreen from '../CreateAccountScreen';
import ForgotPasswordScreen from '../ForgotPasswordScreen';
import LoginScreen from '../LoginScreen';
import ResetPasswordScreen from '../ResetPasswordScreen';
import { featureFlags } from '../../../config/featureFlags';
import { __resetSignupPolicyCacheForTests } from '../../../lib/signupPolicy';
import { resetCoachSharingNoticeForTests } from '../../../lib/coachSharingNotice';

jest.replaceProperty(featureFlags, 'firstRunV2', true); // the look that ships
jest.setTimeout(300_000);

const PHONES = {
  '375 by 667': { os: 'ios', width: 375, height: 667, top: 20, bottom: 0, keys: 260 },
  '320 by 568': { os: 'ios', width: 320, height: 568, top: 20, bottom: 0, keys: 253 },
  '390 by 844': { os: 'ios', width: 390, height: 844, top: 47, bottom: 34, keys: 336 },
  'Android 360 by 640': { os: 'android', width: 360, height: 640, top: 24, bottom: 48, keys: 260 },
};
type Phone = (typeof PHONES)[keyof typeof PHONES];
type Drawn = Awaited<ReturnType<typeof render>>;
type Box = { top: number; bottom: number; height: number };
/** The phone in the hand: the page on it, how far that is rolled, and what the page asked for. */
let hand: { view: Drawn; phone: Phone; text: number; y: number; went: { y: number; animated: boolean }[]; hides: boolean };

const said = (part: Part): string => (part.children ?? []).map((c) => (typeof c === 'string' ? c : said(c))).join('');
const all = (part: Part): Part[] => [part, ...(part.children ?? []).flatMap((c) => (typeof c === 'string' ? [] : all(c)))];
/** The page as it lies on the glass now. `at` finds a part by its test id, its label or, with a pattern, its words. */
function glass() {
  const { view, phone, text, y } = hand;
  const laid = onPhone([view.toJSON() as unknown as Part], { ...phone, fontScale: text, insets: { top: phone.top, bottom: phone.bottom, left: 0, right: 0 } });
  const room = laid.find(({ part }) => /ScrollView$/.test(part.type)) as Placed;
  const rolls = new Set(all(room.part).slice(1));
  const box = (p: Placed): Box => { const top = p.y - (rolls.has(p.part) ? y : 0); return { top, bottom: top + p.height, height: p.height }; };
  const at = (what: string | RegExp) => {
    const p = laid.find(({ part }) => (typeof what === 'string' ? [part.props.testID, part.props.accessibilityLabel].includes(what) : part.type === 'Text' && what.test(said(part))));
    if (!p) throw new Error(`${what} is not on the page`);
    return { ...box(p), rolls: rolls.has(p.part) };
  };
  const [inner] = laid.filter(({ part }) => part === room.part.children?.[0]);
  return { laid, area: box(room), content: box(inner), at };
}
const roll = (y: number) => { const { content, area } = glass(); hand.y = Math.max(0, Math.min(y, content.height - area.height)); };
/** Rolls the page just so far that this part is in sight: a phone does it for the field in use, a person for a button. */
const reach = (id: string) => { const { area, at } = glass(); const part = at(id); if (part.rolls && part.bottom > area.bottom) roll(hand.y + part.bottom - area.bottom); };
/** Is it in sight, whole, with this much to spare? What is higher than the room there is, is read from its top. */
const seen = (words: RegExp[], spare = 0) => {
  const { area, at } = glass();
  const parts = words.map(at);
  const [top, bottom] = [Math.min(...parts.map((p) => p.top)), Math.max(...parts.map((p) => p.bottom))];
  return top >= area.top + spare - 0.01 && (bottom <= area.bottom - spare + 0.01 || (bottom - top > area.height - 48 && top < area.top + 40));
};

/** The keyboard comes or goes; the page's keyboard view is told its place as the phone tells it. */
async function keyboard(up: boolean) {
  const { phone } = hand;
  const lift = glass().laid.find(({ part }) => part.type === 'View' && typeof part.props.onLayout === 'function') as Placed;
  jest.spyOn(View.prototype, 'measure').mockImplementation((answer) => answer(0, 0, lift.width, lift.height, 0, lift.y));
  await act(async () => {
    (lift.part.props.onLayout as (e: object) => void)({ nativeEvent: { layout: { x: 0, y: lift.y, width: lift.width, height: lift.height } }, persist: () => undefined });
  });
  const event = { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: phone.height - (up ? phone.keys : 0), width: phone.width, height: phone.keys } };
  for (const moment of phone.os === 'ios' ? ['Will', 'Did'] : ['Did']) await act(async () => { DeviceEventEmitter.emit(`keyboard${moment}${up ? 'Show' : 'Hide'}`, event); });
  roll(hand.y);
}

const nav = () => ({ navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn(), canGoBack: () => true }) as never;
const type = (label: string, words: string) => fireEvent.changeText(hand.view.getByLabelText(label), words);
const refuse = (status: number, message: string) => ({ response: { status, data: { message } } });
/** A page with one answer: what is typed, the field in use last, the button, and all that has to be seen after the press. */
type Page = { draw: () => React.ReactElement; fill: () => Promise<unknown>; field: string; button: string; words: RegExp[] };
const signIn = (password: string, words: RegExp[]): Page => ({
  draw: () => <LoginScreen navigation={nav()} />, field: 'Password', button: 'login-submit', words,
  fill: async () => { mockApi.login.mockRejectedValue(refuse(401, 'Invalid email or password')); await type('Email', 'jordan@example.com'); await type('Password', password); },
});
const reset = (email: string, words: RegExp[]): Page => ({ draw: () => <ForgotPasswordScreen navigation={nav()} />, field: 'Email', button: 'forgot-send', words, fill: () => type('Email', email) });
const pickClient = async () => {
  await fireEvent.press(await hand.view.findByTestId('role-choice-client'));
  await fireEvent.press(hand.view.getByTestId('role-choice-continue'));
};
const signUpAnswer = (answer: object, words: RegExp[], extra: () => Promise<unknown> = async () => undefined, field = 'Password'): Page => ({
  draw: () => <CreateAccountScreen navigation={nav()} />, field, button: 'create-account-submit', words,
  fill: async () => {
    mockApi.register.mockRejectedValue(answer); mockApi.withCode.mockRejectedValue(answer);
    await pickClient();
    await type('Full name', 'Jordan Reed'); await type('Email', 'jordan@example.com'); await type('Password', 'Secret1!');
    await extra();
  },
});
const refuseCode = (status: number, message: string, code: string) => ({ response: { status, data: { message, code } } });
const signInAnswer = (answer: object, words: RegExp[]): Page => ({
  draw: () => <LoginScreen navigation={nav()} />, field: 'Password', button: 'login-submit', words,
  fill: async () => { mockApi.login.mockRejectedValue(answer); await type('Email', 'jordan@example.com'); await type('Password', 'Not-it-1'); },
});
const PAGES = {
  'Sign in, not confirmed, with its link': signInAnswer(refuse(401, 'Email not confirmed'), [/^Your email is not confirmed yet/, /^Send a new link$/]),
  'Sign in, a fault of the server': signInAnswer(refuse(500, 'Internal'), [/^Sign-in did not complete because of a server problem/]),
  'Sign in, no signal': signInAnswer(new Error('Cannot reach server. Please check your connection and try again.'), [/^The server could not be reached/]),
  'Create account, a fault of the server': signUpAnswer(refuse(500, 'Internal'), [/^Account creation could not be confirmed/, /^Contact support$/]),
  'Create account, waits for its link': signUpAnswer(refuseCode(409, 'x', 'signup_pending'), [/^Check your email to finish/, /^Reset password$/, /^Back$/]),
  'Create account, a mistyped email, the phone box in use': { ...signUpAnswer(refuse(500, 'x'), [/^Enter a valid email address\.$/], async () => { await type('Email', 'jane@gmail'); await type('Phone number, optional', '5550100'); }, 'Phone number, optional') },
  'Create account, a code typed and the sharing sentence': signUpAnswer(refuse(409, 'Email already registered'), [/^An account with this email already exists/, /^Log in$/, /^Reset password$/], async () => {
    await type('Coach invite code', 'GP-TEST1');
  }),
  'Reset password, no signal': {
    draw: () => <ForgotPasswordScreen navigation={nav()} />, field: 'Email', button: 'forgot-send', words: [/^The server could not be reached/],
    fill: async () => { mockApi.forgotPassword.mockRejectedValue(new Error('Cannot reach server. Please check')); await type('Email', 'jordan@example.com'); },
  },
  'Set a new password, too short': {
    draw: () => <ResetPasswordScreen navigation={nav()} route={{ params: { access_token: 'a', refresh_token: 'r' } } as never} />,
    field: 'Confirm new password', button: 'reset-submit', words: [/^At least 8 characters\.$/],
    fill: async () => { await type('New password', 'abc'); await type('Confirm new password', 'abc'); },
  },
} satisfies Record<string, Page>;

const frame = () => act(async () => { await new Promise((done) => setTimeout(done, 5)); });
/** The page on that phone, filled in, rolled to where the person is as the button is pressed. */
async function open(page: Page, phone: Phone, text = 1, keysUp = false) {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => phone.os });
  const { top, bottom, width, height } = phone;
  const view = await render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width, height }, insets: { top, bottom, left: 0, right: 0 } }}>{page.draw()}</SafeAreaProvider>);
  hand = { view, phone, text, y: 0, went: [], hides: false };
  await frame(); // the sign-up rules are read
  await page.fill();
  if (keysUp) await keyboard(true);
  reach(page.field);
  if (keysUp) reach(page.button);
}
async function press(page: Page) {
  await fireEvent.press(hand.view.getByTestId(page.button));
  await frame();
  if (hand.hides) { hand.hides = false; await keyboard(false); }
}

const realOS = Platform.OS;
let speak: jest.SpyInstance;
beforeEach(async () => {
  jest.clearAllMocks();
  __resetSignupPolicyCacheForTests();
  await AsyncStorage.clear();
  mockApi.forgotPassword.mockResolvedValue({ data: {} });
  mockPolicy.more = { coach_sharing_notice: 'coach_sharing_join_v2' };
  resetCoachSharingNoticeForTests();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  speak = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => { hand.hides = true; });
  jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockImplementation(() => null as never);
  jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation((to) => { hand.went.push(to as { y: number; animated: boolean }); roll((to as { y: number }).y); });
  // A phone answers a part that asks where it stands at once.
  for (const kind of [View, Text, ScrollView]) {
    (kind.prototype as unknown as { getBoundingClientRect: () => Box }).getBoundingClientRect = function (this: { props: { testID: string } }) { return glass().at(this.props.testID); };
  }
  jest.spyOn(ScrollView.prototype as unknown as { getInnerViewRef: () => unknown }, 'getInnerViewRef').mockImplementation(() => ({ getBoundingClientRect: () => glass().content }));
});
afterEach(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS }); });


const IPHONES = {
  '375 by 667': { ...PHONES['375 by 667'] },
  '375 by 812': { os: 'ios', width: 375, height: 812, top: 44, bottom: 34, keys: 335 },
  '390 by 844': { ...PHONES['390 by 844'] },
  '393 by 852': { os: 'ios', width: 393, height: 852, top: 59, bottom: 34, keys: 336 },
  '402 by 874': { os: 'ios', width: 402, height: 874, top: 62, bottom: 34, keys: 336 },
  '414 by 896': { os: 'ios', width: 414, height: 896, top: 48, bottom: 34, keys: 346 },
  '430 by 932': { os: 'ios', width: 430, height: 932, top: 59, bottom: 34, keys: 346 },
} satisfies Record<string, Phone>;
const PASTE: Page = { draw: () => <CreateAccountScreen navigation={nav()} />, field: 'Coach invite code', button: 'paste-invite-code', words: [/^No invite code was found on your clipboard/], fill: pickClient };
it('LS: Create account on an iPhone, the code box in use, Paste code with nothing to paste: the answer stays in sight when the page brings the box back', async () => {
  const out: string[] = [];
  const all_: string[] = [];
  for (const name of Object.keys(IPHONES) as (keyof typeof IPHONES)[]) for (const text of [1, 1.15, 1.3, 1.5, 2]) {
    const phone = IPHONES[name];
    await open(PASTE, phone, text, false);
    const scroll = () => hand.view.getByTestId('create-account-register-scroll');
    let inUse: object | null = { measureLayout: (_page: unknown, answer: (...at: number[]) => void) => { const { at, content } = glass(); const field = at('Coach invite code'); answer(0, field.top - content.top, 0, field.height); } };
    jest.mocked(TextInput.State.currentlyFocusedInput).mockImplementation(() => inUse as never);
    jest.mocked(Keyboard.dismiss).mockImplementation(() => { inUse = null; hand.hides = true; });
    await keyboard(true);
    await fireEvent(scroll(), 'layout', { nativeEvent: { layout: { height: glass().area.height } } });
    roll(0);
    await act(async () => { DeviceEventEmitter.emit('keyboardDidShow', { endCoordinates: { screenY: 0 } }); });
    await frame();
    reach('paste-invite-code'); // the person rolls just so far that Paste code is there to be pressed
    await fireEvent.scroll(scroll(), { nativeEvent: { contentOffset: { y: hand.y } } });
    hand.went = [];
    const from = hand.y;
    await fireEvent.press(hand.view.getByTestId('paste-invite-code'));
    await frame();
    const byHook = hand.went.length;
    const before = seen(PASTE.words);
    await fireEvent(scroll(), 'contentSizeChange', phone.width, glass().content.height);
    await frame();
    if (hand.hides) await keyboard(false);
    const { area, at } = glass();
    const box = at('signup-error');
    const line = at(PASTE.words[0]);
    all_.push(`${name} ${text}: y ${from.toFixed(0)} -> ${hand.y.toFixed(0)}, hook moved ${byHook}, before ${before}, whole ${seen(PASTE.words)}, words from ${(line.top - area.top).toFixed(0)} of ${line.height.toFixed(0)} high, box from ${(box.top - area.top).toFixed(0)}`);
    if (!seen(PASTE.words)) out.push(`${name} ${text}`);
    await hand.view.unmount();
  }
  if (out.length) throw new Error(`OUT OF SIGHT ${out.join(' | ')}\nMEASURE\n${all_.join('\n')}`);
  console.log(`MEASURE-OK\n${all_.join('\n')}`);
});
it('LS: with a typed code the sharing sentence does stand in the foot (the case above is what it says)', async () => {
  await open(PAGES['Create account, a code typed and the sharing sentence'], PHONES['320 by 568'], 2, true);
  expect(hand.view.queryByTestId('coach-sharing-notice')).toBeTruthy();
});
it('LS measure: Already have an account, how much of it stands in sight', async () => {
  mockPolicy.more = { provider_account_check: false };
  const lines: string[] = [];
  for (const glassName of Object.keys(PHONES) as (keyof typeof PHONES)[]) for (const text of [1, 1.3, 2]) {
    await open({ ...PAGES['Sign in, no signal'], fill: async () => undefined }, PHONES[glassName], text, false);
    hand.y = 0;
    await fireEvent.press(hand.view.getByLabelText('Continue with Google'));
    await frame();
    const { area, at } = glass();
    const [title, one, two] = [at(/^Already have an account/), at(/^Sign in to existing account$/), at(/^Create a new account$/)];
    lines.push(`${glassName} ${text}: room to ${area.bottom.toFixed(0)}, title ${title.top.toFixed(0)}-${title.bottom.toFixed(0)}, first link ${one.top.toFixed(0)}-${one.bottom.toFixed(0)}, second link ${two.top.toFixed(0)}-${two.bottom.toFixed(0)}`);
    await hand.view.unmount();
  }
  throw new Error(`MEASURE\n${lines.join('\n')}`);
});
