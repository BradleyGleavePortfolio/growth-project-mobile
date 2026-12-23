/** Scratch: the account's own email address in the first card of Delete account, measured with src/testSupport/phoneScreen.ts (growth-project-mobile#1175). */
import React from 'react';
import { writeFileSync } from 'fs';
import { Dimensions, StyleSheet } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';

const mockNavigation = {
  goBack: jest.fn(), navigate: jest.fn(), addListener: () => () => undefined, getState: () => ({ type: 'stack' }),
  getParent: () => ({ getState: () => ({ type: 'tab' }), getParent: () => undefined }),
};
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ size, style }: { size: number; style?: unknown }) => require('react').createElement(require('react-native').View, { style: [{ width: size, height: size }, style] }),
}));
jest.mock('@react-navigation/native', () => ({ NavigationContext: require('react').createContext(null), useNavigation: () => mockNavigation, useFocusEffect: () => undefined }));
let mockEmail = '';
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u', email: mockEmail, role: 'student' }) }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn() }));
jest.mock('../../../services/authActions', () => ({ signOut: jest.fn() }));
jest.mock('../../../utils/appleAuth', () => ({ isAppleAuthAvailable: jest.fn(async () => true), reauthenticateWithApple: jest.fn() }));
jest.mock('../../../utils/googleReauth', () => ({ reauthenticateWithGoogle: jest.fn() }));
jest.mock('../../../utils/authProviders', () => ({ getSignInProviders: jest.fn(async () => ['email']) }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() }, isAccountDeletedError: () => false, deletionApi: { getDeletionStatus: jest.fn(async () => ({ data: { state: 'none', grace_days: 14 } })) } }));
import { sides } from './LO1144r2.tree';
import DeleteAccountScreen from '../DeleteAccountScreen';

const said = (n: Part | string): string => (typeof n === 'string' ? n : (n.children ?? []).map(said).join(''));
/** the widths of the app's own fonts through onPhone itself: a word alone on an endless phone */
const alone: Record<string, number> = {};
const need = (word: string, style: object, max: number | undefined, t: number): number => {
  const key = JSON.stringify([word, style, max, t]);
  alone[key] ??= onPhone([{ type: 'View', props: { style: { flexDirection: 'row' } }, children: [{ type: 'Text', props: { style: { ...style, flexShrink: 0 }, maxFontSizeMultiplier: max }, children: [word] }] }], { width: 5000, height: 500, fontScale: t })[2].width;
  return alone[key];
};
const EMAILS = ['alex@example.com', 'robin@example.com', 'alexandra.hale@example.com', 'morgan-whitcombe@example.com', 'christina_anderson1987@example.com', 'mmmwwwmmmwww@example.com', 'bartholomew.featherstonehaugh@example.co.uk', 'jo@example.org'];
it('emails', async () => {
  const out: string[] = ['email|width|text|room|whole needs|turned|widest piece needs|state'];
  for (mockEmail of EMAILS) for (const w of [320, 360, 375, 390, 412]) for (const t of [1, 1.3, 1.5, 2, 2.35, 3.1]) {
    const size = { width: w, height: 844, scale: 3, fontScale: t }; Dimensions.set({ window: size, screen: size });
    const ui = await render(<SafeAreaInsetsContext.Provider value={{ top: 24, bottom: 24, left: 0, right: 0 }}><DeleteAccountScreen navigation={mockNavigation as never} /></SafeAreaInsetsContext.Provider>);
    await act(async () => { await new Promise((r) => setTimeout(r, 2)); });
    const tree = ui.toJSON() as unknown as Part;
    let drawn = ''; let style = {};
    const find = (n: Part | string) => { if (typeof n === 'string') return; if (n.type === 'Text' && said(n).replace(/\u200B/g, '') === mockEmail) { drawn = said(n); style = StyleSheet.flatten(n.props.style as object) as object; } (n.children ?? []).forEach(find); };
    find(tree);
    const all = onPhone([sides(tree) as Part], { width: w, height: 844, fontScale: t });
    const line = all.find((p) => p.part.type === 'Text' && said(p.part).startsWith('When you confirm below')) as Placed;
    expect(line.part.props.accessibilityLabel).toContain(`the account ${mockEmail} is`);
    await ui.unmount();
    const whole = need(mockEmail, style, undefined, t); const pieces = drawn.split('\u200B').map((x) => need(x, style, undefined, t)); const most = Math.max(...pieces);
    const points = mockEmail.replace(/@|\.(?=.*@)/g, '$&\u200B').split('\u200B').map((x) => need(x, style, undefined, t));
    const state = most <= line.width + 0.5 ? (pieces.length > 1 && whole <= line.width ? 'turned, would fit a line' : 'ok') : Math.max(...points) <= line.width ? 'BREAKS BY LETTERS, the points would help' : 'a piece is wider than the card';
    out.push([mockEmail, w, Math.round(t * 100), Math.round(line.width), Math.round(whole), pieces.length > 1, Math.round(most), state].join('|'));
  }
  writeFileSync(process.env.LO_OUT as string, out.join('\n') + '\n');
}, 600000);
