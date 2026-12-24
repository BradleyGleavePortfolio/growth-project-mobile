/** LO 1220 r1, C1 (red on purpose): the coach has sent the form, Stripe checks. Home and Money must not ask to connect Stripe once more. */
import { toConnectView } from '../../api/coachSetupApi';
import { buildChecklist, toChecklistStatus } from '../../components/coach/setup/CoachSetupChecklist';
import { connectCopy } from '../../lib/coachSetup/connectCopy';

const snap = (state: string, charges: boolean, reason: string | null) => ({
  connect: toConnectView({ state, account_id: 'x', charges_enabled: charges, payouts_enabled: false, details_submitted: true, disabled_reason: reason, action_required: false, requirements: { currently_due: [], past_due: [] } }),
  livePackageTitle: '', hasClient: false, paid: false, sharedLink: false, errors: [],
});
it.each([['Stripe checks', 'pending_verification', true, null], ['Stripe paused it and lists nothing', 'restricted', true, 'under_review']] as const)('%s: the first step on Home does not say Connect Stripe', (_n, state, charges, reason) => {
  const s = snap(state, charges, reason);
  expect(connectCopy(s.connect).title).toMatch(/^Stripe (is checking your details|has paused your payouts)$/);
  expect(buildChecklist(toChecklistStatus(s))[0].detail).not.toMatch(/Connect Stripe/);
});
