/**
 * The coach AI credit pool words the owner approved on 10-13: CREDIT-W
 * (CREDITPLAN Concept 1) in the CREDIT-S look (S3 Concierge, words under
 * CREDIT-SW). Verbatim; recovered from the owner's shots and listed in the
 * CREDITBUILD PR body ("Approved wording (recovered)"). Change none of them
 * without the owner. The setup page's own words (CREDIT_FREE_COPY, howRows)
 * are from the drawing the owner picked on 12-27 (CREDITS-CLEAR-M). Pure;
 * tested alone.
 */
import { formatCents, type CoachAIBudgetResponse } from '../../../api/types/coachAIBudget';
import { renewalDay } from '../../../screens/coach/settings/AICreditsRow';

/** "Your AI credits." page in the coach consultation (KC, after K6/K7). */
export const CREDIT_SETUP_COPY = {
  title: 'Your AI credits.',
  cta: 'Continue',
} as const;

/** The setup page says only what is free, and when it comes back: never what was used (owner #ALM-E210). */
export const CREDIT_FREE_COPY = {
  free: 'Free for you, every\u00a0month.',
  how: 'How credits work',
  close: 'Close',
  monthLabel: 'Every month',
} as const;

/** "They come back on Nov 1." (the UTC day the period ends), or null when it cannot be read. */
export function comeBackLine(periodEnd: string): string | null {
  const day = renewalDay(periodEnd);
  return day ? `They come back on ${day}.` : null;
}

/** The ink statement card: small label over the big amount. */
export const CREDIT_USAGE_LABEL = 'AI Usage:';

/** The explainer rows (label, then the line). */
export const CREDIT_ROWS = {
  usesLabel: 'What uses them',
  uses: 'Roman and AI features, for you and your clients.',
  runOutLabel: 'If they run out',
  runOut: 'Roman and AI features pause for you and your clients until they renew. Everything else keeps working.',
  /** Builds that sell credit packs. */
  addLabel: 'Adding more',
  add: 'Tap Buy more AI credits on your Money page. Credit you buy and do not use carries over.',
  /** Builds that do not sell credit packs. */
  findLabel: 'Where to find them',
  find: 'Always on your Money page.',
} as const;

/** The row on "Your practice is ready." (K8). */
export const K8_CREDITS_LABEL = 'AI credits';

/** "$125 every month, on your Money page." from the pool's base allowance. */
export function k8CreditsSentence(baseCents: number): string {
  return `${formatCents(baseCents)} every month, on your Money page.`;
}

/** "$0 / $125": used of everything in the pool this month (base plus packs). */
export function usageAmount(b: Pick<CoachAIBudgetResponse, 'used_displayed_cents' | 'total_displayed_cents'>): string {
  return `${formatCents(b.used_displayed_cents)} / ${formatCents(b.total_displayed_cents)}`;
}

/** "Renews Nov 1." (the UTC day the period ends, as Settings shows it), or null. */
export function renewsLine(periodEnd: string): string | null {
  const day = renewalDay(periodEnd);
  return day ? `Renews ${day}.` : null;
}

export type CreditGuideRow = { key: 'month' | 'uses' | 'runOut' | 'add' | 'find'; label: string; text: string };

/** The three setup rows: the last one depends on whether this build sells packs. */
export function setupRows(packsSold: boolean): CreditGuideRow[] {
  return [
    { key: 'uses', label: CREDIT_ROWS.usesLabel, text: CREDIT_ROWS.uses },
    { key: 'runOut', label: CREDIT_ROWS.runOutLabel, text: CREDIT_ROWS.runOut },
    packsSold
      ? { key: 'add', label: CREDIT_ROWS.addLabel, text: CREDIT_ROWS.add }
      : { key: 'find', label: CREDIT_ROWS.findLabel, text: CREDIT_ROWS.find },
  ];
}

/** "How credits work": the free part of each month first, then the setup rows as they are. */
export function howRows(baseCents: number, packsSold: boolean): CreditGuideRow[] {
  const text = `The full ${formatCents(baseCents)} is there again on the first. What is left of the free part does not carry over.`;
  return [{ key: 'month', label: CREDIT_FREE_COPY.monthLabel, text }, ...setupRows(packsSold)];
}

/** The 80 % and 100 % moments on the coach home (CREDIT-W, CREDIT-SW). */
export const CREDIT_MOMENT_COPY = {
  low: {
    title: 'Your AI credits are low.',
    line: 'If they run out before then, Roman and AI features pause for you and your clients.',
  },
  usedUp: {
    title: 'Your AI credits are used up.',
    line: 'Roman and AI features are paused for you and your clients. Everything else keeps working.',
  },
  newBalance: 'New balance',
  otherAmounts: 'Other amounts',
  /** The pack screen's custom Buy while no valid amount is typed (#161-8 op 1). */
  enterAmount: 'Enter an amount',
  notNow: 'Not now',
  gotIt: 'Got it',
} as const;

/** SB-6: "Buy $25 of credits". */
export function buyAmountLabel(cents: number): string {
  return `Buy ${formatCents(cents)} of credits`;
}

/** The pack screen when no pack can be suggested (REFINE-3-3): nothing is chosen at first, one button says the sum. */
export const CREDIT_CHOICE_COPY = {
  custom: 'Custom',
  pickFirst: 'Pick a pack',
  buy: (cents: number) => `Buy ${formatCents(cents)}`,
} as const;

/** S2-3: how a pack tile is spoken ("$25 pack"). */
export function packTileLabel(cents: number): string {
  return `${formatCents(cents)} pack`;
}
