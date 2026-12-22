/**
 * NAME-LEFTOVERS-M: two people on one phone, the app never closed in between. Signing out empties the tour store
 * (authActions resetUserScopedStores), so the second person never meets the first person's numbers, plan or coach name,
 * and the second person's own are never saved under the first. The saved tour stays on the phone: the same person back
 * in stands where that person left the tour.
 *
 * Cases 1 to 3 are the m#1102 review's (btest/LS-1102-r2), unchanged. The set-up is the one of m#1102's
 * tourReopen.test.tsx: the real navigator, tour host, store, saved state and query cache. Case 1 is red only with
 * m#1102's store (numbers read before the saved tour are kept there); on main alone it is green.
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { Text } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NavigationContainer } from '@react-navigation/native';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen } from '@testing-library/react-native';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('../../config/featureFlags', () => ({
  featureFlags: {
    clientCalendar: true, communityTab: true, romanChat: true, c3StyleB: true, youTabV2: true,
    clientTutorial: true, clientHomeRings: true, consultationOnboarding: true,
  },
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
const MAYA = { id: 'u1', role: 'client', name: 'Maya Hart', firstName: 'Maya', coach_id: 'c1', profile: {} };
let mockUser: typeof MAYA = MAYA;
jest.mock('../../hooks/useCurrentUser', () => {
  // As the real hook: the first render is null, the saved user comes after a storage read.
  const { useEffect, useState } = require('react');
  return { useCurrentUser: () => {
    const [user, setUser] = useState(null);
    useEffect(() => { let on = true; void (mockUserHeld ?? Promise.resolve()).then(() => { if (on) setUser(mockUser); }); return () => { on = false; }; }, []);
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
let mockUserHeld: Promise<void> | null = null;
let mockOnboarding: unknown = null;
let mockTarget: unknown = { id: 't1', calories_kcal: 1789, protein_g: 150, carbs_g: 185, fats_g: 50 };
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: { get: async (url: string) => {
    await new Promise((r) => setTimeout(r, 100)); // the network is slower than the phone's own storage
    if (!mockOnline) throw Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });
    return { data: url === '/me/macros/current' ? mockTarget : url === '/me/onboarding' ? mockOnboarding : null, headers: {} };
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
const { resetUserScopedStores } = require('../../services/authActions');
const { queryClient } = require('../../services/queryClient');
const { __resetTutorialStoreForTests, startClientTutorial, useTutorialStore } = require('../../tutorial/tutorialStore');
const { loadTutorial, saveTutorial, tutorialStorageKey } = require('../../tutorial/tutorialStorage');
const { TUTORIAL_STEPS } = require('../../tutorial/tutorialSteps');

const NUMBERS = { calories: 1789, protein_g: 150, carbs_g: 185, fat_g: 50 };
const app = () => <QueryClientProvider client={queryClient}><NavigationContainer><ClientNavigator /></NavigationContainer></QueryClientProvider>;
/** PersistedQueryCacheGate puts the saved query cache back before the navigator mounts. */
const cachedTargets = () => queryClient.setQueryData(['macros', 'me', 'current'], { ...TARGET }, { updatedAt: Date.now() - 60 * 60 * 1000 });
const line = () => String(screen.getByTestId('tutorial-line').props.children);

beforeEach(async () => {
  await AsyncStorage.clear();
  __resetTutorialStoreForTests();
  queryClient.clear();
  mockOnline = true;
  mockUser = MAYA; mockUserHeld = null; mockOnboarding = null; mockTarget = { ...TARGET };
});
afterEach(async () => { await cleanup(); queryClient.clear(); });

const wait = (ms = 300) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const save = (id: string, gate: number, payload: unknown, uid = 'u1') => {
  const stepIndex = TUTORIAL_STEPS.findIndex((s: { id: string }) => s.id === id);
  return saveTutorial(uid, { state: { version: 3, status: 'active', stepIndex, gateIndex: gate,
    outcomes: Object.fromEntries(TUTORIAL_STEPS.slice(0, stepIndex).map((s: { id: string }) => [s.id, 'done'])),
    startedAt: '2026-12-17T09:00:00.000Z', completedAt: null, updatedAt: '2026-12-17T09:05:00.000Z' }, payload });
};
const MAYAS = { macros: NUMBERS, program: { id: 'p1', name: 'Foundations', why: [] }, spaces: [], coach: { id: 'c1', display_name: 'Sam' } };
const ANA = { ...MAYA, id: 'u2', name: 'Ana Silva', firstName: 'Ana', coach_id: 'c2' };
const ANAS = { macros: { calories: 2222, protein_g: 111, carbs_g: 222, fat_g: 66 }, program: { id: 'p2', name: 'Second Plan', why: [] }, spaces: [], coach: { id: 'c2', display_name: 'Kim' } };
/** What authActions signOut does to memory: the stores it lists, the query cache, then the signed-in screens go. */
const signOut = async (unmount: () => void) => { await act(async () => resetUserScopedStores()); await unmount(); queryClient.clear(); };

describe('two people on one phone, the app never closed in between', () => {
  // The numbers wait in the store under nobody's name until a saved tour is read (m#1102).
  it('the first person signed out before the saved tour was read: the second person never sees the first numbers', async () => {
    await save('macros', 0, MAYAS);
    await save('macros', 0, null, 'u2');
    cachedTargets();
    const read = AsyncStorage.getItem;
    let answer = () => {};
    const slow = new Promise<void>((r) => { answer = r; });
    const spy = jest.spyOn(AsyncStorage, 'getItem').mockImplementation(async (key: string) => {
      if (key === tutorialStorageKey('u1')) await slow; // the phone does not answer this one read
      return read.call(AsyncStorage, key);
    });
    try {
      const { unmount } = await render(app());
      await wait(50);
      await signOut(unmount);
      mockOnline = false;
      mockUser = ANA;
      await render(app());
      await wait();
      expect(useTutorialStore.getState().userId).toBe('u2');
      expect(useTutorialStore.getState().liveMacros).toBeNull();
      expect(line()).toMatch(/^Your daily numbers live on Home\./);
    } finally { spy.mockRestore(); await act(async () => answer()); }
  });

  it('the second person signs up: the first person keeps own numbers, plan and coach', async () => {
    await save('plan', 0, MAYAS);
    const { unmount } = await render(app());
    await wait();
    await signOut(unmount);
    mockUser = ANA; mockTarget = null; mockOnboarding = { completed: true, result: ANAS };
    await act(async () => { startClientTutorial(ANAS); }); // ConsultationFlow finish, before Home is open
    const second = await render(app());
    await wait();
    expect(line()).toMatch(/^Welcome, Ana\. I am Roman\. I work with Kim/);
    await signOut(second.unmount);
    mockUser = MAYA; mockOnline = false;
    await render(app());
    await wait();
    expect({ saved: (await loadTutorial('u1'))?.payload?.coach?.display_name, line: line() })
      .toEqual({ saved: 'Sam', line: 'This is Train. Sam assigned you Foundations. Tap Train to see it.' });
  });

  it('before the second person is known, the card does not show the first person', async () => {
    await save('macros', 1, MAYAS);
    const { unmount } = await render(app());
    await wait();
    await signOut(unmount);
    let known = () => {};
    mockUserHeld = new Promise<void>((r) => { known = r; });
    mockUser = ANA;
    await render(app());
    expect(screen.queryByText(/1,789|Sam/)).toBeNull();
    await act(async () => known());
  });

  it('the same person signs out and in again: the tour stands where it was, with own numbers, plan and coach', async () => {
    await save('plan', 0, MAYAS);
    const { unmount } = await render(app());
    await wait();
    const before = { line: line(), saved: await loadTutorial('u1') };
    expect(before.line).toBe('This is Train. Sam assigned you Foundations. Tap Train to see it.');
    await signOut(unmount);
    mockOnline = false;
    await render(app());
    await wait();
    expect({ line: line(), saved: await loadTutorial('u1') }).toEqual(before);
  });
});
