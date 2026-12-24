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

/** The last word on each coach whose link was read since the app opened. The sign-up talk ends by it (K8PracticeReady). */
const lastWord = new Map<string, 'stop' | 'open'>();
const keepWord = (coachId: string, link: InviteLink) => lastWord.set(coachId, needsGetPaid(link) ? 'stop' : 'open');
export const lastShareWord = (coachId: string | null | undefined) => (coachId ? lastWord.get(coachId) : undefined);

/**
 * Reads the coach's link when the page opens and each time it comes back to the front, so it is right directly after Get
 * paid. A failed first read is `open`; a later one that fails, on this page or the next, keeps the last answer, and a page
 * opened by a coach who was stopped begins so. Nothing goes from one coach to another. A page the coach pulls down calls
 * `again`; a part of such a page is given the count of its `pulls`.
 */
export function useShareStop(navigation: object | undefined, pulls = 0) {
  const coach = useCurrentUser()?.id; // known a moment after the page opens: that is no other coach
  const [who, setWho] = useState({ coach, turn: 0 });
  if (coach !== who.coach) setWho({ coach, turn: who.coach ? who.turn + 1 : who.turn });
  const { turn } = who;
  const signedOut = turn > 0 && !coach;

  const [answer, setAnswer] = useState<{ turn: number; link: InviteLink | null; failure: unknown } | null>(null);
  const asked = useRef(0);
  const answered = useRef(0); // answers can cross: the newest question that has one
  const now = useRef(who);
  now.current = who;
  const read = useCallback(async () => {
    const n = ++asked.current;
    let link: InviteLink | null = null;
    let failure: unknown = null;
    try { link = await coachSetupApi.inviteLink(); } catch (err) { failure = err; }
    if (turn !== now.current.turn || n < answered.current) return;
    if (link) {
      answered.current = n;
      if (now.current.coach) keepWord(now.current.coach, link); // also when the coach has left the page meanwhile
      setAnswer({ turn, link, failure: null });
    } else if (n === asked.current) {
      setAnswer((last) => (last?.turn === turn && last.link ? last : { turn, link: null, failure }));
    }
  }, [turn]);
  const again = useCallback(() => { if (!signedOut) void read(); }, [read, signedOut]);
  useEffect(() => { again(); }, [again, pulls]);
  useComeBack(navigation, again, { foreground: true });

  const mine = answer?.turn === turn ? answer : null;
  useEffect(() => { if (coach && mine?.link) keepWord(coach, mine.link); }, [coach, mine]); // the answer was there before the coach was known
  const stopped = mine?.link ? needsGetPaid(mine.link) : lastShareWord(coach) === 'stop';
  const state: ShareState = stopped ? 'stop' : mine ? 'open' : 'checking';
  /** Asks again from the start, for a page that shows the failure. */
  const retry = useCallback(() => { setAnswer(null); void read(); }, [read]);
  return { state, link: mine?.link ?? null, failure: mine?.failure ?? null, again, retry };
}
