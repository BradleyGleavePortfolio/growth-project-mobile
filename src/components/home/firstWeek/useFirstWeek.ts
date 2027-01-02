/**
 * FIRST-WEEK-HOME: the first week of the client who is signed in. Day 1 is the day the sign-up was finished
 * (GET /me/onboarding, `completed_at`). It is asked for once; then this phone keeps it, with which thing was asked on which day,
 * and after the seventh day only that the week is over. A read that fails leaves Home as it is.
 */
import { useCallback, useEffect, useState } from 'react';
import { consultationApi } from '../../../api/consultationApi';
import { prefsStorage } from '../../../storage/mmkv';
import { bucketDateLocal } from '../../../utils/date';
import { weekDay, weekStep, type Missing, type WeekAsk, type WeekKept, type WeekNow } from './firstWeek';

export const firstWeekKey = (userId: string) => `home.first_week:${userId}`;
const OVER = 'over';
/** So long the day's button waits for what the tiles read. */
const WAIT_MS = 3_000;

async function readWeek(userId: string, today: string): Promise<WeekKept | null> {
  const key = firstWeekKey(userId);
  const text = await prefsStorage.getStringAsync(key);
  if (text === OVER) return null;
  let week = text ? (JSON.parse(text) as WeekKept) : null;
  if (!week) {
    const state = await consultationApi.getState();
    if (!state?.completed) return null; // asked again with the next start
    week = state.completed_at ? { from: bucketDateLocal(new Date(state.completed_at)), asked: {} } : null;
  }
  const over = !week || weekDay(week.from, today) === null;
  if (over || !text) await prefsStorage.set(key, over ? OVER : JSON.stringify(week));
  return over ? null : week;
}

export interface FirstWeek {
  /** null: no first week, Home is as ever. */
  day: number | null;
  step: ReturnType<typeof weekStep>;
  /** The tile whose words the day's button says: it is away meanwhile. */
  tile?: WeekAsk;
  onMissing: (missing: Missing) => void;
  notNow: () => void;
}

/** `now`: undefined while Home itself is still reading the day. */
export function useFirstWeek(userId: string | undefined, today: string, now: Pick<WeekNow, 'workout' | 'meal'> | undefined): FirstWeek {
  const [known, setKnown] = useState<{ id: string; week: WeekKept | null }>();
  const [missing, onMissing] = useState<Missing>({});
  const [waited, setWaited] = useState<string>();
  useEffect(() => {
    if (!userId) return undefined;
    let here = true;
    readWeek(userId, today).then((week) => { if (here) setKnown({ id: userId, week }); }, () => undefined);
    return () => { here = false; };
  }, [userId, today]);

  const week = known && known.id === userId ? known.week : null;
  const day = week && weekDay(week.from, today);
  const step = !week || !day ? null : now ? weekStep(week, today, { ...now, missing, sure: waited === today }) : 'reading';

  const keep = useCallback((change: (week: WeekKept) => WeekKept) => {
    if (!userId || !week) return;
    const next = change(week);
    setKnown({ id: userId, week: next });
    // Not kept (a full phone): the day's thing is chosen anew after the next start.
    prefsStorage.set(firstWeekKey(userId), JSON.stringify(next)).catch(() => undefined);
  }, [userId, week]);

  useEffect(() => {
    if (!week || !step || step === 'reading' || step === 'workout') return;
    if (step === 'done') { if (week.done !== today) keep((w) => ({ ...w, done: today })); }
    else if (week.asked[step] !== today) keep((w) => ({ ...w, asked: { ...w.asked, [step]: today } }));
  }, [week, step, today, keep]);

  const reading = !!now && step === 'reading';
  useEffect(() => {
    if (!reading) return undefined;
    const enough = setTimeout(() => setWaited(today), WAIT_MS);
    return () => clearTimeout(enough);
  }, [reading, today]);

  return {
    day, step, onMissing,
    ...(step && step !== 'reading' && step !== 'workout' && step !== 'done' && step !== 'meal' ? { tile: step } : null),
    notNow: () => keep((w) => ({ ...w, off: today })),
  };
}
