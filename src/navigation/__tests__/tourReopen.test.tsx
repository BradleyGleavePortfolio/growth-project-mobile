/**
 * TOUR-STEP5-M, fix round 1 (LS B1): the app is closed in the middle of the tour and opened again on Home.
 *
 * The real ClientNavigator (real tabs, real route reports), the real TutorialHost, tour store, saved state and React
 * Query; only leaf screens are shallow. The app reports its route before the saved tour is read, and a tap on the tab
 * one is already on sends no event, so opening itself has to settle a "Tap Home." the client has already met.
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { Text } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NavigationContainer } from '@react-navigation/native';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('../../config/featureFlags', () => ({
  featureFlags: {
    clientCalendar: true, communityTab: true, romanChat: true, c3StyleB: true, youTabV2: true,
    clientTutorial: true, clientHomeRings: true, consultationOnboarding: true,
  },
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
const MAYA = { id: 'u1', role: 'client', name: 'Maya Hart', firstName: 'Maya', coach_id: 'c1', profile: {} };
let mockUser: typeof MAYA | null = MAYA;
jest.mock('../../hooks/useCurrentUser', () => {
  // As the real hook: the first render is null, the saved user comes after a storage read.
  const { useEffect, useState } = require('react');
  return { useCurrentUser: () => {
    const [user, setUser] = useState(null);
    useEffect(() => { let on = true; void Promise.resolve().then(() => { if (on) setUser(mockUser); }); return () => { on = false; }; }, []);
    return user;
  } };
});
jest.mock('../../hooks/useAiWithdrawalDrain', () => ({ useAiWithdrawalDrain: () => {} }));
jest.mock('../../hooks/useMessageOutbox', () => ({ useMessageOutboxDrain: () => {} }));
jest.mock('../../components/join/JoinPackageHost', () => () => null);
jest.mock('../../hooks/useServerCoachRefresh', () => ({ useServerCoachRefresh: () => {} }));
jest.mock('../../hooks/useCommunity', () => ({ useCommunityBadge: () => ({ total: 0 }) }));
jest.mock('../../components/community/UnreadBadge', () => () => null);
jest.mock('../../entitlements/withProtectedScreen', () => ({ withProtectedScreen: (s: unknown) => s }));
jest.mock('../../entitlements/dunning/UpdateCardScreen', () => function UpdateCard() { return null; });
jest.mock('../../components/community/CommunityTermsGate', () => ({ withCommunityTerms: (s: unknown) => s }));
jest.mock('../../ui/haptics/haptics.service', () => ({
  HapticService: { selection: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), success: jest.fn(), warning: jest.fn(), error: jest.fn() },
}));
const TARGET = { id: 't1', calories_kcal: 1789, protein_g: 150, carbs_g: 185, fats_g: 50 };
let mockOnline = true;
let mockHeld: Promise<void> | null = null; // a test that lets the answers through itself
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: { get: async (url: string) => {
    await (mockHeld ?? new Promise((r) => setTimeout(r, 100))); // the network is slower than the phone's own storage
    if (!mockOnline) throw Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });
    return { data: url === '/me/macros/current' ? { ...TARGET } : null, headers: {} };
  } },
  usersApi: { updatePushToken: jest.fn(async () => undefined) },
}));

const navSource = fs.readFileSync(path.join(__dirname, '..', 'ClientNavigator.tsx'), 'utf8');
for (const match of navSource.matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
  const modulePath = match[1];
  jest.doMock(`../${modulePath}`, () => ({ __esModule: true, default: function Leaf() { return <Text>{modulePath}</Text>; } }));
}
jest.doMock('../CommunityNavigator', () => ({ __esModule: true, default: function Community() { return null; } }));
const ClientNavigator = require('../ClientNavigator').default;
const { queryClient } = require('../../services/queryClient');
const { __resetTutorialStoreForTests, setTutorialRoute, startClientTutorial, useTutorialStore } = require('../../tutorial/tutorialStore');
const { emitTutorialSignal } = require('../../tutorial/tutorialEvents');
const { saveTutorial } = require('../../tutorial/tutorialStorage');
const { TUTORIAL_STEPS } = require('../../tutorial/tutorialSteps');

const NUMBERS = { calories: 1789, protein_g: 150, carbs_g: 185, fat_g: 50 };
/** What the phone keeps when the app is closed right after "Logged." on Food: step 5, its first gate. */
const savedAfterFirstMeal = (macros: typeof NUMBERS | null = NUMBERS, userId = 'u1') => saveTutorial(userId, {
  state: {
    version: 3, status: 'active', stepIndex: TUTORIAL_STEPS.findIndex((s: { id: string }) => s.id === 'macros'), gateIndex: 0,
    outcomes: { welcome: 'done', plan: 'done', first_exercise: 'done', first_meal: 'done' },
    startedAt: '2026-12-17T09:00:00.000Z', completedAt: null, updatedAt: '2026-12-17T09:05:00.000Z',
  },
  payload: {
    macros,
    program: { id: 'p1', name: 'Foundations', why: [] }, spaces: [], coach: { id: 'c1', display_name: 'Sam' },
  },
});
const app = () => <QueryClientProvider client={queryClient}><NavigationContainer><ClientNavigator /></NavigationContainer></QueryClientProvider>;
const reopen = async () => {
  await render(app());
  await waitFor(() => expect(useTutorialStore.getState().hydrated).toBe(true));
  await act(async () => { await new Promise((r) => setTimeout(r, 300)); });
};
/** PersistedQueryCacheGate puts the saved query cache back before the navigator mounts. */
const cachedTargets = () => queryClient.setQueryData(['macros', 'me', 'current'], { ...TARGET }, { updatedAt: Date.now() - 60 * 60 * 1000 });
const line = () => String(screen.getByTestId('tutorial-line').props.children);
const WHOLE = /^Here are your daily numbers: 1,789 calories/;
const ON_HOME = 'Your daily numbers live on Home.';

beforeEach(async () => {
  await AsyncStorage.clear();
  __resetTutorialStoreForTests();
  queryClient.clear();
  mockOnline = true;
  mockHeld = null;
  mockUser = MAYA;
  await savedAfterFirstMeal();
});
afterEach(async () => { await cleanup(); queryClient.clear(); });

describe('closed after the first meal, opened again on Home', () => {
  it('online, with the targets in the saved query cache: step 5 goes on by itself or on a tap on Home', async () => {
    cachedTargets();
    await reopen();
    await fireEvent.press(screen.getByLabelText('Home'));
    await act(async () => { await new Promise((r) => setTimeout(r, 300)); });
    expect(useTutorialStore.getState().currentPath).toEqual(['Home', 'HomeMain']); // the client is on Home
    expect({ line: line(), continueShown: !!screen.queryByTestId('tutorial-ack') }).toEqual({ line: expect.stringMatching(/^Here are your daily numbers/), continueShown: true });
  });

  it('offline: the same', async () => {
    mockOnline = false;
    await reopen();
    await fireEvent.press(screen.getByLabelText('Home'));
    await act(async () => { await new Promise((r) => setTimeout(r, 300)); });
    expect(useTutorialStore.getState().currentPath).toEqual(['Home', 'HomeMain']);
    expect({ line: line(), continueShown: !!screen.queryByTestId('tutorial-ack') }).toEqual({ line: expect.stringMatching(/^Here are your daily numbers/), continueShown: true });
  });

  it('targets that came from the coach after the setup questions (in the query cache only) are not lost on opening', async () => {
    // Guards the fix too: settling the saved step while the store has dropped them would skip step 5 as "not ready".
    await savedAfterFirstMeal(null);
    cachedTargets();
    await reopen();
    const { tutorial } = useTutorialStore.getState();
    expect({ step: tutorial.stepIndex, macros: tutorial.outcomes.macros, line: line() })
      .toEqual({ step: 4, macros: undefined, line: expect.stringMatching(/^Here are your daily numbers: 1,789/) });
  });

  it('control: online with an empty query cache, the first answer of the targets read moves it on', async () => {
    await reopen();
    await waitFor(() => expect(screen.queryByTestId('tutorial-ack')).toBeTruthy());
  });

  it('control: another tab and back moves it on', async () => {
    mockOnline = false;
    await reopen();
    await fireEvent.press(screen.getByLabelText('Log food'));
    await fireEvent.press(screen.getByLabelText('Home'));
    await waitFor(() => expect(screen.queryByTestId('tutorial-ack')).toBeTruthy());
  });

  it('targets still on their way (nothing on the phone yet): step 5 waits for them and is not passed as not ready', async () => {
    let answer = () => {};
    mockHeld = new Promise<void>((r) => { answer = r; });
    await savedAfterFirstMeal(null);
    await reopen();
    const early = useTutorialStore.getState().tutorial;
    expect({ step: early.stepIndex, macros: early.outcomes.macros, line: line(), continueShown: !!screen.queryByTestId('tutorial-ack') })
      .toEqual({ step: 4, macros: undefined, line: ON_HOME, continueShown: true });
    await act(async () => answer());
    await waitFor(() => expect(line()).toMatch(WHOLE)); // the answer comes, and the client is still on step 5
    expect(useTutorialStore.getState().tutorial.stepIndex).toBe(4);
  });

  it('offline with no targets on the phone: a way out, and nothing claimed about them', async () => {
    mockOnline = false;
    await savedAfterFirstMeal(null);
    await reopen();
    expect(line()).toBe(ON_HOME);
    await fireEvent.press(screen.getByTestId('tutorial-ack'));
    const { tutorial, notice } = useTutorialStore.getState();
    expect({ step: tutorial.stepIndex, macros: tutorial.outcomes.macros, notice }).toEqual({ step: 5, macros: 'deferred', notice: null });
  });
});

it.each([
  ['whose tour was opened', MAYA],
  ['whose saved record could not be read', null],
])('a second person on the same phone never sees the numbers of a first person %s', async (_name, first) => {
  mockUser = first;
  cachedTargets();
  const { unmount } = await render(app());
  await act(async () => { await new Promise((r) => setTimeout(r, 300)); });
  await unmount(); // signed out: the query cache is emptied (authActions signOut)
  queryClient.clear();
  mockOnline = false;
  mockUser = { ...MAYA, id: 'u2', name: 'Ana Silva', firstName: 'Ana' };
  await savedAfterFirstMeal(null, 'u2');
  await render(app());
  await waitFor(() => expect(useTutorialStore.getState().userId).toBe('u2'));
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); // the card is drawn again
  expect({ numbers: useTutorialStore.getState().liveMacros, line: line() }).toEqual({ numbers: null, line: expect.stringMatching(/^Your daily numbers live on Home\./) });
});

it('each tab the tour names, and "Take me there", moves it on when tapped', async () => {
  const at = () => { const t = useTutorialStore.getState().tutorial; return `${TUTORIAL_STEPS[t.stepIndex].id} ${t.gateIndex}`; };
  const tap = async (label: string) => { await fireEvent.press(screen.getByLabelText(label)); };
  const doneLine = async () => { await fireEvent.press(screen.getByTestId('tutorial-done-line')); };
  await AsyncStorage.clear();
  await reopen();
  await act(async () => { startClientTutorial({ macros: NUMBERS, program: { id: 'p1', name: 'Foundations' }, coach: { id: 'c1', display_name: 'Sam' } }); });
  await tap('Begin');
  expect(at()).toBe('plan 0');
  await tap('Train');
  expect(at()).toBe('plan 1');
  await act(async () => setTutorialRoute(['MoreTab', 'WorkoutAssignmentDetail'])); // the plan card's first day (its screen is shallow here)
  await doneLine();
  await tap('Continue');
  expect(at()).toBe('first_meal 0');
  await tap('Log food');
  expect(at()).toBe('first_meal 1');
  await act(async () => emitTutorialSignal('meal_logged')); // a saved food (completionDetection.test)
  await doneLine();
  expect(at()).toBe('macros 0');
  await tap('Home');
  expect(at()).toBe('macros 1');
  await tap('Continue');
  await doneLine();
  expect(at()).toBe('first_message 0');
  await tap('Take me there');
  await waitFor(() => expect(at()).toBe('first_message 1'));
  expect(useTutorialStore.getState().currentPath).toEqual(['Home', 'Messages']);
});
