/**
 * UNPAID-CHOICE-M, point 15 (sheet 93, panel 6): on day 10 the plan is closed and a free package keeps the app open. The one
 * line on both Homes ('section') and on Plans ('card') says what closed, why and how it comes back. Everything else that
 * DunningBanner says stays to the letter, and so does an older server's answer.
 */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { DunningBanner, bannerCopy } from '../DunningBanner';
import { normalizeDunningStatus, type ClientDunningStatus } from '../dunningApi';
import { lockoutTitle } from '../DunningLockoutScreen';

const mockDunning = { status: null as ClientDunningStatus | null, locked: false, updateCard: jest.fn(), messageCoach: jest.fn() };
jest.mock('../DunningLockoutProvider', () => ({ useDunning: () => mockDunning }));

/** Day 10 beside a live free package, as today's server sends it. */
const TODAY = {
  enabled: true, state: 'past_due', kind: 'payment', reason: 'payment_failed', lock_waived: true, purchase_id: 'p1', amount_cents: 7900, currency: 'usd',
  failed_at: '2026-12-18T17:00:00.000Z', lockout_at: '2026-12-28T17:00:00.000Z', locked_at: '2026-12-28T17:00:00.000Z', day: 10, coach_name: 'Sam', card_last4: null, card_brand: null,
};
const CLOSED = { ...TODAY, plan_closed: true, plan_name: 'Strength Coaching', kept_plan_name: 'Getting started' };
const says = (raw: object) => bannerCopy(normalizeDunningStatus(raw), Date.parse('2026-12-29T12:00:00.000Z'));
const TODAYS_LINE = { title: 'Your payment did not go through', body: 'Your payment of $79.00 did not go through on Friday, December 18. Update your card to settle it.' };

beforeEach(() => { jest.clearAllMocks(); });

it.each(['section', 'card'] as const)('point 15: plan_closed on the %s: what closed, why, how it comes back, and both ways on', async (presentation) => {
  mockDunning.status = normalizeDunningStatus(CLOSED);
  const v = await render(<DunningBanner surface="HomeScreen" presentation={presentation} />);
  expect(v.getByText('Strength Coaching is closed for now')).toBeTruthy();
  expect(v.getByText('Your payment of $79 on December 18 did not go through. Once it is paid, the plan opens again by itself. Getting started stays open.')).toBeTruthy();
  await fireEvent.press(v.getByTestId('dunning-banner-update-card'));
  await fireEvent.press(v.getByText('Message coach'));
  expect([mockDunning.updateCard.mock.calls, mockDunning.messageCoach.mock.calls.length]).toEqual([[['HomeScreen']], 1]);
});

it('point 15: names and amounts that did not come are left out, never made up', () => {
  const start = 'Your payment of $79 on December 18 did not go through. Once it is paid, the plan opens again by itself.';
  expect(says({ ...CLOSED, kept_plan_name: null })).toEqual({ title: 'Strength Coaching is closed for now', body: start });
  expect(says({ ...CLOSED, plan_name: null }).title).toBe('Your plan is closed for now');
  expect(says({ ...CLOSED, amount_cents: null }).body).toMatch(/^Your last payment did not go through\. Once it is paid/);
  expect(says({ ...CLOSED, failed_at: null }).body).toMatch(/^Your payment of \$79 did not go through\. Once/);
  expect(says({ ...CLOSED, amount_cents: 125050 }).body).toMatch(/^Your payment of \$1,250\.50 on December 18/);
});

it("point 15, attack e: an older server leaves the three out: today's line, to the letter", () => {
  expect(says(TODAY)).toEqual(TODAYS_LINE);
  expect(Object.keys(normalizeDunningStatus(TODAY))).not.toEqual(expect.arrayContaining(['plan_closed']));
  expect(says({ ...CLOSED, plan_closed: 'yes' })).toEqual(TODAYS_LINE); // not a yes or a no: not said
  expect(says({ ...CLOSED, plan_closed: false })).toEqual(TODAYS_LINE);
});

it('point 15: days 0 to 9, a refund, a dispute and the lock page are as they were', () => {
  const early = { ...TODAY, lock_waived: false, locked_at: null, day: 2, lockout_at: '2027-01-08T17:00:00.000Z' };
  expect(says({ ...early, plan_closed: false, plan_name: 'Strength Coaching', kept_plan_name: null })).toEqual({
    title: 'Your payment did not go through',
    body: 'Your payment of $79.00 did not go through on Friday, December 18. Update your card by Friday, January 8 to keep access to your plan.',
  });
  for (const kind of ['refund', 'dispute']) {
    const was = says({ ...TODAY, kind });
    expect(was.title).toMatch(/^Your plan is paused after a/);
    expect(says({ ...CLOSED, kind })).toEqual(was);
  }
  const locked = { ...TODAY, state: 'locked', lock_waived: false };
  expect(lockoutTitle(normalizeDunningStatus({ ...CLOSED, state: 'locked', lock_waived: false }))).toBe(lockoutTitle(normalizeDunningStatus(locked)));
});
