/**
 * LO-1144-r1, laid out by the installed React Native's own layout engine (LO1144r1.phoneLayout.ts), with every word
 * measured from the app's font files.
 * B1: Keep my account and Sign out stay over the lower edge of the page when Keep my account is refused, at every size
 * the review rule names (360x640, 375x667, 390x844; text at 100, 130 and 200 percent).
 * B2: Blocked users: where the page sends Unblock under the name, the phone does so too. The engine gives the one child of
 * a row that both grows and shrinks a basis of 0 (CalculateLayout.cpp, singleFlexChild), so a basis of 60 percent there
 * never makes the row turn; a browser counts it. C1: "Blocked" and the date never break inside themselves.
 */
import React from 'react';
import { Alert, Dimensions, StyleSheet } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

let mockTabs = true;
const mockNavigation = {
  goBack: jest.fn(), navigate: jest.fn(), addListener: () => () => undefined, getState: () => ({ type: 'stack' }),
  getParent: () => (mockTabs ? { getState: () => ({ type: 'tab' }), getParent: () => undefined } : undefined),
};
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ size, style }: { size: number; style?: unknown }) => require('react').createElement(require('react-native').View, { style: [{ width: size, height: size }, style] }),
}));
jest.mock('@react-navigation/native', () => ({
  NavigationContext: require('react').createContext(null), useNavigation: () => mockNavigation, useFocusEffect: () => undefined,
}));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u', email: 'alex@example.com', role: 'student' }) }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn() }));
jest.mock('../../../services/authActions', () => ({ signOut: jest.fn() }));
jest.mock('../../../utils/appleAuth', () => ({ isAppleAuthAvailable: jest.fn(async () => true), reauthenticateWithApple: jest.fn() }));
jest.mock('../../../utils/googleReauth', () => ({ reauthenticateWithGoogle: jest.fn() }));
jest.mock('../../../utils/authProviders', () => ({ getSignInProviders: jest.fn(async () => ['email']) }));
let mockRefusal: unknown;
let mockName = '';
jest.mock('../../../services/api', () => ({
  __esModule: true, default: { get: jest.fn(), post: jest.fn() }, isAccountDeletedError: () => false,
  deletionApi: {
    getDeletionStatus: jest.fn(async () => ({ data: { state: 'confirmed', grace_days: 14, purge_after: '2027-09-28T12:00:00Z', cancellable: true } })),
    cancelDeletion: () => Promise.reject(mockRefusal),
  },
}));
jest.mock('../../../api/messagesApi', () => ({
  messagesModerationApi: { listBlocked: jest.fn(async () => ({ blocked: [{ blockedId: 'b1', displayName: mockName, blockedAt: '2026-12-23T18:00:00Z' }] })), unblock: jest.fn() },
}));

import { useBlockedUsersStore } from '../../../store/blockedUsersStore';
import BlockedUsersScreen from '../BlockedUsersScreen';
import DeleteAccountScreen from '../DeleteAccountScreen';
import { layOut, wordWidth, type Host } from './LO1144r1.phoneLayout';

jest.setTimeout(300000);
/** width, height, the phone's own room at the top and at the foot */
const PHONES = [[360, 640, 24, 24], [375, 667, 20, 0], [390, 844, 47, 34]] as const;
const TEXT = [1, 1.3, 2] as const;
const answered = (status: number) => ({ isAxiosError: true, message: 'no', response: { status, data: { request_id: '3f2b8c1e-0000' } } });
const REFUSED: Array<[string, unknown]> = [
  ['no signal', { isAxiosError: true, message: 'Network Error' }], ['too many attempts', answered(429)],
  ['already being completed', answered(409)], ['a server problem', answered(500)],
];
const phone = (width: number, height: number, fontScale: number) => { const size = { width, height, scale: 3, fontScale }; Dimensions.set({ window: size, screen: size }); };
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 5)); });
const inPhone = (el: React.ReactElement, top: number, bottom: number) => (
  <SafeAreaInsetsContext.Provider value={{ top, bottom, left: 0, right: 0 }}>{el}</SafeAreaInsetsContext.Provider>
);

describe('B1: Keep my account is refused', () => {
  it.each(REFUSED)('%s: both buttons end over the lower edge and the answer is in sight, on three phones at three text sizes', async (_why, refusal) => {
    const wrong: string[] = [];
    for (const tabs of [true, false]) for (const [width, height, top, bottom] of PHONES) for (const text of TEXT) {
      mockTabs = tabs;
      mockRefusal = refusal;
      phone(width, height, text);
      const ask = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
      const ui = await render(inPhone(<DeleteAccountScreen navigation={mockNavigation as never} />, top, bottom));
      await settle();
      await act(async () => { fireEvent.press(ui.getByTestId('keep-account-button')); });
      await act(async () => { await ask.mock.calls[0][2]?.[1].onPress?.(); });
      const edge = height - (tabs ? 64 + bottom : 0); // the app's tab bar (ClientNavigator)
      const laid = layOut(ui.toJSON() as unknown as Host, { width, height: edge, fontScale: text });
      const end = (id: string) => { const f = laid.frame((n) => n.props.testID === id)[0]; return f.y + f.height; };
      const answer = laid.frame((n) => n.props.accessibilityLiveRegion === 'assertive')[0];
      const at = `${width}x${height} at ${text * 100} percent${tabs ? '' : ', no tab bar'}`;
      for (const id of ['keep-account-button', 'sign-out-button']) if (end(id) > edge) wrong.push(`${at}: ${id} ends ${Math.round(end(id) - edge)} pt under the lower edge`);
      if (!answer || answer.y > edge - 44) wrong.push(`${at}: the answer is not in sight`);
      await ui.unmount();
      ask.mockRestore();
    }
    expect(wrong).toEqual([]);
  });
});

const said = (n: Host | string): string => (typeof n === 'string' ? n : (n.children ?? []).map(said).join(''));
/** One blocked person's row as the phone draws it: where Unblock stands, and the words that have less room than they need. */
async function row(name: string, width: number, text: number) {
  mockTabs = true;
  mockName = name;
  await useBlockedUsersStore.getState().reset();
  phone(width, 844, text);
  const ui = await render(inPhone(<BlockedUsersScreen />, 20, 0));
  await settle();
  const { all } = layOut(ui.toJSON() as unknown as Host, { width, height: 780, fontScale: text });
  const line = (is: (words: string) => boolean) => all.find((a) => a.node.type === 'Text' && is(said(a.node)))!;
  const who = line((w) => w === name);
  const button = all.find((a) => a.node.props.accessibilityLabel === `Unblock ${name}`)!;
  const broken: string[] = [];
  for (const { node, frame } of [who, line((w) => /^Blocked \d/.test(w))]) {
    const style = StyleSheet.flatten(node.props.style) as { fontFamily: string; fontSize: number };
    for (const word of said(node).split(' ')) {
      const needs = wordWidth(word, style.fontFamily, style.fontSize * text);
      if (needs > frame.width + 0.5) broken.push(`"${word}" needs ${Math.round(needs)} pt and has ${Math.round(frame.width)}`);
    }
  }
  await ui.unmount();
  return { under: button.frame.y >= who.frame.y + who.frame.height, broken: broken.map((b) => `${name}, ${width} wide at ${text * 100} percent: ${b}`) };
}

describe('B2: Unblock goes under a long name, or under the name with large text', () => {
  it.each([['Robin Vale', 1.5], ['Robin Vale', 2], ['Christina Anderson', 1.5], ['Christina Anderson', 2]] as const)('%s at %d: on 360, 375 and 390 wide the button is under the name and no word breaks', async (name, text) => {
    const wrong: string[] = [];
    for (const width of [360, 375, 390]) {
      const { under, broken } = await row(name, width, text);
      if (!under) wrong.push(`${width} wide: Unblock stands beside the name`);
      wrong.push(...broken);
    }
    expect(wrong).toEqual([]);
  });

  it('Christina Anderson at 130 percent, 360 wide: no word breaks', async () => {
    expect((await row('Christina Anderson', 360, 1.3)).broken).toEqual([]);
  });
});

describe('C1: a short name beside the button', () => {
  it('"Blocked" and the date stay whole at 320 and 360 wide with text at 100 and 130 percent', async () => {
    const wrong: string[] = [];
    for (const width of [320, 360]) for (const text of [1, 1.3]) wrong.push(...(await row('Robin Vale', width, text)).broken);
    expect(wrong).toEqual([]);
  });
});
