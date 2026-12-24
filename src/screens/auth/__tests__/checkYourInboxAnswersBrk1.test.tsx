/**
 * Check your inbox after a tap (SIGNIN-C-M, fix round 1). Its button is pinned under the page, so the answer to
 * "I verified my email" is brought into sight, once per press; and while the seconds to the next link count,
 * "Use a different email" keeps its place.
 */
import React from 'react';
import { readFileSync } from 'fs';
import { AccessibilityInfo, Platform, ScrollView, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { lightTokens } from '../../../theme/tokens';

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

import CreateAccountScreen from '../CreateAccountScreenBrk1';
import { __resetSignupPolicyCacheForTests } from '../../../lib/signupPolicy';

type View = Awaited<ReturnType<typeof render>>;
type Node = { props: Record<string, unknown>; parent: Node | null };
type Style = Record<string, number | string | string[] | undefined>;
const flat = (n: unknown) => (StyleSheet.flatten((n as Node).props.style as never) ?? {}) as Style;
const nav = () => ({ navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), canGoBack: () => true }) as never;
const NOT_YET = { response: { status: 403, data: { code: 'EMAIL_NOT_CONFIRMED', message: 'Email not confirmed' } } };
const ANSWER = 'Your email is not verified yet. Open the link sent to this address, then tap I verified my email.';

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

let scrollTo: jest.SpyInstance;
let speak: jest.SpyInstance;
beforeEach(async () => {
  jest.clearAllMocks();
  __resetSignupPolicyCacheForTests();
  await AsyncStorage.clear();
  mockLogin.mockRejectedValue(NOT_YET);
  scrollTo = jest.spyOn(ScrollView.prototype as unknown as { scrollTo: () => void }, 'scrollTo');
  speak = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe('the answer to "I verified my email"', () => {
  const layout = (n: Node | null, y: number) =>
    fireEvent(n as never, 'layout', { nativeEvent: { layout: { x: 0, y, width: 342, height: 104 } } });
  /** The tile of the answer, once it is drawn. */
  async function tile(view: View): Promise<Node> {
    let n = (await view.findByText(ANSWER)) as unknown as Node | null;
    while (n && n.props.accessibilityRole !== 'alert') n = n.parent;
    return n as Node;
  }
  /** What a phone sends once the answer has its place: the words' own place on the page, then the tile's in them. */
  async function place(view: View): Promise<void> {
    const answer = await tile(view);
    await layout(answer.parent, 260);
    await layout(answer, 120);
  }

  it('is brought into sight, never left under the pinned button, and the page at rest never moves', async () => {
    const view = await inbox();
    scrollTo.mockClear();
    await layout(view.getByTestId('verify-hero').parent as unknown as Node, 0);
    expect(scrollTo).not.toHaveBeenCalled();
    await fireEvent.press(view.getByTestId('verify-check'));
    await place(view);
    expect(scrollTo.mock.calls).toEqual([[{ y: 356, animated: true }]]);
  });

  it('comes into sight again after a second press with the same answer, and only for a press', async () => {
    const view = await inbox();
    scrollTo.mockClear();
    await fireEvent.press(view.getByTestId('verify-check'));
    await place(view);
    await layout(await tile(view), 140); // larger text while the answer stands there
    expect(scrollTo).toHaveBeenCalledTimes(1);

    let refuse: (err: unknown) => void = () => undefined;
    mockLogin.mockImplementation(() => new Promise((_resolve, reject) => { refuse = reject; }));
    await fireEvent.press(view.getByTestId('verify-check'));
    expect(view.queryByText(ANSWER)).toBeNull(); // the same words are a new tile, so a phone tells their place again
    await act(async () => { refuse(NOT_YET); });
    await place(view);
    expect(scrollTo).toHaveBeenCalledTimes(2);
  });

  it('comes into sight without movement when reduce motion is on', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const view = await inbox();
    scrollTo.mockClear();
    await fireEvent.press(view.getByTestId('verify-check'));
    await place(view);
    expect(scrollTo.mock.calls).toEqual([[{ y: 356, animated: false }]]);
  });

  it('is heard once per press: VoiceOver is told, TalkBack reads the live tile', async () => {
    const view = await inbox();
    await fireEvent.press(view.getByTestId('verify-check'));
    await place(view);
    await layout(await tile(view), 140);
    expect(speak.mock.calls).toEqual([[ANSWER]]);

    speak.mockClear();
    jest.replaceProperty(Platform, 'OS', 'android');
    await fireEvent.press(view.getByTestId('verify-check'));
    await place(view);
    expect(speak).not.toHaveBeenCalled();
    expect((await tile(view)).props.accessibilityLiveRegion).toBe('assertive');
  });

  it('is waited for on the button, and a second tap asks nothing', async () => {
    mockLogin.mockImplementation(() => new Promise(() => undefined));
    const view = await inbox();
    await fireEvent.press(view.getByTestId('verify-check'));
    expect(view.getByTestId('verify-check').props.accessibilityState).toMatchObject({ disabled: true, busy: true });
    expect(view.getByTestId('verify-check-spinner')).toBeTruthy();
    await fireEvent.press(view.getByTestId('verify-check'));
    expect(mockLogin).toHaveBeenCalledTimes(1);
  });
});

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

describe('while the seconds to the next link count', () => {
  const FIGURE_SPACE = '\u2007'; // in Inter exactly as wide as a figure of equal width
  const COUNT = /^Send another link in\s+\d+s$/;

  it.each([[375, 'under'], [390, 'beside'], [393, 'beside'], [412, 'beside']] as const)(
    '"Use a different email" keeps its place on a %i wide phone, %s the count',
    async (width, where) => {
      const view = await inbox();
      const row = () => flat((view.getByTestId('resend-verification-button') as unknown as Node).parent);
      expect(row().columnGap).toBe(16); // at rest, as the owner approved the page
      jest.useFakeTimers();
      try {
        await fireEvent.press(view.getByTestId('resend-verification-button'));
        await view.findByText(COUNT);
        const regular = measure('400Regular');
        const wide = (t: string, s: Style) => regular(t, Number(s.fontSize)) + t.length * Number(s.letterSpacing ?? 0);
        const room = width - 48;
        const places = new Set<string>();
        for (let second = 60; second > 0; second--) {
          const label = view.getByText(COUNT);
          const words = String((label as unknown as { children: unknown[] }).children.join(''));
          expect(words.replace(/\s+/g, ' ')).toBe(`Send another link in ${second}s`);
          expect(view.getByLabelText(`Send another link in ${second}s`)).toBeTruthy(); // what a screen reader says
          const even = (flat(label).fontVariant as string[] | undefined)?.includes('tabular-nums');
          const count = wide(even ? words.replace(/\d/g, FIGURE_SPACE) : words, flat(label)) + 2 * Number(flat(view.getByTestId('resend-verification-button')).paddingHorizontal);
          const other = wide('Use a different email', flat(view.getByText('Use a different email')));
          const both = count + Number(row().columnGap) + other;
          const left = both <= room ? (room - both) / 2 + both - other : (room - other) / 2;
          places.add(`${both <= room ? 'beside' : 'under'} ${left.toFixed(1)}`);
          await act(async () => { jest.advanceTimersByTime(1000); });
        }
        expect([...places]).toEqual([expect.stringContaining(where)]);
        expect(view.getByText('Send another link')).toBeTruthy();
        expect(row().columnGap).toBe(16);
      } finally {
        jest.useRealTimers();
      }
    },
  );

  it('the count is no link: it is underlined again only when it can be pressed', async () => {
    const view = await inbox();
    expect(flat(view.getByText('Send a new link')).textDecorationLine).toBe('underline');
    jest.useFakeTimers();
    try {
      await fireEvent.press(view.getByTestId('resend-verification-button'));
      const count = flat(await view.findByText(COUNT));
      expect(count.textDecorationLine).toBeUndefined();
      expect(count.color).not.toBe(lightTokens.accentText);
      await act(async () => { jest.advanceTimersByTime(60_000); });
      await waitFor(() => expect(flat(view.getByText('Send another link')).textDecorationLine).toBe('underline'));
    } finally {
      jest.useRealTimers();
    }
  });
});
