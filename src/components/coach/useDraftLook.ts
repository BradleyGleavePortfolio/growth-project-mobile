/**
 * DRAFT-FOUND-M: one ask for an AI draft of one client, and the look for the draft when the phone got no answer in time.
 *
 * "Ready" stands only for a draft of the kind that was asked for and that the server wrote after the tap. The server's own
 * times (createdAt) are compared with each other: the newest draft it listed at the tap, and each one it lists later. When
 * the list could not be read at the tap, the first one that can be read stands for it, and nothing in it is called ready.
 * The coach may find it first, in the list of pending drafts: that list counts too, also while the phone still waits.
 *
 * DRAFT-FOUND-M-2: the asks are kept here, beside the pages, one for each client, as long as the app is open. The coach may
 * leave the client file and open it again: it goes on where it was. The list is read only while a page of that client is
 * open. Nothing is written to the phone, and a sign-out forgets every ask.
 */
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import type { AxiosError } from 'axios';
import coachAiApi, { isTimeoutError } from '../../api/coachAi';
import type { PendingDraftSummary } from '../../api/coachAi';
import type { AiRefusal } from '../../lib/ai/aiRefusal';
import type { CoachAiDraftType } from '../../types/coachAi';
import { authEvents } from '../../utils/authEvents';

const LOOK_EVERY_MS = 10_000;
/** From the tap: the server waits up to 300 seconds for the model (growth-project-backend#1411), and 30 more for the rest. */
const LOOK_UNTIL_MS = 330_000;
/** A connection that breaks sooner reads as an error: most often there is no signal and nothing was sent. */
const BROKE_EARLY_MS = 10_000;

/** A refusal as the form says it: a sentence, or the notice of AiRefusalNotice. */
export interface Refusal { kind: CoachAiDraftType; error: string | null; notice: AiRefusal | null }

/** What a page draws of the ask. Refused: only when no form was open to say why. */
interface Shown { step: 'idle' | 'waiting' | 'over' | 'refused'; found: PendingDraftSummary | null; refusal: Refusal | null }
const IDLE: Shown = { step: 'idle', found: null, refusal: null };

interface Ask {
  kind: CoachAiDraftType;
  tap: number;
  /** The time of the newest draft in the first list that could be read. */
  newestBefore: number | null;
  /** That list came long after the tap: this draft of the kind, its newest, may be the one that was asked for. */
  perhaps?: string;
  perhapsOpened?: boolean;
  /** The phone does not wait for the answer any more. */
  lost?: boolean;
  /** The page has said how it ended, so the file opened again does not say it a second time. */
  told?: boolean;
  /** The ready drafts of before that were not opened yet (`beside`). */
  kept: PendingDraftSummary[];
  /** It was refused, ended with an error or found no signal: nothing was written. */
  failed?: boolean;
  timer?: ReturnType<typeof setInterval>;
  shown: Shown;
}

const asks = new Map<string, Ask>();
/** The drafts that were ready or opened before: none of them is the answer to a later ask. */
const known = new Set<string>();
/** The open pages of each client: told when what they draw has changed. */
const pages = new Map<string, Set<() => void>>();
/** Moves at every sign-out, so an answer that is still on its way then goes nowhere. */
let signIn = 0;

const draw = (clientId: string) => pages.get(clientId)?.forEach((page) => page());

function forgetAll(): void {
  signIn += 1;
  asks.forEach((ask) => clearInterval(ask.timer));
  asks.clear();
  known.clear();
  pages.forEach((_, clientId) => draw(clientId));
}
authEvents.on('logout', forgetAll);

/** The ready drafts whose rows stay beside an ask. One of its own kind waits: a new one takes its place, a failure gives it back. */
const beside = (ask: Ask) => (ask.failed ? ask.kept : ask.kept.filter((d) => d.type !== ask.kind));

/** The look is over: with this on the page, or with nothing left of the ask. The ready drafts beside it stay. */
function settle(clientId: string, ask: Ask, shown: Shown | null): void {
  if (asks.get(clientId) !== ask) return;
  clearInterval(ask.timer);
  const [next, ...kept] = beside(ask);
  if (shown) ask.shown = { ...shown, found: shown.found ?? next ?? null };
  else if (next) asks.set(clientId, { kind: next.type, tap: 0, newestBefore: Infinity, kept, shown: { ...IDLE, found: next } });
  else asks.delete(clientId);
  draw(clientId);
}

/** A list of the server, newest first. */
function saw(clientId: string, ask: Ask, listed: PendingDraftSummary[]): void {
  const ofKind = listed.filter((d) => d.type === ask.kind);
  const before = ask.newestBefore;
  if (before === null) {
    ask.newestBefore = Math.max(...listed.map((d) => Date.parse(d.createdAt)));
    if (performance.now() - ask.tap >= LOOK_EVERY_MS && !known.has(ofKind[0]?.id)) ask.perhaps = ofKind[0]?.id;
    return;
  }
  const asked = ofKind.find((d) => Date.parse(d.createdAt) > before);
  if (!asked) return;
  known.add(asked.id);
  settle(clientId, ask, { ...IDLE, found: asked });
}

/** The coach opened this draft: it is not called ready any more, nor missing. */
function opened(clientId: string, id: string): void {
  known.add(id);
  const ask = asks.get(clientId);
  if (!ask) return;
  const inSight = ask.shown.found?.id === id;
  const own = inSight && !ask.kept.some((d) => d.id === id);
  ask.kept = ask.kept.filter((d) => d.id !== id);
  if (own || (ask.perhaps === id && ask.shown.step === 'over')) return settle(clientId, ask, null);
  if (ask.perhaps === id) ask.perhapsOpened = true;
  if (inSight) ask.shown = { ...ask.shown, found: beside(ask)[0] ?? null };
  draw(clientId);
}

/** Reads the list now and every 10 seconds, until the look is over or the last page of the client is closed. */
function look(clientId: string, ask: Ask): void {
  let onceMore = true;
  const late = () => performance.now() - ask.tap >= LOOK_UNTIL_MS;
  const read = async () => {
    const last = late();
    try {
      saw(clientId, ask, (await coachAiApi.listDrafts({ clientId, limit: 20 })).data);
    } catch {
      // No word of it: the next reading tries again, and after the last one there is one more.
      if (last && onceMore) {
        onceMore = false;
        return;
      }
    }
    if (last && ask.shown.step === 'waiting') settle(clientId, ask, ask.perhapsOpened ? null : { ...IDLE, step: 'over' });
  };
  // `late`: whatever became of the phone's own wait, an ask never holds the buttons shut for longer.
  const turn = () => { if (ask.lost || ask.newestBefore === null || late()) void read(); };
  ask.timer = setInterval(turn, LOOK_EVERY_MS);
  turn();
}

function openPage(clientId: string, page: () => void): () => void {
  const open: Set<() => void> = pages.get(clientId) ?? new Set();
  pages.set(clientId, open.add(page));
  const ask = asks.get(clientId);
  if (open.size === 1 && ask?.shown.step === 'waiting') look(clientId, ask);
  return () => {
    open.delete(page);
    if (open.size) return;
    const left = asks.get(clientId);
    clearInterval(left?.timer);
    if (left?.told && left.shown.step !== 'idle') settle(clientId, left, null);
  };
}

/** `draws`: the section with the line in it; the client file only keeps the look going while another tab is open. */
export function useDraftLook(clientId: string, draws = false) {
  const open = useCallback((page: () => void) => openPage(clientId, page), [clientId]);
  const shown = useSyncExternalStore(open, () => asks.get(clientId)?.shown ?? IDLE);
  useEffect(() => {
    const ask = asks.get(clientId);
    if (draws && ask && (shown.step === 'over' || shown.step === 'refused')) ask.told = true;
  }, [clientId, draws, shown]);

  return {
    ...shown,
    /** The page has said the end already. */
    told: asks.get(clientId)?.told === true,

    /**
     * Sends the ask, never a second one while the first is on its way. The answer, or null when none came and the look goes
     * on. An error the coach reads goes to `say` and is thrown on: what `say` gives back stands on the page until the next ask.
     */
    ask: async <T extends { data: { draftId: string } }>(
      kind: CoachAiDraftType, send: () => Promise<T>, say: (err: unknown) => Refusal | null,
    ): Promise<T | null> => {
      const before = asks.get(clientId);
      if (before?.shown.step === 'waiting') return null;
      const kept = before ? [before.shown.found, ...beside(before)].filter((d) => d !== null) : [];
      const mine: Ask = { kind, tap: performance.now(), newestBefore: null, kept, shown: { ...IDLE, step: 'waiting', found: kept.find((d) => d.type !== kind) ?? null } };
      const was = signIn;
      asks.set(clientId, mine);
      if (pages.get(clientId)?.size) look(clientId, mine); // else the first page that opens starts it
      draw(clientId);
      try {
        const answer = await send();
        settle(clientId, mine, null);
        if (was !== signIn) return null;
        opened(clientId, answer.data.draftId); // its page opens now, also when another ask has taken this one's place
        return answer;
      } catch (err) {
        if (lostOnTheWay(err, performance.now() - mine.tap)) {
          mine.lost = true;
          return null;
        }
        const refusal = say(err);
        // The draft was found meanwhile: an error takes nothing away from it.
        if (mine.shown.step !== 'idle') {
          mine.failed = true;
          settle(clientId, mine, refusal && { ...IDLE, step: 'refused', refusal });
        }
        throw err;
      }
    },

    opened: (id: string) => opened(clientId, id),

    /** A list the coach opened: the look reads it too. */
    saw: (listed: PendingDraftSummary[]) => {
      const ask = asks.get(clientId);
      if (ask) saw(clientId, ask, listed);
    },

    /** Nothing more is said of the ask. */
    done: () => {
      const ask = asks.get(clientId);
      if (ask) settle(clientId, ask, null);
    },
  };
}

/** No answer came, and the server may still be writing. A 401 whose sign-in could not be renewed (api.ts, asNoAnswer) is an answer. */
function lostOnTheWay(err: unknown, waited: number): boolean {
  const { code, response, request } = (err ?? {}) as Partial<AxiosError>;
  if (response) return false;
  return isTimeoutError(err) || (waited > BROKE_EARLY_MS && code === 'ERR_NETWORK' && !(request?.status >= 400));
}
