import { useCallback, useEffect, useRef, useState } from 'react';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { cacheStorage } from '../storage/mmkv';
import { authEvents } from '../utils/authEvents';

/**
 * CHAT-DISCARD (owner 10-21, op 1: "lets say a client types "Hey, loved th" and taps into another in-app notif/chat, he
 * should come abck to his message still half typed, saved as cache on his machin!"). Half-typed text in a chat is kept on
 * the device, per signed-in user and per chat, and is back in the box when that chat opens again. Coach and client chats
 * alike; nothing asks before leaving.
 *
 * Kept in the cache store (cacheStorage, so `clearAllStorage()` wipes it at sign-out) with an in-memory copy for an
 * instant refill; a sign-out or sign-in also empties the copy and removes every kept chat text from the device.
 *
 * A send that failed in a way that may have reached the server keeps its device key with its text (Sol B1, m#841), so
 * sending the same text again, even after the chat was closed and opened again, replays that key and can never post twice.
 * A failed send whose words never went into the box (a Roman quick-start chip beside a typed draft) keeps its key in
 * `aside`, one per text, so the box's own key and every such send keep theirs (SEND-ONCE-PHONE, LS-953 B2).
 * A quoted Roman send keeps its quote with its key (`failed.quote`, QUOTE-KEY-REOPEN-M), so a reopen or a restart can
 * rebuild the exact words that key was filed under; it goes whenever its key goes.
 */
export const CHAT_DRAFT_KEY_PREFIX = 'chat_draft_';

/**
 * The reply a quoted send answered (QUOTE-KEY-REOPEN-M): the reply's id, the excerpt exactly as it went in the sent
 * words (so no more of the reply than `text` already holds) and the chat session it was picked in.
 */
export interface SentQuote { id: string; excerpt: string; session: string }
/**
 * A failed send whose key must be replayed while the box still holds the same text. `page`: it was sent from a page
 * (keepUnsent), which shows it again; a message that failed in the chat itself has none and stays that chat's own.
 */
export interface FailedSend { text: string; key: string; quote?: SentQuote; page?: true }
export interface ChatDraft { text: string; failed?: FailedSend; aside?: FailedSend[] }

const memory = new Map<string, ChatDraft>();
let sweep: Promise<void> = Promise.resolve();
/** COMMUNITY-C-M: moves at every sign-in and sign-out, so a send that ends after one keeps nothing and tells nobody. */
let signIn = 0;
export const chatSignIn = (): number => signIn;
/** The open boxes, told when words come back into their chat, or are typed in another box of it (Home's chat and Train's). */
type TellBox = (scope: string, draft: ChatDraft) => void;
const boxes = new Set<TellBox>();
/** The pages on screen that can show what waits at a place, told when that place changes. */
const pages = new Set<(scope: string) => void>();

const storageKey = (scope: string) => `${CHAT_DRAFT_KEY_PREFIX}${scope}`;

function parse(raw: string | undefined): ChatDraft | undefined {
  if (!raw) return undefined;
  try {
    const d = JSON.parse(raw) as Partial<ChatDraft>;
    if (typeof d?.text !== 'string') return undefined;
    const sendOf = (f: unknown): FailedSend | undefined => {
      const v = f as Partial<FailedSend> | null | undefined;
      return v && typeof v.text === 'string' && typeof v.key === 'string'
        ? { text: v.text, key: v.key, ...(v.page === true ? { page: true } : {}) }
        : undefined;
    };
    // Only the box's own kept send carries a quote; a malformed one goes and the words and key stay.
    const quoteOf = (q: unknown): SentQuote | undefined => {
      const v = q as Partial<SentQuote> | null | undefined;
      return v && typeof v.id === 'string' && typeof v.excerpt === 'string' && typeof v.session === 'string'
        ? { id: v.id, excerpt: v.excerpt, session: v.session }
        : undefined;
    };
    const aside = Array.isArray(d.aside) ? d.aside.map(sendOf).filter((f): f is FailedSend => !!f) : [];
    const box = d.text.trim() !== '' ? sendOf(d.failed) : undefined;
    const quote = box ? quoteOf((d.failed as Partial<FailedSend>).quote) : undefined;
    const failed = box && quote ? { ...box, quote } : box;
    if (d.text.trim() === '' && !aside.length) return undefined;
    return { text: d.text, ...(failed ? { failed } : {}), ...(aside.length ? { aside } : {}) };
  } catch {
    return undefined;
  }
}

/** Device writes never throw into typing or sending; a failed write leaves the in-memory copy. */
function quietly(task: () => unknown): void {
  void Promise.resolve().then(task).catch(() => undefined);
}

function forget(): void {
  signIn += 1;
  memory.clear();
  sweep = sweep
    .then(() => cacheStorage.getAllKeys())
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith(CHAT_DRAFT_KEY_PREFIX)).map((k) => cacheStorage.delete(k))))
    .then(() => undefined, () => undefined);
}
try {
  authEvents.on('logout', forget);
  authEvents.on('login', forget);
} catch {
  // A test double without named events; a real sign-out still wipes the cache store (clearAllStorage).
}

/** The kept text for `<userId>:<thread>`, from memory or a synchronous device read (native MMKV). */
function readNow(scope: string): ChatDraft | undefined {
  if (memory.has(scope)) return memory.get(scope);
  let d: ChatDraft | undefined;
  try {
    d = parse(cacheStorage.getString(storageKey(scope)));
  } catch {
    d = undefined;
  }
  if (d) memory.set(scope, d);
  return d;
}

/** The same, read asynchronously (the AsyncStorage fallback has no synchronous read); never before a sign-out sweep ends. */
async function readLater(scope: string): Promise<ChatDraft | undefined> {
  await sweep;
  if (memory.has(scope)) return memory.get(scope);
  try {
    return parse(await cacheStorage.getStringAsync(storageKey(scope)));
  } catch {
    return undefined;
  }
}

function write(scope: string, draft: ChatDraft): void {
  const k = storageKey(scope);
  pages.forEach((look) => quietly(() => look(scope)));
  if (draft.text.trim() === '' && !draft.aside?.length) {
    memory.delete(scope);
    quietly(() => cacheStorage.delete(k));
    return;
  }
  memory.set(scope, draft);
  quietly(() => cacheStorage.set(k, JSON.stringify(draft)));
}

/**
 * A passed draft (Send check-in) never drops kept text (Opus C1, m#841): the kept text stays first, then a blank line,
 * then the passed draft; a kept text that already holds the draft stays as it is.
 */
function withKept(kept: ChatDraft | undefined, passed: string): ChatDraft {
  if (!kept) return { text: passed };
  if (kept.text.trim() !== '' && kept.text.includes(passed.trim())) return kept;
  return { ...kept, text: kept.text.trim() === '' ? passed : `${kept.text}\n\n${passed}` };
}

/** Keeps the words and tells the open boxes of that chat, never the one they were typed in (`from`). */
function putBack(scope: string, draft: ChatDraft, from?: TellBox): void {
  write(scope, draft);
  boxes.forEach((tell) => { if (tell !== from) tell(scope, draft); });
}

/** A direct message has a box to wait in, that chat's; anywhere else each unsent send waits for its turn (`aside`). */
const hasBox = (thread: string) => thread.startsWith('dm:');

/** What a page left waiting in a draft. */
const waiting = (kept: ChatDraft | undefined): FailedSend | undefined =>
  (kept?.failed?.page && kept.failed.text === kept.text ? kept.failed : undefined);

/**
 * COMMUNITY-C-M: words of a page whose send failed, kept at `thread` with their send-once key. In a chat's box, text
 * already there stays first and the unsent words go under it (withKept).
 */
export async function keepUnsent(userId: string, thread: string, sent: FailedSend): Promise<void> {
  const scope = `${userId}:${thread}`;
  const was = signIn;
  const kept = await readLater(scope);
  if (was !== signIn) return;
  const failed: FailedSend = { ...sent, page: true };
  if (!kept || kept.text.trim() === '' || kept.text === sent.text) putBack(scope, { ...kept, text: sent.text, failed });
  else putBack(scope, hasBox(thread) ? withKept(kept, sent.text) : { ...kept, aside: [...(kept.aside ?? []), failed] });
}

/** The unsent words a page left at `thread`. They stay there, on the phone, until replaceUnsent takes them out. */
export async function unsentAt(userId: string, thread: string): Promise<FailedSend | undefined> {
  return waiting(await readLater(`${userId}:${thread}`));
}

/**
 * The unsent words `was` were sent or cleared, or changed into `next`: they leave `thread`, and `next` (else the send that
 * waits behind them) takes their place. Where they no longer wait, nothing leaves and `next` is kept as any unsent words are.
 */
export async function replaceUnsent(userId: string, thread: string, was: string, next?: FailedSend): Promise<void> {
  const scope = `${userId}:${thread}`;
  const at = signIn;
  const kept = await readLater(scope);
  if (at !== signIn) return;
  if (!kept || waiting(kept)?.text !== was) {
    if (next) await keepUnsent(userId, thread, next);
    return;
  }
  const [first, ...rest] = hasBox(thread) ? [] : kept.aside ?? [];
  if (next) putBack(scope, { ...kept, text: next.text, failed: { ...next, page: true } });
  else putBack(scope, first ? { text: first.text, failed: first, aside: rest } : { text: '', aside: kept.aside });
}

/** Calls `hear` with the unsent words a page left at `thread` (none: undefined) each time that place changes. */
export function watchUnsent(userId: string, thread: string, hear: (words: string | undefined) => void): () => void {
  const scope = `${userId}:${thread}`;
  const look = (at: string) => { if (at === scope) hear(waiting(memory.get(scope))?.text); };
  pages.add(look);
  return () => { pages.delete(look); };
}

export type SetChatText = (next: string | ((current: string) => string)) => void;
export interface ChatSendKey {
  /** The failed send's key when `text` is the text it tried to send; otherwise undefined (a new send). */
  keyFor: (text: string) => string | undefined;
  /** Keep a failed send's key with its text (and the quote it carried, if any), here and on the device. */
  keepFailed: (text: string, key: string, quote?: SentQuote) => void;
  /** The box's kept send (its text, key and quote), if any. */
  keptSend: () => FailedSend | undefined;
  /** Keep the key of a failed send whose words are not in the box (one per text), here and on the device. */
  keepAside: (text: string, key: string) => void;
  /** Forget every kept key for `text` (the box's text stays): its next send is a new send (SEND-ONCE-PHONE). */
  dropFailed: (text: string) => void;
}

/**
 * A chat's text box, kept per signed-in user and per chat (`thread`, e.g. `coach:<clientId>`); `thread` null keeps it in
 * the component only. `initialText` (a passed draft, e.g. Send check-in) is added under kept text, never over it.
 * Emptying the box (every successful send) removes the kept text and the box's failed key with it; keys kept aside stay
 * until their own send ends (`dropFailed`).
 */
export function useChatDraft(thread: string | null, initialText?: string): [string, SetChatText, ChatSendKey] {
  const userId = useCurrentUser()?.id ?? null;
  const scope = thread && userId ? `${userId}:${thread}` : null;
  const [box, setBox] = useState<{ scope: string | null; draft: ChatDraft }>(() => ({ scope: null, draft: { text: initialText ?? '' } }));
  const passed = useRef(initialText !== undefined);
  // A passed draft waiting for the device read (no synchronous read), so it joins the kept text instead of replacing it.
  const merge = useRef(false);
  const live = useRef(box);

  let shown = box;
  if (box.scope !== scope) {
    // The user is known (the first render never has it) or the chat changed in place: show this chat's kept text. Text
    // typed before the user was known is kept for this chat instead; a passed draft goes under the kept text.
    const first = box.scope === null;
    const kept = scope ? readNow(scope) : undefined;
    const withDraft = first && passed.current;
    const carry = first && (withDraft || box.draft.text !== '');
    const draft = withDraft ? withKept(kept, box.draft.text) : carry ? box.draft : kept ?? { text: '' };
    shown = { scope, draft };
    if (carry && scope) {
      if (withDraft && !kept) merge.current = true;
      else write(scope, draft);
    }
    passed.current = false;
    setBox(shown);
  }
  live.current = shown;

  useEffect(() => {
    if (!scope || (live.current.draft.text !== '' && !merge.current)) return;
    let alive = true;
    void readLater(scope).then((d) => {
      if (!alive || live.current.scope !== scope) return;
      if (merge.current) {
        merge.current = false;
        live.current = { scope, draft: withKept(d, live.current.draft.text) };
        write(scope, live.current.draft);
      } else {
        if (!d || live.current.draft.text !== '') return;
        memory.set(scope, d);
        live.current = { scope, draft: d };
      }
      setBox(live.current);
    });
    return () => { alive = false; };
  }, [scope]);

  const own = useRef<TellBox | undefined>(undefined); // while this box is open
  useEffect(() => {
    if (!scope) return undefined;
    const hear: TellBox = (at, draft) => {
      if (at !== scope || live.current.scope !== at) return;
      live.current = { scope: at, draft };
      setBox(live.current);
    };
    own.current = hear;
    boxes.add(hear);
    return () => { boxes.delete(hear); own.current = undefined; };
  }, [scope]);

  // The device copy is the truth for a known chat, so a send that settles after the chat closed (or changed in place)
  // updates that chat's own kept text and never shows in another chat. A setter kept from a render before the user was
  // known acts on the chat as it is now.
  const latest = useRef(scope);
  latest.current = scope;
  const current = useCallback((): ChatDraft => {
    const at = scope ?? latest.current;
    if (!at) return live.current.scope === null ? live.current.draft : { text: '' };
    return memory.get(at) ?? (live.current.scope === at ? live.current.draft : { text: '' });
  }, [scope]);
  const put = useCallback((draft: ChatDraft) => {
    const at = scope ?? latest.current;
    // An open box tells the chat's other ones. A send that ends after its page closed only keeps what it left: the words in
    // a box opened since stay there, and sending them again replays the same key.
    if (at && own.current) putBack(at, draft, own.current);
    else if (at) write(at, draft);
    if (live.current.scope === at) {
      live.current = { scope: at, draft };
      setBox(live.current);
    }
  }, [scope]);

  const setText = useCallback<SetChatText>((next) => {
    const prev = current();
    const text = typeof next === 'function' ? next(prev.text) : next;
    const failed = text.trim() !== '' ? prev.failed : undefined;
    put({ text, ...(failed ? { failed } : {}), ...(prev.aside ? { aside: prev.aside } : {}) });
  }, [current, put]);

  const keyFor = useCallback((text: string) => {
    const d = current();
    if (d.failed?.text === text) return d.failed.key;
    return d.aside?.find((f) => f.text === text)?.key;
  }, [current]);

  const keepFailed = useCallback((text: string, key: string, quote?: SentQuote) => {
    put({ ...current(), failed: quote ? { text, key, quote } : { text, key } });
  }, [current, put]);

  const keptSend = useCallback(() => current().failed, [current]);

  const keepAside = useCallback((text: string, key: string) => {
    const d = current();
    put({ ...d, aside: [...(d.aside ?? []).filter((f) => f.text !== text), { text, key }] });
  }, [current, put]);

  const dropFailed = useCallback((text: string) => {
    const d = current();
    const aside = d.aside?.filter((f) => f.text !== text);
    if (d.failed?.text !== text && aside?.length === d.aside?.length) return;
    const failed = d.failed?.text === text ? undefined : d.failed;
    put({ text: d.text, ...(failed ? { failed } : {}), ...(aside?.length ? { aside } : {}) });
  }, [current, put]);

  return [shown.draft.text, setText, { keyFor, keepFailed, keptSend, keepAside, dropFailed }];
}
