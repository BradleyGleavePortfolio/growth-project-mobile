/**
 * COACH-SETTINGS-C-M: the coach's bio, read and saved where their clients read it (GET and PATCH /coach/card), and the
 * words typed in its sheet. The kept copy on the phone carries the user id. `has` false: a sub-coach, who has no bio.
 * COACH-SETTINGS-2-M: read again each time the page comes into view; nothing is typed over a bio that was not read.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { NavigationProp, ParamListBase } from '@react-navigation/native';
import { coachApi } from '../../src/services/api';
import { errorMessage, errorStatus } from '../../src/types/common';
import { loadFailureMessage } from '../../src/ui/states/QuietStates';
import { successTap } from '../../src/utils/haptics';

/** What the server takes (server main, coach card). */
export const BIO_LIMIT = 280;
const NO_ANSWER = 'The bio was not saved. Check the connection and try again.';
const REFUSED = 'The bio was not saved. Try again in a few minutes.';

const copyKey = (userId: string) => `gp_coach_bio_${userId}`;
async function keepCopy(userId: string, words: string): Promise<void> {
  try {
    await (words ? AsyncStorage.setItem(copyKey(userId), words) : AsyncStorage.removeItem(copyKey(userId)));
  } catch (err) {
    console.warn('coach SettingsScreen: failed to keep the bio on the phone', errorMessage(err));
  }
}

export function useCoachBio(userId: string, has: boolean, navigation: Pick<NavigationProp<ParamListBase>, 'addListener'>) {
  const [saved, setSaved] = useState<string | null>(null); // null: neither the server nor the copy has said anything
  // What stands between the coach and the box: null nothing, '' a read on its way, else why the last one brought nothing.
  const [unread, setUnread] = useState<string | null>('');
  const [draft, setDraft] = useState<string | null>(null); // null until something is typed in the open sheet
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  // Goes on with every account, every read and every save: an answer that was asked for before that is dropped.
  const turn = useRef(0);

  const close = useCallback(() => {
    setOpen(false);
    setDraft(null);
    setError('');
  }, []);

  const read = useCallback(async () => {
    turn.current += 1;
    const mine = turn.current;
    setUnread((now) => now && '');
    // The copy on the phone stands in until the server answers, and where it does not.
    const copy = AsyncStorage.getItem(copyKey(userId)).catch(() => null).then((kept) => {
      if (turn.current === mine) setSaved((now) => now ?? kept);
    });
    try {
      const words = (await coachApi.getCard()).data.bio ?? '';
      if (turn.current !== mine) return;
      setSaved(words);
      setUnread(null);
      await keepCopy(userId, words);
    } catch (err) {
      await copy;
      if (turn.current !== mine) return;
      const noCard = errorStatus(err) === 404; // an answer too: no bio yet
      if (noCard) setSaved((now) => now ?? '');
      setUnread(noCard ? null : loadFailureMessage(err, 'Your bio'));
    }
  }, [userId]);

  useEffect(() => {
    if (has && userId) void read();
    return () => {
      turn.current += 1;
      setSaved(null);
      setUnread('');
      setSaving(false);
      close();
    };
  }, [userId, has, close, read]);

  // Settings stays drawn behind its tab: read again on every return, not under an open sheet.
  useEffect(() => {
    if (!has || !userId || open) return undefined;
    const unsubscribe = navigation.addListener?.('focus', () => void read());
    return () => {
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, [userId, has, open, navigation, read]);

  const save = async () => {
    const words = (draft ?? '').trim();
    // Nothing was typed, or an empty box over no bio: nothing to send.
    if (draft === null || (!words && !saved)) {
      close();
      return;
    }
    const mine = turn.current;
    setError('');
    setSaving(true);
    try {
      const kept = (await coachApi.saveCard(words || null)).data.bio ?? '';
      if (turn.current !== mine) return;
      turn.current += 1; // a read still on its way holds the words of before
      setSaved(kept);
      setUnread(null);
      close();
      successTap();
      void keepCopy(userId, kept);
    } catch (err) {
      if (turn.current !== mine) return;
      console.warn('coach SettingsScreen: failed to save the bio', errorMessage(err));
      setError(errorStatus(err) === undefined ? NO_ANSWER : REFUSED);
    }
    setSaving(false);
  };

  return {
    saved,
    words: saved ?? draft ?? '',
    unread: draft === null ? unread : null, // words that are being typed stay in their box
    open,
    saving,
    error,
    edit: () => {
      setOpen(true);
      if (unread) void read();
    },
    read,
    type: (words: string) => {
      setDraft(words);
      setError('');
    },
    save,
    close,
  };
}
