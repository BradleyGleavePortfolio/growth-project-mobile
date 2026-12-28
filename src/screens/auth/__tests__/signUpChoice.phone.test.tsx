/**
 * SIGN-UP-CHOICE-M. The owner of the app, #DYN-E85: "I select that 'here to train' (coach) and it still asks me for a
 * coachs code on the next page"; #DYN-E87: "put the account info first - and the top of the page has way too much text going
 * on, its crowded". The picture that was approved (#ALM-E224, #ALM-E226): two tiles that say client or coach, one title, one
 * line, then name, email, password and phone; the code is a closed line; nothing is fixed at the foot.
 * The pages are laid out by the phone's own engine (phoneScreen).
 */
import React from 'react';
import { AccessibilityInfo, Alert, Platform, ScrollView, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part } from '../../../testSupport/phoneScreen';

const mockApi = { getSignupPolicy: jest.fn(), register: jest.fn(), signupWithCode: jest.fn(), getInvitePreview: jest.fn() };
jest.mock('../../../services/api', () => ({ get authApi() { return mockApi; } }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));
const mockGoogle = jest.fn();
jest.mock('../../../utils/googleAuth', () => ({ signInWithGoogle: (...a: unknown[]) => mockGoogle(...a) }));
const mockApple = jest.fn();
jest.mock('../../../utils/appleAuth', () => ({ signInWithApple: (...a: unknown[]) => mockApple(...a) }));
const mockPasted = jest.fn();
jest.mock('expo-clipboard', () => ({ getStringAsync: () => mockPasted() }));
// Apple's own button and the icons, each as large as on the phone.
jest.mock('../../../components/AppleSignInButton', () => {
  const { useEffect } = jest.requireActual('react');
  const { Pressable } = jest.requireActual('react-native');
  return { __esModule: true, default: function Apple({ onPress, onAvailable, style, accessibilityState }: { onPress: () => void; onAvailable?: () => void; style: object; accessibilityState?: object }) {
    useEffect(() => onAvailable?.(), [onAvailable]);
    return <Pressable testID="apple-button" onPress={onPress} accessibilityState={accessibilityState} style={[{ width: '100%', height: 48 }, style]} />;
  } };
});
jest.mock('@expo/vector-icons', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Ionicons: ({ size, name }: { size: number; name: string }) => <Box testID={`icon-${name}`} style={{ width: size, height: size }} /> };
});

import CreateAccountScreen, { COACH_SIGNUP_AGREEMENT_LABEL } from '../CreateAccountScreen';
import { featureFlags } from '../../../config/featureFlags';
import { COACH_SIGNUP_UNAVAILABLE_MESSAGE } from '../../../lib/intendedRole';
import { __resetSignupPolicyCacheForTests } from '../../../lib/signupPolicy';
import { ROLE_CHOICE_OPTIONS } from '../../../components/auth/RoleChoice';
import { lightTokens } from '../../../theme/tokens';
import { HapticService } from '../../../ui/haptics/haptics.service';

jest.replaceProperty(featureFlags, 'firstRunV2', true); // the look that ships
jest.setTimeout(120_000);

const POLICY = { invite_code_required: false, providers: ['email', 'apple', 'google'], role_choice: true };
const HIDDEN = { includeHiddenElements: true } as const;
const insets = { top: 24, bottom: 24, left: 0, right: 0 };
const nav = () => ({ navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn(), canGoBack: () => true });
type Drawn = Awaited<ReturnType<typeof render>>;

/** `policy` null: the rules of sign-up could not be read, as without a signal. */
async function open(params?: { invite_code: string }, policy: object | null = POLICY): Promise<Drawn> {
  if (policy) mockApi.getSignupPolicy.mockResolvedValue({ data: policy });
  else mockApi.getSignupPolicy.mockRejectedValue(new Error('Network Error'));
  const view = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 412, height: 915 }, insets }}>
      <CreateAccountScreen navigation={nav() as never} route={params ? { params } : undefined} />
    </SafeAreaProvider>,
  );
  await act(async () => { await new Promise((done) => setTimeout(done, 5)); }); // the sign-up rules, and the coach of a link, are read
  return view;
}
async function form(role: 'client' | 'coach', policy: object = POLICY): Promise<Drawn> {
  const view = await open(undefined, policy);
  await fireEvent.press(view.getByTestId(`role-choice-${role}`));
  await fireEvent.press(view.getByTestId('role-choice-continue'));
  return view;
}
const type = (view: Drawn, label: string, words: string) => fireEvent.changeText(view.getByLabelText(label), words);
async function fill(view: Drawn) {
  await type(view, 'Full name', 'Sam Rivera');
  await type(view, 'Email', 'sam@example.com');
  await type(view, 'Password', 'Secret1!');
  await type(view, 'Phone number, optional', '07123456789');
}
const parts = (node: Part): Part[] => [node, ...(node.children ?? []).flatMap((c) => (typeof c === 'string' ? [] : parts(c)))];
const said = (part: Part): string => (part.children ?? []).map((c) => (typeof c === 'string' ? c : said(c))).join('');
/** All that stands on the page from its top on, as it is read: words, and the names of the parts asked for. */
const down = (view: Drawn, ...ids: string[]): string[] => {
  const inner = new Set<Part>();
  return ([view.toJSON()] as unknown as Part[]).flatMap(parts).flatMap((p) => {
    if (inner.has(p)) return [];
    if (p.type === 'Text') { parts(p).forEach((c) => inner.add(c)); return [said(p)]; }
    return ids.filter((id) => p.props.testID === id || p.props.accessibilityLabel === id);
  });
};
const buttons = (view: Drawn) => [view.getByTestId('create-account-submit'), view.getByTestId('apple-button'), view.getByLabelText('Continue with Google')];

let scrollTo: jest.SpyInstance;
/** The phone's clock: a tap a moment later is a new one, two in the same moment are a double tap. */
let clock = 0;
const aMomentLater = () => { clock += 1000; };
beforeEach(async () => {
  jest.clearAllMocks();
  clock = 1_800_000_000_000;
  jest.spyOn(Date, 'now').mockImplementation(() => clock);
  __resetSignupPolicyCacheForTests();
  await AsyncStorage.clear();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined);
  mockApi.register.mockResolvedValue({ data: { requires_verification: true } });
  mockApi.signupWithCode.mockResolvedValue({ data: { requires_verification: true, invite_attached: true } });
  mockApi.getInvitePreview.mockResolvedValue({ data: { valid: true, coach_name: 'Maya Patel' } });
  mockGoogle.mockResolvedValue({ success: false, cancelled: true });
  mockApple.mockResolvedValue({ success: false, cancelled: true });
});

describe('client or coach (#DYN-E85)', () => {
  it('the two tiles say what the person is, and the sentence of a refused coach quotes the client one', async () => {
    const view = await open();
    expect(ROLE_CHOICE_OPTIONS.map((o) => [o.role, o.title])).toEqual([['client', 'I am a client'], ['coach', 'I am a coach']]);
    expect(view.getByText('I am a client')).toBeTruthy();
    expect(view.getByText('I am a coach')).toBeTruthy();
    expect(view.getByText('A plan, daily targets and a coach who knows you.')).toBeTruthy();
    expect(view.getByText('Your practice in one place: clients, programs and messages.')).toBeTruthy();
    expect(COACH_SIGNUP_UNAVAILABLE_MESSAGE).toBe(
      'Coach sign-up is not available right now. No account was created. You can try again later, or choose "I am a client" to create a client account.',
    );
  });

  it('"I am a coach" opens a form without a word about a code', async () => {
    const view = await form('coach');
    expect(down(view).join(' ')).not.toMatch(/code/i);
    expect(view.queryByTestId('invite-code-input')).toBeNull();
    expect(view.queryByTestId('invite-code-open')).toBeNull();
  });
});

describe('the form comes first (#DYN-E87)', () => {
  const FIELDS = ['FULL NAME', 'Full name', 'EMAIL', 'Email', 'PASSWORD', 'Password', 'Minimum 8 characters, 1 uppercase, 1 number, 1 special', 'PHONE (OPTIONAL)', 'Phone number, optional'];
  const END = ['create-account-submit', 'Create account', 'By continuing, you agree to the Terms of Service and the Privacy Policy.', 'or', 'apple-button', 'Continue with Google', 'Already have an account? ', 'Sign in'];
  const marks = ['Full name', 'Email', 'Password', 'Phone number, optional', 'create-account-submit', 'apple-button', 'create-account-coach-terms'];

  it('the coach reads: one title, one line, the four fields, the agreement, Create account, Apple and Google', async () => {
    expect(down(await form('coach'), ...marks)).toEqual([
      'Step 2 of 3', 'Create a coach account.', 'Are you a client? Create a client account', ...FIELDS,
      'create-account-coach-terms', COACH_SIGNUP_AGREEMENT_LABEL, ...END,
    ]);
  });
  it('the client reads: one title, one line, the four fields, the closed code line, Create account, Apple and Google', async () => {
    expect(down(await form('client'), ...marks)).toEqual([
      'Step 2 of 4', 'Create a client account.', 'Are you a coach? Create a coach account', ...FIELDS,
      'Have a coach code? You can add it now or later.', ...END,
    ]);
  });
  it('nothing is fixed: button, sentences and providers roll with the form, and the step stands in the row of Back', async () => {
    for (const role of ['client', 'coach'] as const) {
      const view = await form(role);
      expect(view.queryByTestId('create-account-register-footer')).toBeNull();
      const inTheRow = parts(view.getByTestId('create-account-back') as unknown as Part).map((p) => p.props.testID);
      expect(inTheRow).toEqual(expect.arrayContaining(['create-account-back-back', 'signup-step-bars', 'signup-step-pill']));
      await view.unmount();
    }
  });
});

describe('the agreement stands above all three ways to make the account', () => {
  it('without the tick each of the three sends nothing and brings the box into view', async () => {
    const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => undefined);
    const view = await form('coach');
    await fill(view);
    expect(view.getByTestId('create-account-coach-terms').props.accessibilityState).toMatchObject({ checked: false });
    await fireEvent(view.getByTestId('create-account-coach-terms-place'), 'layout', { nativeEvent: { layout: { x: 0, y: 500, width: 364, height: 160 } } });
    for (const button of buttons(view)) {
      scrollTo.mockClear();
      focus.mockClear();
      expect(button.props.accessibilityState).toMatchObject({ disabled: true });
      await fireEvent.press(button);
      expect(scrollTo).toHaveBeenCalledTimes(1);
      expect((scrollTo.mock.calls[0][0] as { y: number }).y).toBeLessThan(500);
      expect(focus).toHaveBeenCalledWith(expect.anything(), 'focus');
    }
    expect([mockApi.register, mockApple, mockGoogle].map((sent) => sent.mock.calls.length)).toEqual([0, 0, 0]);
  });
  it.each([['Create account', 0], ['Apple', 1], ['Google', 2]])('a tap on %s without the tick draws the box with a forest edge, with the short tap of the phone, until it is ticked', async (_name, at) => {
    const tap = jest.spyOn(HapticService, 'selection').mockResolvedValue(undefined);
    const view = await form('coach');
    const box = () => view.getByTestId('create-account-coach-terms');
    const drawn = () => StyleSheet.flatten(box().props.style);
    const quiet = drawn();
    expect([quiet.borderColor, quiet.borderWidth]).toEqual([lightTokens.border, 1]);
    tap.mockClear();
    await fireEvent.press(buttons(view)[at]);
    expect(tap).toHaveBeenCalledTimes(1);
    expect([drawn().borderColor, drawn().borderWidth]).toEqual([lightTokens.accent, 2]);
    expect(drawn().borderWidth + drawn().padding).toBe(quiet.borderWidth + quiet.padding); // no word moves
    await type(view, 'Full name', 'Sam Rivera'); // it stays while the form is filled in
    expect(drawn().borderWidth).toBe(2);
    await fireEvent.press(box());
    expect(drawn().borderWidth).toBe(1);
    await fireEvent.press(box()); // unticked again, and nobody asked for it yet
    expect([drawn().borderColor, drawn().borderWidth]).toEqual([lightTokens.border, 1]);
  });
  it.each<[string, number, jest.Mock]>([['Create account', 0, mockApi.register], ['Apple', 1, mockApple], ['Google', 2, mockGoogle]])('with the tick %s sends once, for a coach', async (_name, at, sent) => {
    const view = await form('coach');
    await fill(view);
    await fireEvent.press(view.getByTestId('create-account-coach-terms'));
    await fireEvent.press(buttons(view)[at]);
    expect(sent).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(sent.mock.calls[0])).toContain('"coach"');
    expect([mockApi.register, mockApple, mockGoogle].reduce((all, one) => all + one.mock.calls.length, 0)).toBe(1);
  });
});

describe('the coach code of a client', () => {
  it('is a closed line, and signing up without it works', async () => {
    const view = await form('client');
    expect(view.queryByTestId('invite-code-input')).toBeNull();
    expect(view.queryByTestId('paste-invite-code')).toBeNull();
    await fill(view);
    await fireEvent.press(view.getByTestId('create-account-submit'));
    expect(mockApi.register).toHaveBeenCalledWith({ name: 'Sam Rivera', email: 'sam@example.com', password: 'Secret1!', phone: '07123456789' }, 'client');
    expect(mockApi.signupWithCode).not.toHaveBeenCalled();
  });
  it('a tap opens the field and Paste, and takes a screen reader there without the keyboard', async () => {
    const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => undefined);
    const view = await form('client');
    const line = view.getByTestId('invite-code-open');
    expect(line.props).toMatchObject({ accessibilityRole: 'button', accessibilityState: { expanded: false }, accessibilityLabel: 'Have a coach code? You can add it now or later.' });
    expect(StyleSheet.flatten(line.props.style).minHeight).toBeGreaterThanOrEqual(44);
    await fireEvent.press(line);
    expect(view.queryByTestId('invite-code-open')).toBeNull();
    expect(view.getByText('INVITE CODE (OPTIONAL)')).toBeTruthy();
    expect(view.getByTestId('paste-invite-code')).toBeTruthy();
    expect(view.getByTestId('invite-code-input').props.autoFocus).toBeFalsy();
    expect(focus).toHaveBeenCalledWith(expect.anything(), 'focus');
  });
  it('a code that was typed stays open and means a client: today\'s sentence stands in place of the link', async () => {
    const view = await form('client');
    await fireEvent.press(view.getByTestId('invite-code-open'));
    await fireEvent.changeText(view.getByTestId('invite-code-input'), 'GP-TEST1');
    expect(view.queryByTestId('role-choice-change')).toBeNull();
    expect(down(view).slice(1, 3)).toEqual(['Create a client account.', 'An invite code always means a client account.']);
    await fireEvent.changeText(view.getByTestId('invite-code-input'), '');
    expect(view.getByTestId('invite-code-input')).toBeTruthy();
    expect(view.getByTestId('role-choice-change')).toBeTruthy();
  });
  it('a code is never hidden behind the closed line: after Back and the tile it stands in its open field, and the field stays when it is emptied', async () => {
    const view = await open(undefined, null); // the first page offers "I have an invite code" then
    await fireEvent.press(view.getByTestId('role-choice-invite-code'));
    mockPasted.mockResolvedValue('GP-TEST1');
    await fireEvent.press(view.getByTestId('paste-invite-code'));
    expect(view.getByTestId('invite-code-input').props.value).toBe('GP-TEST1');
    await fireEvent.press(view.getByLabelText('Back'));
    await fireEvent.press(view.getByTestId('role-choice-client'));
    await fireEvent.press(view.getByTestId('role-choice-continue'));
    expect(view.getByTestId('invite-code-input').props.value).toBe('GP-TEST1');
    expect(view.queryByTestId('invite-code-open')).toBeNull();
    await fireEvent.changeText(view.getByTestId('invite-code-input'), '');
    expect(view.getByTestId('invite-code-input')).toBeTruthy();
  });
  it('is open from the start when it came with a link, when "I have an invite code" was tapped, and when the server asks for one', async () => {
    const linked = await open({ invite_code: 'GP-TEST1' });
    expect(linked.getByTestId('invite-code-input').props.value).toBe('GP-TEST1');
    await linked.unmount();

    const asked = await open(undefined, { ...POLICY, invite_code_required: true });
    await fireEvent.press(asked.getByTestId('role-choice-invite-code'));
    expect(asked.getByTestId('invite-code-input').props.autoFocus).toBe(true);
    await asked.unmount();

    const needed = await form('client', { ...POLICY, invite_code_required: true });
    expect(needed.getByText('INVITE CODE')).toBeTruthy();
    expect(needed.getByTestId('request-access-link')).toBeTruthy();
    expect(needed.getByTestId('role-choice-change')).toBeTruthy(); // one line, and it is the way to the coach's form
  });
  it.each([
    [{ valid: true, coach_name: 'Maya Patel' }, 'You are joining Maya Patel.'],
    [{ valid: true, coach_name: 'Maya Patel', business_name: 'Patel Strength' }, 'You are joining Patel Strength.'],
    [{ valid: true, coach_name: 'maya@example.com' }, 'You are joining your coach.'],
  ])('by the link of a coach (%j) the one line is "%s"', async (preview, line) => {
    mockApi.getInvitePreview.mockResolvedValue({ data: preview });
    const view = await open({ invite_code: 'GP-TEST1' });
    expect(down(view).slice(0, 4)).toEqual(['Step 1 of 2', 'Create a client account.', line, 'FULL NAME']);
    expect(view.queryByTestId('role-choice-change')).toBeNull();
  });
  it.each([['android', 1], ['ios', 0]] as const)('after "I have an invite code" the form opens at the code, once, on %s', async (os, rolls) => {
    const was = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: os, configurable: true });
    try {
      const view = await open(undefined, null); // the rules could not be read: the first page offers the link
      await fireEvent.press(view.getByTestId('role-choice-invite-code'));
      const laid = { nativeEvent: { layout: { x: 0, y: 690, width: 364, height: 150 } } };
      for (let i = 0; i < 2; i += 1) {
        await fireEvent(view.getByTestId('invite-code-place'), 'layout', laid);
        await act(async () => { await new Promise((done) => requestAnimationFrame(() => done(undefined))); });
      }
      expect(scrollTo.mock.calls).toEqual(Array.from({ length: rolls }, () => [{ y: 690 - 24, animated: false }]));
      await view.unmount();

      const second = await form('client'); // its own line opens the code where the finger is: nothing rolls
      await fireEvent.press(second.getByTestId('invite-code-open'));
      scrollTo.mockClear();
      await fireEvent(second.getByTestId('invite-code-place'), 'layout', laid);
      await act(async () => { await new Promise((done) => requestAnimationFrame(() => done(undefined))); });
      expect(scrollTo).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(Platform, 'OS', { value: was, configurable: true });
    }
  });
  it('while the coach of a link is read the line keeps its room, and the fields do not jump', async () => {
    let answer: (v: unknown) => void = () => undefined;
    mockApi.getInvitePreview.mockReturnValue(new Promise((done) => { answer = done; }));
    const view = await open({ invite_code: 'GP-TEST1' });
    const field = () => onPhone([view.toJSON() as unknown as Part], { width: 412, height: 915, fontScale: 1, insets }).find(({ part }) => part.props.accessibilityLabel === 'Full name')!.y;
    const before = field();
    expect(down(view).slice(0, 3)).toEqual(['Step 1 of 2', 'Create a client account.', 'FULL NAME']);
    await act(async () => answer({ data: { valid: true, coach_name: 'Maya Patel' } }));
    expect(down(view)[2]).toBe('You are joining Maya Patel.');
    expect(field()).toBe(before);
  });
  it('by a link whose code is not known no coach is named, and the page says so at the code', async () => {
    mockApi.getInvitePreview.mockResolvedValue({ data: { valid: false } });
    const view = await open({ invite_code: 'GP-OLD' });
    expect(down(view)[2]).toBe('An invite code always means a client account.');
    expect(view.getByText('This code is not currently active.')).toBeTruthy();
  });
});

describe('on the wrong form', () => {
  const FIELDS = [['Full name', 'Sam Rivera'], ['Email', 'sam@example.com'], ['Password', 'Secret1!'], ['Phone number, optional', '07123456789']];

  it('one tap opens the other form, there and back, and what was typed stays', async () => {
    const view = await form('client');
    await fill(view);
    for (const [title, step] of [['Create a coach account.', 'Step 2 of 3'], ['Create a client account.', 'Step 2 of 4']]) {
      aMomentLater();
      await fireEvent.press(view.getByTestId('role-choice-change'));
      expect(view.queryByTestId('role-choice')).toBeNull();
      expect(down(view).slice(0, 2)).toEqual([step, title]);
      for (const [label, words] of FIELDS) expect(view.getByLabelText(label).props.value).toBe(words);
    }
  });
  it.each([['client', 'Create a coach account.'], ['coach', 'Create a client account.']] as const)('two quick taps from the %s form end on the other one, and a tap after that turns it back', async (role, other) => {
    const view = await form(role);
    await fireEvent.press(view.getByTestId('role-choice-change'));
    clock += 250;
    await fireEvent.press(view.getByTestId('role-choice-change'));
    expect(down(view)[1]).toBe(other);
    aMomentLater();
    await fireEvent.press(view.getByTestId('role-choice-change'));
    expect(down(view)[1]).toBe(`Create a ${role} account.`);
  });
  it.each([['client', 100], ['coach', 100], ['client', 130], ['coach', 130]] as const)('from the %s form, text at %d percent: the link is as wide as its words, and 44 high', async (role, text) => {
    const view = await form(role);
    const laid = onPhone([view.toJSON() as unknown as Part], { width: 412, height: 915, fontScale: text / 100, insets });
    const link = laid.find(({ part }) => part.props.testID === 'role-choice-change')!;
    const field = laid.find(({ part }) => part.props.accessibilityLabel === 'Full name')!;
    expect(link.x).toBeLessThan(field.x + 1);
    expect(link.x + link.width).toBeLessThan(field.x + field.width - 30);
    expect(link.height).toBeGreaterThanOrEqual(44);
  });
  it('the coach\'s own tick is kept over the client form and back, and the client\'s request carries nothing of it', async () => {
    const view = await form('coach');
    await fill(view);
    await fireEvent.press(view.getByTestId('create-account-coach-terms'));
    await fireEvent.press(view.getByTestId('role-choice-change'));
    expect(view.queryByTestId('create-account-coach-terms')).toBeNull();
    aMomentLater();
    await fireEvent.press(view.getByTestId('role-choice-change'));
    expect(view.getByTestId('create-account-coach-terms').props.accessibilityState).toMatchObject({ checked: true });
    await fireEvent.press(view.getByTestId('create-account-submit'));
    expect(mockApi.register.mock.calls.map((call) => call[1])).toEqual(['coach']);
  });
  it('the other form signs up for the other role, and the coach\'s box starts empty there', async () => {
    const view = await form('client');
    await fill(view);
    await fireEvent.press(view.getByTestId('role-choice-change'));
    await fireEvent.press(view.getByTestId('create-account-submit'));
    expect(mockApi.register).not.toHaveBeenCalled();
    await fireEvent.press(view.getByTestId('create-account-coach-terms'));
    await fireEvent.press(view.getByTestId('create-account-submit'));
    expect(mockApi.register.mock.calls.map((call) => call[1])).toEqual(['coach']);
  });
  it('an answer to the first form does not stand on the other one', async () => {
    mockApi.register.mockRejectedValue({ response: { status: 409, data: { message: 'Email already registered' } } });
    const view = await form('client');
    await fill(view);
    await fireEvent.press(view.getByTestId('create-account-submit'));
    expect(await view.findByTestId('signup-issue-email_exists')).toBeTruthy();
    await fireEvent.press(view.getByTestId('role-choice-change'));
    expect(view.queryByTestId('signup-issue-email_exists')).toBeNull();
    await view.unmount();

    mockGoogle.mockResolvedValue({ success: false, error: 'Google did not answer.' });
    const second = await form('client');
    await fireEvent.press(second.getByLabelText('Continue with Google'));
    expect(await second.findByTestId('signup-error')).toBeTruthy();
    await fireEvent.press(second.getByTestId('role-choice-change'));
    expect(second.queryByTestId('signup-error')).toBeNull();
  });
  it('while a request runs the link does nothing', async () => {
    let answer: (v: unknown) => void = () => undefined;
    mockApi.register.mockReturnValue(new Promise((done) => { answer = done; }));
    const view = await form('client');
    await fill(view);
    const pressing = fireEvent.press(view.getByTestId('create-account-submit'));
    await waitFor(() => expect(mockApi.register).toHaveBeenCalledTimes(1));
    await fireEvent.press(view.getByTestId('role-choice-change'));
    expect(down(view)[1]).toBe('Create a client account.');
    await act(async () => answer({ data: { requires_verification: true } }));
    await pressing;
    expect(mockApi.register.mock.calls.map((call) => call[1])).toEqual(['client']);
  });
  it('Back still goes to the first page, with the tile of this form picked', async () => {
    const view = await form('client');
    await fireEvent.press(view.getByTestId('role-choice-change'));
    await fireEvent.press(view.getByLabelText('Back'));
    expect(view.getByTestId('role-choice-coach').props.accessibilityState).toMatchObject({ checked: true });
  });
});

describe('on the glass', () => {
  /** The page laid out, without the cap on any text when `whole`. */
  const lay = (view: Drawn, phone: { width: number; height: number; fontScale: number }, whole = false) => {
    const uncut = (p: Part): Part => ({ ...p, props: { ...p.props, numberOfLines: 0 }, children: (p.children ?? []).map((c) => (typeof c === 'string' ? c : uncut(c))) });
    const tree = view.toJSON() as unknown as Part;
    return onPhone([whole ? uncut(tree) : tree], { ...phone, insets });
  };

  it.each(['client', 'coach'] as const)('412 by 915, %s: name, email and password are in view at once', async (role) => {
    const laid = lay(await form(role), { width: 412, height: 915, fontScale: 1 });
    const area = laid.find(({ part }) => /ScrollView$/.test(part.type))!;
    for (const label of ['Full name', 'Email', 'Password']) {
      const field = laid.find(({ part }) => part.props.accessibilityLabel === label)!;
      expect(field.y).toBeGreaterThan(area.y);
      expect(field.y + field.height).toBeLessThan(area.y + area.height);
    }
  });

  it.each(['client', 'coach', 'code open', 'link'] as const)('360 by 780 with text at 130 percent, %s: nothing is cut, and all of it rolls', async (state) => {
    const view = state === 'link' ? await open({ invite_code: 'GP-TEST1' }) : await form(state === 'coach' ? 'coach' : 'client');
    if (state === 'code open') await fireEvent.press(view.getByTestId('invite-code-open'));
    const phone = { width: 360, height: 780, fontScale: 1.3 };
    const [laid, whole] = [lay(view, phone), lay(view, phone, true)];
    const area = laid.find(({ part }) => /ScrollView$/.test(part.type))!;
    expect(area.y + area.height).toBe(780); // no foot
    const rolls = new Set(parts(area.part));
    laid.forEach((p, i) => {
      if (p.width > 0) expect([said(p.part) || p.part.type, p.x >= 0 && p.x + p.width <= 360.01]).toEqual([expect.anything(), true]);
      if (p.part.type === 'Text') expect([said(p.part), p.height]).toEqual([said(p.part), whole[i].height]);
    });
    for (const id of ['create-account-submit', 'create-account-legal', 'apple-button', 'Continue with Google', 'Sign in', ...(state === 'code open' ? ['paste-invite-code'] : [])]) {
      const part = laid.find((p) => p.part.props.testID === id || p.part.props.accessibilityLabel === id)!;
      expect([id, rolls.has(part.part), part.height >= 44 || id === 'create-account-legal']).toEqual([id, true, true]);
    }
  });

  it('with very large text the step wraps in its own room and stays on the glass', async () => {
    const view = await form('client');
    const laid = lay(view, { width: 320, height: 568, fontScale: 3 });
    const pill = laid.find(({ part }) => part.props.testID === 'signup-step-pill')!;
    expect(pill.x + pill.width).toBeLessThanOrEqual(320);
    expect(view.getByTestId('signup-step-bars', HIDDEN).children).toHaveLength(4);
  });
});
