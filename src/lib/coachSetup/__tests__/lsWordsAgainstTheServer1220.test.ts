/**
 * LS lens, round 1 of growth-project-mobile#1220: every sentence of Get paid against the server's sale rule, for every mix of
 * payments, payouts, details sent, a reason to pause, a list and a day. The two functions below are the server's own
 * (growth-project-backend src/connect/connect-readiness.ts:25-36, src/coach-connect/coach-connect.service.ts:108-124).
 */
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));
import { toConnectView } from '../../../api/coachSetupApi';
import { buildChecklist, toChecklistStatus } from '../../../components/coach/setup/CoachSetupChecklist';
import { connectCopy } from '../connectCopy';

type Row = { charges: boolean; payouts: boolean; details: boolean; reason: string | null; now: string[]; late: string[]; day: string | null; gone: boolean };
const sells = (r: Row) => r.charges && r.payouts && r.details && r.reason === null && !r.gone;
const state = (r: Row) => {
  if (r.gone) return 'deauthorized';
  if (r.charges && r.payouts) return 'active';
  if (!r.details) return 'details_needed';
  if (r.now.length + r.late.length > 0) return 'restricted';
  if (r.reason && r.reason !== 'requirements.pending_verification') return 'restricted';
  return 'pending_verification';
};
const answer = (r: Row) => ({
  configured: r.charges && r.payouts, charges_enabled: r.charges, payouts_enabled: r.payouts, account_id: 'acct-1', requirements_due: [...r.now, ...r.late],
  state: state(r), details_submitted: r.details, disabled_reason: r.reason, action_required: r.now.length + r.late.length > 0,
  requirements: { currently_due: r.now, past_due: r.late, eventually_due: [], pending_verification: [], current_deadline: r.day },
});
const yes = [true, false];
const ALL: Row[] = yes.flatMap((charges) => yes.flatMap((payouts) => yes.flatMap((details) =>
  [null, 'requirements.pending_verification', 'requirements.past_due', 'under_review', 'rejected.other'].flatMap((reason) =>
    [[], ['external_account']].flatMap((now) => [[], ['individual.verification.document']].flatMap((late) =>
      [null, '2027-01-15T18:00:00.000Z'].flatMap((day) => yes.map((gone) => ({ charges: charges && !gone, payouts: payouts && !gone, details, reason, now, late, day, gone })))))))));
const text = (r: Row) => { const c = connectCopy(toConnectView(answer(r))); return `${c.title}. ${c.body}`; };
const PROMISE = /Clients can pay you now|Clients can pay you,|Clients can pay you\.|Clients can still pay you/;
const REFUSAL = /cannot pay you|once Stripe has finished|and you can take payments/;
const say = (r: Row) => `${state(r)} ${JSON.stringify(r)}: ${text(r)}`;

it('payments or payouts off: no sentence promises a sale, and each one says what is missing', () => {
  const rows = ALL.filter((r) => !(r.charges && r.payouts));
  expect(rows.length).toBeGreaterThan(200);
  expect(rows.filter((r) => PROMISE.test(text(r))).map(say)).toEqual([]);
  expect(rows.filter((r) => !REFUSAL.test(text(r))).map(say)).toEqual([]);
});
it('where the server sells, no sentence denies it', () => {
  const rows = ALL.filter(sells);
  expect(rows.length).toBeGreaterThan(4);
  expect(rows.filter((r) => REFUSAL.test(text(r)) || !PROMISE.test(text(r))).map(say)).toEqual([]);
});
it('something is asked for only where something is listed, and a day only with the list', () => {
  const rows = ALL.filter((r) => state(r) === 'restricted');
  expect(rows.filter((r) => /these/.test(text(r)) !== r.now.length + r.late.length > 0).map(say)).toEqual([]);
  expect(rows.filter((r) => /January/.test(text(r)) !== (r.day !== null && r.now.length + r.late.length > 0)).map(say)).toEqual([]);
});
it('no sentence speaks as we, none shouts', () => { for (const r of ALL) expect(text(r)).not.toMatch(/\b(we|us|our)\b|!/i); });

// Red at 4759cef4: F1 is C1 of the AUDIT, F3 and F4 are C2 (F5 stands in lsMoney1220.test.tsx), F2 is a follow-up.
describe('faults', () => {
  it('F1: a day that is over is not named as the day to send by', () => {
    const row = { charges: true, payouts: false, details: true, reason: 'requirements.past_due', now: [], late: ['external_account'], day: '2025-01-15T18:00:00.000Z', gone: false };
    expect(text(row)).not.toMatch(/2025/);
  });
  it('F2: both switches on, and the server still refuses (details not sent, or a reason): no sentence promises a sale', () => {
    const rows = ALL.filter((r) => r.charges && r.payouts && !sells(r));
    expect(rows.filter((r) => PROMISE.test(text(r))).length).toBe(0);
  });
  const home = (r: Row) => buildChecklist(toChecklistStatus({ connect: toConnectView(answer(r)), livePackageTitle: '', hasClient: false, paid: false, sharedLink: false, errors: [] } as never))[0].detail;
  const base = { details: true, now: [], late: [], day: null, gone: false };
  it('F3: Home does not ask a coach to connect Stripe while Stripe checks the details that were sent', () => {
    expect(home({ ...base, charges: true, payouts: false, reason: null })).not.toMatch(/^Connect Stripe/);
  });
  it('F4: nor when Stripe has paused something and lists nothing', () => {
    expect(home({ ...base, charges: true, payouts: false, reason: 'under_review' })).not.toMatch(/^Connect Stripe/);
  });
});
