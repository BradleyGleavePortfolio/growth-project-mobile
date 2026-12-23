/**
 * PAYPAGES-C-M: the payment trouble and plan pages wear the owner's Style C (MOCK-C5 C_fixcard, C_declined, C_locked,
 * C_success, C_plans, C_ending, C_loading). Look only: what the pages do, and every word, is pinned by their own suites.
 */
import React from 'react';
import { readFileSync } from 'fs';
import { join } from 'path';
import { Alert, Linking, ScrollView, StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

let mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
const mockBand = jest.fn();
const mockBandWhile = jest.fn();
jest.mock('../../../components/StatusBarBand', () => ({
  useStatusBarBand: (c: string) => mockBand(c),
  useStatusBarBandWhile: (c: string, on: boolean) => mockBandWhile(c, on),
}));
const mockHaptic = jest.fn(async () => undefined);
jest.mock('../../../ui/haptics/haptics.service', () => ({
  HapticService: { softImpact: () => mockHaptic(), mediumImpact: jest.fn(async () => undefined), selection: jest.fn(async () => undefined), error: jest.fn(async () => undefined), success: jest.fn(async () => undefined) },
}));
jest.mock('expo-haptics', () => ({ notificationAsync: jest.fn(async () => undefined), NotificationFeedbackType: { Success: 'success' } }));
let mockParams: Record<string, unknown> = {};
const mockGoBack = jest.fn();
jest.mock('@react-navigation/native', () => {
  const { createContext } = jest.requireActual('react');
  return {
    NavigationContext: createContext({ isFocused: () => true }),
    useNavigation: () => ({ navigate: jest.fn(), goBack: mockGoBack, getParent: () => undefined }),
    useRoute: () => ({ params: mockParams }),
    useFocusEffect: jest.fn(),
  };
});
jest.mock('../../../theme/ThemeProvider', () => {
  const t = jest.requireActual('../../../theme/tokens').default;
  return { useTheme: () => ({ colors: jest.requireActual('../../../constants/colors').default, tokens: t, semanticColors: t.lightTokens, colorScheme: 'light' }) };
});
let mockDunning: unknown = null;
jest.mock('../../../entitlements/dunning/DunningLockoutProvider', () => ({ useDunning: () => mockDunning }));
const mockRun = jest.fn();
jest.mock('../../../entitlements/dunning/updateCard', () => ({ runNativeCardUpdate: (...a: unknown[]) => mockRun(...a), confirmWithBank: jest.fn(), handleStripeReturnUrl: jest.fn() }));
jest.mock('../../../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ entitlementActive: true, refreshEntitlement: jest.fn() }) }));
const mockEmail = 'maximiliana.featherstonehaugh.worthington@example.test';
jest.mock('../../../hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ id: 'u1', email: mockEmail, coach_id: 'c1', createdAt: '2026-01-05T12:00:00Z' }),
}));
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn() },
  aiApi: { getStructuredContext: jest.fn(async () => ({ data: { coach: { name: 'Dana' } } })) },
  usersApi: { getFoundingNumber: jest.fn(async () => ({ data: null })) },
}));
let mockPlan: Promise<unknown> = Promise.resolve(null);
let mockConfirm: Promise<unknown> = Promise.resolve(null);
jest.mock('../../../api/clientPaymentsApi', () => ({
  clientPaymentsApi: { getPaymentStatus: () => mockPlan, confirmCheckoutSession: () => mockConfirm },
}));

import { UpdateCardScreen } from '../../../entitlements/dunning/UpdateCardScreen';
import { DunningLockoutScreen } from '../../../entitlements/dunning/DunningLockoutScreen';
import { dunningApi, type ClientDunningStatus } from '../../../entitlements/dunning/dunningApi';
import CheckoutReturnScreen from '../CheckoutReturnScreen';
import MembershipScreen from '../MembershipScreen';
import { colors, lightTokens, typography } from '../../../theme/tokens';

type Node = { type?: string; props: Record<string, unknown>; parent: Node | null; children?: unknown[] };
const css = (n: unknown) => (StyleSheet.flatten((n as Node).props.style as object) ?? {}) as Record<string, unknown>;
const up = (n: unknown, ok: (p: Node) => boolean): Node | null => {
  for (let p = n as Node | null; p; p = p.parent) if (ok(p)) return p;
  return null;
};
const inside = (n: unknown, testID: string) => up(n, (p) => p.props.testID === testID) !== null;
/** A host node and every node under it. */
const all = (n: unknown): Node[] => {
  if (!n || typeof n !== 'object') return [];
  const node = n as Node;
  return [node, ...(node.children ?? []).flatMap(all)];
};
const GREEN = lightTokens.surface.masthead;
const goldTop = (n: unknown) => all(n).filter((x) => css(x).backgroundColor === colors.romanAccent && css(x).height === 2);

const STATUS: ClientDunningStatus = {
  enabled: true, state: 'past_due', kind: 'payment', reason: null, purchase_id: 'p1', amount_cents: 14900, currency: 'usd',
  failed_at: '2026-10-02T15:00:00Z', lockout_at: '2026-10-12T15:00:00Z', locked_at: null, day: 3, coach_name: 'Sam', card_last4: '4242', card_brand: 'visa',
};
const NONE = { state: 'none', purchase_id: null, package_id: null, package_name: null, current_period_end: null, trial_ends_at: null, dunning: null };
const planAnswer = (over: object) => Promise.resolve({ ok: true, data: { ...NONE, ...over } });
const update = (status: ClientDunningStatus = STATUS) => {
  mockDunning = { status, refreshing: false, refresh: jest.fn(), endPlan: jest.fn(), messageCoach: jest.fn() };
  return render(<UpdateCardScreen navigation={{ canGoBack: () => true, goBack: mockGoBack }} />);
};
const LOCKOUT = {
  loadError: null, refreshing: false, onRefresh: jest.fn(), onUpdateCard: jest.fn(), onEndPlan: jest.fn(), onMessageCoach: jest.fn(), onOpenDataExport: jest.fn(),
  onOpenDeleteAccount: jest.fn(), onSignOut: jest.fn(), supportReference: null, onOpenFood: jest.fn(), onOpenTrain: jest.fn(), onOpenHabits: jest.fn(),
};
const lockout = (over: Partial<ClientDunningStatus> = {}) => render(<DunningLockoutScreen {...LOCKOUT} status={{ ...STATUS, state: 'locked', ...over }} />);
const membership = async (over: object) => {
  mockPlan = planAnswer(over);
  const s = await render(<MembershipScreen />);
  await waitFor(() => expect(s.getByTestId('membership-plans')).toBeTruthy());
  return s;
};

beforeEach(() => {
  jest.clearAllMocks();
  mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
  mockDunning = null;
  mockPlan = planAnswer({});
  mockConfirm = planAnswer({ state: 'active', package_name: 'Monthly coaching' });
});

/** The title is a header in the brand serif, on the green, and stays put above the page's scroll. */
function expectMasthead(title: unknown, scrollID?: string) {
  expect((title as Node).props.accessibilityRole).toBe('header');
  expect(css(title)).toMatchObject({ fontFamily: typography.h2.fontFamily, fontWeight: '400', color: lightTokens.textOnAccent });
  expect(up(title, (p) => css(p).backgroundColor === GREEN)).not.toBeNull();
  if (scrollID) expect(inside(title, scrollID)).toBe(false);
}

describe('the green masthead of every pay page', () => {
  it('Update your card', async () => {
    const s = await update();
    expectMasthead(s.getByText('Update your card'), 'update-card-screen-scroll');
    expect(mockBand).toHaveBeenLastCalledWith(GREEN);
    await fireEvent.press(s.getByTestId('update-card-back'));
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['paused', {}],
    ['ended', { kind: 'dispute', reason: 'dispute_paused' }],
  ])('the %s page, over the tab bar, holds the status bar by itself', async (_name, over) => {
    const s = await lockout(over as Partial<ClientDunningStatus>);
    const header = all(s.getByTestId('dunning-lockout-screen')).find((n) => n.props.accessibilityRole === 'header');
    expectMasthead(header, 'dunning-lockout-screen-scroll');
    expect(mockBandWhile).toHaveBeenLastCalledWith(GREEN, true);
  });

  it('Membership, and its Back keeps the light touch it had', async () => {
    const s = await membership({ state: 'active', package_name: 'Strength' });
    expectMasthead(s.getByText('Membership'), 'membership-scroll');
    expect(mockBand).toHaveBeenLastCalledWith(GREEN);
    await fireEvent.press(s.getByLabelText('Back'));
    expect(mockHaptic).toHaveBeenCalledTimes(1);
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['canceled', 'Checkout canceled'],
    ['checking', 'Confirming payment…'],
    ['paid', 'Welcome to Monthly coaching'],
    ['not finished', 'Access not confirmed'],
    ['failed', 'Payment confirmation unavailable'],
  ])('the return from a checkout, %s', async (name, title) => {
    mockParams = name === 'canceled' ? { outcome: 'cancel' } : { outcome: 'success', session_id: 's' };
    if (name === 'checking') mockConfirm = new Promise(() => undefined);
    if (name === 'not finished') mockConfirm = planAnswer({});
    if (name === 'failed') mockConfirm = Promise.resolve({ ok: false, reason: 'error', message: 'Network Error' });
    const s = await render(<CheckoutReturnScreen />);
    await waitFor(() => expect(s.getByText(title)).toBeTruthy());
    expectMasthead(s.getByText(title));
    expect(mockBand).toHaveBeenLastCalledWith(GREEN);
    // Checking: the words stand free over a still card (PATHS-BUY-START a05); every answer is a card with the gold rule.
    expect(goldTop(s.root)).toHaveLength(name === 'checking' ? 0 : 1);
    expect(s.queryAllByTestId('checkout-return-loading')).toHaveLength(name === 'checking' ? 1 : 0);
    // Money that arrived has its own sign, here as on Update your card: the filled seal. Every other answer has the ring.
    const seals = all(s.root).filter((n) => css(n).width === 76).map((n) => (css(n).backgroundColor === lightTokens.accent ? 'filled' : 'ring'));
    expect(seals).toEqual(name === 'checking' ? [] : [name === 'paid' ? 'filled' : 'ring']);
  });

  it('takes its green from one place', () => {
    const src = join(__dirname, '..', '..', '..');
    const files = ['entitlements/dunning/UpdateCardScreen.tsx', 'entitlements/dunning/DunningLockoutScreen.tsx', 'screens/client/CheckoutReturnScreen.tsx',
      'screens/client/MembershipScreen.tsx', 'screens/client/packageDetail/PayPage.tsx'];
    const named = files.flatMap((f) => readFileSync(join(src, f), 'utf8').match(/surface\.(masthead|forestBand)|['"]#[0-9A-Fa-f]{6}/g) ?? []);
    expect(named).toEqual(['surface.masthead']);
  });
});

describe('the paper page', () => {
  it('Update your card: a card with the gold top rule, the button pinned below the page, quiet links', async () => {
    const s = await update();
    const card = up(s.getByText('The card on file ends in 4242 and was declined.'), (p) => css(p).borderRadius === 16);
    expect(goldTop(card)).toHaveLength(1);
    const figure = s.getByTestId('update-card-figure', { includeHiddenElements: true });
    expect(figure.props.children).toBe('$149.00');
    expect(figure.props.importantForAccessibility).toBe('no-hide-descendants'); // the intro has said it
    const add = s.getByTestId('update-card-add');
    expect(css(add)).toMatchObject({ backgroundColor: lightTokens.accent, borderRadius: 12 });
    expect(inside(add, 'update-card-screen-scroll')).toBe(false);
    expect(css(s.getByTestId('update-card-end-plan')).borderWidth).toBeUndefined();
    expect(css(s.getByTestId('update-card-intro')).color).toBe(colors.graphite);
  });

  it.each([
    ['paid', 'filled'],
    ['processing', 'ring'], // not confirmed yet: no filled check
    ['declined', 'none'],
    ['approval_required', 'none'],
  ])('the answer %s: a filled green seal is only for money that arrived (a12)', async (outcome, seal) => {
    const quote = { quote_id: 'q1', lines: [], totals: [{ currency: 'usd', amount_cents: 14900 }], disputes: [] };
    jest.spyOn(dunningApi, 'getPaymentQuote').mockResolvedValue(quote as never);
    const response = { outcome, card_last4: '4444', card_brand: 'visa', amount_paid_cents: null, amount_due_cents: null, currency: 'usd', paid_totals: [], due_totals: [],
      access_restored: false, access_state: null, quote: outcome === 'approval_required' ? quote : null, payment_intent_client_secret: null, decline_code: null, disputes: null, message: null };
    mockRun.mockResolvedValue({ kind: 'done', response, setupIntentId: 's1' });
    const s = await update();
    await fireEvent.press(s.getByTestId('update-card-add'));
    const answer = await s.findByTestId(`update-card-result-${outcome}`);
    const seals = all(answer).filter((n) => css(n).width === 76).map((n) => (css(n).backgroundColor === lightTokens.accent ? 'filled' : 'ring'));
    expect(seals).toEqual(seal === 'none' ? [] : [seal]);
    expect(goldTop(answer)).toHaveLength(seal === 'none' ? 0 : 1);
    // The figure stands only while it is what the button would charge.
    expect(s.queryAllByTestId('update-card-figure', { includeHiddenElements: true })).toHaveLength(outcome === 'declined' ? 1 : 0);
    // Its sentence stands over the button, but never over a button that asks for a new amount.
    if (seal === 'none') expect(inside(s.getByTestId('update-card-quote'), 'update-card-screen-scroll')).toBe(outcome === 'approval_required');
  });

  it.each([
    ['a short phone', { width: 320, height: 568, scale: 2, fontScale: 1 }],
    ['large text', { width: 390, height: 844, scale: 3, fontScale: 1.5 }],
  ])('on %s the actions follow the page, so nothing hides behind them', async (_name, window) => {
    mockWindow = window;
    const s = await update();
    expect(inside(s.getByTestId('update-card-add'), 'update-card-screen-scroll')).toBe(true);
  });

  it.each([
    [600, 'pinned'],
    [599, 'after the page'],
  ])('a phone %s points high has its actions %s: the buttons keep the place they have today', async (height, place) => {
    mockWindow = { width: 360, height, scale: 3, fontScale: 1 };
    const s = await update();
    expect(inside(s.getByTestId('update-card-add'), 'update-card-screen-scroll')).toBe(place !== 'pinned');
    mockWindow = { width: 360, height: height * 1.3, scale: 3, fontScale: 1.3 };
    await s.rerender(<UpdateCardScreen navigation={{ canGoBack: () => true, goBack: mockGoBack }} />);
    expect(inside(s.getByTestId('update-card-add'), 'update-card-screen-scroll')).toBe(place !== 'pinned');
  });

  it('a long coach name takes a second line in its link', async () => {
    const s = await lockout({ coach_name: 'Maximiliana Featherstonehaugh-Worthington' });
    const link = s.getByTestId('dunning-lockout-message-coach');
    expect(css(link).flexShrink).toBe(1);
    expect(css(link.parent).maxWidth).toBe('100%');
    expect(css(s.getByText('Message Maximiliana Featherstonehaugh-Worthington')).textAlign).toBe('center');
  });

  it('no figure where a card cannot fix the plan', async () => {
    const s = await update({ ...STATUS, kind: 'dispute', reason: 'dispute_paused' });
    expect(goldTop(s.getByTestId('update-card-screen'))).toHaveLength(1);
    expect(s.queryByTestId('update-card-figure', { includeHiddenElements: true })).toBeNull();
  });

  it('paused: what stays open is thin-line rows with exactly the doors of before, in their order', async () => {
    const s = await lockout();
    const ids = ['food', 'train', 'habits', 'data-export', 'delete-account', 'support', 'sign-out'].map((n) => `dunning-lockout-${n}`);
    const seen = all(s.getByTestId('dunning-lockout-screen')).map((n) => n.props.testID).filter((id) => ids.includes(id as string));
    expect([...new Set(seen)]).toEqual(ids);
    for (const id of ids) {
      expect(css(s.getByTestId(id)).minHeight).toBeGreaterThanOrEqual(56);
      expect(css(s.getByTestId(id)).borderBottomWidth).toBe(StyleSheet.hairlineWidth);
    }
    expect(css(s.getByTestId('dunning-lockout-message-coach')).backgroundColor).toBeUndefined();
  });

  describe('the paused page has no pinned foot: what a press answers opens under it', () => {
    const native = jest.requireActual('@react-native/jest-preset/jest/MockNativeMethods').default as { measureInWindow: jest.Mock };
    const moved = jest.fn();
    /** The answer under a press has its place: `y` in the page, `bottom` on the phone. The page has its own, down to the phone's lower edge. */
    const open = async (s: Awaited<ReturnType<typeof lockout>>, id: string, y: number, bottom: number) => {
      const box = up(await s.findByTestId(id), (p) => typeof p.props.onLayout === 'function');
      native.measureInWindow.mockImplementation(function measure(this: { props?: object } | undefined, cb: (...a: number[]) => void) {
        if (this?.props && 'contentContainerStyle' in this.props) cb(0, 320, 360, 320); else cb(24, bottom - 200, 312, 200);
      });
      await fireEvent(box as never, 'layout', { nativeEvent: { layout: { x: 0, y, width: 312, height: 200 } } });
      return moved.mock.calls.map(([o]) => o.y);
    };
    beforeEach(() => {
      mockWindow = { width: 360, height: 640, scale: 3, fontScale: 1.3 };
      jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation((o) => { moved(o); });
    });

    it('a plan that could not be ended: an answer below the edge is brought up with its buttons, one in sight does not move the page, each time', async () => {
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
      const error = () => ({ ok: false as const, error: { code: 'CANCEL_INCOMPLETE' as const, message: 'Your plan did not finish ending.', reference: null, report: false } });
      let answer: () => void = () => undefined;
      const onEndPlan = () => new Promise<ReturnType<typeof error>>((r) => { answer = () => r(error()); });
      const s = await render(<DunningLockoutScreen {...LOCKOUT} status={{ ...STATUS, state: 'locked' }} onEndPlan={onEndPlan} />);
      const end = async () => {
        await fireEvent.press(s.getByTestId('dunning-lockout-end-plan'));
        await act(async () => { (alert.mock.calls.at(-1)?.[2] as { onPress?: () => void }[])[1].onPress?.(); });
        expect(s.queryByTestId('dunning-lockout-end-error')).toBeNull(); // gone while it is asked again
        await act(async () => { answer(); });
      };
      await end();
      expect(await open(s, 'dunning-lockout-end-error', 520, 780)).toEqual([400]);
      await end();
      expect(await open(s, 'dunning-lockout-end-error', 520, 780)).toEqual([400, 400]);
      await end();
      expect(await open(s, 'dunning-lockout-end-error', 520, 640)).toEqual([400, 400]);
    });

    it('Email support without a mail app: the address below the edge is brought up with its row, at each press', async () => {
      jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no mail app'));
      const s = await lockout();
      const rows = up(s.getByTestId('dunning-lockout-support'), (p) => typeof p.props.onLayout === 'function');
      await fireEvent(rows as never, 'layout', { nativeEvent: { layout: { x: 0, y: 500, width: 312, height: 500 } } });
      await fireEvent.press(s.getByTestId('dunning-lockout-support'));
      expect(await open(s, 'dunning-lockout-support-fallback', 360, 800)).toEqual([740]);
      await fireEvent.press(s.getByTestId('dunning-lockout-support'));
      expect(await open(s, 'dunning-lockout-support-fallback', 360, 800)).toEqual([740, 740]);
    });
  });

  it('ended: the coach is the one forest button', async () => {
    const s = await lockout({ kind: 'dispute', reason: 'dispute_paused' });
    expect(css(s.getByTestId('dunning-lockout-message-coach'))).toMatchObject({ backgroundColor: lightTokens.accent, borderRadius: 12 });
  });

  it('Membership: the plan is a card with a gold left edge, holds the one button, and cuts no value', async () => {
    const s = await membership({ state: 'active', package_name: 'Strength', current_period_end: '2026-11-14T12:00:00Z' });
    const card = up(s.getByTestId('membership-status'), (p) => css(p).borderLeftColor === colors.camel);
    expect(card && css(card)).toMatchObject({ borderLeftWidth: 3, borderRadius: 16 });
    expect(all(card).some((n) => n.props.testID === 'membership-plans')).toBe(true);
    expect(css(s.getByText('Strength')).fontFamily).toBe(typography.h2.fontFamily);
    expect(s.getByText(mockEmail).props.numberOfLines).toBeUndefined();
    expect(css(s.getByText(mockEmail))).toMatchObject({ flexGrow: 1, flexShrink: 0, minWidth: 0 }); // 0: on a phone a part that grows and shrinks alone never turns the row
  });

  it('Membership while loading: a still card, no spinner', async () => {
    mockPlan = new Promise(() => undefined);
    const s = await render(<MembershipScreen />);
    expect(all(s.root).some((n) => n.type === 'ActivityIndicator')).toBe(false);
    expect(css(s.getByTestId('membership-loading')).borderLeftColor).toBe(colors.camel);
  });

  it('gold is a rule, an edge or a dot, never a word', async () => {
    const golds: unknown[] = [colors.camel, colors.romanAccent];
    for (const page of [() => update(), () => lockout(), () => membership({ state: 'active', package_name: 'Strength' })]) {
      const s = await page();
      expect(goldTop(s.root).length + all(s.root).filter((n) => css(n).borderLeftColor === colors.camel || css(n).backgroundColor === colors.camel).length).toBeGreaterThan(0);
      expect(all(s.root).filter((n) => golds.includes(css(n).color))).toEqual([]);
    }
  });
});
