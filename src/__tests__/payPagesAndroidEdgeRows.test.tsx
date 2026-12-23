/**
 * From the LS seat of PAYPAGES-C-M round 3 (btest/LS-1141-r3), C1 to C4, one describe a finding; the sizes under
 * "wide" and two rows of C3 came with the repair:
 * C1. On an Android phone React Native counts a place in the window from under the status bar (RootViewUtil.kt,
 *     getViewportOffset), and the paused page compares it with the full height of the glass. So what Email support opens
 *     ends lower than meant by the height of the status bar: its links stand in the home bar's strip and below the glass.
 * C2. Your plans opened without a coach and without signal, a coach joined, and back: "Your coach's plans could not load"
 *     stands there while the first read of this coach still runs.
 * C3. Two rows that shall turn when their words are too long never turn on a phone: the one child that both grows and
 *     shrinks gets a basis of 0 from the phone's layout engine (Yoga, CalculateLayout.cpp, singleFlexChild). An email, a
 *     date or the line about the card breaks by letters beside its label. A browser turns the row.
 * C4. Email support pressed low while its row stands in the strip of the home bar: Sign out comes to stand right under the
 *     lower edge of the row, so a second tap 8 points lower signs the person out.
 */
import React from 'react';
import { AppState, Linking, ScrollView, StyleSheet } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { onPhone, type Part, type Placed } from '../testSupport/phoneScreen';

let mockWindow = { width: 412, height: 915, scale: 2.625, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
jest.mock('../components/StatusBarBand', () => ({ useStatusBarBand: jest.fn(), useStatusBarBandWhile: jest.fn(), ForestStatusBar: () => null }));
jest.mock('../config/featureFlags', () => {
  const actual = jest.requireActual('../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, clientBillingV2: true } };
});
type User = { id: string; role: string; coach_id: string | null; email?: string; createdAt?: string };
let mockUser: User | null = null;
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../lib/userCache', () => ({ readUserCacheSync: () => mockUser }));
jest.mock('../theme/ThemeProvider', () => {
  const t = jest.requireActual('../theme/tokens').default;
  return { useTheme: () => ({ colors: jest.requireActual('../constants/colors').default, tokens: t, semanticColors: t.lightTokens, colorScheme: 'light' }) };
});
jest.mock('../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ entitlementActive: true, refreshEntitlement: jest.fn(async () => true) }) }));
let mockDunning: unknown = null;
jest.mock('../entitlements/dunning/DunningLockoutProvider', () => ({ useDunning: () => mockDunning }));
jest.mock('../entitlements/dunning/updateCard', () => ({ runNativeCardUpdate: jest.fn(), confirmWithBank: jest.fn(), handleStripeReturnUrl: jest.fn() }));
let mockFocus: () => void = () => undefined;
jest.mock('@react-navigation/native', () => {
  const ReactLib = jest.requireActual('react');
  return {
    NavigationContext: ReactLib.createContext({ isFocused: () => true }),
    useNavigation: () => ({ navigate: jest.fn(), canGoBack: () => true, goBack: jest.fn(), getParent: () => ({ navigate: jest.fn() }) }),
    useRoute: () => ({ params: {} }),
    useFocusEffect: (cb: () => void) => { mockFocus = cb; ReactLib.useEffect(cb, [cb]); },
  };
});
const mockGet = jest.fn();
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: (url: string) => mockGet(url), post: jest.fn() },
  aiApi: { getStructuredContext: jest.fn(async () => ({ data: { coach: { name: 'Dana Reed' } } })) },
  usersApi: { getFoundingNumber: jest.fn(async () => ({ data: null })) },
}));
jest.mock('../components/purchase/usePaymentSheetAppearance', () => ({ usePaymentSheetAppearance: () => ({ appearance: {}, colorScheme: 'light' }) }));
jest.mock('../components/purchase/YourPlansPanel', () => () => null);
jest.mock('../entitlements/dunning/DunningBanner', () => ({ DunningBanner: () => null }));

import ClientPackagesScreen from '../screens/client/ClientPackagesScreen';
import { aiApi } from '../services/api';
import MembershipScreen from '../screens/client/MembershipScreen';
import { DunningLockoutScreen } from '../entitlements/dunning/DunningLockoutScreen';
import { UpdateCardScreen } from '../entitlements/dunning/UpdateCardScreen';

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const STATUS = {
  enabled: true, state: 'locked', kind: 'payment', reason: null, purchase_id: 'p1', amount_cents: 14900, currency: 'usd', failed_at: '2026-10-02T15:00:00Z',
  lockout_at: null, locked_at: '2026-10-12T15:00:00Z', day: 12, coach_name: 'Sam', card_last4: '4242', card_brand: 'visa',
} as never;
const noop = jest.fn();

beforeEach(() => {
  mockWindow = { width: 412, height: 915, scale: 2.625, fontScale: 1 };
  mockUser = { id: 'client-1', role: 'student', coach_id: null };
  jest.spyOn(AppState, 'addEventListener').mockImplementation((() => ({ remove: () => undefined })) as never);
});

type Node = { props: Record<string, unknown>; parent: Node | null };
const placed = (n: unknown): Node => {
  let p = n as Node | null;
  while (p && typeof p.props.onLayout !== 'function') p = p.parent;
  return p as Node;
};

describe('C1: what Email support opens on the paused page of an Android phone', () => {
  // 412 by 915 with a strip of 24 for the home bar. Places in the page, from its top, as the builder's own test has them.
  const [HEIGHT, BAR, ROWS, ROW, SUPPORT, ANSWER, LONG] = [915, 24, 336, 56, 655, 152, 993];
  it.each([24, 36, 48])('a status bar of %s points: the answer ends over the strip of the home bar', async (status) => {
    jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no mail app'));
    const from = status + 112; // on the glass: where the part that scrolls starts
    const rowAt = 800; // on the glass
    let offset = SUPPORT - (rowAt - from);
    jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation((o) => { offset = Math.max(0, Math.min((o as { y: number }).y, LONG - (HEIGHT - from))); });
    const native = jest.requireActual('@react-native/jest-preset/jest/MockNativeMethods').default as { measureInWindow: jest.Mock };
    native.measureInWindow.mockImplementation(function measure(this: { props?: object } | undefined, cb: (...a: number[]) => void) {
      // As Android answers: from the lower edge of the status bar.
      if (this?.props && 'contentContainerStyle' in this.props) cb(0, from - status, 412, HEIGHT - from);
      else cb(24, from + SUPPORT + ROW - offset - status, 364, ANSWER);
    });
    const s = await render(
      <SafeAreaInsetsContext.Provider value={{ top: status, bottom: BAR, left: 0, right: 0 }}>
        <DunningLockoutScreen status={STATUS} loadError={null} refreshing={false} onRefresh={noop} onUpdateCard={noop} onEndPlan={noop} onMessageCoach={noop}
          onOpenDataExport={noop} onOpenDeleteAccount={noop} onSignOut={noop} supportReference={null} />
      </SafeAreaInsetsContext.Provider>,
    );
    const layout = (n: unknown, y: number, height: number) => fireEvent(n as never, 'layout', { nativeEvent: { layout: { x: 0, y, width: 364, height } } });
    await layout(placed(s.getByTestId('dunning-lockout-support')), ROWS, 431);
    await fireEvent.press(s.getByTestId('dunning-lockout-support'));
    await layout(placed(s.getByTestId('dunning-lockout-support-fallback')), SUPPORT + ROW - ROWS, ANSWER);
    const end = from + SUPPORT + ROW + ANSWER - offset;
    expect({ end, underTheStrip: Math.max(0, end - (HEIGHT - BAR)) }).toEqual({ end: HEIGHT - BAR, underTheStrip: 0 });
  });
});

describe('C4: a second tap 8 points lower than the first', () => {
  // 390 by 844 with a strip of 34. `over`: how far over the edge of the glass the pressed row ends.
  const [HEIGHT, BAR, FROM, ROWS, ROW, SUPPORT, ANSWER, LONG] = [844, 34, 159, 336, 56, 655, 152, 993];
  it.each([2, 10, 18, 26])('the row of Email support ends %s points over the edge of the glass: Sign out is not under the second tap', async (over) => {
    mockWindow = { width: 390, height: HEIGHT, scale: 3, fontScale: 1 };
    jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no mail app'));
    let offset = SUPPORT - (HEIGHT - over - ROW - FROM);
    jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation((o) => { offset = Math.max(0, Math.min((o as { y: number }).y, LONG - (HEIGHT - FROM))); });
    const native = jest.requireActual('@react-native/jest-preset/jest/MockNativeMethods').default as { measureInWindow: jest.Mock };
    native.measureInWindow.mockImplementation(function measure(this: { props?: object } | undefined, cb: (...a: number[]) => void) {
      if (this?.props && 'contentContainerStyle' in this.props) cb(0, FROM, 390, HEIGHT - FROM);
      else cb(24, FROM + SUPPORT + ROW - offset, 342, ANSWER);
    });
    const s = await render(
      <SafeAreaInsetsContext.Provider value={{ top: 47, bottom: BAR, left: 0, right: 0 }}>
        <DunningLockoutScreen status={STATUS} loadError={null} refreshing={false} onRefresh={noop} onUpdateCard={noop} onEndPlan={noop} onMessageCoach={noop}
          onOpenDataExport={noop} onOpenDeleteAccount={noop} onSignOut={noop} supportReference={null} />
      </SafeAreaInsetsContext.Provider>,
    );
    const layout = (n: unknown, y: number, height: number) => fireEvent(n as never, 'layout', { nativeEvent: { layout: { x: 0, y, width: 342, height } } });
    await layout(placed(s.getByTestId('dunning-lockout-support')), ROWS, 431);
    await fireEvent.press(s.getByTestId('dunning-lockout-support'));
    const box = placed(s.getByTestId('dunning-lockout-support-fallback'));
    await layout(box, SUPPORT + ROW - ROWS, ANSWER);
    const below = Number((StyleSheet.flatten(box.props.style as object) as { marginBottom?: number } | undefined)?.marginBottom ?? 0);
    const signOutFrom = FROM + SUPPORT + ROW + ANSWER - offset + below;
    const second = Math.min(HEIGHT - over - 6 + 8, HEIGHT - 1);
    expect({ over, second, underIt: signOutFrom <= second ? 'Sign out' : null }).toEqual({ over, second, underIt: null });
  });
});

it('C2: opened without a coach and without signal, a coach joined, and back: the still cards while the plans are read', async () => {
  mockGet.mockRejectedValue(new Error('Network Error'));
  const s = await render(<ClientPackagesScreen />);
  await settle();
  expect(s.getByText('This part comes with a coach')).toBeTruthy();
  mockUser = { id: 'client-1', role: 'student', coach_id: 'coach-1' };
  mockGet.mockImplementation(() => new Promise(() => undefined)); // the line is slow now
  await act(async () => { mockFocus(); });
  expect(s.queryByTestId('client-packages-error')).toBeNull();
  expect(s.queryAllByTestId('client-packages-loading').length).toBeGreaterThan(0);
});

describe('C3: words too long for their line go under their label on a phone', () => {
  /** What phoneScreen does not take yet, in terms it knows: the card's left border, the pull's spinner, the italic files. */
  const plain = (n: unknown): unknown => {
    if (Array.isArray(n)) return n.map(plain);
    if (!n || typeof n !== 'object') return n;
    const p = n as Part;
    const style = { ...(StyleSheet.flatten(p.props.style as object) as Record<string, unknown> | undefined) };
    if (style.borderLeftWidth) {
      style.paddingLeft = Number(style.padding ?? 0) + Number(style.borderLeftWidth) - Number(style.borderWidth ?? 0);
      delete style.borderLeftWidth;
    }
    if (typeof style.fontFamily === 'string') style.fontFamily = style.fontFamily.replace(/_Italic$/, '');
    const kids = /ScrollView/.test(p.type) ? p.children?.filter((c) => typeof c === 'string' || !/RefreshControl/.test(c.type)) : p.children;
    return { type: p.type, props: { ...p.props, style }, children: kids?.map(plain) ?? null };
  };
  const words = (p: Part): string => (p.children ?? []).map((c) => (typeof c === 'string' ? c : words(c))).join('');
  const lay = (tree: unknown, width: number, fontScale: number) => onPhone(plain(Array.isArray(tree) ? tree : [tree]) as Part[], { width, height: 700, fontScale });
  /** The longest word of a Text, by the same engine on one line of its own, and the room it got. */
  const room = (all: Placed[], has: RegExp, fontScale: number) => {
    const text = all.filter((p) => p.part?.type === 'Text' && has.test(words(p.part))).at(-1) as Placed;
    const needs = Math.max(...words(text.part).split(' ').map((w) => onPhone(
      [{ type: 'View', props: { style: { flexDirection: 'row' } }, children: [{ ...text.part, props: { style: [text.part.props.style, { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' }] }, children: [w] }] }],
      { width: 3000, height: 700, fontScale },
    )[2].width));
    return { whole: text.width + 0.5 >= needs, room: Math.round(text.width), needs: Math.round(needs) };
  };

  it.each([
    ['an email of 28 letters', 360, 1, 'christina.anderson@mail.test', /@mail\.test$/],
    ['an email of 31 letters', 375, 1, 'christina.anderson@mailbox.test', /@mailbox\.test$/],
    ['an email of 21 letters', 360, 1.3, 'sam.reed@example.test', /@example\.test$/],
    ['an email of 21 letters', 375, 1.3, 'sam.reed@example.test', /@example\.test$/],
    ['an email of 21 letters', 390, 1.3, 'sam.reed@example.test', /@example\.test$/],
    ['the month of joining', 360, 2, 'sam.reed@example.test', /^September 2026$/],
  ] as const)('Membership, %s at %s wide, text x%s', async (_what, width, fontScale, email, has) => {
    mockWindow = { width, height: 800, scale: 3, fontScale };
    mockUser = { id: 'client-1', role: 'student', coach_id: 'coach-1', email, createdAt: '2026-09-05T12:00:00Z' };
    mockGet.mockRejectedValue(new Error('404'));
    const s = await render(<MembershipScreen />);
    await settle();
    expect(room(lay(s.toJSON(), width, fontScale), has, fontScale)).toMatchObject({ whole: true });
  });

  it.each([[320, 2, 14900], [360, 2, 14900], [320, 1.5, 1249900]])('Update your card at %s wide, text x%s, %s cents: the line about the card', async (width, fontScale, amount_cents) => {
    mockWindow = { width, height: 800, scale: 3, fontScale };
    mockDunning = { status: { ...(STATUS as object), state: 'past_due', amount_cents }, refreshing: false, refresh: jest.fn(), endPlan: jest.fn(), messageCoach: jest.fn() };
    const s = await render(<UpdateCardScreen navigation={{ canGoBack: () => true, goBack: jest.fn() }} />);
    expect(room(lay(s.toJSON(), width, fontScale), /^The card on file/, fontScale)).toMatchObject({ whole: true });
  });

  describe.each([320, 360, 375, 390])('%s wide', (width) => {
    /** A Text on the phone: where it stands, and if it takes one line. */
    const find = (all: Placed[], has: RegExp) => {
      const p = all.filter((q) => q.part?.type === 'Text' && has.test(words(q.part))).at(-1) as Placed;
      return { ...p, right: p.x + p.width, end: p.y + p.height };
    };
    /** Beside the other part of its row with the room for its longest word, or on a line of its own as wide as the card. */
    const stands = (all: Placed[], other: RegExp, has: RegExp, line: [number, number], fontScale: number) => {
      const [label, value] = [find(all, other), find(all, has)];
      expect(value.x).toBeGreaterThanOrEqual(line[0] - 1);
      expect(value.right).toBeLessThanOrEqual(line[1] + 1); // never off the card
      if (value.y >= label.end || label.y >= value.end) { expect(value.width).toBeGreaterThanOrEqual(line[1] - line[0] - 1); return 'own line'; }
      expect(room(all, has, fontScale)).toMatchObject({ whole: true });
      expect(Math.max(value.x - label.right, label.x - value.right)).toBeGreaterThanOrEqual(15);
      return 'beside';
    };

    it.each([1, 1.3, 2])('text x%s: a value of Membership stands beside its label or has a line of its own, and a short one stays beside', async (fontScale) => {
      mockWindow = { width, height: 800, scale: 3, fontScale };
      const line: [number, number] = [24 + 3 + 16, width - 24 - 16];
      for (const [email, coach] of [['sam.reed@example.test', 'Sam'], ['maximiliana.featherstonehaugh.worthington@example.test', 'Maximiliana Featherstonehaugh-Worthington']]) {
        mockUser = { id: 'client-1', role: 'student', coach_id: 'coach-1', email, createdAt: '2026-09-05T12:00:00Z' };
        mockGet.mockRejectedValue(new Error('404'));
        (aiApi.getStructuredContext as jest.Mock).mockResolvedValue({ data: { coach: { name: coach } } });
        const s = await render(<MembershipScreen />);
        await settle();
        const all = lay(s.toJSON(), width, fontScale);
        const at = [stands(all, /^ACCOUNT$/, /@example\.test$/, line, fontScale), stands(all, /^COACH$/, new RegExp(`^${coach}$`), line, fontScale),
          stands(all, /^MEMBER SINCE$/, /^September 2026$/, line, fontScale)];
        if (coach === 'Sam') expect(at[1]).toBe('beside');
        else expect(at[0]).toBe('own line'); // the long name may also stand beside its label in two lines, its words whole
        if (fontScale === 1) expect(at[2]).toBe('beside');
        await s.unmount();
      }
    });

    it.each([1, 1.3, 2])('text x%s: the line about the card on Update your card stands beside the amount or has a line of its own', async (fontScale) => {
      mockWindow = { width, height: 800, scale: 3, fontScale };
      for (const [amount_cents, figure] of [[900, /^\$9\.00$/], [14900, /^\$149\.00$/], [1249900, /^\$12,?499\.00$/]] as const) {
        mockDunning = { status: { ...(STATUS as object), state: 'past_due', amount_cents }, refreshing: false, refresh: jest.fn(), endPlan: jest.fn(), messageCoach: jest.fn() };
        const s = await render(<UpdateCardScreen navigation={{ canGoBack: () => true, goBack: jest.fn() }} />);
        const at = stands(lay(s.toJSON(), width, fontScale), figure, /^The card on file/, [24 + 16, width - 24 - 16], fontScale);
        if (fontScale === 1 && width >= 360 && amount_cents === 14900) expect(at).toBe('beside'); // the picture the owner approved
        await s.unmount();
      }
    });
  });
});
