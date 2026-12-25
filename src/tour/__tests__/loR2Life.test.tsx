/** LO round 2, attack on 17e98ad1: the life after version 0.5, a slow line, two people. Throwaway. */
import React from 'react';
import { AppState, Text, type AppStateStatus } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';

jest.mock('../../config/featureFlags', () => ({
  featureFlags: { clientTutorial: true, consultationOnboarding: true, communityTab: true, clientCalendar: true, romanChat: true, clientHomeRings: true },
}));
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 20, bottom: 34, left: 0, right: 0 }),
}));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ getParent: () => ({ navigate: jest.fn() }) }) }));
const mockWho = { user: { id: 'u1', firstName: 'Maya', coach_id: 'c1' } };
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockWho.user }));
jest.mock('../../hooks/useMacros', () => ({ useCurrentMacrosForSelf: () => ({ data: undefined }) }));
jest.mock('../../ui/haptics/haptics.service', () => ({
  HapticService: { selection: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), success: jest.fn(), warning: jest.fn(), error: jest.fn() },
}));
jest.mock('../../tutorial/pushPriming', () => ({ shouldOfferPushPriming: async () => false, answerPushPriming: async () => undefined }));

const RESULT = {
  macros: { calories: 1789, protein_g: 150, carbs_g: 185, fat_g: 50 },
  program: { id: 'p1', name: 'Foundations', days_per_week: 3, weeks: 4, why: [] }, spaces: [], coach: { id: 'c1', display_name: 'Sam' },
};
type T = { skipped: boolean; seen: string[] };
type P = { seen?: string[]; skipped?: true; restart?: true };
const mockServer = {
  tours: {} as Record<string, T>, up: true, patchUp: true, older: false, held: null as Promise<void> | null,
  reads: [] as string[], sent: [] as Array<[string, P]>,
};
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: {
    get: async (path: string) => {
      const id = mockWho.user.id;
      mockServer.reads.push(path);
      if (path === '/me/onboarding') { if (!mockServer.up) throw new Error('Network Error'); return { data: { completed: true, result: RESULT } }; }
      const { up, older } = mockServer;
      await mockServer.held;
      if (!up) throw new Error('Network Error');
      return { data: older ? { units: 'imperial' } : { units: 'imperial', tour: mockServer.tours[id] ?? { skipped: false, seen: [] } } };
    },
    patch: async (_path: string, { tour }: { tour: P }) => {
      const id = mockWho.user.id;
      if (!mockServer.up || !mockServer.patchUp) throw new Error('Network Error');
      if (mockServer.older) return { data: { units: 'imperial' } };
      mockServer.sent.push([id, tour]);
      const before = tour.restart ? { skipped: false, seen: [] } : mockServer.tours[id] ?? { skipped: false, seen: [] };
      mockServer.tours[id] = { skipped: before.skipped || tour.skipped === true, seen: [...new Set([...before.seen, ...(tour.seen ?? [])])] };
      return { data: { units: 'imperial', tour: mockServer.tours[id] } };
    },
  },
}));

import TutorialHost from '../../components/tutorial/TutorialHost';
import ClientTutorialSetting from '../../screens/client/settings/ClientTutorialSetting';
import { initialTutorialState } from '../../tutorial/tutorialMachine';
import { saveTutorial, loadTutorial } from '../../tutorial/tutorialStorage';
import { __resetTutorialStoreForTests, startClientTutorial, useTutorialStore } from '../../tutorial/tutorialStore';
import type { TutorialStatus } from '../../tutorial/types';
import { tourCopyKey, useTourStore } from '../tourStore';

const appState = new Set<(s: AppStateStatus) => void>();
const settle = () => act(async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); });
const front = async () => { await act(async () => { appState.forEach((h) => { h('background'); h('active'); }); }); await settle(); };
const status = () => useTutorialStore.getState().tutorial.status;
const card = () => !!screen.queryByTestId('tutorial-overlay');
const saved05 = (at: TutorialStatus, id = 'u1') => saveTutorial(id, { state: { ...initialTutorialState(), status: at, stepIndex: 1 }, payload: RESULT });
const app = async () => {
  await render(<TutorialHost tabs={['Home', 'WorkoutTab', 'Log']} onNavigate={jest.fn()}><Text>Home</Text><ClientTutorialSetting /></TutorialHost>);
  await settle();
};
const close = async () => { await cleanup(); __resetTutorialStoreForTests(); };
const press = async (label: string) => { await fireEvent.press(screen.getByLabelText(label)); await settle(); };
const skipByHand = async () => { await press('Skip'); await press('Skip tips'); };

beforeEach(async () => {
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
    appState.add(handler as (s: AppStateStatus) => void);
    return { remove: () => appState.delete(handler as (s: AppStateStatus) => void) } as ReturnType<typeof AppState.addEventListener>;
  });
  await close();
  await AsyncStorage.clear();
  mockWho.user = { id: 'u1', firstName: 'Maya', coach_id: 'c1' };
  Object.assign(mockServer, { tours: {}, up: true, patchUp: true, older: false, held: null, reads: [], sent: [] });
});
afterEach(cleanup);

it.each([['paused', { skipped: true, seen: [] }], ['completed', { skipped: false, seen: ['story'] }]] as const)(
  '1 %s in 0.5: a day of openings without a connection, one with, a reinstall, a second phone, and the row each time', async (was, held) => {
    await saved05(was);
    mockServer.up = false;
    for (let i = 0; i < 7; i++) { await app(); expect(card()).toBe(false); await front(); expect(card()).toBe(false); await close(); }
    mockServer.up = true;
    await app();
    expect(card()).toBe(false);
    expect(mockServer.tours.u1).toEqual(held);
    expect(mockServer.sent).toHaveLength(1);
    await close();
    await AsyncStorage.clear(); // a reinstall, or a new phone: first without a connection, then with one
    mockServer.up = false;
    await app(); expect(card()).toBe(false); await close();
    await app(); expect(card()).toBe(false);
    mockServer.up = true;
    await front();
    expect({ card: card(), status: status(), waits: useTutorialStore.getState().pendingStart }).toEqual({ card: false, status: 'not_started', waits: null });
    for (const up of [true, false, true, false]) {
      mockServer.up = up;
      await press('Show the tips again');
      expect({ up, card: card() }).toEqual({ up, card: true });
      await skipByHand();
      expect({ up, card: card() }).toEqual({ up, card: false });
    }
    await close();
    mockServer.up = true;
    await app();
    expect({ card: card(), account: mockServer.tours.u1.skipped }).toEqual({ card: false, account: true });
  });

it('2 skipped in 0.5, the row tapped without a connection, closed and opened with one: the account hears of the restart, never of the old Skip', async () => {
  await saved05('paused');
  mockServer.up = false;
  await app();
  await press('Show the tips again');
  expect(card()).toBe(true);
  mockServer.up = true;
  await front();
  expect({ card: card(), sent: mockServer.sent }).toEqual({ card: true, sent: [['u1', { restart: true }]] });
  await close();
  await app();
  expect({ card: card(), account: mockServer.tours.u1 }).toEqual({ card: true, account: { skipped: false, seen: [] } });
});

it('3 skipped in 0.5: the read answers, the Skip itself does not get through: told at the next opening', async () => {
  await saved05('paused');
  mockServer.patchUp = false;
  await app();
  expect(mockServer.sent).toEqual([]);
  await close();
  mockServer.patchUp = true;
  await app();
  expect({ card: card(), sent: mockServer.sent }).toEqual({ card: false, sent: [['u1', { skipped: true }]] });
});

it('4 skipped in 0.5, an older server for three openings, then the new one: told once', async () => {
  await saved05('paused');
  mockServer.older = true;
  for (let i = 0; i < 3; i++) { await app(); expect(card()).toBe(false); await close(); }
  mockServer.older = false;
  await app();
  await front();
  await close();
  await app();
  expect(mockServer.sent).toEqual([['u1', { skipped: true }]]);
});

it('5 two people on one phone: A skipped in 0.5 and signs out before the answer; B is new; A comes back', async () => {
  await saved05('paused', 'u1');
  let answer = () => {};
  mockServer.held = new Promise<void>((r) => { answer = r; });
  await app();
  await close(); // the sign-out empties both stores, the phone keeps A's saved tour
  mockWho.user = { id: 'u2', firstName: 'Ben', coach_id: 'c1' };
  await app();
  await act(async () => answer());
  mockServer.held = null;
  await settle();
  expect({ card: card(), sent: mockServer.sent }).toEqual({ card: true, sent: [] });
  await close();
  mockWho.user = { id: 'u1', firstName: 'Maya', coach_id: 'c1' };
  await app();
  expect({ card: card(), sent: mockServer.sent }).toEqual({ card: false, sent: [['u1', { skipped: true }]] });
});

it('6 half way in 0.5, then skipped without a connection before the account ever answered: told later', async () => {
  await saved05('active');
  mockServer.up = false;
  await app();
  expect(card()).toBe(true);
  await skipByHand();
  expect(card()).toBe(false);
  await close();
  mockServer.up = true;
  await app();
  expect({ card: card(), sent: mockServer.sent }).toEqual({ card: false, sent: [['u1', { skipped: true }]] });
});

describe('a new client on a slow line', () => {
  it.each([['by itself', () => undefined], ['handed over by the setup questions', () => { startClientTutorial(RESULT); }]])(
    '7 %s: nothing before the answer, two returns to the front ask nothing twice, then the first card with the numbers', async (_n, begin) => {
      let answer = () => {};
      mockServer.held = new Promise<void>((r) => { answer = r; });
      begin();
      await app();
      await front();
      await front();
      expect({ card: card(), status: status(), waits: useTutorialStore.getState().pendingStart, reads: mockServer.reads.filter((p) => p !== '/me/onboarding') })
        .toEqual({ card: false, status: 'not_started', waits: { restart: false }, reads: ['/users/me/preferences'] });
      await act(async () => answer());
      await settle();
      expect({ card: card(), status: status(), macros: useTutorialStore.getState().payload?.macros?.calories }).toEqual({ card: true, status: 'active', macros: 1789 });
    });

  it('8 closed before the answer: the start is not lost, the next opening has it', async () => {
    mockServer.held = new Promise<void>(() => undefined);
    startClientTutorial(RESULT);
    await app();
    await close();
    expect((await loadTutorial('u1'))?.payload?.macros?.calories).toBe(1789);
    mockServer.held = null;
    await app();
    expect(card()).toBe(true);
  });
});

it('9 a deleted account signs out while the page still stands: skipped on another phone, never started here', async () => {
  mockServer.tours.u1 = { skipped: true, seen: [] };
  await app();
  expect(card()).toBe(false);
  // authActions.ts:597, the one new line; the tour's own store is emptied only later in the same sign-out
  await act(async () => { useTourStore.setState(useTourStore.getInitialState(), true); });
  await settle();
  const left = await loadTutorial('u1');
  expect({ card: card(), status: status(), saved: left?.state.status }).toEqual({ card: false, status: 'not_started', saved: 'not_started' });
});

it('10 a deleted account: the app comes to the front in the middle of the sign-out', async () => {
  await app();
  await act(async () => { useTourStore.setState(useTourStore.getInitialState(), true); });
  await AsyncStorage.removeItem(tourCopyKey('u1'));
  await front();
  expect(await AsyncStorage.getItem(tourCopyKey('u1'))).toBeNull();
});
