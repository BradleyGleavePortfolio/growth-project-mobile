/**
 * SMALL-TRUTHS-5-M: the day a payout lands. Stripe names a day of the bank as midnight UTC, and the server passes it on
 * so: read as a moment it is the evening before in the Americas. A value with a time of day stays a moment.
 */
export function payoutDay(iso: string | null): Date | null {
  const at = new Date(iso ?? NaN);
  if (Number.isNaN(+at)) return null;
  return +at % 86_400_000 === 0 ? new Date(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()) : at;
}

/** "Oct 16". */
export const payoutDate = (iso: string | null): string | null =>
  payoutDay(iso)?.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) ?? null;
