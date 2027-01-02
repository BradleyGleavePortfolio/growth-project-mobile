/**
 * QUIET-ENDED-M: a plan that is over because nobody paid (`ended_unpaid`, with state 'none'). Home says it in one calm line:
 * no card button, as no card brings that plan back, and one tap to the coach. Without the field nothing stands there, as today.
 */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { DunningBanner, bannerCopy } from '../DunningBanner';
import { normalizeDunningStatus, type ClientDunningStatus } from '../dunningApi';

const mockDunning = { status: null as ClientDunningStatus | null, locked: false, updateCard: jest.fn(), messageCoach: jest.fn() };
jest.mock('../DunningLockoutProvider', () => ({ useDunning: () => mockDunning }));

/** As the live server answers a client who owes nothing. */
const NONE = {
  enabled: true, state: 'none', kind: null, reason: null, lock_waived: false, purchase_id: null, amount_cents: null, currency: null,
  failed_at: null, lockout_at: null, locked_at: null, day: null, coach_name: null, card_last4: null, card_brand: null, plan_closed: false, plan_name: null, kept_plan_name: null,
};
const ENDED = {
  purchase_id: 'p1', plan_name: 'Strength Coaching', coach_name: 'Sam', amount_cents: 4900, currency: 'usd',
  failed_at: '2026-10-05T17:00:00.000Z', ended_at: '2026-10-19T17:00:00.000Z', kept_plan_name: 'Getting started',
};
const TITLE = 'Strength Coaching has ended';
const show = (raw: object, presentation?: 'card' | 'section') => {
  mockDunning.status = normalizeDunningStatus(raw);
  return render(<DunningBanner surface="HomeScreen" presentation={presentation} />);
};
const says = (over: object) => bannerCopy(normalizeDunningStatus({ ...NONE, ended_unpaid: { ...ENDED, ...over } }));

beforeEach(() => { jest.clearAllMocks(); });

it('Home says which plan has ended, why and what stays; no card, one tap to the coach', async () => {
  const v = await show({ ...NONE, ended_unpaid: ENDED }, 'section');
  expect(v.getByText(TITLE)).toBeTruthy();
  expect(v.getByText('Your payment of $49 on October 5 did not go through. Getting started stays open.')).toBeTruthy();
  expect(v.queryByText('Update card')).toBeNull();
  await fireEvent.press(v.getByText('Message coach'));
  expect(mockDunning.messageCoach).toHaveBeenCalledTimes(1);
});

it.each([
  ['no name', { plan_name: null }, 'Your plan has ended', 'Your payment of $49 on October 5 did not go through. Getting started stays open.'],
  ['no sum', { amount_cents: null }, TITLE, 'Your payment on October 5 did not go through. Getting started stays open.'],
  ['a sum without its currency', { currency: null }, TITLE, 'Your payment on October 5 did not go through. Getting started stays open.'],
  ['no day', { failed_at: null }, TITLE, 'Your payment of $49 did not go through. Getting started stays open.'],
  ['a day that is none', { failed_at: 'soon' }, TITLE, 'Your payment of $49 did not go through. Getting started stays open.'],
  ['nothing stays', { kept_plan_name: null }, TITLE, 'Your payment of $49 on October 5 did not go through.'],
  ['neither', { amount_cents: null, failed_at: null, kept_plan_name: null }, TITLE, 'Your payment did not go through.'],
])('%s: that part is left out, never made up', (_case, over, title, body) => {
  expect(says(over)).toEqual({ title, body });
});

it.each([
  ["today's server, without the field", NONE, 'section'],
  ['nothing ended', { ...NONE, ended_unpaid: null }, 'section'],
  ['a field of another shape', { ...NONE, ended_unpaid: 'p1' }, 'section'],
  ['the switch is off', { ...NONE, enabled: false, ended_unpaid: ENDED }, 'section'],
  ['Plans, where the plans stand themselves', { ...NONE, ended_unpaid: ENDED }, 'card'],
] as const)('%s: no line', async (_case, raw, presentation) => {
  const v = await show(raw, presentation);
  expect(v.queryByTestId('dunning-banner')).toBeNull();
});

it('a payment that failed on another plan keeps its own line and its card button', async () => {
  const v = await show({ ...NONE, state: 'past_due', kind: 'payment', purchase_id: 'p2', amount_cents: 7900, currency: 'usd', ended_unpaid: ENDED }, 'section');
  expect(v.queryByText(TITLE)).toBeNull();
  expect(v.getByText('Update card')).toBeTruthy();
});
