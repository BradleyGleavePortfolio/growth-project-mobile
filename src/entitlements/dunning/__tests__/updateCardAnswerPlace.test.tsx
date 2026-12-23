/**
 * PAYPAGES-C-M, fix round 1: where Update your card says what happened with the money, and which button the line about
 * the amount speaks for. The page's first place holds, in this order: the newest error, or the line that says the
 * payment is being confirmed; the answer; and what Email support opens on a phone without a mail app. The page comes to
 * its top each time something new stands there. How much of it fits a phone is measured on pictures, not here.
 */
import React from 'react';
import { Linking, ScrollView } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

let mockWindow = { width: 375, height: 667, scale: 2, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
jest.mock('../../../components/StatusBarBand', () => ({ useStatusBarBand: jest.fn(), useStatusBarBandWhile: jest.fn() }));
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
type Opts = { onConfirming?: () => void };
const mockRun = jest.fn();
const mockConfirm = jest.fn();
jest.mock('../updateCard', () => ({
  runNativeCardUpdate: (o: unknown) => mockRun(o), confirmWithBank: (o: unknown) => mockConfirm(o), handleStripeReturnUrl: jest.fn(),
}));
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));

import { UpdateCardScreen } from '../UpdateCardScreen';
import { dunningApi } from '../dunningApi';

type Node = { type?: string; props: Record<string, unknown>; parent: Node | null; children?: unknown[] };
const all = (n: unknown): Node[] => (n && typeof n === 'object' ? [n as Node, ...((n as Node).children ?? []).flatMap(all)] : []);
const SCROLL = 'update-card-screen-scroll';
const FOOT = 'update-card-screen-footer';

const quote = (cents: number) => ({ quote_id: `q${cents}`, lines: [], totals: [{ currency: 'usd', amount_cents: cents }], disputes: [] });
const answer = (outcome: string, over: object = {}) => ({
  outcome, card_last4: '4444', card_brand: 'visa', amount_paid_cents: null, amount_due_cents: null, currency: 'usd', paid_totals: [],
  due_totals: [{ currency: 'usd', amount_cents: 14900 }], access_restored: false, access_state: 'unchanged', quote: null, payment_intent_client_secret: null,
  decline_code: null, disputes: null, message: null, ...over,
});
const failed = (message: string, reference: string | null = null) => ({ code: 'X', message, reference, report: false });
const done = (outcome: string, over: object = {}) => ({ kind: 'done', setupIntentId: 's1', response: answer(outcome, over) });
const part = { paid_totals: [{ currency: 'usd', amount_cents: 10000 }], due_totals: [{ currency: 'usd', amount_cents: 4900 }] };
const NEW_AMOUNT = done('approval_required', { quote: quote(16400), due_totals: [{ currency: 'usd', amount_cents: 16400 }] });
const LOST = { kind: 'unconfirmed', setupIntentId: 's1', error: failed('The answer was lost.', 'ref-1') };
const BANK_SAID_NO = { kind: 'bank_pending', setupIntentId: 's1', clientSecret: 'c', response: answer('requires_action'), error: failed('Your bank did not confirm.') };
const NO_FORM = { kind: 'error', error: failed('The card form did not finish.') };

const toTop = jest.fn();
let openMail: jest.SpyInstance;
beforeEach(() => {
  jest.clearAllMocks();
  mockWindow = { width: 375, height: 667, scale: 2, fontScale: 1 };
  jest.spyOn(dunningApi, 'getPaymentQuote').mockResolvedValue(quote(14900) as never);
  jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation((o) => { toTop(o); });
  openMail = jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no mail app'));
});

const open = async () => {
  const s = await render(<UpdateCardScreen navigation={{ canGoBack: () => true, goBack: jest.fn() }} />);
  const ids = (under?: string) => all(under ? s.queryByTestId(under) : s.root).map((n) => n.props.testID as string).filter(Boolean);
  return Object.assign(s, { ids, press: (id: string) => fireEvent.press(s.getByTestId(id)) });
};
/** The given ids as they stand on the page, top to bottom, and nothing of them in the foot. */
const leads = (s: Awaited<ReturnType<typeof open>>, wanted: string[]) => {
  const page = s.ids(SCROLL);
  expect(page.filter((id) => [...wanted, 'update-card-intro', 'update-card-figure'].includes(id)).slice(0, wanted.length + 1)).toEqual([...wanted, 'update-card-intro']);
  expect(s.ids(FOOT).filter((id) => wanted.includes(id))).toEqual([]);
};

describe('the first place of the page', () => {
  it.each([
    ['the bank wants a yes', { ...BANK_SAID_NO, error: null }, ['update-card-result-requires_action']],
    ['the bank did not confirm: the newer sentence first', BANK_SAID_NO, ['update-card-error', 'update-card-result-requires_action']],
    ['a new amount', NEW_AMOUNT, ['update-card-result-approval_required']],
    ['a lost answer', LOST, ['update-card-error']],
    ['another change is in progress', done('in_progress'), ['update-card-result-in_progress']],
    ['still confirming', done('payment_uncertain'), ['update-card-result-payment_uncertain']],
    ['declined', done('declined'), ['update-card-result-declined']],
    ['did not go through', done('failed'), ['update-card-result-failed']],
    ['processing', done('processing'), ['update-card-result-processing']],
    ['paid', done('paid', { paid_totals: [{ currency: 'usd', amount_cents: 14900 }] }), ['update-card-result-paid']],
    ['saved', done('saved'), ['update-card-result-saved']],
    ['no card form', NO_FORM, ['update-card-error']],
  ])('%s: it stands before the intro and the amount, and the page comes to its top', async (_name, result, ids) => {
    mockRun.mockResolvedValue(result);
    const s = await open();
    expect(toTop).not.toHaveBeenCalled();
    await s.press('update-card-add');
    await s.findByTestId(ids[0]);
    leads(s, ids);
    expect(toTop).toHaveBeenLastCalledWith(expect.objectContaining({ y: 0 }));
  });

  it('a plan that could not be ended says so there too', async () => {
    mockDunning.endPlan.mockResolvedValue({ ok: false, error: failed('Your plan did not finish ending.') });
    const alert = jest.spyOn(jest.requireActual('react-native').Alert, 'alert').mockImplementation(() => undefined);
    const s = await open();
    await s.press('update-card-end-plan');
    const yes = (alert.mock.calls[0][2] as { onPress?: () => void }[])[1].onPress;
    await act(async () => { yes?.(); });
    await s.findByTestId('update-card-error');
    leads(s, ['update-card-error']);
    expect(toTop).toHaveBeenCalledTimes(1);
  });

  it('the same answer a second time brings the page to its top again; a page that is only read again does not move', async () => {
    mockRun.mockImplementation(async () => ({ kind: 'error', error: failed('The card form did not finish.') }));
    const s = await open();
    await s.press('update-card-add');
    await s.findByTestId('update-card-error');
    expect(toTop).toHaveBeenCalledTimes(1);
    await s.rerender(<UpdateCardScreen navigation={{ canGoBack: () => true, goBack: jest.fn() }} />);
    expect(toTop).toHaveBeenCalledTimes(1);
    await s.press('update-card-add');
    await s.findByTestId('update-card-error');
    expect(toTop).toHaveBeenCalledTimes(2);

    mockRun.mockImplementation(async () => done('declined'));
    await s.press('update-card-add');
    await s.findByTestId('update-card-result-declined');
    expect(toTop).toHaveBeenCalledTimes(3);
    await s.press('update-card-add');
    await waitFor(() => expect(toTop).toHaveBeenCalledTimes(4));
    expect(s.getByTestId('update-card-result-declined')).toBeTruthy();
  });

  it('"Confirming your payment with the server" stands there while it waits, after a new card and after Check my payment again', async () => {
    let finish: (v: unknown) => void = () => undefined;
    mockRun.mockImplementation(async (o: Opts) => { o.onConfirming?.(); return new Promise((r) => { finish = r; }); });
    const s = await open();
    let pressed = s.press('update-card-add'); // the press ends with the answer, so it is not waited for here
    await s.findByTestId('update-card-confirming');
    leads(s, ['update-card-confirming']);
    expect(toTop).toHaveBeenCalledTimes(1);
    // The answer takes the line's place at once, also while the plan's status is still read again.
    let reread: () => void = () => undefined;
    mockDunning.refresh.mockImplementationOnce(() => new Promise((r) => { reread = () => r(undefined); }));
    finish(LOST);
    await s.findByTestId('update-card-error');
    leads(s, ['update-card-error']);
    expect(s.getByTestId('update-card-resume').props.accessibilityState).toMatchObject({ disabled: true });
    reread();
    await pressed;
    expect(s.queryByTestId('update-card-confirming')).toBeNull();
    await waitFor(() => expect(s.getByTestId('update-card-resume').props.accessibilityState).toMatchObject({ disabled: false }));
    expect(toTop).toHaveBeenCalledTimes(2);

    mockConfirm.mockImplementation(() => new Promise((r) => { finish = r; }));
    pressed = s.press('update-card-resume');
    await s.findByTestId('update-card-confirming');
    leads(s, ['update-card-confirming']);
    expect(s.queryByTestId('update-card-error')).toBeNull();
    expect(toTop).toHaveBeenCalledTimes(3);
    finish({ ...LOST, error: failed('The answer was lost.', 'ref-1') });
    await pressed;
    await s.findByTestId('update-card-error');
    expect(toTop).toHaveBeenCalledTimes(4);
  });

  it('each of the three is read out by itself, once', async () => {
    mockRun.mockImplementation(async (o: Opts) => { o.onConfirming?.(); return BANK_SAID_NO; });
    const s = await open();
    await s.press('update-card-add');
    await s.findByTestId('update-card-error');
    const alerts = all(s.root).filter((n) => n.props.accessibilityRole === 'alert').map((n) => n.props.testID);
    expect(alerts).toEqual(['update-card-error', 'update-card-result-requires_action']);
  });
});

describe('what Email support opens on a phone without a mail app', () => {
  const FALLBACK = ['update-card-support-fallback', 'update-card-support-reference'];
  const place = (s: Awaited<ReturnType<typeof open>>, y: number) => {
    let at: Node | null = s.getByTestId('update-card-support-fallback') as unknown as Node;
    while (at && !at.props.onLayout) at = at.parent;
    return fireEvent(at as never, 'layout', { nativeEvent: { layout: { x: 0, y, width: 327, height: 200 } } });
  };

  it('stands in the page right under the answer, never in the foot, and is brought into view at each press', async () => {
    mockRun.mockResolvedValue(LOST);
    const s = await open();
    await s.press('update-card-add');
    await s.findByTestId('update-card-error');
    toTop.mockClear();
    await s.press('update-card-support');
    await s.findByTestId('update-card-support-fallback');
    leads(s, ['update-card-error', ...FALLBACK]);
    await place(s, 140);
    expect(toTop.mock.calls.map(([o]) => o.y)).toEqual([140]);
    // Read, scrolled away, pressed once more: it comes back, though nothing in it has changed.
    await s.press('update-card-support');
    await waitFor(() => expect(toTop).toHaveBeenCalledTimes(2));
    expect(toTop.mock.calls[1][0].y).toBe(140);
  });

  it('does not pull the page away from a newer answer', async () => {
    mockRun.mockResolvedValue(LOST);
    const s = await open();
    await s.press('update-card-support');
    await s.findByTestId('update-card-support-fallback');
    leads(s, ['update-card-support-fallback']);
    await place(s, 2);
    toTop.mockClear();
    await s.press('update-card-add');
    await s.findByTestId('update-card-error');
    await place(s, 140);
    expect(toTop.mock.calls.map(([o]) => o.y)).toEqual([0]);
  });

  it('a phone that has one opens the email and shows nothing', async () => {
    openMail.mockResolvedValue(true);
    const s = await open();
    await s.press('update-card-support');
    await waitFor(() => expect(openMail).toHaveBeenCalledTimes(1));
    expect(s.queryByTestId('update-card-support-fallback')).toBeNull();
    expect(toTop).not.toHaveBeenCalled();
  });
});

describe('"Saving this card pays ... now." stands only where a card would pay that amount', () => {
  const SAVES_A_CARD = ['update-card-add', 'update-card-different'];
  it.each([
    ['the card form was closed', 'foot', { kind: 'canceled' }],
    ['the card form did not finish', 'foot', NO_FORM],
    ['declined', 'foot', done('declined')],
    ['did not go through', 'foot', done('failed')],
    ['still confirming', 'foot', done('payment_uncertain')],
    ['the bank wants a yes', 'page', { ...BANK_SAID_NO, error: null }],
    ['the bank did not confirm', 'page', BANK_SAID_NO],
    ['a lost answer', 'page', LOST],
    ['another change is in progress', 'page', done('in_progress')],
    ['a new amount', 'nowhere', NEW_AMOUNT],
    ['declined after a part was paid', 'nowhere', done('declined', part)],
    ['the bank wants a yes for the rest', 'nowhere', { ...BANK_SAID_NO, response: answer('requires_action', part) }],
    ['another change is in progress after a part was paid', 'nowhere', done('in_progress', part)],
    ['paid', 'nowhere', done('paid', { paid_totals: [{ currency: 'usd', amount_cents: 14900 }] })],
    ['processing', 'nowhere', done('processing')],
  ])('%s: %s', async (_name, where, result) => {
    mockRun.mockResolvedValue(result);
    const s = await open();
    await s.press('update-card-add');
    await waitFor(() => expect(mockDunning.refresh).toHaveBeenCalledTimes((result as { kind: string }).kind === 'canceled' ? 0 : 1));
    await waitFor(() => expect(s.ids(FOOT).some((id) => id !== FOOT)).toBe(true));
    const foot = s.ids(FOOT);
    const line = foot.indexOf('update-card-quote');
    expect(line >= 0 ? 'foot' : s.ids(SCROLL).includes('update-card-quote') ? 'page' : 'nowhere').toBe(where);
    // In the foot it speaks for the button under it, and that button saves a card.
    if (line >= 0) expect(SAVES_A_CARD).toContain(foot[line + 1]);
  });

  it('a part payment also takes the old total off the card', async () => {
    mockRun.mockResolvedValue(done('declined', part));
    const s = await open();
    expect(s.getByTestId('update-card-figure', { includeHiddenElements: true }).props.children).toBe('$149.00');
    await s.press('update-card-add');
    await s.findByTestId('update-card-result-declined');
    expect(s.getByText(/\$100\.00 went through, but your bank declined the rest \(\$49\.00\)/)).toBeTruthy();
    expect(s.queryByTestId('update-card-figure', { includeHiddenElements: true })).toBeNull();

    // The next try reads the new total; the old one does not come back meanwhile.
    let read: (v: unknown) => void = () => undefined;
    jest.mocked(dunningApi.getPaymentQuote).mockImplementation(() => new Promise((r) => { read = r as typeof read; }));
    mockRun.mockResolvedValue({ kind: 'canceled' });
    const pressed = s.press('update-card-add');
    await waitFor(() => expect(s.queryByTestId('update-card-result-declined')).toBeNull());
    expect(s.queryByTestId('update-card-quote')).toBeNull();
    read(quote(4900));
    await pressed;
    expect(await s.findByText('Saving this card pays $49.00 now.')).toBeTruthy();
  });
});
