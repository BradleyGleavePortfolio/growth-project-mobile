/**
 * TOUR-KEEP-M (owner #203-E165): a skipped tour never shows itself again, by none of the ways in: the tour that
 * starts by itself after the setup questions (TutorialHost), the start those questions hand over (ConsultationFlow),
 * and a tour that still stands open on this phone. The real host, card, sheet, Settings row and stores; only the
 * account's answers are ours.
 */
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
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ getParent: () => ({ navigate: mockNavigate }) }) }));
const mockUser = { id: 'u1', firstName: 'Maya', coach_id: 'c1' };
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../hooks/useMacros', () => ({ useCurrentMacrosForSelf: () => ({ data: undefined }) }));
jest.mock('../../ui/haptics/haptics.service', () => ({
  HapticService: { selection: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), success: jest.fn(), warning: jest.fn(), error: jest.fn() },
}));
jest.mock('../../tutorial/pushPriming', () => ({ shouldOfferPushPriming: async () => false, answerPushPriming: async () => undefined }));

const RESULT = {
  macros: { calories: 1789, protein_g: 150, carbs_g: 185, fat_g: 50 },
  program: { id: 'p1', name: 'Foundations', days_per_week: 3, weeks: 4, why: [] }, spaces: [], coach: { id: 'c1', display_name: 'Sam' },
};
const mockAccount = {
  tour: { skipped: false, seen: [] as string[] }, up: true, held: null as Promise<void> | null,
  onboarding: null as unknown, reads: [] as string[], sent: [] as Array<{ seen?: string[]; skipped?: true; restart?: true }>,
};
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: {
    get: async (path: string) => {
      mockAccount.reads.push(path);
      if (path === '/me/onboarding') return { data: mockAccount.onboarding };
      const { up, held, tour } = mockAccount;
      await held;
      if (!up) throw new Error('Network Error');
      return { data: { units: 'imperial', tour } };
    },
    patch: async (_path: string, { tour }: { tour: { seen?: string[]; skipped?: true; restart?: true } }) => {
      if (!mockAccount.up) throw new Error('Network Error');
      mockAccount.sent.push(tour);
      const before = tour.restart ? { skipped: false, seen: [] } : mockAccount.tour;
      mockAccount.tour = { skipped: before.skipped || tour.skipped === true, seen: [...new Set([...before.seen, ...(tour.seen ?? [])])] };
      return { data: { units: 'imperial', tour: mockAccount.tour } };
    },
  },
}));

import TutorialHost from '../../components/tutorial/TutorialHost';
import ClientTutorialSetting from '../../screens/client/settings/ClientTutorialSetting';
import { currentStep, initialTutorialState } from '../../tutorial/tutorialMachine';
import { loadTutorial, saveTutorial } from '../../tutorial/tutorialStorage';
import { __resetTutorialStoreForTests, dispatchTutorial, settleTour, startClientTutorial, useTutorialStore } from '../../tutorial/tutorialStore';
import { TUTORIAL_STEPS } from '../../tutorial/tutorialSteps';
import type { TutorialStatus } from '../../tutorial/types';
import { markSeen, tourCopyKey, useTourStore } from '../tourStore';

const appState = new Set<(s: AppStateStatus) => void>();
const settle = () => act(async () => { for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0)); });
const front = async () => { await act(async () => { appState.forEach((h) => { h('background'); h('active'); }); }); await settle(); };
const status = () => useTutorialStore.getState().tutorial.status;
const card = () => !!screen.queryByTestId('tutorial-overlay'); // a yes or no: a whole element in a failed comparison takes the test worker down
const saved = (at: TutorialStatus) => saveTutorial('u1', { state: { ...initialTutorialState(), status: at, stepIndex: 1 }, payload: RESULT });
const app = async () => {
  await render(<TutorialHost tabs={['Home', 'WorkoutTab', 'Log']} onNavigate={jest.fn()}><Text>Home</Text><ClientTutorialSetting /></TutorialHost>);
  await settle();
};
/** This phone was asked before: "not skipped" then. */
const askedBefore = () => AsyncStorage.setItem(tourCopyKey('u1'), JSON.stringify({ skipped: false, seen: [], unsent: { restart: false, skipped: false, seen: [] } }));
/** The app is closed: memory is gone, the phone's storage stays. */
const close = async () => {
  await cleanup();
  __resetTutorialStoreForTests();
  useTourStore.setState(useTourStore.getInitialState(), true);
};
const press = async (label: string) => { await fireEvent.press(screen.getByLabelText(label)); await settle(); };

beforeEach(async () => {
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
    appState.add(handler as (s: AppStateStatus) => void);
    return { remove: () => appState.delete(handler as (s: AppStateStatus) => void) } as ReturnType<typeof AppState.addEventListener>;
  });
  mockNavigate.mockClear();
  await close();
  await AsyncStorage.clear();
  Object.assign(mockAccount, { tour: { skipped: false, seen: [] }, up: true, held: null, onboarding: { completed: true, result: RESULT }, reads: [], sent: [] });
});
afterEach(cleanup);

/** The ways in, as each one finds this phone. */
const WAYS: Array<[string, () => Promise<unknown> | void]> = [
  ['a new phone after the setup questions: the tour that starts by itself', () => undefined],
  ['"Show me around" at the end of the setup questions', () => { startClientTutorial(RESULT); }],
  ['the same on a phone where the tour was skipped once', async () => { await saved('paused'); startClientTutorial(RESULT); }],
  ['a tour that still stands open on this phone', () => saved('active')],
];

void WAYS; void markSeen; void settleTour; void loadTutorial; void askedBefore; void dispatchTutorial;
const raw = (state: object) => AsyncStorage.setItem('tgp.clientTutorial.v1:u1', JSON.stringify({ state, payload: null }));
describe('LS round 2, what counts as a tour of version 0.5', () => {
  it.each([
    [1, 'paused', [{ skipped: true }]], [1, 'completed', [{ seen: ['story'] }]], [1, 'active', []], [1, 'not_started', []],
    [2, 'paused', [{ skipped: true }]], [2, 'completed', [{ seen: ['story'] }]], [2, 'active', []],
    [3, 'paused', [{ skipped: true }]], [3, 'completed', [{ seen: ['story'] }]], [3, 'active', []], [3, 'not_started', []], [3, 'strange', []],
  ])('C1 saved as version %i, %s: told %j', async (version, state, told) => {
    await raw({ version, status: state, stepIndex: 0, gateIndex: 0, outcomes: {}, startedAt: null, completedAt: null, updatedAt: null });
    await app();
    await front();
    expect(mockAccount.sent).toEqual(told);
    expect(card()).toBe(told.length === 0); // whoever neither skipped nor finished has the tour
  });
  it('C2 half way in 0.5, finished here after the update: told once, as the end and never as a Skip', async () => {
    await saved('active');
    await app();
    await act(async () => { useTutorialStore.setState({ tutorial: { ...useTutorialStore.getState().tutorial, stepIndex: TUTORIAL_STEPS.length - 1, gateIndex: 0 } }); dispatchTutorial({ type: 'ACK' }); });
    await settle();
    await close();
    await app();
    expect({ sent: mockAccount.sent, card: card(), status: status() }).toEqual({ sent: [{ seen: ['story'] }], card: false, status: 'completed' });
  });
  it('C3 skipped in 0.5; the answer to the message is lost: at most one more, and none after it', async () => {
    await saved('paused');
    mockAccount.up = false;
    await app(); await front(); await front();
    expect(mockAccount.sent).toEqual([]);
    mockAccount.up = true;
    for (let i = 0; i < 4; i++) { await front(); await close(); await app(); }
    expect(mockAccount.sent).toEqual([{ skipped: true }]);
  });
  it('C4 the row tapped before the saved tour of 0.5 is read, the account answers first: the tour comes, and no Skip is told', async () => {
    await saved('paused');
    const read = AsyncStorage.getItem;
    let go = () => {};
    const slow = new Promise<void>((r) => { go = r; });
    const spy = jest.spyOn(AsyncStorage, 'getItem').mockImplementation(async (key: string) => { if (key.startsWith('tgp.clientTutorial')) await slow; return read.call(AsyncStorage, key); });
    await app();
    await press('Show the tips again');
    await act(async () => go());
    await settle();
    spy.mockRestore();
    expect({ card: card(), account: mockAccount.tour }).toEqual({ card: true, account: { skipped: false, seen: [] } });
  });
});
describe('LS round 2, a new client', () => {
  it('C5 the answer takes long, the app goes to the back and comes to the front three times: one read, then one first card', async () => {
    let answer = () => {};
    mockAccount.held = new Promise<void>((r) => { answer = r; });
    startClientTutorial(RESULT);
    await app();
    await front(); await front(); await front();
    expect({ card: card(), reads: mockAccount.reads.filter((p) => p !== '/me/onboarding').length }).toEqual({ card: false, reads: 1 });
    await act(async () => answer());
    await settle();
    expect({ card: card(), step: currentStep(useTutorialStore.getState().tutorial)?.id, waits: useTutorialStore.getState().pendingStart }).toEqual({ card: true, step: 'welcome', waits: null });
  });
  it('C6 closed before the answer, opened twice without a connection, then with one: the first card', async () => {
    mockAccount.held = new Promise<void>(() => undefined);
    startClientTutorial(RESULT);
    await app();
    await close();
    Object.assign(mockAccount, { held: null, up: false });
    await app(); expect(card()).toBe(false);
    await close();
    await app(); expect(card()).toBe(false);
    await close();
    mockAccount.up = true;
    await app();
    expect({ card: card(), step: currentStep(useTutorialStore.getState().tutorial)?.id }).toEqual({ card: true, step: 'welcome' });
  });
  it('C7 a start that waits, then the row, then Skip, then the answer: the old start brings nothing back', async () => {
    let answer = () => {};
    mockAccount.held = new Promise<void>((r) => { answer = r; });
    startClientTutorial(RESULT);
    await app();
    await press('Show the tips again');
    expect(card()).toBe(true);
    await press('Skip');
    await press('Skip tips');
    expect(card()).toBe(false);
    await act(async () => answer());
    await settle();
    expect({ card: card(), waits: useTutorialStore.getState().pendingStart, account: mockAccount.tour }).toEqual({ card: false, waits: null, account: { skipped: true, seen: [] } });
  });
});
