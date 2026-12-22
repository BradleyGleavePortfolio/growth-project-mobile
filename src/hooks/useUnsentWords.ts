/**
 * COMMUNITY-C-M (LS-1132 C1): words whose send fails after their page was left.
 *
 * A page that sends its words and closes (New message, New post) holds them only while it is open, so a slow send, Back
 * and a refusal lost them without a word. Now the person is told wherever the app is (`tell`), and the words wait at
 * `place` with their send-once key (lib/chatDrafts): the page shows them when it opens again and gives them back when it
 * is left, until they are sent or cleared. For a direct message `place` is the box of the chat with that person. A
 * failure on the open page stays the page's own, and nothing is told or kept once the person signed out.
 */
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { chatSignIn, keepUnsent, takeUnsent } from '../lib/chatDrafts';
import { failedSendKeepsKey } from '../lib/sendOnce';
import { generateIdempotencyKey } from '../utils/idempotency';

/** Where this page stands when a send ends: open, left, or left and signed out since. */
export function usePageState(): () => 'open' | 'left' | 'signed out' {
  const page = useRef({ open: true, signIn: chatSignIn() });
  useEffect(() => {
    const here = page.current;
    here.open = true;
    return () => { here.open = false; };
  }, []);
  return useCallback(() => (page.current.open ? 'open' : page.current.signIn === chatSignIn() ? 'left' : 'signed out'), []);
}

export interface UnsentWords {
  /** The person and the chat or page the words belong to; null until both are known. */
  userId: string | null;
  place: string | null;
  /** The words as they are sent now, '' when there are none. */
  words: string;
  keyFor: (words: string) => string;
  /** Put kept words back into the page, with their key. */
  restore: (words: string, key: string) => void;
  tell: (err: unknown) => void;
}

export function useUnsentWords(page: UnsentWords): { sending: () => void; sent: () => void; failed: (words: string, key: string, err: unknown) => void } {
  const { userId, place } = page;
  const now = useRef(page);
  now.current = page;
  const state = usePageState();
  // `owed`: the page shows words that were kept, so it gives them back when it is left. `out`: a send is on its way.
  const at = useRef({ owed: false, out: false });

  useEffect(() => {
    if (!userId || !place) return;
    void takeUnsent(userId, place).then((kept) => {
      if (!kept) return;
      if (state() !== 'open' || now.current.words) { void keepUnsent(userId, place, kept); return; }
      at.current.owed = true;
      now.current.restore(kept.text, kept.key);
    });
  }, [userId, place, state]);
  useEffect(() => () => {
    const { userId: who, place: where, words, keyFor } = now.current;
    if (at.current.owed && !at.current.out && words && who && where) void keepUnsent(who, where, { text: words, key: keyFor(words) });
  }, []);

  return useMemo(() => ({
    sending: () => { at.current.out = true; },
    sent: () => { at.current = { owed: false, out: false }; },
    failed: (words, key, err) => {
      at.current.out = false;
      const { userId: who, place: where, tell } = now.current;
      if (state() !== 'left') return;
      if (who && where) void keepUnsent(who, where, { text: words, key: failedSendKeepsKey(err) ? key : generateIdempotencyKey() });
      tell(err);
    },
  }), [state]);
}
