/**
 * COMMUNITY-C-M (LS-1132 C1): words whose send fails after their page was left.
 *
 * New message, New post and the box of a reply or a challenge note (ComposerInput `unsentPlace`) hold their words only
 * while they are open, so a slow send, Back and a refusal lost them without a word. Now the person is told wherever the
 * app is, and the words wait at `place` with their send-once key (lib/chatDrafts): the page shows them when it opens again.
 * They stay on the phone all that time, also while they are sent once more, and leave it when they are sent, cleared or
 * changed (the changed words then take their place). For a direct message `place` is the box of the chat with that person.
 * A failure on the open page is that page's to tell; New message and New post (`keepsOpen`) keep those words too when they
 * are left, a note or a reply goes with its page. Nothing is kept once the person signed out.
 */
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { chatSignIn, keepUnsent, replaceUnsent, unsentAt, watchUnsent } from '../lib/chatDrafts';
import { failedSendKeepsKey } from '../lib/sendOnce';
import { generateIdempotencyKey } from '../utils/idempotency';

/** Where this page stands when a send ends: open, left, or signed out since it opened. */
export function usePageState(): () => 'open' | 'left' | 'signed out' {
  const page = useRef({ open: true, signIn: chatSignIn() });
  useEffect(() => {
    const here = page.current;
    here.open = true;
    return () => { here.open = false; };
  }, []);
  return useCallback(() => (page.current.signIn !== chatSignIn() ? 'signed out' : page.current.open ? 'open' : 'left'), []);
}

export interface UnsentWords {
  /** The person and the chat or page the words belong to; null until both are known. */
  userId: string | null;
  place: string | null;
  /** The words as they are sent now, '' when there are none. */
  words: string;
  keyFor: (words: string) => string;
  /** Put kept words into the page, with their key; '' and '' when the words it shows were sent from somewhere else. */
  restore: (words: string, key: string) => void;
  tell: (err: unknown) => void;
  /** Words whose send failed on the open page are kept as well when it is left. */
  keepsOpen?: boolean;
}

/** How the page's sends go, told by whoever sends them: also when the page is gone. */
export interface UnsentSends {
  sending: (words: string, key: string) => void;
  sent: (words: string) => void;
  failed: (words: string, key: string, err: unknown) => void;
}

export function useUnsentWords(page: UnsentWords): UnsentSends {
  const { userId, place, words } = page;
  const now = useRef(page);
  now.current = page;
  const state = usePageState();
  // `kept`: the page's words that wait at `place` too. `owed`: what the page holds is unsent, so it is kept when the page
  // is left. `out`: the words are on their way.
  const at = useRef({ kept: '', owed: false, out: false });

  useEffect(() => {
    if (!userId || !place) return undefined;
    void unsentAt(userId, place).then((unsent) => {
      if (!unsent || state() !== 'open' || at.current.out || now.current.words) return;
      at.current = { kept: unsent.text, owed: true, out: false };
      now.current.restore(unsent.text, unsent.key);
    });
    // Sent from the chat's own box, or by an earlier visit of this page: the page lets go of the same words.
    return watchUnsent(userId, place, (left) => {
      const { kept, out } = at.current;
      if (!kept || out || left === kept || now.current.words !== kept) return;
      at.current = { kept: '', owed: false, out: false };
      now.current.restore('', '');
    });
  }, [userId, place, state]);
  useEffect(() => {
    const { kept, out } = at.current;
    if (words || !kept || out || !userId || !place) return;
    at.current.kept = '';
    void replaceUnsent(userId, place, kept); // cleared
  }, [words, userId, place]);
  useEffect(() => () => {
    const { userId: who, place: where, words: held, keyFor } = now.current;
    const { kept, owed, out } = at.current;
    if (!owed || out || !held || held === kept || !who || !where || state() === 'signed out') return;
    void replaceUnsent(who, where, kept, { text: held, key: keyFor(held) });
  }, [state]);

  return useMemo(() => ({
    sending: (sent, key) => {
      const { userId: who, place: where } = now.current;
      const { kept } = at.current;
      at.current.out = true;
      if (!kept || !who || !where) return;
      at.current.kept = sent;
      void replaceUnsent(who, where, kept, { text: sent, key });
    },
    sent: (sent) => {
      const { userId: who, place: where } = now.current;
      at.current = { kept: '', owed: false, out: false };
      if (who && where) void replaceUnsent(who, where, sent);
    },
    failed: (sent, key, err) => {
      const { userId: who, place: where, tell, keepsOpen } = now.current;
      const stands = state();
      const unsent = { text: sent, key: failedSendKeepsKey(err) ? key : generateIdempotencyKey() };
      at.current.out = false;
      if (stands === 'left') {
        if (who && where) void keepUnsent(who, where, unsent);
        tell(err);
      } else if (stands === 'open') {
        if (at.current.kept && who && where) void replaceUnsent(who, where, sent, unsent); // a spent key goes
        if (keepsOpen) at.current.owed = true;
        // The box of a note or a reply was emptied for the send: new words in it are their own, and the failed ones wait on.
        else if (now.current.words) at.current = { kept: '', owed: false, out: false };
      }
    },
  }), [state]);
}
