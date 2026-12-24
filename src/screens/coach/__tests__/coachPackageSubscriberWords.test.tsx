/**
 * COACH-NET-M (both reviews of growth-project-backend#1333): a client who opened
 * a checkout and never paid stays on the coach's subscriber list. The list said
 * "Access ended" for that person, in the pill and under the name, about access
 * nobody ever had. The pill now says "Checkout not finished", the words Money
 * uses for the same payment, and the line under the name says nothing about
 * access. A plan that did run and ended still says "Access ended".
 *
 * The real API adapter and the real screen run on rows as the server sends them.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import CoachPackageSubscribersScreen from '../payments/CoachPackageSubscribersScreen';
import { coachPackagesApi } from '../../../api/packagesApi';

const mockGet = jest.fn();
// The green Masthead paints the status bar on focus; no navigator here (COACH-PACKAGES-C-M).
jest.mock('../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null }));
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a) },
}));

const buyer = (over: Record<string, unknown>) => ({
  id: 'purchase-1', client_user_id: 'client-1', client: { name: 'Sam Rivera', email: null },
  status: 'expired', billing_type: 'one_time', amount_cents: 4900, currency: 'usd', entitlement_active: false,
  cancel_at_period_end: false, current_period_end: null, created_at: '2026-10-01T12:00:00Z', ...over,
});
const page = (over: Record<string, unknown>) => ({
  package_id: 'pkg-1', currency: 'usd', subscriber_count: 0, monthly_revenue_cents: 0, next_offset: null,
  subscribers: [buyer(over)],
});

async function list(over: Record<string, unknown>) {
  mockGet.mockResolvedValue({ data: page(over) });
  const ui = await render(
    <CoachPackageSubscribersScreen
      navigation={{ goBack: jest.fn() } as never}
      route={{ key: 's', name: 'CoachPackageSubscribers', params: { packageId: 'pkg-1', title: 'Twelve weeks' } } as never}
    />,
  );
  await ui.findByText('Sam Rivera');
  return ui;
}

beforeEach(() => mockGet.mockReset());

// Nobody ever had access: the pill says where the payment stands, the line only when it started.
const NEVER = [
  ['pending', 'Not paid yet'],
  ['incomplete', 'Not paid yet'],
  ['expired', 'Checkout not finished'],
  ['incomplete_expired', 'Checkout not finished'],
  ['payment_failed', 'Payment failed'],
  // PLANS-REREAD-M: a trial whose card was never saved is no running trial.
  ['trialing', 'Not paid yet'],
] as const;

describe('s1 no access, and none was ever given', () => {
  it.each(NEVER)('%s: the pill says "%s", the line says nothing about access', async (status, pill) => {
    const ui = await list({ status });
    expect(ui.getByText(pill)).toBeTruthy();
    expect(ui.getByText('Started Oct 1, 2026')).toBeTruthy();
    expect(ui.queryByText(/Access/)).toBeNull();
  });

  it.each(NEVER)('%s with no date and a canceled renewal: no separator at the start', async (status) => {
    const ui = await list({ status, created_at: '', cancel_at_period_end: true });
    expect(ui.getByText('Renewal canceled')).toBeTruthy();
    expect(ui.queryByText(/\u00b7/)).toBeNull();
  });

  it('no date and nothing else to say: no line at all', async () => {
    const ui = await list({ status: 'expired', created_at: '' });
    expect(ui.queryByText('')).toBeNull();
    expect(ui.queryByText(/Access|Started|Renew/)).toBeNull();
  });
});

describe('s2 access that did end keeps its words', () => {
  it.each([
    ['canceled', 'Canceled'],
    ['refunded', 'Refunded'],
    ['revoked', 'Access revoked'],
    ['paid', 'Paid'],
    ['active', 'Active'],
    ['past_due', 'Past due'],
    ['granted', 'Access granted'],
    ['paused', 'Status: paused'],
  ])('%s: "%s" and Access ended', async (status, pill) => {
    const ui = await list({ status });
    expect(ui.getByText(pill)).toBeTruthy();
    expect(ui.getByText('Access ended \u00b7 Started Oct 1, 2026')).toBeTruthy();
  });
});

describe('s3 with access, the line is the same for every status', () => {
  it.each(['pending', 'expired', 'payment_failed', 'trialing', 'paid', 'active'])('%s: Access active', async (status) => {
    const ui = await list({ status, entitlement_active: true });
    expect(ui.getByText('Access active \u00b7 Started Oct 1, 2026')).toBeTruthy();
  });
});

describe('s5 PLANS-REREAD-M: a trial that never started, and a grant that waits for a yes', () => {
  const RENEWS = '2026-12-29T12:00:00Z';

  it('trialing without access: "Not paid yet", no "Trial" and no "Renews" date', async () => {
    const ui = await list({ status: 'trialing', billing_type: 'recurring', current_period_end: RENEWS, access_expires_at: RENEWS });
    expect(ui.getByText('Not paid yet')).toBeTruthy();
    expect(ui.getByText('Started Oct 1, 2026')).toBeTruthy();
    expect(ui.queryByText('Trial')).toBeNull();
    expect(ui.queryByText(/Renews|Access/)).toBeNull();
  });

  it('trialing with access: the trial and its date, as today', async () => {
    const ui = await list({ status: 'trialing', billing_type: 'recurring', current_period_end: RENEWS, entitlement_active: true });
    expect(ui.getByText('Trial')).toBeTruthy();
    expect(ui.getByText('Access active \u00b7 Started Oct 1, 2026 \u00b7 Renews Dec 29, 2026')).toBeTruthy();
  });

  it('pending_consent: the status as sent, and nothing about access', async () => {
    const ui = await list({ status: 'pending_consent', source: 'invite' });
    expect(ui.getByText('Status: pending consent')).toBeTruthy();
    expect(ui.getByText('Started Oct 1, 2026')).toBeTruthy();
    expect(ui.queryByText(/Access/)).toBeNull();
  });

  // The server writes access_expires_at on a one-time purchase only when it gives access.
  it('payment_failed after access was given, with its end date: "Access ended"', async () => {
    const ui = await list({ status: 'payment_failed', access_expires_at: '2026-12-24T12:00:00Z' });
    expect(ui.getByText('Payment failed')).toBeTruthy();
    expect(ui.getByText('Access ended \u00b7 Started Oct 1, 2026')).toBeTruthy();
  });

  it.each([['null', null], ['not sent', undefined]])('payment_failed with an end date of %s: nothing says access was given, so nothing about it', async (_n, access_expires_at) => {
    const ui = await list({ status: 'payment_failed', access_expires_at });
    expect(ui.getByText('Started Oct 1, 2026')).toBeTruthy();
    expect(ui.queryByText(/Access/)).toBeNull();
  });

  // A renewing plan carries the date from Stripe whether or not access was given.
  it('payment_failed on a renewing plan: the date proves nothing, so nothing about access', async () => {
    const ui = await list({ status: 'payment_failed', billing_type: 'recurring', access_expires_at: RENEWS });
    expect(ui.queryByText(/Access/)).toBeNull();
  });

  it.each(['constructor', 'toString', '__proto__', 'hasOwnProperty'])('a status word "%s" is shown as sent and never breaks the list', async (status) => {
    mockGet.mockResolvedValue({ data: page({ status }) });
    const [row] = (await coachPackagesApi.subscribers('pkg-1')).data.subscribers;
    expect(row).toMatchObject({ status: 'unknown', rawStatus: status });
    const ui = await list({ status });
    expect(ui.getByText(/^Status: /)).toBeTruthy();
  });
});

describe('s4 the two states of a first payment that never went through', () => {
  it.each([
    ['incomplete', 'pending'],
    ['incomplete_expired', 'expired'],
  ])('%s is read as %s, and the status as sent is kept', async (sent, read) => {
    mockGet.mockResolvedValue({ data: page({ status: sent }) });
    const [row] = (await coachPackagesApi.subscribers('pkg-1')).data.subscribers;
    expect(row).toMatchObject({ status: read, rawStatus: sent });
  });

  it('any other new status is still shown as sent', async () => {
    mockGet.mockResolvedValue({ data: page({ status: 'paused' }) });
    const [row] = (await coachPackagesApi.subscribers('pkg-1')).data.subscribers;
    expect(row).toMatchObject({ status: 'unknown', rawStatus: 'paused' });
  });
});
