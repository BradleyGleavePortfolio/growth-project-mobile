/**
 * LS round 2, C1: while "Send a new link" is on its way, its words give way to a small wheel and "Use a different
 * email" slides into the place where they stood. A second tap then leaves Check your inbox.
 */
import React from 'react';
import { readFileSync } from 'fs';
import { StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render } from '@testing-library/react-native';

let mockAnswer: () => void = () => undefined;
jest.mock('../../../services/api', () => ({
  authApi: {
    getSignupPolicy: () => Promise.resolve({ data: { invite_code_required: false, providers: ['email'], role_choice: true } }),
    getInvitePreview: jest.fn(),
    register: jest.fn(() => Promise.resolve({ data: {} })),
    signupWithCode: jest.fn(),
    login: jest.fn(),
    resendVerification: jest.fn(() => new Promise<void>((done) => { mockAnswer = done; })), // a slow line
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

type Node = { props: Record<string, unknown>; parent: Node | null; children: (Node | string)[]; type: string };
type Style = Record<string, number | string | undefined>;
const flat = (n: Node) => (StyleSheet.flatten(n.props.style as never) ?? {}) as Style;

/** Advance widths from the app's own Inter file (cmap format 4, hmtx). */
const font = readFileSync(require.resolve('@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf'));
const table: Record<string, number> = {};
for (let i = 0; i < font.readUInt16BE(4); i++) table[font.toString('latin1', 12 + i * 16, 16 + i * 16)] = font.readUInt32BE(20 + i * 16);
let cmap = 0;
for (let i = 0; i < font.readUInt16BE(table.cmap + 2); i++) {
  const at = table.cmap + font.readUInt32BE(table.cmap + 8 + i * 8);
  if (font.readUInt16BE(at) === 4) cmap = at;
}
function advance(code: number): number {
  const seg = font.readUInt16BE(cmap + 6);
  let glyph = 0;
  for (let i = 0; i < seg; i += 2) {
    if (code > font.readUInt16BE(cmap + 14 + i)) continue;
    const start = font.readUInt16BE(cmap + 16 + seg + i);
    if (code < start) break;
    const range = cmap + 16 + 3 * seg + i;
    const delta = font.readUInt16BE(cmap + 16 + 2 * seg + i);
    const offset = font.readUInt16BE(range);
    glyph = ((offset === 0 ? code : font.readUInt16BE(range + offset + 2 * (code - start))) + delta) & 0xffff;
    break;
  }
  return font.readUInt16BE(table.hmtx + 4 * Math.min(glyph, font.readUInt16BE(table.hhea + 34) - 1));
}
const wide = (text: string, s: Style) =>
  ([...text].reduce((w, ch) => w + advance(ch.charCodeAt(0)), 0) * Number(s.fontSize)) / font.readUInt16BE(table.head + 18) + text.length * Number(s.letterSpacing ?? 0);

/** The words a node draws, also words that only hold the place (opacity 0). */
function words(n: Node, out: { text: string; style: Style }[] = []) {
  if (n.type === 'Text') out.push({ text: n.children.filter((c) => typeof c === 'string').join(''), style: flat(n) });
  n.children.forEach((c) => typeof c !== 'string' && words(c, out));
  return out;
}
/** The room a link takes on the row. */
function takes(button: Node): number {
  const s = flat(button);
  return Math.max(Number(s.minWidth ?? 0), Number(s.width ?? 0), ...words(button).map((w) => wide(w.text, w.style) + 2 * Number(s.paddingHorizontal ?? 0)));
}

beforeEach(async () => {
  __resetSignupPolicyCacheForTests();
  await AsyncStorage.clear();
});

it.each([360, 375, 390, 412])(
  'C1: on a %i wide phone "Use a different email" never slides under a finger that is on "Send a new link"',
  async (width) => {
    const view = await render(
      <CreateAccountScreen navigation={{ navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), canGoBack: () => true } as never} route={undefined} />,
    );
    await fireEvent.press(await view.findByTestId('role-choice-client'));
    await fireEvent.press(view.getByTestId('role-choice-continue'));
    await fireEvent.changeText(view.getByLabelText('Full name'), 'Jordan');
    await fireEvent.changeText(view.getByLabelText('Email'), 'jordan@example.com');
    await fireEvent.changeText(view.getByLabelText('Password'), 'Secret1!');
    await fireEvent.press(view.getByTestId('create-account-submit'));
    await view.findByTestId('create-account-verify');

    const room = width - 48;
    const row = () => {
      const send = view.getByTestId('resend-verification-button') as unknown as Node;
      const label = view.getByText('Use a different email') as unknown as Node;
      const gap = Number(flat(send.parent as Node).columnGap);
      const a = takes(send);
      const b = wide('Use a different email', flat(label));
      const beside = a + gap + b <= room;
      const left = beside ? (room - a - gap - b) / 2 : (room - a) / 2;
      return { sendEnds: left + a, otherStarts: beside ? left + a + gap : Infinity };
    };
    const rest = row();
    expect(rest.otherStarts).toBeGreaterThan(rest.sendEnds);
    const pressed = fireEvent.press(view.getByTestId('resend-verification-button'));
    await view.findByLabelText('Sending');
    const waiting = row();
    await act(async () => { mockAnswer(); await pressed; });
    expect(waiting.otherStarts).toBeGreaterThanOrEqual(rest.sendEnds);
  },
);
