/**
 * TutorialHost — mounts the client tutorial around ClientNavigator's tabs.
 *
 * Responsibilities (all no-ops when featureFlags.clientTutorial is off, in
 * which case it renders its children only):
 *   - hydrate the per-user tour state once the signed-in user resolves,
 *     with whether a coach is linked (`user.coach_id`, as Home reads it);
 *   - subscribe the step machine to real-world signals (tutorialEvents);
 *   - feed live `/me/macros/current` numbers to the macro card and step;
 *   - fall back to `GET /me/onboarding` for the payload when the tour was
 *     started without one (reinstall, or a caller that passed nothing);
 *   - start a tour that never started after a consultation the server has
 *     completed (Sol B-310-4): the app closed between the complete 200 and
 *     "Show me around", the 200 was lost, or the client signed in again on
 *     a fresh install. Only from `not_started`, so a finished or paused tour
 *     on this device never restarts by itself;
 *   - ask what the account remembers of the tour (tour/tourStore) and let no
 *     tour start before that is known; what is still open is tried again when
 *     the app comes back to the front (TOUR-KEEP-M, #203-E165);
 *   - render the overlay.
 *
 * Route focus is reported by ClientNavigator through `setTutorialRoute`.
 */
import React, { useEffect, useRef } from 'react';
import { AppState, View, StyleSheet } from 'react-native';
import { featureFlags } from '../../config/featureFlags';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { firstNameFor } from '../../utils/userName';
import { useCurrentMacrosForSelf } from '../../hooks/useMacros';
import api from '../../services/api';
import {
  attachTutorialSignals,
  hydrateTutorial,
  setTutorialLiveMacros,
  setTutorialPayload,
  settleTour,
  startClientTutorial,
  useTutorialStore,
} from '../../tutorial/tutorialStore';
import { macrosFromTarget, parseOnboardingPayload } from '../../tutorial/onboardingPayload';
import type { TutorialNavTarget } from '../../tutorial/tutorialSteps';
import { hydrateTour, useTourStore } from '../../tour/tourStore';
import TutorialOverlay from './TutorialOverlay';
import { reportMacroDisplay } from '../../macros/macroDisplayStore';

export function hasConnectedWearable(list: unknown): boolean {
  return (
    Array.isArray(list) &&
    list.some((c) => !!c && typeof c === 'object' && (c as { status?: unknown }).status === 'connected')
  );
}

function TutorialEffects(): null {
  const user = useCurrentUser();
  const hydrated = useTutorialStore((s) => s.hydrated);
  const tourUserId = useTutorialStore((s) => s.userId);
  const status = useTutorialStore((s) => s.tutorial.status);
  const hasPayload = useTutorialStore((s) => !!s.payload);
  const macrosQuery = useCurrentMacrosForSelf();
  const tourKnown = useTourStore((s) => s.known);
  const tourAnswered = useTourStore((s) => s.answered);
  const tourSkipped = useTourStore((s) => s.skipped);
  const storySeen = useTourStore((s) => s.seen.includes('story'));

  const userId = user?.id;
  useEffect(() => {
    if (!userId) return undefined;
    void hydrateTour(userId); // before the saved tour below is read, so a skipped one is never drawn
    const sub = AppState.addEventListener('change', (state) => {
      const now = useTutorialStore.getState(); // of nobody while an account that leaves is signed out (authActions)
      if (state === 'active' && now.userId === userId) void hydrateTour(userId, now.tutorial.status === 'active');
    });
    return () => sub.remove();
  }, [userId]);
  useEffect(() => { if (tourKnown) settleTour(); }, [tourKnown, tourAnswered, tourSkipped]);

  const firstName = firstNameFor(user);
  const coachLinked = !!user?.coach_id;
  // A sign-out empties the store first (authActions): a new name or coach after that must not read the saved tour again.
  const held = useRef<string | null>(null);
  useEffect(() => { if (tourUserId) held.current = tourUserId; }, [tourUserId]);
  useEffect(() => {
    if (user?.id && (held.current !== user.id || useTutorialStore.getState().userId === user.id)) void hydrateTutorial(user.id, firstName, coachLinked);
  }, [user?.id, firstName, coachLinked]);

  useEffect(() => attachTutorialSignals(), []);

  useEffect(() => {
    if (macrosQuery.data === undefined) return;
    reportMacroDisplay(macrosQuery.data);
    // Only for a known user: the store keeps them for the tour it reads next, which must be this person's.
    if (userId) setTutorialLiveMacros(macrosFromTarget(macrosQuery.data));
  }, [macrosQuery.data, userId]);

  useEffect(() => {
    if (!hydrated || hasPayload || status === 'not_started') return;
    let cancelled = false;
    api
      .get('/me/onboarding')
      .then((res) => {
        if (!cancelled) reportMacroDisplay(res?.data);
        const parsed = parseOnboardingPayload(res?.data);
        if (!cancelled && parsed) setTutorialPayload(parsed);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [hydrated, hasPayload, status]);

  // Sol B-310-4: the hand-off from the consultation is recoverable. The
  // server is the truth for completion (backend #607 `completed` comes from
  // the intake, so clients who never did the consultation are not touched).
  // Asked beside the account's settings, not after them; the start itself waits for them (startClientTutorial).
  const over = tourSkipped || storySeen;
  useEffect(() => {
    if (!featureFlags.consultationOnboarding || !hydrated || status !== 'not_started' || !tourUserId || over) return;
    let cancelled = false;
    api
      .get('/me/onboarding')
      .then((res) => {
        if (cancelled) return;
        const now = useTutorialStore.getState();
        if (now.userId !== tourUserId || now.tutorial.status !== 'not_started') return;
        const data = res?.data as { completed?: unknown; result?: unknown } | null | undefined;
        if (!data || data.completed !== true) return;
        startClientTutorial(data.result ?? undefined);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [hydrated, status, tourUserId, over]);

  return null;
}

interface Props {
  children: React.ReactNode;
  /** Mounted tab route names, in tab-bar order. */
  tabs: string[];
  onNavigate: (target: TutorialNavTarget) => void;
}

export default function TutorialHost({ children, tabs, onNavigate }: Props): React.ReactElement {
  if (!featureFlags.clientTutorial) return <>{children}</>;
  return (
    <View style={styles.fill}>
      {children}
      <TutorialEffects />
      <TutorialOverlay tabs={tabs} onNavigate={onNavigate} />
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
