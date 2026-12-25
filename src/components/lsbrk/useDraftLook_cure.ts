/**
 * DRAFT-FOUND-M: one ask for an AI draft of one client, and the look for the draft when the phone got no answer in time.
 *
 * "Ready" stands only for a draft of the kind that was asked for and that the server wrote after the tap. The server's own
 * times (createdAt) are compared with each other: the newest draft it listed at the tap, and each one it lists later. When
 * the list could not be read at the tap, the first one that can be read stands for it, and nothing in it is called ready.
 * The coach may find it first, in the list of pending drafts: that list counts too, also while the phone still waits.
 * The client file holds the ask, so it goes on under another tab of the file; it ends when the file is closed.
 */
import { useEffect, useRef, useState } from 'react';
import type { AxiosError } from 'axios';
import coachAiApi, { isTimeoutError } from '../../api/coachAi';
import type { PendingDraftSummary } from '../../api/coachAi';
import type { CoachAiDraftType } from '../../types/coachAi';

const LOOK_EVERY_MS = 10_000;
/** From the tap: the server waits up to 300 seconds for the model (growth-project-backend#1411), and 30 more for the rest. */
const LOOK_UNTIL_MS = 330_000;
/** A connection that breaks sooner reads as an error: most often there is no signal and nothing was sent. */
const BROKE_EARLY_MS = 10_000;

export type DraftLook = ReturnType<typeof useDraftLook>;

export function useDraftLook(clientId: string) {
  const [step, setStep] = useState<'idle' | 'waiting' | 'over'>('idle');
  const [found, setFound] = useState<PendingDraftSummary | null>(null);
  const run = useRef({ stop: () => {}, saw: (_listed: PendingDraftSummary[]) => {} });

  useEffect(() => () => {
    run.current.stop();
    setStep('idle');
    setFound(null);
  }, [clientId]);

  /** The coach opened this draft: it is not called ready any more. */
  const opened = (id: string) => setFound((draft) => (draft?.id === id ? null : draft));

  /** Sends the ask. The answer, or null when none came and the look goes on; an error the coach reads is thrown on. */
  const ask = async <T extends { data: { draftId: string } }>(kind: CoachAiDraftType, send: () => Promise<T>): Promise<T | null> => {
    const tap = performance.now();
    let newestBefore: number | null = null;
    let looking = false;
    let ended = false;
    let lastTries = 0;
    const stop = () => { ended = true; clearInterval(timer); };
    const end = (next: 'idle' | 'over', draft: PendingDraftSummary | null = null) => {
      if (ended) return;
      stop();
      setStep(next);
      setFound(draft);
    };
    const saw = (listed: PendingDraftSummary[]) => {
      const before = newestBefore;
      if (before === null) newestBefore = Math.max(...listed.map((d) => Date.parse(d.createdAt)));
      const asked = before !== null && listed.find((d) => d.type === kind && Date.parse(d.createdAt) > before);
      if (asked) end('idle', asked);
    };
    const read = async () => {
      const last = performance.now() - tap >= LOOK_UNTIL_MS;
      try {
        saw((await coachAiApi.listDrafts({ clientId, limit: 20 })).data);
      } catch {
        // No word of it: the next reading tries again, and once more after the last one.
        if (last && lastTries++ === 0) return;
      }
      if (last) end('over');
    };
    const timer = setInterval(() => { if (looking || newestBefore === null) void read(); }, LOOK_EVERY_MS);

    run.current = { stop, saw };
    setStep('waiting');
    setFound(null);
    void read();
    try {
      const answer = await send();
      end('idle');
      opened(answer.data.draftId);
      return answer;
    } catch (err) {
      if (!lostOnTheWay(err, performance.now() - tap)) {
        end('idle');
        throw err;
      }
      looking = true;
      return null;
    }
  };

  return {
    step,
    found,
    ask,
    opened,
    /** A list the coach opened: the look reads it too. */
    saw: (listed: PendingDraftSummary[]) => run.current.saw(listed),
  };
}

/** No answer came, and the server may still be writing. A 401 whose sign-in could not be renewed (api.ts, asNoAnswer) is an answer. */
function lostOnTheWay(err: unknown, waited: number): boolean {
  const { code, response, request } = (err ?? {}) as Partial<AxiosError>;
  if (response) return false;
  return isTimeoutError(err) || (waited > BROKE_EARLY_MS && code === 'ERR_NETWORK' && !(request?.status >= 400));
}
