/**
 * TourHost - stands around the client's tabs and draws nothing (TOUR-CARDS-C-M). It asks the account what it remembers of
 * the tour, at the start and each time the app comes back to the front, tells the tips who reads them, and hands the
 * server's macro display answer on. Without featureFlags.clientTutorial it only passes its children through.
 */
import React, { useEffect, useMemo } from 'react';
import { AppState } from 'react-native';
import { featureFlags } from '../../config/featureFlags';
import { useMyCoachName } from '../../hooks/useCommunity';
import { useCurrentMacrosForSelf } from '../../hooks/useMacros';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { reportMacroDisplay } from '../../macros/macroDisplayStore';
import { hydrateTour, markSeen, skipTour, useTourStore } from '../../tour/tourStore';
import { TIP_IDS } from '../../tour/tourTips';
import { loadTutorial } from '../../tutorial/tutorialStorage';
import { firstNameOrNull, YOUR_COACH } from '../../utils/userName';
import { TipReaderContext } from './TourTip';

/** There is a tip this client may still meet. */
const tipsLeft = ({ known, skipped, seen }: { known: boolean; skipped: boolean; seen: string[] }): boolean =>
  known && !skipped && TIP_IDS.some((id) => !seen.includes(id));

/** A tour of version 0.5 on this phone, from before the account remembered: how it ended is told once. */
async function tellOldTour(userId: string): Promise<void> {
  const old = (await loadTutorial(userId))?.state.status;
  const now = useTourStore.getState();
  if (now.userId !== userId || !now.fresh) return;
  useTourStore.setState({ fresh: false });
  if (old === 'paused') skipTour();
  if (old === 'completed') markSeen('story');
}

export default function TourHost({ children }: { children: React.ReactNode }): React.ReactElement {
  return featureFlags.clientTutorial ? <Host>{children}</Host> : <>{children}</>;
}

function Host({ children }: { children: React.ReactNode }): React.ReactElement {
  const user = useCurrentUser();
  const userId = user?.id;
  const oldTour = useTourStore((s) => s.answered && s.fresh);
  const left = useTourStore(tipsLeft);
  const coachName = useMyCoachName(left ? user?.coach_id : null).name;
  const macros = useCurrentMacrosForSelf().data;

  useEffect(() => {
    if (!userId) return undefined;
    void hydrateTour(userId);
    const sub = AppState.addEventListener('change', (state) => {
      const now = useTourStore.getState(); // of nobody while an account that leaves is signed out (authActions)
      // Asked anew while a tip may still come: the person may have skipped them on another phone since.
      if (state === 'active' && now.userId === userId) void hydrateTour(userId, tipsLeft(now));
    });
    return () => sub.remove();
  }, [userId]);
  useEffect(() => { if (userId && oldTour) void tellOldTour(userId); }, [userId, oldTour]);
  useEffect(() => { if (macros !== undefined) reportMacroDisplay(macros); }, [macros]);

  const known = !!user;
  const coached = !!user?.coach_id;
  const coachFirst = firstNameOrNull(coachName) ?? YOUR_COACH;
  const who = useMemo(() => (known ? { coached, coachFirst } : null), [known, coached, coachFirst]);
  return <TipReaderContext.Provider value={who}>{children}</TipReaderContext.Provider>;
}
