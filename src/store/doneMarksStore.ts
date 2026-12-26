/**
 * NEEDS-ANSWER-M: "Done" on the Needs you list, a client whose message needs no answer. The mark stands in memory only,
 * under the coach who made it, so an app that is closed or the next coach on this phone has none. It is sent when the
 * coach leaves the list (sendDone), with the newest message the row stood for; until then Undo takes it back here. After
 * that a refused mark goes quietly, and a read that began after the answer has the last word (useWaiting).
 */
import { useMemo } from 'react';
import { create } from 'zustand';
import { coachApi } from '../services/api';
import type { Waiting, WaitingByClient } from '../utils/coach/clientLookup';

/** `sent`: false while Undo can still take it back; `answered`: its place in the order below, once the server took it. */
interface DoneMark { to: Waiting; sent: boolean; answered?: number }
type Marks = Record<string, DoneMark>; // by client id
const useDoneMarks = create<{ byCoach: Record<string, Marks> }>(() => ({ byCoach: {} }));
const NONE: Marks = {};

let order = 0;
/** The order in which reads begin and marks are answered; no clock, which can be set back. */
export const nextInOrder = () => ++order;

/** Who waits, as one read said it, and when in that order the read began. */
export interface WaitingRead { map: WaitingByClient; began: number }
export const NOT_READ: WaitingRead = { map: {}, began: 0 };

const marksOf = (coachId: string) => useDoneMarks.getState().byCoach[coachId] ?? NONE;
const write = (coachId: string, marks: Marks) => useDoneMarks.setState(({ byCoach }) => ({ byCoach: { ...byCoach, [coachId]: marks } }));
const without = (marks: Marks, clientId: string): Marks => Object.fromEntries(Object.entries(marks).filter(([id]) => id !== clientId));

export const markDone = (coachId: string, clientId: string, to: Waiting) => write(coachId, { ...marksOf(coachId), [clientId]: { to, sent: false } });
export const undoDone = (coachId: string, clientId: string) => write(coachId, without(marksOf(coachId), clientId));
/** Signed out before the coach left the list: nothing goes out with the next sign-in. */
export const dropUnsent = (coachId: string) => write(coachId, Object.fromEntries(Object.entries(marksOf(coachId)).filter(([, m]) => m.sent)));

/** The coach leaves the list: each mark not sent yet goes to the server, once. */
export function sendDone(coachId: string | undefined): void {
  if (!coachId) return;
  for (const [clientId, { to, sent }] of Object.entries(marksOf(coachId))) {
    if (sent) continue;
    const mine: DoneMark = { to, sent: true };
    write(coachId, { ...marksOf(coachId), [clientId]: mine });
    const settle = (next: (marks: Marks) => Marks) => { if (marksOf(coachId)[clientId] === mine) write(coachId, next(marksOf(coachId))); }; // else a newer tap stands
    coachApi.markClientMessagesDone(clientId, to.lastId).then(
      () => settle((marks) => ({ ...marks, [clientId]: { ...mine, answered: nextInOrder() } })),
      () => settle((marks) => without(marks, clientId)),
    );
  }
}

/** A mark holds for the message it was made for, and for an older one a slow read still names; never for a newer one. */
const holds = (m: DoneMark, w: Waiting, began: number) =>
  (w.lastId === m.to.lastId || Date.parse(w.lastAt) < Date.parse(m.to.lastAt)) && (m.answered === undefined || began < m.answered);

/** Who waits for this coach's answer, for the one rule (lookupReason): without the blocked and the marked clients. `undo`: the marked ones whose row still stands. */
export function useWaiting(coachId: string | undefined, read: WaitingRead, blockedIds: ReadonlySet<string>): { waiting: WaitingByClient; undo: WaitingByClient } {
  const marks = useDoneMarks((s) => (coachId ? s.byCoach[coachId] : undefined)) ?? NONE;
  return useMemo(() => {
    const [waiting, undo]: WaitingByClient[] = [{}, {}];
    for (const [id, w] of Object.entries(read.map)) {
      if (blockedIds.has(id)) continue;
      const mark = marks[id];
      if (!mark || !holds(mark, w, read.began)) waiting[id] = w;
      else if (!mark.sent) undo[id] = w;
    }
    return { waiting, undo };
  }, [marks, read, blockedIds]);
}
