/**
 * LS-1109 round 1: the tour through the real signOut() (its own order: saved keys, stores, query cache, then 'logout'),
 * with the real useCurrentUser, user cache, tour host, store and saved tour. The signed-in screens stay until 'logout'.
 * Red at the PR head: the three cases named LS-1109 C1 and C2 (none is new in the PR). The others are green.
 */
import * as fs from 'fs';
import * as path from 'path';
import React, { useEffect, useState } from 'react';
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
jest.mock('../../offline/sync/sync-engine', () => ({
  deleteWorkoutLogsForUser: jest.fn(async () => 0), countQueuedWorkouts: jest.fn(async () => 0), pushQueuedWorkouts: jest.fn(async () => undefined),
}));
const T = (n: number) => ({ id: 't1', calories_kcal: n, protein_g: 150, carbs_g: 185, fats_g: 50 });
let mockOnline = true;
let mockTarget: unknown = null;
let mockOnboarding: unknown = null;
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: { get: async (url: string) => {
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
const { signOut } = require('../../services/authActions');
const { noteDeletionState } = require('../../services/deletionSchedule');
const { queryClient } = require('../../services/queryClient');
const { authEvents } = require('../../utils/authEvents');
const { setUserCache } = require('../../lib/userCache');
const { __resetTutorialStoreForTests, setTutorialRoute, startClientTutorial, useTutorialStore } = require('../../tutorial/tutorialStore');
const { loadTutorial, saveTutorial, tutorialStorageKey } = require('../../tutorial/tutorialStorage');
const { TUTORIAL_STEPS } = require('../../tutorial/tutorialSteps');
const { __resetMacroDisplayStoreForTests, hydrateMacroDisplay, macroDisplayStorageKey, useMacroDisplayStore } = require('../../macros/macroDisplayStore');

const MAYA = { id: 'u1', role: 'client', name: 'Maya Hart', firstName: 'Maya', email: 'maya@example.org', coach_id: 'c1', profile: {} };
const ANA = { ...MAYA, id: 'u2', name: 'Ana Silva', firstName: 'Ana', email: 'ana@example.org', coach_id: 'c2' };
const NUMBERS = { calories: 1789, protein_g: 150, carbs_g: 185, fat_g: 50 };
const MAYAS = { macros: NUMBERS, program: { id: 'p1', name: 'Foundations', why: [] }, spaces: [], coach: { id: 'c1', display_name: 'Sam' } };
const ANAS = { macros: { calories: 2222, protein_g: 111, carbs_g: 222, fat_g: 66 }, program: { id: 'p2', name: 'Second Plan', why: [] }, spaces: [], coach: { id: 'c2', display_name: 'Kim' } };

/** RootNavigator in small: the signed-in screens are there from sign-in until 'logout'. */
function Root() {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const out = () => setOn(false);
    const back = () => setOn(true);
    authEvents.on('logout', out); authEvents.on('login', back);
    return () => { authEvents.off('logout', out); authEvents.off('login', back); };
  }, []);
  return <QueryClientProvider client={queryClient}>{on ? <NavigationContainer><ClientNavigator /></NavigationContainer> : <Text>Sign in</Text>}</QueryClientProvider>;
}
const wait = (ms = 300) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const save = (id: string, gate: number, payload: unknown, uid = 'u1', extra: object = {}) => {
  const stepIndex = TUTORIAL_STEPS.findIndex((s: { id: string }) => s.id === id);
  return saveTutorial(uid, { state: { version: 3, status: 'active', stepIndex, gateIndex: gate,
    outcomes: Object.fromEntries(TUTORIAL_STEPS.slice(0, stepIndex).map((s: { id: string }) => [s.id, 'done'])),
    startedAt: '2026-12-17T09:00:00.000Z', completedAt: null, updatedAt: '2026-12-17T09:05:00.000Z', ...extra }, payload });
};
const line = () => String(screen.getByTestId('tutorial-line').props.children);
const signIn = async (user: typeof MAYA) => { await act(async () => { await setUserCache(user); authEvents.emit('login'); }); };
const PLAN = 'This is Train. Sam assigned you Foundations. Tap Train to see it.';

beforeEach(async () => {
  await AsyncStorage.clear();
  __resetTutorialStoreForTests(); __resetMacroDisplayStoreForTests(); noteDeletionState(null); queryClient.clear();
  mockOnline = true; mockTarget = T(1789); mockOnboarding = null;
  await setUserCache(MAYA);
});
afterEach(async () => { await cleanup(); queryClient.clear(); });

describe('the real sign-out, with the tour open', () => {
  it.each([['online', true], ['with no signal', false]])('%s: nothing of the first person is in the store from the reset to the next person, and the saved place stays', async (_l, online) => {
    await save('plan', 0, MAYAS);
    await render(<Root />);
    await wait();
    expect(line()).toBe(PLAN);
    const saved = await AsyncStorage.getItem(tutorialStorageKey('u1'));
    mockOnline = online;
    const after: unknown[] = [];
    let live = false;
    const off = useTutorialStore.subscribe((s: { userId: unknown; payload: unknown; liveMacros: unknown }) => {
      if (s.userId === null) live = true;
      if (live) after.push([s.userId, s.payload, s.liveMacros]);
    });
    await act(async () => { await signOut(); });
    await wait();
    off();
    expect(after.filter((a) => JSON.stringify(a) !== '[null,null,null]')).toEqual([]);
    expect(after.length).toBeGreaterThan(0);
    expect(useTutorialStore.getState()).toMatchObject({ userId: null, payload: null, liveMacros: null, hydrated: false });
    expect(await AsyncStorage.getItem(tutorialStorageKey('u1'))).toBe(saved);
    mockOnline = true; mockTarget = T(2222); mockOnboarding = { completed: true, result: ANAS };
    await signIn(ANA);
    await wait();
    expect(line()).toMatch(/^Welcome, Ana\. I am Roman\. I work with Kim/);
    expect(await AsyncStorage.getItem(tutorialStorageKey('u1'))).toBe(saved);
  });

  it('two sign-outs at once, then the same person back in at once: the place, the plan and the coach are there', async () => {
    await save('plan', 0, MAYAS);
    await render(<Root />);
    await wait();
    await act(async () => { await Promise.all([signOut(), signOut()]); });
    await signIn(MAYA);
    await wait();
    expect(line()).toBe(PLAN);
    expect((await loadTutorial('u1'))?.payload?.coach?.display_name).toBe('Sam');
  });

  it('the first sign-out plain, a second one for a deleted account while it runs: the saved tour goes', async () => {
    await save('plan', 0, MAYAS);
    await save('plan', 0, ANAS, 'u2');
    await render(<Root />);
    await wait();
    await act(async () => { await Promise.all([signOut(), signOut(undefined, { accountDeleted: true })]); });
    await wait();
    expect(await loadTutorial('u1')).toBeNull();
    expect((await loadTutorial('u2'))?.payload?.coach?.display_name).toBe('Kim');
  });

  it.each([
    ['refused by the server', () => undefined, true],
    ['only asked for, not confirmed', () => noteDeletionState('requested'), true],
    ['scheduled, then cancelled', () => { noteDeletionState('confirmed'); noteDeletionState('none'); }, true],
    ['scheduled', () => noteDeletionState('confirmed'), false],
  ])('a deletion %s, then Sign out', async (_l, note, stays) => {
    await save('plan', 0, MAYAS);
    await render(<Root />);
    await wait();
    note();
    await act(async () => { await signOut(); });
    await wait();
    expect((await loadTutorial('u1')) !== null).toBe(stays);
  });

  it('a page change saved in the same moment as the sign-out: a plain one keeps the tour, a deleted account keeps nothing', async () => {
    for (const accountDeleted of [false, true]) {
      await save('plan', 0, MAYAS);
      if (accountDeleted) { await signIn(MAYA); } else { await render(<Root />); }
      await wait();
      expect(useTutorialStore.getState().userId).toBe('u1');
      await act(async () => { setTutorialRoute(['Train']); await signOut(undefined, { accountDeleted }); });
      await wait();
      expect((await loadTutorial('u1')) === null).toBe(accountDeleted);
      expect(useTutorialStore.getState().payload).toBeNull();
    }
  });

  it('a tour saved by an older app (version 2) is still there for the same person', async () => {
    await save('plan', 0, MAYAS, 'u1', { version: 2, status: 'completed' });
    await render(<Root />);
    await wait();
    await act(async () => { await signOut(); });
    await signIn(MAYA);
    await wait();
    expect(useTutorialStore.getState().tutorial.status).toBe('completed');
    expect(screen.queryByTestId('tutorial-line')).toBeNull();
  });
});

describe('what still crosses', () => {
  // hydrateTutorial (tutorialStore.ts:213) writes the store and the saved tour when its read answers, whoever is signed in by then.
  const slowRead = () => {
    const read = AsyncStorage.getItem;
    let answer = () => {};
    const slow = new Promise<void>((r) => { answer = r; });
    const spy = jest.spyOn(AsyncStorage, 'getItem').mockImplementation(async (key: string) => {
      const v = await read.call(AsyncStorage, key);
      if (key === tutorialStorageKey('u1')) await slow;
      return v;
    });
    return { answer: () => act(async () => { answer(); spy.mockRestore(); }), end: () => spy.mockRestore() };
  };

  it('LS-1109 C1: a saved tour read that answers after the second person is in never replaces that person', async () => {
    await save('plan', 0, MAYAS);
    await save('macros', 1, ANAS, 'u2');
    const held = slowRead();
    try {
      await render(<Root />);
      await wait(50);
      await act(async () => { await signOut(); });
      mockTarget = T(2222);
      await signIn(ANA);
      await wait();
      expect(useTutorialStore.getState().userId).toBe('u2');
      await held.answer();
      await wait();
      expect({ userId: useTutorialStore.getState().userId, coach: useTutorialStore.getState().payload?.coach?.display_name }).toEqual({ userId: 'u2', coach: 'Kim' });
    } finally { held.end(); }
  });

  it('LS-1109 C1: a saved tour read that answers after the account is deleted never saves the tour again', async () => {
    await save('plan', 0, MAYAS);
    const held = slowRead();
    try {
      await render(<Root />);
      await wait(50);
      await act(async () => { await signOut(undefined, { accountDeleted: true }); });
      await held.answer();
      await wait();
      expect(await AsyncStorage.getItem(tutorialStorageKey('u1'))).toBeNull();
    } finally { held.end(); }
  });

  // startClientTutorial also reports how many numbers to show; that store is not on the sign-out list.
  it('LS-1109 C2: the second person signs up: the first person keeps all four numbers', async () => {
    await act(async () => { await hydrateMacroDisplay('u1'); }); // Home does this for the signed-in client
    await render(<Root />);
    await wait();
    const before = await AsyncStorage.getItem(macroDisplayStorageKey('u1'));
    await act(async () => { await signOut(); });
    await act(async () => { await setUserCache(ANA); startClientTutorial({ ...ANAS, macro_display_mode: 'simple', simple_until: '2099-01-01T00:00:00.000Z' }); });
    await wait(50);
    expect(await AsyncStorage.getItem(macroDisplayStorageKey('u1'))).toBe(before);
    expect(useMacroDisplayStore.getState().userId).not.toBe('u1');
  });
});
