/**
 * PAYOUT-ALERT-LINK-M (b#1304 LO C2): the server's coach money alert links open the Money screen each belongs to,
 * with the six coach tabs on (the Money tab; Money is its root) and off (the Settings stack). Links from backend main
 * c73f93f350: tgp://coach/billing/transfers (billing.service.ts:30, a failed or canceled payout or transfer),
 * tgp://coach/money (payout-notice.service.ts:34), tgp://coach/billing/refunds and tgp://coach/billing/disputes
 * (refund-dispute-handler.service.ts:167-168, guest-checkout.service.ts:1591 and :1681) and
 * tgp://coach/purchases/<purchase id> (purchase-fanout.service.ts:771; the charge page's id is the purchase id,
 * coach-money.service.ts getChargeBreakdown). A client never resolves them, and every coach link that worked before
 * answers exactly as it did.
 */
import { incomingLinkPath, resolveAppLink } from '../incomingLinks';

const ID = '6e5d4c3b-2a19-4f8e-9d7c-6b5a4e3d2c1b';
const mockFlags = {
  coachTabsV2: true,
  coachBrief: true,
  coachCommunity: true,
  communityDm: true,
  communitySpaceChat: true,
  clientCalendar: true,
  communityTab: true,
};
jest.mock('../../config/featureFlags', () => ({
  get featureFlags() {
    return mockFlags;
  },
}));

const coach = (link: string) => resolveAppLink(incomingLinkPath(link) as string, 'coach');
const client = (link: string) => resolveAppLink(incomingLinkPath(link) as string, 'student');

/** The Money tab (Money its root, so a tap returns to the open one) with the six tabs; the Settings stack off. */
const MONEY = {
  on: { root: 'MoneyStack', screen: 'CoachMoney', pop: true },
  off: { root: 'SettingsStack', screen: 'CoachMoney', initial: false },
};
/** A screen over Money in the Money tab; over the Settings root in the Settings stack. */
const over = (on: boolean, screen: string, params: Record<string, string>) => ({
  root: on ? 'MoneyStack' : 'SettingsStack', screen, params, initial: false,
});

const MONEY_LINKS = [
  'tgp://coach/billing/transfers',
  'tgp://coach/money',
  'tgp://coach/billing/refunds',
  'tgp://coach/billing/disputes',
  `tgp://coach/purchases/${ID}`,
];

describe.each([
  ['on', true],
  ['off', false],
])('coachTabsV2 %s', (state, on) => {
  beforeEach(() => {
    mockFlags.coachTabsV2 = on;
  });
  afterAll(() => {
    mockFlags.coachTabsV2 = true;
  });
  const money = state === 'on' ? MONEY.on : MONEY.off;

  it('L1: a failed payout or transfer alert (tgp://coach/billing/transfers) opens the Money page', () => {
    expect(coach('tgp://coach/billing/transfers')).toEqual(money);
  });

  it('L2: a payout notice (tgp://coach/money) opens the Money page', () => {
    expect(coach('tgp://coach/money')).toEqual(money);
  });

  it('L3: a refund alert (tgp://coach/billing/refunds) opens the charges list on Refunded', () => {
    expect(coach('tgp://coach/billing/refunds')).toEqual(over(on, 'CoachMoneyCharges', { filter: 'refunded' }));
  });

  it('L4: a dispute alert (tgp://coach/billing/disputes) opens the charges list on Disputed', () => {
    expect(coach('tgp://coach/billing/disputes')).toEqual(over(on, 'CoachMoneyCharges', { filter: 'disputed' }));
  });

  it('L5: a new purchase alert (tgp://coach/purchases/<id>) opens that charge\'s page', () => {
    expect(coach(`tgp://coach/purchases/${ID}`)).toEqual(over(on, 'CoachMoneyCharge', { chargeId: ID }));
  });

  it.each([
    'tgp://coach/purchases/cp-1',
    'tgp://coach/purchases/%E0%A4%A',
    `tgp://coach/purchases/${ID}/refund`,
    `tgp://coach/purchases/${ID}x`,
    'tgp://coach/purchases',
    'tgp://coach/billing',
    'tgp://coach/billing/transfers/extra',
    'tgp://coach/billing/payouts',
    'tgp://coach/moneys',
    `tgp://coach/money/${ID}`,
    'tgp://billing/transfers',
    'tgp://money',
    `tgp://purchases/${ID}`,
  ])('L5: %s (not a money link the server sends, or a purchase id that is not a uuid) still opens nothing', (link) => {
    expect(coach(link)).toBeNull();
  });

  it.each(MONEY_LINKS)('L6: a client never resolves the coach money link %s', (link) => {
    expect(client(link)).toBeNull();
  });

  it.each([
    [`tgp://coach/clients/${ID}`, { root: 'ClientsStack', screen: 'ClientDetail', params: { clientId: ID, clientName: '' }, initial: false }],
    [`tgp://coach/clients/${ID}/checkins`, { root: 'ClientsStack', screen: 'ClientDetail', params: { clientId: ID, clientName: '' }, initial: false }],
    ['tgp://coach/brief/today', { root: 'SettingsStack', screen: 'CoachBrief', initial: false }],
    ['tgp://coach/alerts', { root: 'CommandCenter', params: { tab: 'action-queue' } }],
    [`tgp://community/dm/${ID}`, { root: 'CommunityStack', screen: 'CommunityDmThread', params: { recipientId: ID }, initial: false }],
    [`tgp://community/cohorts/${ID}`, { root: 'CommunityStack', screen: 'CommunitySpaceChat', params: { cohortId: ID }, initial: false }],
  ])('L6: the coach link %s answers as before', (link, target) => {
    expect(coach(link)).toEqual(target);
  });

  it('COACH-SESSION-C-M: a session link opens that session over the Calendar of this tab layout', () => {
    expect(coach(`tgp://coach/sessions/${ID}`)).toEqual({ root: on ? 'CalendarStack' : 'ClientsStack', screen: 'CoachSession', params: { sessionId: ID }, initial: false });
    expect(coach('tgp://coach/sessions/s-1')).toBeNull();
  });

  it.each(['tgp://messages', `tgp://messages/${ID}`])(
    'L6: the coach link %s answers as before for this tab layout', (link) => {
      const before = on ? { root: 'Messages', screen: 'MessagesInbox', pop: true } : { root: 'Messages' };
      expect(coach(link)).toEqual(before);
    },
  );

  it.each([`tgp://coach/space-alerts/${ID}`, 'tgp://coach', 'tgp://coach/unknown', `tgp://meal-plan/${ID}`])(
    'L6: the coach link %s still opens nothing', (link) => {
      expect(coach(link)).toBeNull();
    },
  );
});
