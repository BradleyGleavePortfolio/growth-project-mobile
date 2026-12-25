/**
 * COACH-SETTINGS-C-M: the coach's bio, read and saved where their clients read it (GET and PATCH /coach/card), and the
 * words typed in its sheet. The kept copy on the phone carries the user id. `has` false: a sub-coach, who has no bio.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { coachApi } from '../../src/services/api';
import { errorMessage, errorStatus } from '../../src/types/common';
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

export function useCoachBio(userId: string, has: boolean) {
  const [saved, setSaved] = useState('');
  const [draft, setDraft] = useState<string | null>(null); // null until something is typed in the open sheet
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  // Goes on with every account and every save: an answer that was asked for before that is dropped.
  const turn = useRef(0);

  const close = useCallback(() => {
    setOpen(false);
    setDraft(null);
    setError('');
  }, []);

  useEffect(() => {
    const mine = turn.current;
    const read = async () => {
      let answer: string | null = null;
      try {
        answer = (await coachApi.getCard()).data.bio ?? '';
      } catch {
        // No answer or no card yet: the copy on the phone stands in.
      }
      const words = answer ?? (await AsyncStorage.getItem(copyKey(userId)).catch(() => null)) ?? '';
      if (turn.current !== mine) return;
      setSaved(words);
      if (answer !== null) await keepCopy(userId, words);
    };
    if (has && userId) void read();
    return () => {
      turn.current += 1;
      setSaved('');
      setSaving(false);
      close();
    };
  }, [userId, has, close]);

  const save = async () => {
    const words = (draft ?? '').trim();
    // Nothing was typed, or an empty box over no bio: nothing to send, and a bio that could not be read stays.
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
      turn.current += 1; // a first read still on its way holds the words of before
      setSaved(kept);
      close();
      successTap();
      void keepCopy(userId, kept);
    } catch (err) {
      if (turn.current !== mine) return;
      console.warn('coach SettingsScreen: failed to save the bio', errorMessage(err));
      setOpen(false);
      setError(errorStatus(err) === undefined ? NO_ANSWER : REFUSED);
    }
    setSaving(false);
  };

  return {
    saved,
    words: draft ?? saved,
    open,
    saving,
    error,
    edit: () => setOpen(true),
    type: (words: string) => {
      setDraft(words);
      setError('');
    },
    save,
    close,
  };
}
