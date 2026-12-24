/** LO 1220 r1: every row the server can keep, through the server's own two functions (copied from growth-project-backend 6ebd66f4), against what the phone says. */
import { toConnectView } from '../../api/coachSetupApi';
import { connectCopy } from '../../lib/coachSetup/connectCopy';

type Row = { charges: boolean; payouts: boolean; details: boolean; due: string[]; past: string[]; reason: string | null; gone: boolean };
const sells = (r: Row) => !r.gone && r.charges && r.payouts && r.details && r.reason === null; // connect-readiness.ts:25-55
const state = (r: Row) => { // coach-connect.service.ts:108-124, with the row's own words of :212-240
  const c = r.charges && !r.gone; const p = r.payouts && !r.gone;
  if (r.gone) return 'deauthorized';
  if (c && p) return 'active';
  if (!r.details) return 'details_needed';
  if (r.due.length || r.past.length) return 'restricted';
  if (r.reason && r.reason !== 'requirements.pending_verification') return 'restricted';
  return 'pending_verification';
};
const B = [true, false];
const ROWS: Row[] = B.flatMap((charges) => B.flatMap((payouts) => B.flatMap((details) => [[], ['external_account']].flatMap((due) => [[], ['individual.verification.document']].flatMap((past) =>
  [null, 'requirements.past_due', 'requirements.pending_verification', 'under_review', 'rejected.fraud'].flatMap((reason) => B.map((gone) => ({ charges, payouts, details, due, past, reason, gone }))))))));
const seen = (r: Row, deadline: string | null = null) => connectCopy(toConnectView({
  state: state(r), account_id: 'x', charges_enabled: r.charges && !r.gone, payouts_enabled: r.payouts && !r.gone, details_submitted: r.details, disabled_reason: r.reason,
  action_required: r.due.length + r.past.length > 0, requirements: { currently_due: r.due, past_due: r.past, current_deadline: deadline },
}));
const CAN = /Clients can pay you(?! once)|Clients can still pay|ready to get paid/;

it('no row says that a client can pay while payments or payouts are off', () => {
  expect(ROWS.length).toBe(320);
  expect(ROWS.filter((r) => CAN.test(Object.values(seen(r)).join(' ')) && !(r.charges && r.payouts && !r.gone))).toEqual([]);
});
it('no row the server sells for says that clients cannot pay', () => {
  expect(ROWS.filter((r) => sells(r) && /cannot pay/.test(seen(r).body))).toEqual([]);
});
it('NOTE: rows with both switches on that the server still refuses, and the phone says clients can pay', () => {
  const odd = ROWS.filter((r) => CAN.test(seen(r).body) && !sells(r));
  expect(odd.every((r) => r.charges && r.payouts && (r.reason !== null || !r.details))).toBe(true);
  expect(odd.length).toBeGreaterThan(0);
});
it('"these" is said only where a list stands, "Open Stripe" only where a button does, and a paused page always has the button', () => {
  for (const r of ROWS) for (const deadline of [null, '2027-01-15T18:00:00Z', 'soon']) {
    const c = seen(r, deadline);
    if (/\bthese\b/i.test(c.body)) expect(c.due.length).toBeGreaterThan(0);
    if (/Open Stripe/.test(c.body)) { expect(c.action).toBe('Update details with Stripe'); expect(c.due).toEqual([]); }
    if (/until/.test(c.body)) expect(c.action).not.toBeNull();
    expect(c.body).not.toMatch(/null|undefined|Invalid|\bby \.|\.\.| {2}/);
  }
});
