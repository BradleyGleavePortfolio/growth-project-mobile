/**
 * SMALL-TRUTHS-3-M: does the server hold this client's calories at what keeps the weight (consultation/engine.ts,
 * caloriesHeld)? Asked for a goal of the profile, which may be newer than the consultation's. The safety answers are the
 * server's (GET /me/onboarding) and stay in memory. undefined: they are not read yet or cannot be, so a page then says
 * nothing of less or more.
 */
import { useEffect, useState } from 'react';
import { consultationApi } from '../api/consultationApi';
import { caloriesHeld } from '../lib/consultation/engine';
import type { Answers } from '../lib/consultation/types';
import { resolveProfileFields } from '../lib/profileCompletion';
import { useCurrentUser } from './useCurrentUser';

export function useCaloriesHeld(): (goal: string | null | undefined) => boolean | undefined {
  const user = useCurrentUser();
  const id = user?.id;
  const [read, setRead] = useState<{ id: string; answers: Answers }>();
  useEffect(() => {
    if (!id) return undefined;
    let here = true;
    consultationApi.getState().then((state) => { if (here) setRead({ id, answers: state?.answers ?? {} }); }, () => undefined);
    return () => { here = false; };
  }, [id]);
  const answers = read?.id === id ? read?.answers : undefined;
  const dob = user?.profile && resolveProfileFields(user.profile).dob;
  const born = typeof dob === 'string' ? dob : answers?.B2;
  return (goal) => !!answers && caloriesHeld({ ...answers, B2: born, G1: born && goal?.includes('lose') ? 'fat_loss' : undefined }, new Date());
}
