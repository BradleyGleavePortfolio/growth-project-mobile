/**
 * From the LO seat of PAYPAGES-C-M round 1 (btest/LO-1141-r1): on Update your card the buttons moved into a pinned foot while their answer stayed in the part
 * that scrolls, under the intro and the amount card. On a phone of 375 by 667 the foot stands over it: the page then
 * shows "Pay $164.00" without the sentence that says why, and "Check my payment again" without the one that says the
 * payment is not confirmed. On main the answer stood right above the button that was pressed.
 *
 * An answer is in sight when it stands beside its button (both pinned, or both in the page), when it leads the page
 * (before the intro, as C_declined draws it), or when the page is moved to it.
 */
import React from 'react';
import { ScrollView } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';

let mockWindow = { width: 375, height: 667, scale: 2, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
jest.mock('../../../components/StatusBarBand', () => ({ useStatusBarBand: jest.fn(), useStatusBarBandWhile: jest.fn() }));
jest.mock('@react-navigation/native', () => ({
  NavigationContext: jest.requireActual('react').createContext({ isFocused: () => true }), useFocusEffect: jest.fn(),
}));
jest.mock('../../../theme/ThemeProvider', () => {
  const t = jest.requireActual('../../../theme/tokens').default;
  return { useTheme: () => ({ colors: jest.requireActual('../../../constants/colors').default, tokens: t, semanticColors: t.lightTokens, colorScheme: 'light' }) };
});
const mockDunning = {
  refreshing: false, refresh: jest.fn(async () => undefined), endPlan: jest.fn(), messageCoach: jest.fn(),
  status: {
    enabled: true, state: 'locked', kind: 'payment', reason: null, purchase_id: 'p1', amount_cents: 14900, currency: 'usd', failed_at: '2026-10-02T15:00:00Z',
    lockout_at: null, locked_at: '2026-10-12T15:00:00Z', day: 12, coach_name: 'Sam', card_last4: '4242', card_brand: 'visa',
  },
};
jest.mock('../DunningLockoutProvider', () => ({ useDunning: () => mockDunning }));
const mockRun = jest.fn();
jest.mock('../updateCard', () => ({ runNativeCardUpdate: (...a: unknown[]) => mockRun(...a), confirmWithBank: jest.fn(), handleStripeReturnUrl: jest.fn() }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));

import { UpdateCardScreen } from '../UpdateCardScreen';
import { dunningApi } from '../dunningApi';

type Node = { type?: string; props: Record<string, unknown>; parent: Node | null; children?: unknown[] };
const all = (n: unknown): Node[] => (n && typeof n === 'object' ? [n as Node, ...((n as Node).children ?? []).flatMap(all)] : []);
/** The scrolling part a node stands in, or null when it is pinned. */
const scrollOf = (n: unknown): Node | null => {
  for (let p = n as Node | null; p; p = p.parent) if (p.type === 'RCTScrollView') return p;
  return null;
};
const quote = (cents: number) => ({ quote_id: `q${cents}`, lines: [], totals: [{ currency: 'usd', amount_cents: cents }], disputes: [] });
const answer = (outcome: string, over: object = {}) => ({
  outcome, card_last4: '4444', card_brand: 'visa', amount_paid_cents: null, amount_due_cents: null, currency: 'usd', paid_totals: [],
  due_totals: [{ currency: 'usd', amount_cents: 14900 }], access_restored: false, access_state: 'unchanged', quote: null, payment_intent_client_secret: null,
  decline_code: null, disputes: null, message: null, ...over,
});
const failed = (message: string) => ({ code: 'X', message, reference: null, report: false });
const done = (outcome: string, over: object = {}) => ({ kind: 'done', setupIntentId: 's1', response: answer(outcome, over) });

describe.each([
  ['375 by 667', { width: 375, height: 667, scale: 2, fontScale: 1 }],
  ['360 by 640', { width: 360, height: 640, scale: 3, fontScale: 1 }],
  ['390 by 844, text at 135 percent', { width: 390, height: 844, scale: 3, fontScale: 1.35 }],
])('Update your card on a phone of %s', (_name, window) => {
  it.each([
    ['a new amount to approve', done('approval_required', { quote: quote(16400), due_totals: [{ currency: 'usd', amount_cents: 16400 }] }), 'update-card-result-approval_required', 'update-card-resume'],
    ['a payment that is not confirmed', { kind: 'unconfirmed', setupIntentId: 's1', error: failed('The answer was lost.') }, 'update-card-error', 'update-card-resume'],
    ['a payment still processing', done('processing'), 'update-card-result-processing', 'update-card-done'],
    ['a payment received', done('paid', { paid_totals: [{ currency: 'usd', amount_cents: 14900 }] }), 'update-card-result-paid', 'update-card-done'],
    ['a declined card', done('declined'), 'update-card-result-declined', 'update-card-add'],
    ['a bank that did not confirm', { kind: 'bank_pending', setupIntentId: 's1', clientSecret: 'c', response: answer('requires_action'), error: failed('Your bank did not confirm.') }, 'update-card-error', 'update-card-confirm-bank'],
  ])('%s: the answer to the press is in sight', async (_case, result, answerID, buttonID) => {
    mockWindow = window;
    jest.spyOn(dunningApi, 'getPaymentQuote').mockResolvedValue(quote(14900) as never);
    mockRun.mockResolvedValue(result);
    const moves = (['scrollTo', 'scrollToEnd'] as const).map((name) => jest.spyOn(ScrollView.prototype, name).mockClear());
    const s = await render(<UpdateCardScreen navigation={{ canGoBack: () => true, goBack: jest.fn() }} />);
    await fireEvent.press(s.getByTestId('update-card-add'));
    const said = await s.findByTestId(answerID);
    const button = await s.findByTestId(buttonID);
    const order = all(s.root).map((n) => n.props.testID);
    const besideItsButton = scrollOf(said) === scrollOf(button);
    const leadsThePage = order.indexOf(answerID) < order.indexOf('update-card-intro');
    const broughtIntoView = moves.some((m) => m.mock.calls.length > 0);
    expect({ besideItsButton, leadsThePage, broughtIntoView }).not.toEqual({ besideItsButton: false, leadsThePage: false, broughtIntoView: false });
  });
});
