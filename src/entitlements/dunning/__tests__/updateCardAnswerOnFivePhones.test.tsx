/**
 * From the LS seat of PAYPAGES-C-M round 1 (btest/LS-1141-r1). On Update your card the answer to a press must be in sight. On a 375 x 667 iPhone, a 360 x 640
 * Android, a 360 x 800 Android with text one or two steps larger, and a 390 x 844 iPhone at its largest usual text, the
 * buttons stand in a pinned foot while the answer is added at the end of the part that scrolls, and nothing brings it
 * into view: "Confirm with my bank", "Pay $160.00", "Check my payment again" and "Add a card" without signal stand
 * there without the words that explain them. Any one repair turns this green: the actions follow the page, the answer
 * stands in the foot, the answer leads the page, or the page scrolls to it.
 */
import React from 'react';
import { ScrollView } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';

let mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
jest.mock('../../../components/StatusBarBand', () => ({ useStatusBarBand: jest.fn(), useStatusBarBandWhile: jest.fn() }));
jest.mock('../../../theme/ThemeProvider', () => {
  const t = jest.requireActual('../../../theme/tokens').default;
  return { useTheme: () => ({ colors: jest.requireActual('../../../constants/colors').default, tokens: t, semanticColors: t.lightTokens, colorScheme: 'light' }) };
});
let mockDunning: unknown = null;
jest.mock('../DunningLockoutProvider', () => ({ useDunning: () => mockDunning }));
const mockRun = jest.fn();
jest.mock('../updateCard', () => ({ runNativeCardUpdate: (...a: unknown[]) => mockRun(...a), confirmWithBank: jest.fn(), handleStripeReturnUrl: jest.fn() }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));

import { UpdateCardScreen } from '../UpdateCardScreen';
import { dunningApi, type ClientDunningStatus } from '../dunningApi';

type Node = { type?: unknown; props: Record<string, unknown>; parent: Node | null; children?: unknown[] };
const inScroll = (n: unknown): boolean => {
  for (let p = n as Node | null; p; p = p.parent) if (p.type === 'RCTScrollView') return true;
  return false;
};
const order = (n: unknown): unknown[] => {
  if (!n || typeof n !== 'object') return [];
  const node = n as Node;
  return [node.props?.testID, ...(node.children ?? []).flatMap(order)];
};

const STATUS: ClientDunningStatus = {
  enabled: true, state: 'past_due', kind: 'payment', reason: null, purchase_id: 'p1', amount_cents: 14900, currency: 'usd',
  failed_at: '2026-10-02T15:00:00Z', lockout_at: '2026-10-12T15:00:00Z', locked_at: null, day: 3, coach_name: 'Sam', card_last4: '4242', card_brand: 'visa',
};
const quoteOf = (amount_cents: number) => ({
  quote_id: `q${amount_cents}`, lines: [{ invoice_id: 'i1', purchase_id: 'p1', coach_name: 'Sam', currency: 'usd', amount_cents }],
  totals: [{ currency: 'usd', amount_cents }], disputes: [],
});
const answer = (outcome: string, over: object = {}) => ({
  kind: 'done', setupIntentId: 's1',
  response: { outcome, card_last4: '4444', card_brand: 'visa', amount_paid_cents: null, amount_due_cents: 14900, currency: 'usd', paid_totals: [],
    due_totals: [{ currency: 'usd', amount_cents: 14900 }], access_restored: false, access_state: 'unchanged', quote: null, payment_intent_client_secret: null,
    decline_code: null, disputes: null, message: null, ...over },
});
const ANSWERS: Array<[string, object, string, string]> = [
  ['the bank wants a yes', answer('requires_action', { payment_intent_client_secret: 'secret' }), 'update-card-result-requires_action', 'update-card-confirm-bank'],
  ['the amount changed', answer('approval_required', { quote: quoteOf(16000), due_totals: [{ currency: 'usd', amount_cents: 16000 }] }), 'update-card-result-approval_required', 'update-card-resume'],
  ['the payment is not confirmed yet', { kind: 'unconfirmed', setupIntentId: 's1', error: { code: 'TIMEOUT', message: 'It is not clear yet whether your payment went through.', reference: null, report: false } }, 'update-card-error', 'update-card-resume'],
  ['the card is declined', answer('declined'), 'update-card-result-declined', 'update-card-add'],
  ['there is no signal', { kind: 'error', error: { code: 'NETWORK', message: 'Cannot reach the server. Check your connection and try again.', reference: null, report: false } }, 'update-card-error', 'update-card-add'],
];
const PHONES: Array<[string, { width: number; height: number; scale: number; fontScale: number }]> = [
  ['375 x 667 phone, usual text', { width: 375, height: 667, scale: 2, fontScale: 1 }],
  ['360 x 640 phone, usual text', { width: 360, height: 640, scale: 2, fontScale: 1 }],
  ['360 x 800 phone, text at 115 percent', { width: 360, height: 800, scale: 3, fontScale: 1.15 }],
  ['360 x 800 phone, text at 130 percent', { width: 360, height: 800, scale: 3, fontScale: 1.3 }],
  ['390 x 844 phone, text at 135 percent', { width: 390, height: 844, scale: 3, fontScale: 1.35 }],
];

describe.each(PHONES)('Update your card on a %s', (_phone, window) => {
  // Without signal the answer is short: it is out of sight only from 130 percent text up.
  it.each(ANSWERS.filter(([name]) => name !== 'there is no signal' || window.fontScale >= 1.3))('%s: the words are in sight beside the button they explain', async (_name, result, wordsID, buttonID) => {
    mockWindow = window;
    mockDunning = { status: STATUS, refreshing: false, refresh: jest.fn(async () => undefined), endPlan: jest.fn(), messageCoach: jest.fn() };
    jest.spyOn(dunningApi, 'getPaymentQuote').mockResolvedValue(quoteOf(14900) as never);
    mockRun.mockResolvedValue(result);
    const moves = (['scrollTo', 'scrollToEnd'] as const).map((name) => jest.spyOn(ScrollView.prototype, name).mockClear());
    const s = await render(<UpdateCardScreen navigation={{ canGoBack: () => true, goBack: jest.fn() }} />);
    await fireEvent.press(s.getByTestId('update-card-add'));
    const words = await s.findByTestId(wordsID);
    const ids = order(s.root);
    const ways = {
      actionsFollowThePage: inScroll(s.getByTestId(buttonID)),
      wordsStandInTheFoot: !inScroll(words),
      wordsLeadThePage: ids.indexOf(wordsID) < ids.indexOf('update-card-intro'),
      pageScrollsToThem: moves.some((m) => m.mock.calls.length > 0),
    };
    expect(ways).not.toEqual({ actionsFollowThePage: false, wordsStandInTheFoot: false, wordsLeadThePage: false, pageScrollsToThem: false });
  });
});
