/**
 * TOUR-STEP5-M, fix round 1: what opening the app does to a saved tour (hydrateTutorial, the OPENED action).
 *
 * The app opens on Home and reports that route before the saved tour is read. Opening leaves the one route gate the
 * client already stands on, and nothing else: it never passes a step, never judges data that may still be on its way,
 * never carries one person's numbers to the next, never starts or ends a tour, and gives way to a start that waits.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

jest.mock('../../config/featureFlags', () => ({
  featureFlags: { clientTutorial: true, clientHomeRings: true, romanChat: true, communityTab: true, clientCalendar: true },
}));
jest.mock('../../ui/haptics/haptics.service', () => ({
  HapticService: { success: jest.fn(), selection: jest.fn(), warning: jest.fn() },
}));

import {
  __resetTutorialStoreForTests,
  hydrateTutorial,
  resolveMacros,
  setTutorialLiveMacros,
  setTutorialRoute,
  startClientTutorial,
  useTutorialStore,
} from '../tutorialStore';
import { TUTORIAL_STEPS, stepIndexOf } from '../tutorialSteps';
import { loadTutorial, saveTutorial } from '../tutorialStorage';
import type { OnboardingCompletePayload, TutorialState, TutorialStepId } from '../types';

const NUMBERS = { calories: 1789, protein_g: 150, carbs_g: 185, fat_g: 50 };
const COACH_NUMBERS = { calories: 2100, protein_g: 160, carbs_g: 220, fat_g: 60 };
const PAYLOAD: OnboardingCompletePayload = {
  macros: NUMBERS, program: { id: 'p1', name: 'Foundations' }, spaces: [], coach: { id: 'c1', display_name: 'Sam' },
};
const HOME = ['Home', 'HomeMain'];

const saved = (id: TutorialStepId, gateIndex = 0, over: Partial<TutorialState> = {}): TutorialState => {
  const stepIndex = stepIndexOf(id);
  return {
    version: 3, status: 'active', stepIndex, gateIndex,
    outcomes: Object.fromEntries(TUTORIAL_STEPS.slice(0, stepIndex).map((s) => [s.id, 'done'])),
    startedAt: '2026-12-17T09:00:00.000Z', completedAt: null, updatedAt: '2026-12-17T09:05:00.000Z', ...over,
  };
};
const tour = () => useTutorialStore.getState().tutorial;
/** Where the tour stands, without its clock. */
const place = (t: TutorialState) => ({ at: `${TUTORIAL_STEPS[t.stepIndex].id} ${t.gateIndex}`, status: t.status, outcomes: t.outcomes });
/** Opens the app: the route first, then the saved tour, as ClientNavigator and TutorialHost do. */
const open = async (path: string[], coach = true, userId = 'u1') => {
  setTutorialRoute(path);
  await hydrateTutorial(userId, 'Maya', coach);
};

const GATES = TUTORIAL_STEPS.flatMap((s) => s.gates.map((_g, gate) => ({ id: s.id, gate })));
const DATA: Array<[string, OnboardingCompletePayload | null]> = [
  ['all of it on the phone', PAYLOAD],
  ['the targets not on the phone yet', { ...PAYLOAD, macros: null }],
  ['nothing on the phone yet', null],
];

beforeEach(async () => {
  __resetTutorialStoreForTests();
  await AsyncStorage.clear();
});

describe.each([['with a coach', true], ['without a coach', false]])('opened again on Home, %s', (_c, coach) => {
  it.each(DATA)('%s: only "Tap Home." is left behind; no step is passed, from any gate', async (_d, payload) => {
    for (const { id, gate } of GATES) {
      __resetTutorialStoreForTests();
      const state = saved(id, gate);
      await saveTutorial('u1', { state, payload });
      await open(HOME, coach);
      const met = id === 'macros' && gate === 0;
      expect(place(tour())).toEqual(place(met ? { ...state, gateIndex: 1 } : state));
      expect(useTutorialStore.getState()).toMatchObject({ notice: null, celebration: null });
    }
  });
});

describe('opened again in the middle of the tour', () => {
  it('targets that arrive after the opening fill step 5 in; the client is still on it', async () => {
    await saveTutorial('u1', { state: saved('macros'), payload: { ...PAYLOAD, macros: null } });
    await open(HOME);
    setTutorialLiveMacros(COACH_NUMBERS);
    expect(place(tour())).toEqual(place(saved('macros', 1)));
    expect(resolveMacros(useTutorialStore.getState())).toEqual(COACH_NUMBERS);
  });

  it.each([
    ['plan', 0, ['WorkoutTab', 'WorkoutMain'], 'plan 1'],
    ['plan', 1, ['MoreTab', 'WorkoutAssignmentDetail'], 'first_exercise 0'],
    ['first_meal', 0, ['Log'], 'first_meal 1'],
    ['first_message', 0, ['Home', 'Messages'], 'first_message 1'],
  ] as const)('%s, gate %i, opened on the screen it waits for: that one gate and no more', async (id, gate, path, at) => {
    await saveTutorial('u1', { state: saved(id, gate), payload: null });
    await open([...path]);
    expect(place(tour()).at).toBe(at);
  });
});

it('the numbers are the first person\'s only: kept for the one who opens the app, gone for the next', async () => {
  await saveTutorial('u1', { state: saved('macros'), payload: null });
  await saveTutorial('u2', { state: saved('macros'), payload: null });
  setTutorialLiveMacros(COACH_NUMBERS); // from the saved query cache, before the saved tour is read
  await open(HOME);
  expect(resolveMacros(useTutorialStore.getState())).toEqual(COACH_NUMBERS);
  await open(HOME, true, 'u2');
  expect(resolveMacros(useTutorialStore.getState())).toBeNull();
  expect(place(tour())).toEqual(place(saved('macros', 1)));
  expect(JSON.stringify(await loadTutorial('u2'))).not.toContain('2100');
});

it.each(['not_started', 'paused', 'completed'] as const)('a tour that is %s stays so, from any gate and on any screen', async (status) => {
  for (const { id, gate } of GATES) {
    for (const path of [HOME, ['Log'], ['Home', 'Messages'], ['WorkoutTab', 'WorkoutMain']]) {
      __resetTutorialStoreForTests();
      const state = saved(id, gate, { status });
      await saveTutorial('u1', { state, payload: PAYLOAD });
      await open(path);
      expect(tour()).toEqual(state);
    }
  }
});

describe('a start that waits for the saved tour', () => {
  const openWithStart = async (state: TutorialState | null, restart = false) => {
    if (state) await saveTutorial('u1', { state, payload: null });
    startClientTutorial(PAYLOAD, { restart }); // the reveal's "Show me around", before the tour is read
    await open(HOME);
    expect(useTutorialStore.getState().pendingStart).toBeNull();
    return place(tour());
  };

  it('a new client begins at the welcome', async () => {
    expect(await openWithStart(null)).toEqual({ at: 'welcome 0', status: 'active', outcomes: {} });
  });
  it('a running tour goes on from its place, with the numbers that came with the start', async () => {
    expect(await openWithStart(saved('macros'))).toEqual(place(saved('macros', 1)));
    expect(resolveMacros(useTutorialStore.getState())).toMatchObject(NUMBERS);
  });
  it('a restart begins at the welcome, and a finished tour stays finished without one', async () => {
    const finished = saved('complete', 0, { status: 'completed' });
    expect(await openWithStart(finished)).toEqual(place(finished));
    __resetTutorialStoreForTests();
    expect(await openWithStart(finished, true)).toEqual({ at: 'welcome 0', status: 'active', outcomes: {} });
  });
});
