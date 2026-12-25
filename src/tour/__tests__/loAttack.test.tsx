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
  onboarding: null as unknown, onboardingDown: false, sendHeld: null as Promise<void> | null, reads: [] as string[], sent: [] as Array<{ seen?: string[]; skipped?: true; restart?: true }>,
};
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: {
    get: async (path: string) => {
      mockAccount.reads.push(path);
      if (path === '/me/onboarding') { if (mockAccount.onboardingDown) throw new Error('Network Error'); return { data: mockAccount.onboarding }; }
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
      const data = { units: 'imperial', tour: mockAccount.tour };
      await mockAccount.sendHeld;
      return { data };
    },
  },
}));

import TutorialHost from '../../components/tutorial/TutorialHost';
import ClientTutorialSetting from '../../screens/client/settings/ClientTutorialSetting';
import { currentStep, initialTutorialState } from '../../tutorial/tutorialMachine';
import { loadTutorial, saveTutorial } from '../../tutorial/tutorialStorage';
import { __resetTutorialStoreForTests, dispatchTutorial, startClientTutorial, useTutorialStore } from '../../tutorial/tutorialStore';
import { TUTORIAL_STEPS } from '../../tutorial/tutorialSteps';
import type { TutorialStatus } from '../../tutorial/types';
import { tourCopyKey, useTourStore } from '../tourStore';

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
  Object.assign(mockAccount, { tour: { skipped: false, seen: [] }, up: true, held: null, onboarding: { completed: true, result: RESULT }, onboardingDown: false, sendHeld: null, reads: [], sent: [] });
});
afterEach(cleanup);


const copy = (tour: { skipped: boolean; seen: string[] }) => AsyncStorage.setItem(tourCopyKey('u1'), JSON.stringify({ ...tour, unsent: { restart: false, skipped: false, seen: [] } }));
const SETTINGS = '/users/me/preferences';
const as = async (id: string) => { await close(); mockUser.id = id; };

describe('LO: the life of one Skip', () => {
  it('skip without a connection, a week offline, another person in between, back in online, a second phone, a reinstall, then the row in Settings', async () => {
    await app();
    mockAccount.up = false;
    await press('Skip');
    await press('Skip tips');
    for (let day = 0; day < 7; day++) { await close(); await app(); expect({ day, card: card() }).toEqual({ day, card: false }); }
    const a = mockAccount.tour;
    expect(a.skipped).toBe(false);
    // B on the same phone, online: the tour comes for B
    await as('u2');
    Object.assign(mockAccount, { up: true, tour: { skipped: false, seen: [] }, sent: [] });
    await app();
    expect({ card: card(), sent: mockAccount.sent }).toEqual({ card: true, sent: [] });
    // A is back, online: sent once
    await as('u1');
    Object.assign(mockAccount, { tour: a, sent: [] });
    await app();
    await front();
    expect({ card: card(), sent: mockAccount.sent, tour: mockAccount.tour }).toEqual({ card: false, sent: [{ skipped: true }], tour: { skipped: true, seen: [] } });
    // a second phone, or a reinstall; first without a connection, then with one, then the day after
    await close();
    await AsyncStorage.clear();
    mockAccount.up = false;
    await app();
    expect(card()).toBe(false);
    mockAccount.up = true;
    await front();
    expect(card()).toBe(false);
    await close();
    await app();
    expect(card()).toBe(false);
    // the change of mind
    await press('Show the tips again');
    expect({ card: card(), step: currentStep(useTutorialStore.getState().tutorial)?.id, tour: mockAccount.tour }).toEqual({ card: true, step: 'welcome', tour: { skipped: false, seen: [] } });
    // and Skip once more
    await press('Skip');
    await press('Skip tips');
    await close();
    await AsyncStorage.clear();
    await app();
    expect({ card: card(), tour: mockAccount.tour }).toEqual({ card: false, tour: { skipped: true, seen: [] } });
  });

  it('signed out while the Skip is on its way, B signs in: B has no skip, and A has it for good', async () => {
    await app();
    let go = () => {};
    mockAccount.sendHeld = new Promise<void>((r) => { go = r; });
    await press('Skip');
    await press('Skip tips');
    await as('u2');
    Object.assign(mockAccount, { sendHeld: null, tour: { skipped: false, seen: [] }, sent: [] });
    await app();
    await act(async () => go());
    await settle();
    expect({ card: card(), skipped: useTourStore.getState().skipped, sent: mockAccount.sent }).toEqual({ card: true, skipped: false, sent: [] });
    expect(JSON.parse((await AsyncStorage.getItem(tourCopyKey('u2'))) ?? 'null')).toMatchObject({ skipped: false });
    await as('u1');
    mockAccount.up = false;
    await app();
    expect(card()).toBe(false);
  });
  afterEach(() => { mockUser.id = 'u1'; });
});

describe('LO: the tour stands half way on a second phone, and the person taps Skip on the first', () => {
  beforeEach(async () => { await saved('active'); await copy({ skipped: false, seen: [] }); });

  it('F1 the app on the second phone was only put to the back: coming to the front takes the tour away', async () => {
    await app();
    expect(card()).toBe(true);
    mockAccount.tour = { skipped: true, seen: [] };
    mockAccount.reads = [];
    await front();
    expect({ card: card(), asked: mockAccount.reads.includes(SETTINGS) }).toEqual({ card: false, asked: true });
  });

  it('F2 opened without a connection, then the connection is back and the app comes to the front: the tour goes', async () => {
    mockAccount.tour = { skipped: true, seen: [] };
    mockAccount.up = false;
    await app();
    mockAccount.up = true;
    await front();
    expect(card()).toBe(false);
  });

  it('F3 opened with a slow answer: gone once it is there', async () => {
    mockAccount.tour = { skipped: true, seen: [] };
    let go = () => {};
    mockAccount.held = new Promise<void>((r) => { go = r; });
    await app();
    const meanwhile = card();
    await act(async () => go());
    await settle();
    expect({ meanwhile, after: card() }).toEqual({ meanwhile: true, after: false });
  });
});

describe('LO: a second phone that was asked before and never started the tour', () => {
  it('F4 skipped elsewhere since, the settings answer late or not at all: no tour starts by itself', async () => {
    await copy({ skipped: false, seen: [] });
    mockAccount.tour = { skipped: true, seen: [] };
    mockAccount.up = false;
    await app();
    expect({ card: card(), status: status() }).toEqual({ card: false, status: 'not_started' });
  });
});

describe('LO: people of version 0.5, whose phone has a saved tour and no copy', () => {
  it.each(['paused', 'completed'] as const)('F5 %s in 0.5, then the update, then a new phone: no tour starts there', async (was) => {
    await saved(was);
    await app();
    expect(card()).toBe(false);
    await close();
    await AsyncStorage.clear();
    await app();
    expect({ sent: mockAccount.sent.length > 0, card: card() }).toEqual({ sent: true, card: false });
  });
});

it('LO F6 a new client on a new phone, no connection at the first opening; back at the front with one: the tour starts', async () => {
  Object.assign(mockAccount, { up: false, onboardingDown: true });
  await app();
  Object.assign(mockAccount, { up: true, onboardingDown: false });
  await front();
  const atFront = card();
  await close();
  await app();
  expect({ atFront, nextOpening: card() }).toEqual({ atFront: true, nextOpening: true });
});
