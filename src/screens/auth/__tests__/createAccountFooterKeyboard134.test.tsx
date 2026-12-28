/**
 * CLIENT-POLISH-134 (agent 134, B13 B29; AUTH-ENTRY-133 optional items):
 *  - no lone "or" divider: it shows only over a real provider button (Apple
 *    once this device offers it, Google when advertised), never on its own;
 *  - SIGN-UP-CHOICE-M: nothing is fixed at the foot; sharing sentence, Create
 *    account and terms stand together at the end of the form, with the keyboard
 *    up and down.
 */
import React from 'react';
import { Keyboard, Platform, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';

const mockGetSignupPolicy = jest.fn();
const mockPreview = jest.fn();
jest.mock('../../../services/api', () => ({
  authApi: {
    getSignupPolicy: (...a: unknown[]) => mockGetSignupPolicy(...a),
    getInvitePreview: (...a: unknown[]) => mockPreview(...a),
    validateInviteCode: (...a: unknown[]) => mockPreview(...a),
  },
}));
jest.mock('../../../utils/appleAuth', () => ({ signInWithApple: jest.fn() }));
jest.mock('../../../utils/googleAuth', () => ({ signInWithGoogle: jest.fn() }));
// The real button renders only when this device offers Sign in with Apple and
// then calls onAvailable; the mock does the same from a test switch.
const mockApple = { available: false };
jest.mock('../../../components/AppleSignInButton', () => {
  const ReactActual = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  function MockAppleButton({ onAvailable }: { onAvailable?: () => void }) {
    ReactActual.useEffect(() => { if (mockApple.available) onAvailable?.(); }, [onAvailable]);
    return mockApple.available ? <Text>Continue with Apple</Text> : null;
  }
  return { __esModule: true, default: MockAppleButton };
});
jest.mock('../../../lib/coachSharingNotice', () => ({
  ...jest.requireActual('../../../lib/coachSharingNotice'),
  useCoachSharingNotice: () => 'coach_sharing_join_v1',
}));
jest.mock('../../../theme/ThemeProvider', () => ({
  useTheme: () => ({
    colors: new Proxy({}, { get: () => '#000000' }),
    semanticColors: jest.requireActual('../../../theme/tokens').lightTokens,
  }),
}));

import CreateAccountScreen from '../CreateAccountScreen';
import { __resetSignupPolicyCacheForTests } from '../../../lib/signupPolicy';
import { footerBottomPadding } from '../../../ui';

const ANDROID_360 = { top: 24, bottom: 16, left: 0, right: 0 };
const POLICY = (providers: string[]) => ({ data: { invite_code_required: false, providers, role_choice: false } });
const nav = () => ({ navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn(), canGoBack: () => true });

// Keyboard events: capture the listeners the screen registers.
const listeners: Record<string, Array<() => void>> = {};
const realOS = Platform.OS;
// The divider is hidden from screen readers (decorative), so queries include hidden elements.
const HIDDEN = { includeHiddenElements: true } as const;

async function renderCreate(providers: string[]) {
  mockGetSignupPolicy.mockResolvedValue(POLICY(providers));
  const ui = await render(
    <SafeAreaInsetsContext.Provider value={ANDROID_360}>
      <CreateAccountScreen navigation={nav() as never} />
    </SafeAreaInsetsContext.Provider>,
  );
  await waitFor(() => expect(ui.queryByTestId('signup-policy-loading')).toBeNull());
  return ui;
}
const keyboard = async (event: string) => {
  await act(async () => { (listeners[event] ?? []).forEach((fn) => fn()); });
};

beforeEach(async () => {
  jest.clearAllMocks();
  __resetSignupPolicyCacheForTests();
  await AsyncStorage.clear();
  mockApple.available = false;
  mockPreview.mockResolvedValue({ data: { valid: true, coach_name: 'Bradley Gleave' } });
  for (const k of Object.keys(listeners)) delete listeners[k];
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((event: string, fn: () => void) => {
    (listeners[event] ??= []).push(fn);
    return { remove: jest.fn() };
  }) as never);
});
afterEach(() => {
  Platform.OS = realOS;
  jest.restoreAllMocks();
});

describe('the "or" divider', () => {
  it('iOS without Sign in with Apple and without Google: no lone "or"', async () => {
    Platform.OS = 'ios';
    const ui = await renderCreate(['email']);
    expect(ui.queryByTestId('create-account-or', HIDDEN)).toBeNull();
    expect(ui.queryByText('or', HIDDEN)).toBeNull();
  });

  it('iOS with Sign in with Apple: "or" between Create account and the Apple button', async () => {
    Platform.OS = 'ios';
    mockApple.available = true;
    const ui = await renderCreate(['email', 'apple']);
    expect(ui.getByText('Continue with Apple')).toBeTruthy();
    const tree = JSON.stringify(ui.toJSON());
    expect(tree.indexOf('create-account-submit')).toBeLessThan(tree.indexOf('create-account-or'));
    expect(tree.indexOf('create-account-or')).toBeLessThan(tree.indexOf('Continue with Apple'));
  });

  it('Android with Google: "or" over Google only (no Apple button)', async () => {
    Platform.OS = 'android';
    const ui = await renderCreate(['email', 'google', 'apple']);
    const tree = JSON.stringify(ui.toJSON());
    expect(tree).not.toContain('Continue with Apple');
    expect(tree.indexOf('create-account-or')).toBeGreaterThan(-1);
    expect(tree.indexOf('create-account-or')).toBeLessThan(tree.indexOf('Continue with Google'));
  });

  it('Android without Google: no providers block and no "or"', async () => {
    Platform.OS = 'android';
    const ui = await renderCreate(['email', 'apple']);
    expect(ui.queryByTestId('create-account-providers', HIDDEN)).toBeNull();
    expect(ui.queryByTestId('create-account-or', HIDDEN)).toBeNull();
  });
});

// #DYN-E87, "put the account info first": the button stands in the page with the two sentences beside it, so a keyboard
// has nothing to push up over the fields.
describe('the end of the form with the keyboard open (Android 360x800)', () => {
  it('sentence, button and terms stand together in the page, keyboard up or down; nothing is fixed', async () => {
    Platform.OS = 'android';
    const ui = await renderCreate(['email']);
    await fireEvent.press(ui.getByTestId('invite-code-open'));
    await fireEvent.changeText(ui.getByTestId('invite-code-input'), 'GP-BRADLEY');
    const together = () => {
      expect(ui.queryByTestId('create-account-register-footer')).toBeNull();
      const end = within(within(ui.getByTestId('create-account-register-scroll')).getByTestId('create-account-end'));
      const read = JSON.stringify(ui.toJSON());
      const places = ['coach-sharing-notice', 'create-account-submit', 'create-account-legal'].map((id) => { expect(end.getByTestId(id)).toBeTruthy(); return read.indexOf(`"${id}"`); });
      expect(places).toEqual([...places].sort((a, b) => a - b));
      expect(ui.getAllByTestId('create-account-submit')).toHaveLength(1);
    };
    together();
    await keyboard('keyboardDidShow');
    together();
    await keyboard('keyboardDidHide');
    together();
  });

  it('the page clears the bottom bar by itself, now that no foot does', async () => {
    Platform.OS = 'android';
    const ui = await renderCreate(['email']);
    expect(StyleSheet.flatten(ui.getByTestId('create-account-register-scroll').props.contentContainerStyle).paddingBottom).toBe(footerBottomPadding(ANDROID_360.bottom));
  });

  it('keeps the field being typed in mounted (no remount when the keyboard comes)', async () => {
    Platform.OS = 'android';
    const ui = await renderCreate(['email']);
    await fireEvent.press(ui.getByTestId('invite-code-open'));
    const before = ui.getByTestId('invite-code-input');
    await keyboard('keyboardDidShow');
    expect(ui.getByTestId('invite-code-input')).toBe(before);
  });
});
