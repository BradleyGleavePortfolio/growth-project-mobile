/**
 * TourHost - stands around the client's tabs (TOUR-CARDS-C-M). It asks the account what it remembers of the tour, at the
 * start, when a coach comes and each time the app comes back to the front, tells the tips who reads them, and hands the
 * server's macro display answer on. At the first opening it lays Roman's three pages over the tabs (TOUR-STORIES-M); else it
 * draws nothing. Without featureFlags.clientTutorial it only passes its children through.
 */
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { featureFlags } from '../../config/featureFlags';
import { useMyCoachName } from '../../hooks/useCommunity';
import { useCurrentMacrosForSelf } from '../../hooks/useMacros';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { reportMacroDisplay } from '../../macros/macroDisplayStore';
import { hydrateTour, markSeen, skipTour, STORY, storyDue, useTourStore } from '../../tour/tourStore';
import { canMeet, storyPages, TIP_IDS } from '../../tour/tourTips';
import { loadTutorial } from '../../tutorial/tutorialStorage';
import { firstNameFor, firstNameOrNull, YOUR_COACH } from '../../utils/userName';
import TourStory, { REST_MS } from './TourStory';
import { TipReaderContext } from './TourTip';

/** The three pages belong to the opening of the app: an answer that comes later than this waits for the next one. */
export const STORY_WAIT_MS = 3000;

/** There is a page or a tip this client may still meet. */
const tipsLeft = (s: { known: boolean; skipped: boolean; seen: string[] }, coached: boolean): boolean =>
  storyDue(s) || (s.known && !s.skipped && TIP_IDS.some((id) => !s.seen.includes(id) && canMeet(id, coached)));

/** The three pages stand over the tabs: from the opening of the app or from "Show the tips again", until Start or Skip. */
function useStory(userId: string | undefined): boolean {
  const [opened] = useState(() => Date.now());
  // Due by the account's own word, as the tips: a copy on the phone may be older than a Skip on another one.
  const due = useTourStore((s) => !!userId && s.userId === userId && storyDue(s) && !s.fresh && (s.answered || s.unsent.restart));
  const again = useTourStore((s) => s.unsent.restart);
  const [up, setUp] = useState(false);
  useLayoutEffect(() => {
    setUp((was) => due && (was || again || Date.now() - opened <= STORY_WAIT_MS));
  }, [due, again, opened]);
  return due && up;
}

/**
 * The pages go with a tap on Start or "Skip tips", and the next of a few quick ones is for nobody: for REST_MS an empty layer
 * takes it, in sight of Home, and each touch on it starts that time anew. A screen reader does not find it.
 */
function Rest({ story }: { story: boolean }): React.ReactElement | null {
  const [on, setOn] = useState(false);
  const [touches, setTouches] = useState(0);
  useLayoutEffect(() => {
    if (story) { setOn(true); return undefined; }
    const timer = setTimeout(() => setOn(false), REST_MS);
    return () => clearTimeout(timer);
  }, [story, touches]);
  return on && !story ? (
    <View testID="tour-rest" collapsable={false} style={StyleSheet.absoluteFill} onTouchStart={() => setTouches((n) => n + 1)} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
  ) : null;
}

/** A tour of version 0.5 on this phone, from before the account remembered: how it ended is told once. */
async function tellOldTour(userId: string): Promise<void> {
  const old = (await loadTutorial(userId))?.state.status;
  const now = useTourStore.getState();
  if (now.userId !== userId || !now.fresh) return;
  useTourStore.setState({ fresh: false });
  if (old === 'paused') skipTour();
  if (old === 'completed') markSeen(STORY);
}

export default function TourHost({ children }: { children: React.ReactNode }): React.ReactElement {
  return featureFlags.clientTutorial ? <Host>{children}</Host> : <>{children}</>;
}

function Host({ children }: { children: React.ReactNode }): React.ReactElement {
  const user = useCurrentUser();
  const userId = user?.id;
  const coached = !!user?.coach_id;
  const oldTour = useTourStore((s) => s.answered && s.fresh);
  const left = useTourStore((s) => tipsLeft(s, coached));
  const coachName = useMyCoachName(left ? user?.coach_id : null).name;
  const macros = useCurrentMacrosForSelf().data;
  const begun = useRef<string>(undefined);
  const story = useStory(userId);

  useEffect(() => {
    if (!userId) return undefined;
    // Asked anew while a tip may still come: the person may have skipped them on another phone since.
    const ask = () => {
      // The store is of nobody while an account that leaves is signed out (authActions): neither a coach nor the front fills it again.
      if (begun.current === userId && useTourStore.getState().userId !== userId) return;
      begun.current = userId;
      void hydrateTour(userId, tipsLeft(useTourStore.getState(), coached));
    };
    ask();
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') ask(); });
    return () => sub.remove();
  }, [userId, coached]);
  useEffect(() => { if (userId && oldTour) void tellOldTour(userId); }, [userId, oldTour]);
  useEffect(() => { if (macros !== undefined) reportMacroDisplay(macros); }, [macros]);

  const known = !!user;
  const coachFirst = firstNameOrNull(coachName) ?? YOUR_COACH;
  const who = useMemo(() => (known ? { coached, coachFirst } : null), [known, coached, coachFirst]);
  return (
    <TipReaderContext.Provider value={who}>
      {/* collapsable off: this box is there from the start, so nothing in the tabs is made anew when the pages come or go. */}
      <View collapsable={false} style={styles.tabs} accessibilityElementsHidden={story} importantForAccessibility={story ? 'no-hide-descendants' : 'auto'}>{children}</View>
      {story && who ? <TourStory pages={storyPages({ ...who, firstName: firstNameFor(user) })} onDone={() => markSeen(STORY)} onSkip={skipTour} /> : null}
      <Rest story={story} />
    </TipReaderContext.Provider>
  );
}

const styles = StyleSheet.create({ tabs: { flex: 1 } });
