/**
 * SMALL-TRUTHS-2-M, point 2: on Sign in, Create account, Reset password and Set a new password the button stands in a
 * foot that stays and its answer in the part that scrolls (on Create account the button rolls too, #DYN-E87). Each page is laid out by the phone's own engine (phoneScreen),
 * with the keyboard down and up, before and after the press; the page scrolls here as a phone scrolls it.
 */
import React from 'react';
import { AccessibilityInfo, Alert, DeviceEventEmitter, Keyboard, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';

const mockApi = { login: jest.fn(), register: jest.fn(), forgotPassword: jest.fn() };
jest.mock('../../../services/api', () => ({
  authApi: {
    getSignupPolicy: async () => ({ data: { invite_code_required: false, providers: ['email', 'apple', 'google'], role_choice: true, provider_account_check: true } }),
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
let hand: { view: Drawn; phone: Phone; text: number; y: number; went: { y: number; animated: boolean }[]; hides: boolean; keysUp: boolean };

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
  // An iPhone's page that lifts itself keeps its size and rolls on by what the keyboard covers (RCTScrollViewComponentView.mm).
  const area = box(room);
  const covered = hand.keysUp && phone.os === 'ios' && room.part.props.automaticallyAdjustKeyboardInsets ? Math.max(0, area.bottom - (phone.height - phone.keys)) : 0;
  return { laid, area: { ...area, bottom: area.bottom - covered, height: area.height - covered }, content: box(inner), at };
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
  const itself = phone.os === 'ios' && !!glass().laid.find(({ part }) => part.props.automaticallyAdjustKeyboardInsets); // it has no keyboard view
  if (!itself) {
    const lift = glass().laid.find(({ part }) => part.type === 'View' && typeof part.props.onLayout === 'function') as Placed;
    jest.spyOn(View.prototype, 'measure').mockImplementation((answer) => answer(0, 0, lift.width, lift.height, 0, lift.y));
    await act(async () => {
      (lift.part.props.onLayout as (e: object) => void)({ nativeEvent: { layout: { x: 0, y: lift.y, width: lift.width, height: lift.height } }, persist: () => undefined });
    });
  }
  hand.keysUp = up;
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
const openCode = async () => { await pickClient(); await fireEvent.press(hand.view.getByTestId('invite-code-open')); };
const PAGES = {
  'Sign in, a wrong password': signIn('Not-it-1', [/^Invalid email or password$/, /^Check the email and password/]),
  'Sign in, nothing typed': signIn('', [/^Please enter email and password$/]),
  'Create account, the address has an account': {
    draw: () => <CreateAccountScreen navigation={nav()} />, field: 'Password', button: 'create-account-submit',
    words: [/^An account with this email already exists/, /^Log in$/, /^Reset password$/],
    fill: async () => {
      mockApi.register.mockRejectedValue(refuse(409, 'Email already registered'));
      await pickClient();
      await type('Full name', 'Jordan Reed'); await type('Email', 'jordan@example.com'); await type('Password', 'Secret1!');
    },
  },
  'Create account, Paste code with nothing to paste': {
    draw: () => <CreateAccountScreen navigation={nav()} />, field: 'paste-invite-code', button: 'paste-invite-code', words: [/^No invite code was found on your clipboard/], fill: openCode,
  },
  'Reset password, a mistyped email': reset('jane@gmail', [/^Enter a valid email address\.$/]),
  'Reset password, sent': reset('jordan@example.com', [/^Reset request submitted$/, /^Check your inbox and spam folder$/, /^The request for/]),
  'Set a new password, two that do not match': {
    draw: () => <ResetPasswordScreen navigation={nav()} route={{ params: { access_token: 'a', refresh_token: 'r' } } as never} />,
    field: 'Confirm new password', button: 'reset-submit', words: [/^Passwords do not match\.$/],
    fill: async () => { await type('New password', 'Secret1!'); await type('Confirm new password', 'Secret2!'); },
  },
} satisfies Record<string, Page>;

const frame = () => act(async () => { await new Promise((done) => setTimeout(done, 5)); });
/** The page on that phone, filled in, rolled to where the person is as the button is pressed. */
async function open(page: Page, phone: Phone, text = 1, keysUp = false) {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => phone.os });
  const { top, bottom, width, height } = phone;
  const view = await render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width, height }, insets: { top, bottom, left: 0, right: 0 } }}>{page.draw()}</SafeAreaProvider>);
  hand = { view, phone, text, y: 0, went: [], hides: false, keysUp: false };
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

const names = Object.keys(PAGES) as (keyof typeof PAGES)[];
describe.each(Object.keys(PHONES) as (keyof typeof PHONES)[])('%s', (glassName) => {
  it.each(names)('%s: the answer is in sight, with text at 100, 130 and 200 percent, the keyboard down and up', async (name) => {
    const page: Page = PAGES[name];
    const wrong: string[] = [];
    for (const text of [1, 1.3, 2]) for (const keysUp of [false, true]) {
      await open(page, PHONES[glassName], text, keysUp);
      const where = `text ${text * 100}, keyboard ${keysUp ? 'up' : 'down'}`;
      const from = hand.y;
      await press(page);
      if (!seen(page.words)) wrong.push(`${where}: out of sight`);
      if (hand.went.length > 1) wrong.push(`${where}: moved ${hand.went.length} times`);
      if (hand.went.length === 1 && !jest.mocked(Keyboard.dismiss).mock.calls.length) {
        hand.y = from;
        if (seen(page.words, 34)) wrong.push(`${where}: moved, though it was in sight`); // 34: the box's own edge, and that of a button in it
      }
      jest.mocked(Keyboard.dismiss).mockClear();
      await hand.view.unmount();
    }
    expect(wrong).toEqual([]);
  });
});

describe('once for each press', () => {
  const PHONE = PHONES['375 by 667'];

  it.each(['Sign in, nothing typed', 'Set a new password, two that do not match'] as const)('%s: the same answer a second time draws nothing new, and still comes into sight', async (name) => {
    const page: Page = PAGES[name];
    await open(page, PHONE, 1.3, true);
    await press(page);
    expect([hand.went.length, speak.mock.calls.length, seen(page.words)]).toEqual([1, 1, true]);
    roll(0); // the person goes back up
    expect(seen(page.words)).toBe(false);
    await press(page);
    expect([hand.went.length, speak.mock.calls.length, seen(page.words)]).toEqual([2, 2, true]);
    await press(page); // in sight already: said again, nothing moves
    expect([hand.went.length, speak.mock.calls.length]).toEqual([2, 3]);
  });

  it('three quick presses are one answer: it is said and brought into sight once', async () => {
    const page = PAGES['Sign in, a wrong password'];
    await open(page, PHONE, 1.3);
    const tap = hand.view.getByTestId(page.button).props.onClick as (e: object) => void;
    await act(async () => { for (let i = 0; i < 3; i += 1) tap({ stopPropagation() {}, preventDefault() {} }); });
    await frame();
    expect([hand.went.length, speak.mock.calls.length, seen(page.words)]).toEqual([1, 1, true]);
  });

  it('an address that is changed while the answer is on its way: the answer comes into sight all the same', async () => {
    const page = PAGES['Sign in, a wrong password'];
    await open(page, PHONE, 1.3);
    let answer: () => void = () => undefined;
    mockApi.login.mockImplementation(() => new Promise((_done, fail) => { answer = () => fail(refuse(401, 'Invalid email or password')); }));
    await press(page);
    await type('Email', 'jordan.reed@example.com');
    expect(hand.went).toHaveLength(0);
    await act(async () => answer());
    await frame();
    expect([hand.went.length, seen(page.words)]).toEqual([1, true]);
  });

  it('with Reduce Motion the page goes there without a movement, and turning it on does not bring an old answer back', async () => {
    const page = PAGES['Sign in, a wrong password'];
    const listen = jest.spyOn(AccessibilityInfo, 'addEventListener');
    await open(page, PHONE, 1.3);
    await press(page);
    expect(hand.went.map((to) => to.animated)).toEqual([true]);
    roll(0);
    const heard = listen.mock.calls as unknown as [string, (on: boolean) => void][];
    await act(async () => { heard.forEach(([name, tell]) => { if (name === 'reduceMotionChanged') tell(true); }); });
    await frame();
    expect([hand.went.length, speak.mock.calls.length]).toEqual([1, 1]);
    await hand.view.unmount();
    jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(true);
    await open(page, PHONE, 1.3);
    await press(page);
    expect(hand.went.map((to) => to.animated)).toEqual([false]);
  });

  it('the page is asked to scroll a frame after the answer is drawn: an Android phone scrolls before it draws what is new', async () => {
    const page = PAGES['Sign in, a wrong password'];
    await open(page, PHONES['Android 360 by 640']);
    const frames: (() => void)[] = [];
    const later = jest.spyOn(global, 'requestAnimationFrame').mockImplementation((run) => { frames.push(run as unknown as () => void); return 0; });
    await fireEvent.press(hand.view.getByTestId(page.button));
    await frame();
    expect(hand.went).toHaveLength(0);
    frames.forEach((run) => run());
    later.mockRestore();
    expect([hand.went.length, seen(page.words)]).toEqual([1, true]);
  });

  it('Create account with the keyboard up: the page stays at the answer, and the iPhone does not bring the field in use back', async () => {
    const page = PAGES['Create account, the address has an account'];
    await open(page, PHONE);
    const scroll = () => hand.view.getByTestId('create-account-register-scroll');
    let inUse: object | null = { measureLayout: (_page: unknown, answer: (...at: number[]) => void) => { const { at, content } = glass(); const field = at('Phone number, optional'); answer(0, field.top - content.top, 0, field.height); } };
    jest.mocked(TextInput.State.currentlyFocusedInput).mockImplementation(() => inUse as never);
    jest.mocked(Keyboard.dismiss).mockImplementation(() => { inUse = null; hand.hides = true; });
    await keyboard(true);
    await fireEvent(scroll(), 'layout', { nativeEvent: { layout: { height: glass().area.height } } });
    roll(0);
    reach(page.button); // just in sight, so the field in use stands low on the page
    await fireEvent.scroll(scroll(), { nativeEvent: { contentOffset: { y: hand.y } } });
    await act(async () => { DeviceEventEmitter.emit('keyboardDidShow', { endCoordinates: { screenY: 0 } }); });
    hand.went = [];
    await fireEvent.press(hand.view.getByTestId(page.button));
    await fireEvent(scroll(), 'contentSizeChange', PHONE.width, glass().content.height); // the phone tells it once the answer has its place
    await frame();
    await keyboard(!hand.hides);
    expect([hand.went.length, seen(page.words)]).toEqual([1, true]);
  });

  it.each<[string, Phone, number]>([
    ['375 by 812', { ...PHONES['390 by 844'], width: 375, height: 812, top: 44, keys: 335 }, 1],
    ['390 by 844 with text at 130 percent', PHONES['390 by 844'], 1.3],
  ])('Create account on an iPhone %s, the invite code in use: Paste code with nothing to paste is answered in sight', async (_name, phone, text) => {
    const page = PAGES['Create account, Paste code with nothing to paste'];
    await open({ ...page, field: 'Coach invite code' }, phone, text);
    const scroll = () => hand.view.getByTestId('create-account-register-scroll');
    let inUse: object | null = { measureLayout: (_page: unknown, answer: (...at: number[]) => void) => { const { at, content } = glass(); const field = at('Coach invite code'); answer(0, field.top - content.top, 0, field.height); } };
    jest.mocked(TextInput.State.currentlyFocusedInput).mockImplementation(() => inUse as never);
    jest.mocked(Keyboard.dismiss).mockImplementation(() => { inUse = null; hand.hides = true; });
    await keyboard(true);
    await fireEvent(scroll(), 'layout', { nativeEvent: { layout: { height: glass().area.height } } });
    roll(0);
    await act(async () => { DeviceEventEmitter.emit('keyboardDidShow', { endCoordinates: { screenY: 0 } }); });
    await frame();
    reach('paste-invite-code');
    await fireEvent.scroll(scroll(), { nativeEvent: { contentOffset: { y: hand.y } } });
    await fireEvent.press(hand.view.getByTestId('paste-invite-code'));
    await frame();
    await fireEvent(scroll(), 'contentSizeChange', phone.width, glass().content.height);
    await frame();
    if (hand.hides) await keyboard(false);
    expect(seen(page.words)).toBe(true);
  });

  it.each([
    ['Sign in, a wrong password', 'Invalid email or password. Check the email and password, or reset your password.'],
    ['Create account, the address has an account', 'An account with this email already exists.'],
    ['Reset password, a mistyped email', 'Enter a valid email address.'],
    ['Reset password, sent', expect.stringMatching(/^Reset request submitted\. Check your inbox and spam folder\. The request for jordan@example\.com was submitted\. .* contact support\.$/)],
    ['Set a new password, two that do not match', 'Passwords do not match.'],
  ] as const)('%s: an iPhone says it once; TalkBack reads the live words by itself', async (name, words) => {
    const page: Page = PAGES[name];
    await open(page, PHONE);
    await press(page);
    expect(speak.mock.calls).toEqual([[words]]);
    speak.mockClear();
    await hand.view.unmount();
    await open(page, PHONES['Android 360 by 640']);
    await press(page);
    expect(speak).not.toHaveBeenCalled();
    expect(hand.view.getAllByRole('alert').map((part) => part.props.accessibilityLiveRegion)).toEqual(['assertive']);
  });

  it('Google refused: the answer is in sight, and only the alert box says it', async () => {
    mockGoogle.mockResolvedValue({ success: false, error: 'server fault' });
    await open(PAGES['Sign in, nothing typed'], PHONE, 1.3, true);
    roll(0);
    await fireEvent.press(hand.view.getByLabelText('Continue with Google'));
    await frame();
    if (hand.hides) await keyboard(false);
    expect(Alert.alert).toHaveBeenCalledTimes(1);
    expect(seen([/^Sign in with Google didn.t go through/])).toBe(true);
    expect(speak).not.toHaveBeenCalled();
  });
});

describe('Create account with the keyboard up (#DYN-E87: nothing is fixed at the foot)', () => {
  const FIELDS = ['Full name', 'Email', 'Password', 'Phone number, optional', 'Coach invite code'];
  it.each(Object.keys(PHONES) as (keyof typeof PHONES)[])('%s: every field, the button and Google roll into sight above it, with text at 100, 130 and 200 percent', async (glassName) => {
    const wrong: string[] = [];
    for (const text of [1, 1.3, 2]) {
      await open({ ...PAGES['Create account, the address has an account'], fill: openCode }, PHONES[glassName], text, true);
      for (const id of [...FIELDS, 'paste-invite-code', 'create-account-submit', 'Continue with Google', 'Sign in']) {
        roll(0);
        reach(id);
        const { area, at } = glass();
        const part = at(id);
        if (!part.rolls || part.top < area.top - 0.01 || part.bottom > area.bottom + 0.01) wrong.push(`text ${text * 100}: ${id}`);
      }
      await hand.view.unmount();
    }
    expect(wrong).toEqual([]);
  });
});
