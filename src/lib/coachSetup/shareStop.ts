/**
 * INVITE-STRIPE-STOP-M (owner #DYN-D5, #DYN-E29: "no, make all coaches sign up for stripe payouts"). No coach shares a
 * link, a code or a QR, and no invite is mailed, before Get paid is finished; a free package waits too. The server says so
 * (`share_needs_get_paid`, growth-project-backend src/invite-codes/share-readiness.ts) and refuses nothing: the stop is the
 * phone's alone, and this is the one place that asks. What a page draws for it: components/coach/setup/FinishGetPaid.tsx.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { coachSetupApi, type InviteLink } from '../../api/coachSetupApi';
import { useComeBack } from '../../hooks/useComeBack';
import { useCurrentUser } from '../../hooks/useCurrentUser';

/** The server's word on one link or code. It is left out when it could not be worked out: then nothing is stopped. */
export const needsGetPaid = (row: { share_needs_get_paid?: boolean } | null): boolean => row?.share_needs_get_paid === true;

/** checking: the first read of this coach runs, and what shares waits. */
export type ShareState = 'checking' | 'stop' | 'open';

/**
 * Reads the coach's link when the page opens and each time it comes back to the front, so it is right directly after Get
 * paid. A failed first read is `open`; a later one that fails keeps the last answer. Nothing goes from one coach to another.
 */
export function useShareStop(navigation: object | undefined) {
  const coach = useCurrentUser()?.id; // known a moment after the page opens: that is no other coach
  const [who, setWho] = useState({ coach, turn: 0 });
  if (coach !== who.coach) setWho({ coach, turn: who.coach ? who.turn + 1 : who.turn });
  const { turn } = who;
  const signedOut = turn > 0 && !coach;

  const [answer, setAnswer] = useState<{ turn: number; n: number; link: InviteLink | null; failure: unknown } | null>(null);
  const asked = useRef(0);
  const now = useRef(turn);
  now.current = turn;
  const read = useCallback(async () => {
    const n = ++asked.current;
    let link: InviteLink | null = null;
    let failure: unknown = null;
    try { link = await coachSetupApi.inviteLink(); } catch (err) { failure = err; }
    if (turn !== now.current) return;
    const newest = n === asked.current;
    setAnswer((last) => {
      const known = last?.turn === turn && last.link ? last : null;
      if (link) return known && known.n > n ? known : { turn, n, link, failure: null }; // answers can cross
      return known || !newest ? last : { turn, n, link: null, failure };
    });
  }, [turn]);
  useEffect(() => { if (!signedOut) void read(); }, [read, signedOut]);
  useComeBack(navigation, () => { if (!signedOut) void read(); }, { foreground: true });

  const mine = answer?.turn === turn ? answer : null;
  const state: ShareState = !mine ? 'checking' : needsGetPaid(mine.link) ? 'stop' : 'open';
  /** Asks again from the start, for a page that shows the failure. */
  const retry = useCallback(() => { setAnswer(null); void read(); }, [read]);
  return { state, link: mine?.link ?? null, failure: mine?.failure ?? null, retry };
}
