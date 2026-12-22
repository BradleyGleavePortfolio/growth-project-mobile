/**
 * LS-1102 round 1: the app is closed right after the first meal is saved (step 5, "Tap Home.") and opened again.
 *
 * The real ClientNavigator (real tabs, real screenListeners), the real TutorialHost, tour store, saved state and
 * React Query. Only leaf screens are shallow. The app opens on Home, so the "Tap Home" gate is met the moment the
 * saved tour is read; nothing tells the step machine, and a tap on the Home tab one is already on sends no event.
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
const mockUser = { id: 'u1', role: 'client', name: 'Maya Hart', firstName: 'Maya', coach_id: 'c1', profile: {} };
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
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: { get: async (url: string) => {
    await new Promise((r) => setTimeout(r, 100)); // the network is slower than the phone's own storage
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
const { __resetTutorialStoreForTests, useTutorialStore } = require('../../tutorial/tutorialStore');
const { saveTutorial } = require('../../tutorial/tutorialStorage');
const { TUTORIAL_STEPS } = require('../../tutorial/tutorialSteps');

const NUMBERS = { calories: 1789, protein_g: 150, carbs_g: 185, fat_g: 50 };
/** What the phone keeps when the app is closed right after "Logged." on Food: step 5, its first gate. */
const savedAfterFirstMeal = (macros: typeof NUMBERS | null = NUMBERS) => saveTutorial('u1', {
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
const reopen = async () => {
  await render(<QueryClientProvider client={queryClient}><NavigationContainer><ClientNavigator /></NavigationContainer></QueryClientProvider>);
  await waitFor(() => expect(useTutorialStore.getState().hydrated).toBe(true));
  await act(async () => { await new Promise((r) => setTimeout(r, 300)); });
};
/** PersistedQueryCacheGate puts the saved query cache back before the navigator mounts. */
const cachedTargets = () => queryClient.setQueryData(['macros', 'me', 'current'], { ...TARGET }, { updatedAt: Date.now() - 60 * 60 * 1000 });
const line = () => String(screen.getByTestId('tutorial-line').props.children);

beforeEach(async () => {
  await AsyncStorage.clear();
  __resetTutorialStoreForTests();
  queryClient.clear();
  mockOnline = true;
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
});
