/**
 * LO lens, round 1 on SIGNIN-C-M: "Check your inbox" after a tap.
 * B1: the answer to "I verified my email" must be where the person looks. The button is pinned now and the answer is
 *     drawn at the end of the scroll area, so on a short phone, or with larger text, it lands under the button.
 *     Any of these passes: the page scrolls to the answer, or the answer stands in the pinned footer or above the card.
 * B2: while "Send another link in 60s" counts, "Use a different email" must keep its place on a 390 wide phone.
 */
import React from 'react';
import { readFileSync } from 'fs';
import { ScrollView, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

const mockLogin = jest.fn();
jest.mock('../../../services/api', () => ({
  authApi: {
    getSignupPolicy: () => Promise.resolve({ data: { invite_code_required: false, providers: ['email'], role_choice: true } }),
    getInvitePreview: jest.fn(),
    register: jest.fn(() => Promise.resolve({ data: {} })),
    signupWithCode: jest.fn(),
    login: () => mockLogin(),
    resendVerification: jest.fn(() => Promise.resolve({ data: {} })),
  },
}));
jest.mock('../../../services/secureStorage', () => ({
  secureStorage: { getItem: jest.fn(() => Promise.resolve(null)), setItem: jest.fn(() => Promise.resolve()), removeItem: jest.fn(() => Promise.resolve()) },
}));
jest.mock('../../../utils/appleAuth', () => ({ signInWithApple: jest.fn() }));
jest.mock('../../../utils/googleAuth', () => ({ signInWithGoogle: jest.fn() }));
jest.mock('../../../components/AppleSignInButton', () => ({ __esModule: true, default: () => null }));
jest.mock('../../../theme/ThemeProvider', () => ({
  useTheme: () => ({
    colors: jest.requireActual('../../../constants/colors').default,
    semanticColors: jest.requireActual('../../../theme/tokens').lightTokens,
  }),
}));

import CreateAccountScreen from '../CreateAccountScreen';
import { __resetSignupPolicyCacheForTests } from '../../../lib/signupPolicy';

type View = Awaited<ReturnType<typeof render>>;
type Node = { props: Record<string, unknown>; children: (Node | string)[]; parent: Node | null };
type Style = Record<string, number | string | string[] | undefined>;
const flat = (n: unknown) => (StyleSheet.flatten((n as Node).props.style as never) ?? {}) as Style;
const nav = () => ({ navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), canGoBack: () => true }) as never;

async function inbox(): Promise<View> {
  const view = await render(<CreateAccountScreen navigation={nav()} route={undefined} />);
  await fireEvent.press(await view.findByTestId('role-choice-client'));
  await fireEvent.press(view.getByTestId('role-choice-continue'));
  await fireEvent.changeText(view.getByLabelText('Full name'), 'Jordan');
  await fireEvent.changeText(view.getByLabelText('Email'), 'jordan@example.com');
  await fireEvent.changeText(view.getByLabelText('Password'), 'Secret1!');
  await fireEvent.press(view.getByTestId('create-account-submit'));
  await view.findByTestId('create-account-verify');
  return view;
}
const above = (n: Node | null, id: string): boolean => !!n && (n.props.testID === id || above(n.parent, id));

/** Advance widths from the app's own font file (cmap format 4, hmtx): what a phone lays the label out with. */
function measure(face: string): (text: string, size: number) => number {
  const b = readFileSync(require.resolve(`@expo-google-fonts/inter/${face}/Inter_${face}.ttf`));
  const table: Record<string, number> = {};
  for (let i = 0; i < b.readUInt16BE(4); i++) table[b.toString('latin1', 12 + i * 16, 16 + i * 16)] = b.readUInt32BE(20 + i * 16);
  const em = b.readUInt16BE(table.head + 18);
  const longs = b.readUInt16BE(table.hhea + 34);
  let c = 0;
  for (let i = 0; i < b.readUInt16BE(table.cmap + 2); i++) {
    const at = table.cmap + b.readUInt32BE(table.cmap + 8 + i * 8);
    if (b.readUInt16BE(at) === 4) c = at;
  }
  const seg = b.readUInt16BE(c + 6);
  const glyph = (code: number) => {
    for (let i = 0; i < seg; i += 2) {
      if (code > b.readUInt16BE(c + 14 + i)) continue;
      const start = b.readUInt16BE(c + 16 + seg + i);
      if (code < start) return 0;
      const range = c + 16 + 3 * seg + i;
      const delta = b.readUInt16BE(c + 16 + 2 * seg + i);
      const offset = b.readUInt16BE(range);
      return offset === 0 ? (code + delta) & 0xffff : (b.readUInt16BE(range + offset + 2 * (code - start)) + delta) & 0xffff;
    }
    return 0;
  };
  return (text, size) =>
    [...text].reduce((w, ch) => w + b.readUInt16BE(table.hmtx + 4 * Math.min(glyph(ch.charCodeAt(0)), longs - 1)), 0) * (size / em);
}

beforeEach(async () => {
  jest.clearAllMocks();
  __resetSignupPolicyCacheForTests();
  await AsyncStorage.clear();
  mockLogin.mockRejectedValue({ response: { status: 403, data: { code: 'EMAIL_NOT_CONFIRMED', message: 'Email not confirmed' } } });
});

it('B1: the answer to "I verified my email" is brought into sight, never left under the pinned button', async () => {
  const proto = ScrollView.prototype as unknown as { scrollTo: () => void; scrollToEnd: () => void };
  const moves = [jest.spyOn(proto, 'scrollTo'), jest.spyOn(proto, 'scrollToEnd')];
  const view = await inbox();
  moves.forEach((m) => m.mockClear());
  await fireEvent.press(view.getByTestId('verify-check'));
  const answer = (await view.findByText(/^Your email is not verified yet/)) as unknown as Node;
  // What a phone sends once the answer has its place, for a fix that waits for it.
  let tile: Node | null = answer;
  while (tile && tile.props.accessibilityRole !== 'alert') tile = tile.parent;
  if (tile) await fireEvent(tile as never, 'layout', { nativeEvent: { layout: { x: 0, y: 300, width: 342, height: 104 } } });
  const scroll = view.getByTestId('create-account-verify-scroll');
  await fireEvent(scroll, 'contentSizeChange', 342, 700);
  const words = JSON.stringify(view.toJSON());
  const beforeTheCard = words.indexOf('Your email is not verified yet') < words.indexOf('"verify-hero"');
  const inTheFooter = above(answer, 'create-account-verify-footer');
  await waitFor(() => expect(beforeTheCard || inTheFooter || moves.some((m) => m.mock.calls.length > 0)).toBe(true));
});

it('B2: "Use a different email" keeps its place through the whole count on a 390 wide phone', async () => {
  const view = await inbox();
  await fireEvent.press(view.getByTestId('resend-verification-button'));
  const label = await view.findByText(/^Send another link in \d+s$/);
  const button = flat(view.getByTestId('resend-verification-button'));
  const row = flat((view.getByTestId('resend-verification-button') as unknown as Node).parent);
  const other = view.getByText('Use a different email');
  const text = flat(label);
  const link = flat(other);
  const regular = measure('400Regular');
  const wide = (t: string, s: Style) => regular(t, Number(s.fontSize)) + t.length * Number(s.letterSpacing ?? 0);
  const even = (text.fontVariant as string[] | undefined)?.includes('tabular-nums');
  const gap = Number(row.columnGap ?? row.gap ?? 0);
  const inOneRow = (seconds: number): boolean => {
    if (row.flexDirection !== 'row' || row.flexWrap !== 'wrap') return true; // never moves
    const words = `Send another link in ${even ? String(seconds).replace(/\d/g, '0') : seconds}s`;
    const drawn = wide(words, text) + 2 * Number(button.paddingHorizontal ?? 0);
    const width = Number(button.width ?? Math.max(drawn, Number(button.minWidth ?? 0)));
    return width + gap + wide('Use a different email', link) <= 390 - 48;
  };
  const jumps: number[] = [];
  for (let s = 59; s > 0; s--) if (inOneRow(s) !== inOneRow(s + 1)) jumps.push(s);
  expect(jumps).toEqual([]);
});
