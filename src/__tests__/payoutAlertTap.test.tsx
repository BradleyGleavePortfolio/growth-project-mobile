/**
 * PAYOUT-ALERT-LINK-M L7 (b#1304 LO C2): end to end, a coach's tap on a money alert, as a push and as its row in the
 * Notification center, reaches the Money screen the alert belongs to, not the notification list. Real
 * normalizeNotification, routeNotification, pushTapOf, routePushTap and resolveAppLink, as in
 * notificationCenter.link1.test.tsx; only HTTP is stubbed and the root navigator is a recorder. Rows and push data
 * are copied key for key from the backend senders at main c73f93f350 (cited beside each); ids and amounts are
 * stand-ins. None of these kinds carries a specific action screen: a coach_alert or coach_new_purchase row has none
 * (notificationsApi inboxScreenForKind), a template push has NotificationCenter (notifications.service.ts
 * pushTapData) and the payout notice's own push has none (payout-notice.service.ts:482), so each tap follows its link.
 */
// No HTTP: the rows are given, not fetched.
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), put: jest.fn() },
}));
const mockScreenNavigate = jest.fn();

import { featureFlags } from '../config/featureFlags';
import { normalizeNotification } from '../services/notificationsApi';
import { pushTapOf } from '../services/pushNotifications';
import {
  __resetPushTapRouterForTests,
  attachPushNavigator,
  pushTapLanding,
  routePushTap,
  setPushSession,
  type PushNavigator,
} from '../services/pushTapRouter';
import { notificationOpens, routeNotification } from '../screens/notifications/NotificationCenterScreen';

const PURCHASE = '6e5d4c3b-2a19-4f8e-9d7c-6b5a4e3d2c1b';
const base = { read_at: null, created_at: '2026-12-21T09:00:00.000Z', channel: 'inapp' };
const TRANSFERS = 'tgp://coach/billing/transfers';

/** The server's rows (deep_link, kind and payload keys as each sender writes them). */
const ROWS = {
  // billing.service.ts:1594-1610 (applyPayoutFailed).
  payoutFailed: { ...base, id: 'n-payout', kind: 'coach_alert', body: 'Bank payout failed: $12.00 did not reach your bank.',
    payload: { event: 'payout_failed', stripe_payout_id: 'payout-1', amount_cents: 1200, currency: 'usd' }, deep_link: TRANSFERS },
  // billing.service.ts:1456-1471 (applyTransferFailed).
  transferFailed: { ...base, id: 'n-transfer', kind: 'coach_alert', body: 'Payout transfer failed: $12.00 could not be delivered.',
    payload: { event: 'transfer_failed', purchase_id: PURCHASE, amount_cents: 1200, currency: 'usd' }, deep_link: TRANSFERS },
  // payout-notice.service.ts:285-300 and :380-388.
  payoutNotice: { ...base, id: 'n-notice', kind: 'coach_alert', body: 'Stand-in payout notice.',
    payload: { event: 'payout_adjustment', notice_id: 'notice-1', purchase_id: PURCHASE, currency: 'usd' }, deep_link: 'tgp://coach/money' },
  // refund-dispute-handler.service.ts:1671-1688; guest-checkout.service.ts:1591.
  refund: { ...base, id: 'n-refund', kind: 'coach_alert', body: 'Stand-in refund alert.',
    payload: { event: 'refund_processed', purchase_id: PURCHASE, amount_refunded_cents: 1200 }, deep_link: 'tgp://coach/billing/refunds' },
  // refund-dispute-handler.service.ts:2209-2224; guest-checkout.service.ts:1681.
  dispute: { ...base, id: 'n-dispute', kind: 'coach_alert', body: 'Stand-in dispute alert.',
    payload: { event: 'dispute_opened', purchase_id: PURCHASE, amount_cents: 1200 }, deep_link: 'tgp://coach/billing/disputes' },
  // purchase-fanout.service.ts:764-786.
  purchase: { ...base, id: 'n-purchase', kind: 'coach_new_purchase', body: 'Sam just bought Strength Block ($120.00)',
    payload: { purchase_id: PURCHASE, buyer_id: 'client-1', package_name: 'Strength Block', amount_cents: 12000, currency: 'usd' },
    deep_link: `tgp://coach/purchases/${PURCHASE}` },
};

/** Push data: a template push is pushTapData plus kind (push-delivery.service.ts:305); a sender's own push as sent. */
const PUSHES = {
  payoutFailed: { actionScreen: 'NotificationCenter', deepLink: TRANSFERS, kind: 'coach_alert' },
  // payout-notice.service.ts:482 (pushToUser: the sender's own data, no kind).
  payoutNotice: { type: 'payout_adjustment', notice_id: 'notice-1', deep_link: 'tgp://coach/money' },
  refund: { actionScreen: 'NotificationCenter', deepLink: 'tgp://coach/billing/refunds', kind: 'coach_alert' },
  dispute: { actionScreen: 'NotificationCenter', deepLink: 'tgp://coach/billing/disputes', kind: 'coach_alert' },
  // purchase-fanout.service.ts:791-796 (sendPush).
  purchase: { actionScreen: 'NotificationCenter', deepLink: `tgp://coach/purchases/${PURCHASE}`, kind: 'coach_new_purchase' },
};

const TABS_ON = ['CommandCenter', 'ProgramsStack', 'MoneyStack', 'CalendarStack', 'Messages', 'ClientsStack', 'SettingsStack', 'CommunityStack'];
const TABS_OFF = ['CommandCenter', 'ClientsStack', 'Templates', 'Messages', 'CommunityStack', 'SettingsStack'];
const INBOX = ['ClientsStack', { screen: 'NotificationCenter', params: undefined }];

type Where = 'money' | 'refunded' | 'disputed' | 'charge';
/** The one navigate a tap sends, with the six tabs on and off. */
function landing(where: Where, on: boolean): [string, Record<string, unknown>] {
  const stack = on ? 'MoneyStack' : 'SettingsStack';
  if (where === 'money') {
    return on ? [stack, { screen: 'CoachMoney', params: undefined, pop: true }]
      : [stack, { screen: 'CoachMoney', params: undefined, initial: false }];
  }
  if (where === 'charge') return [stack, { screen: 'CoachMoneyCharge', params: { chargeId: PURCHASE }, initial: false }];
  return [stack, { screen: 'CoachMoneyCharges', params: { filter: where }, initial: false }];
}
const SCREEN: Record<Where, string> = {
  money: 'CoachMoney', refunded: 'CoachMoneyCharges', disputed: 'CoachMoneyCharges', charge: 'CoachMoneyCharge',
};

const flags = featureFlags as { coachTabsV2: boolean };
const tabsAtStart = flags.coachTabsV2;
let routeNames: string[] = TABS_ON;

function attachCoach(): jest.Mock {
  __resetPushTapRouterForTests();
  setPushSession({ kind: 'app', userId: 'coach-1', role: 'coach' });
  const navigate = jest.fn();
  const nav: PushNavigator = { isReady: () => true, navigate, getRootState: () => ({ routeNames }) };
  attachPushNavigator(nav);
  return navigate;
}

afterAll(() => {
  flags.coachTabsV2 = tabsAtStart;
  __resetPushTapRouterForTests();
});

describe.each([
  ['on', true],
  ['off', false],
])('L7: coachTabsV2 %s', (_state, on) => {
  beforeEach(() => {
    flags.coachTabsV2 = on;
    routeNames = on ? TABS_ON : TABS_OFF;
    mockScreenNavigate.mockReset();
  });

  it.each<[keyof typeof ROWS, Where]>([
    ['payoutFailed', 'money'],
    ['transferFailed', 'money'],
    ['payoutNotice', 'money'],
    ['refund', 'refunded'],
    ['dispute', 'disputed'],
    ['purchase', 'charge'],
  ])('the %s row in the Notification center opens its Money screen, not the list', (key, where) => {
    const n = normalizeNotification(ROWS[key]);
    expect(n?.actionScreen).toBeUndefined();
    expect(notificationOpens(n!)).toBe(true);
    const navigate = attachCoach();
    routeNotification(n!, { navigate: mockScreenNavigate });
    expect(navigate.mock.calls).toEqual([landing(where, on)]);
    expect(navigate).not.toHaveBeenCalledWith(...INBOX);
    expect(mockScreenNavigate).not.toHaveBeenCalled();
  });

  it.each<[keyof typeof PUSHES, Where]>([
    ['payoutFailed', 'money'],
    ['payoutNotice', 'money'],
    ['refund', 'refunded'],
    ['dispute', 'disputed'],
    ['purchase', 'charge'],
  ])('a tap on the %s push opens its Money screen, not the list; the in-app banner reads the same', (key, where) => {
    const navigate = attachCoach();
    const tap = pushTapOf(PUSHES[key]);
    expect([undefined, 'NotificationCenter']).toContain(tap.actionScreen);
    routePushTap(tap.actionScreen, tap.actionParams, `push-${key}`, tap.deepLink);
    expect(navigate.mock.calls).toEqual([landing(where, on)]);
    expect(navigate).not.toHaveBeenCalledWith(...INBOX);
    const [, target] = landing(where, on);
    expect(pushTapLanding(routeNames, tap.actionScreen, tap.actionParams, tap.deepLink))
      .toEqual({ name: SCREEN[where], params: target.params });
  });

  it('a client signed in with the same link still lands on the client notification list', () => {
    __resetPushTapRouterForTests();
    setPushSession({ kind: 'app', userId: 'client-1', role: 'student' });
    const navigate = jest.fn();
    attachPushNavigator({ isReady: () => true, navigate, getRootState: () => ({ routeNames: ['Home', 'WorkoutTab', 'Log', 'MoreTab'] }) });
    routePushTap('NotificationCenter', undefined, 'push-client', TRANSFERS);
    expect(navigate.mock.calls).toEqual([['Home', { screen: 'NotificationCenter', params: undefined }]]);
  });
});
