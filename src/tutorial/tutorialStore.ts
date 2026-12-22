/**
 * tutorialStore — the live client tutorial: step machine state, the
 * onboarding payload the explanation cards read, spotlight target rects, and
 * the integration entry point `startClientTutorial()`.
 *
 * The store is the only place that dispatches into the pure machine. Every
 * transition is persisted per user and produces feedback: a selection haptic
 * when a gate advances, a success haptic plus Roman's done line when a step
 * finishes.
 */
import { Platform } from 'react-native';
import { create } from 'zustand';
import { featureFlags } from '../config/featureFlags';
import { HapticService } from '../ui/haptics/haptics.service';
import {
  initialTutorialState,
  newlyFinishedSteps,
  tutorialReducer,
  type MachineEnv,
  type TutorialAction,
} from './tutorialMachine';
import { saveTutorial, loadTutorial } from './tutorialStorage';
import { TUTORIAL_STEPS, type CopyContext, type TutorialTargetId } from './tutorialSteps';
import { subscribeTutorialSignals } from './tutorialEvents';
import { parseOnboardingPayload } from './onboardingPayload';
import { nameOrNull } from '../utils/userName';
import type { MacroDisplayMode } from '../macros/macroDisplay';
import { reportMacroDisplay, selectMacroDisplayMode, useMacroDisplayStore } from '../macros/macroDisplayStore';
import type {
  OnboardingCompletePayload,
  OnboardingMacros,
  TutorialState,
  TutorialStepId,
} from './types';

export interface TargetRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TutorialCelebration {
  stepId: TutorialStepId;
  at: number;
}

/** A step whose data is not ready yet, shown once with Continue (66). */
export interface TutorialNotice {
  stepId: TutorialStepId;
}

interface TutorialStoreState {
  userId: string | null;
  hydrated: boolean;
  firstName: string | null;
  /** `user.coach_id` is set (TutorialHost passes it on hydration). */
  coachLinked: boolean;
  tutorial: TutorialState;
  payload: OnboardingCompletePayload | null;
  /** Live `/me/macros/current` numbers, preferred over the payload snapshot. */
  liveMacros: OnboardingMacros | null;
  currentPath: string[];
  targets: Partial<Record<TutorialTargetId, TargetRect>>;
  celebration: TutorialCelebration | null;
  notice: TutorialNotice | null;
  /** The push priming card after the completion (61) is showing. */
  priming: boolean;
  pendingStart: { restart: boolean } | null;
}

const initial = (): TutorialStoreState => ({
  userId: null,
  hydrated: false,
  firstName: null,
  coachLinked: false,
  tutorial: initialTutorialState(),
  payload: null,
  liveMacros: null,
  currentPath: [],
  targets: {},
  celebration: null,
  notice: null,
  priming: false,
  pendingStart: null,
});

export const useTutorialStore = create<TutorialStoreState>(() => initial());

/** Live macros win (a coach may adjust them later); else the payload snapshot. */
export function resolveMacros(s: Pick<TutorialStoreState, 'liveMacros' | 'payload'>): OnboardingMacros | null {
  const m = s.liveMacros ?? s.payload?.macros ?? null;
  if (!m) return null;
  const ok = [m.calories, m.protein_g, m.carbs_g, m.fat_g].every(
    (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0,
  );
  return ok && m.calories > 0 ? m : null;
}

function envOf(s: TutorialStoreState): MachineEnv {
  return {
    hasProgram: !!s.payload?.program?.name,
    hasMacros: !!resolveMacros(s),
    romanAvailable: featureFlags.romanChat,
    coachLinked: s.coachLinked,
    currentPath: s.currentPath,
    now: new Date().toISOString(),
  };
}

export function buildCopyContext(
  s: TutorialStoreState,
  macroMode: MacroDisplayMode = selectMacroDisplayMode(useMacroDisplayStore.getState()),
): CopyContext {
  const os = Platform.OS;
  return {
    firstName: s.firstName,
    // NAME-FALLBACK-M (FIX-1092-1 b): a coach saved as an address is no name; the tour's own words stay.
    coachName: nameOrNull(s.payload?.coach?.display_name) ?? 'your coach',
    program: s.payload?.program ?? null,
    macros: resolveMacros(s),
    spaces: Array.isArray(s.payload?.spaces) ? (s.payload?.spaces ?? []) : [],
    platform: os === 'ios' ? 'ios' : os === 'android' ? 'android' : 'other',
    macroMode,
    coachLinked: s.coachLinked,
    calendarAvailable: featureFlags.clientCalendar,
    communityAvailable: featureFlags.communityTab,
    homeRings: featureFlags.clientHomeRings,
    outcomes: s.tutorial.outcomes,
  };
}

function persist(s: TutorialStoreState): void {
  if (!s.userId) return;
  void saveTutorial(s.userId, { state: s.tutorial, payload: s.payload });
}

export function dispatchTutorial(action: TutorialAction): void {
  const s = useTutorialStore.getState();
  if (!s.hydrated || !s.userId) return;
  const prev = s.tutorial;
  const next = tutorialReducer(prev, action, envOf(s));
  if (next === prev) return;
  const finished = newlyFinishedSteps(prev, next);
  const celebrate = finished
    .map((id) => TUTORIAL_STEPS.find((st) => st.id === id))
    .reverse()
    // Only a beat the client really did earns the check and line (not Later).
    .find((st) => st && st.doneLine && next.outcomes[st.id] === 'done');
  const waiting = finished
    .map((id) => TUTORIAL_STEPS.find((st) => st.id === id))
    .find((st) => st && st.pendingLine && next.outcomes[st.id] === 'pending');
  useTutorialStore.setState({
    tutorial: next,
    celebration: celebrate ? { stepId: celebrate.id, at: Date.now() } : s.celebration,
    notice: waiting ? { stepId: waiting.id } : action.type === 'PAUSE' ? null : s.notice,
  });
  persist(useTutorialStore.getState());
  if (finished.some((id) => next.outcomes[id] === 'done') || next.status === 'completed') {
    void HapticService.success();
  } else if (next.gateIndex !== prev.gateIndex || next.stepIndex !== prev.stepIndex) {
    void HapticService.selection();
  }
  if (action.type === 'PAUSE') void HapticService.warning();
}

/**
 * Integration entry point. Call once when onboarding completes (after the
 * plan reveal), passing the `POST /me/onboarding/complete` 200 body:
 *
 *   startClientTutorial(completeResponse);
 *
 * Idempotent: a finished tour does not restart (pass `{ restart: true }` to
 * run it again, as Settings > Tutorial does). Safe to call before the client
 * navigator mounts or before the user id resolves; the start is queued until
 * the per-user state is loaded. Returns false when the tutorial flag is off.
 */
export function startClientTutorial(
  payload?: OnboardingCompletePayload | unknown,
  opts?: { restart?: boolean },
): boolean {
  if (!featureFlags.clientTutorial) return false;
  const restart = !!opts?.restart;
  // The complete payload also carries macro_display_mode / simple_until.
  reportMacroDisplay(payload);
  const parsed = parseOnboardingPayload(payload);
  if (parsed) useTutorialStore.setState({ payload: parsed });
  const s = useTutorialStore.getState();
  if (!s.hydrated || !s.userId) {
    useTutorialStore.setState({ pendingStart: { restart } });
    return true;
  }
  dispatchTutorial({ type: 'START', restart });
  persist(useTutorialStore.getState());
  return true;
}

/**
 * Load the per-user state. Called by TutorialHost when the user resolves,
 * with `coachLinked` = `!!user.coach_id` (absent means no coach).
 */
export async function hydrateTutorial(
  userId: string,
  firstName: string | null,
  coachLinked = false,
): Promise<void> {
  const before = useTutorialStore.getState();
  if (before.hydrated && before.userId === userId) {
    if (firstName !== before.firstName || coachLinked !== before.coachLinked) {
      useTutorialStore.setState({ firstName, coachLinked });
    }
    return;
  }
  const saved = await loadTutorial(userId);
  const cur = useTutorialStore.getState();
  useTutorialStore.setState({
    userId,
    firstName,
    coachLinked,
    hydrated: true,
    tutorial: saved?.state ?? initialTutorialState(),
    // A payload handed to startClientTutorial() before hydration wins; a
    // payload left over from a different signed-in user never carries over.
    payload: (cur.userId === null ? cur.payload : null) ?? saved?.payload ?? null,
    pendingStart: cur.userId === null ? cur.pendingStart : null,
    // Numbers read before the saved tour are this person's too (TutorialHost hands them over only for a known user).
    liveMacros: cur.userId === null || cur.userId === userId ? cur.liveMacros : null,
    targets: {},
    celebration: null,
    notice: null,
    priming: false,
  });
  const pending: { restart: boolean } | null = useTutorialStore.getState().pendingStart;
  if (pending) {
    useTutorialStore.setState({ pendingStart: null });
    dispatchTutorial({ type: 'START', restart: pending.restart });
  } else {
    // The route came in before the saved tour did, and a tap on the tab one is on sends none: "Tap Home." would stay.
    dispatchTutorial({ type: 'OPENED' });
  }
  persist(useTutorialStore.getState());
}

export function setTutorialRoute(path: string[]): void {
  const s = useTutorialStore.getState();
  if (s.currentPath.join('/') === path.join('/')) return;
  useTutorialStore.setState({ currentPath: path });
  dispatchTutorial({ type: 'ROUTE' });
}

export function setTutorialLiveMacros(m: OnboardingMacros | null): void {
  const s = useTutorialStore.getState();
  if (JSON.stringify(s.liveMacros) === JSON.stringify(m)) return;
  useTutorialStore.setState({ liveMacros: m });
  dispatchTutorial({ type: 'SYNC' });
}

export function setTutorialPayload(payload: OnboardingCompletePayload | null): void {
  useTutorialStore.setState({ payload });
  persist(useTutorialStore.getState());
  dispatchTutorial({ type: 'SYNC' });
}

export function registerTutorialTarget(id: TutorialTargetId, rect: TargetRect | null): void {
  const targets = { ...useTutorialStore.getState().targets };
  if (rect) targets[id] = rect;
  else delete targets[id];
  useTutorialStore.setState({ targets });
}

export function clearTutorialCelebration(): void {
  useTutorialStore.setState({ celebration: null });
}

export function clearTutorialNotice(): void {
  useTutorialStore.setState({ notice: null });
}

export function setTutorialPriming(priming: boolean): void {
  useTutorialStore.setState({ priming });
}

let unsubscribeSignals: (() => void) | null = null;

/** Wire real-world signals into the machine. Idempotent. */
export function attachTutorialSignals(): () => void {
  if (!unsubscribeSignals) {
    unsubscribeSignals = subscribeTutorialSignals((signal) => {
      dispatchTutorial({ type: 'SIGNAL', signal });
    });
  }
  return () => {
    unsubscribeSignals?.();
    unsubscribeSignals = null;
  };
}

/** Test-only: reset the singleton store between cases. */
export function __resetTutorialStoreForTests(): void {
  unsubscribeSignals?.();
  unsubscribeSignals = null;
  useTutorialStore.setState(initial(), true);
}
