jest.mock('../../components/tutorial/TutorialHost', () => jest.requireActual('../../components/tutorial/TutorialHost__ls2cure'));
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

describe('skipped on another phone', () => {
  beforeEach(() => { mockAccount.tour = { skipped: true, seen: [] }; });

  it.each(WAYS)('%s: no tour, and none at the next opening', async (_name, setUp) => {
    await setUp();
    await app();
    expect({ card: card(), status: status() }).toEqual({ card: false, status: expect.stringMatching(/^(not_started|paused)$/) });
    expect(useTutorialStore.getState().pendingStart).toBeNull(); // the start sheet waits for nothing (lib/packagePromptGate)
    await close();
    Object.assign(mockAccount, { up: false, reads: [] });
    await app();
    expect({ card: card(), status: status() }).toEqual({ card: false, status: expect.stringMatching(/^(not_started|paused)$/) });
    expect(mockAccount.reads).toEqual(['/users/me/preferences']); // the setup questions are not asked for a tour that is over
  });

  it.each(WAYS.slice(0, 2))('%s, and the read fails: nothing starts; coming back to the front asks again and still nothing starts', async (_name, setUp) => {
    mockAccount.up = false;
    await setUp();
    await app();
    expect({ card: card(), status: status() }).toEqual({ card: false, status: 'not_started' });
    await front();
    expect(card()).toBe(false);
    mockAccount.up = true;
    await front();
    expect({ card: card(), status: status(), known: useTourStore.getState().known }).toEqual({ card: false, status: 'not_started', known: true });
    mockAccount.reads = [];
    await front();
    expect(mockAccount.reads).toEqual([]); // nothing left to ask
  });

  it('a start in the middle of the day does nothing either, and neither does a resume', async () => {
    await saved('paused');
    await app();
    await act(async () => { startClientTutorial(RESULT); dispatchTutorial({ type: 'RESUME' }); });
    expect({ card: card(), status: status() }).toEqual({ card: false, status: 'paused' });
  });
});

// Fix round 1 (LO C1, LS C1): a phone that already knows "not skipped" and hears late of a Skip on another one.
describe('skipped on another phone after this one was told "not skipped"', () => {
  const openHereSkippedThere = async () => {
    await app();
    await press('Begin');
    expect(card()).toBe(true);
    mockAccount.tour = { skipped: true, seen: [] };
  };

  it('the app was only in the background: coming to the front takes the open tour away, after one read', async () => {
    await openHereSkippedThere();
    mockAccount.reads = [];
    await front();
    expect({ card: card(), status: status(), reads: mockAccount.reads }).toEqual({ card: false, status: 'paused', reads: ['/users/me/preferences'] });
    await front();
    expect(mockAccount.reads).toHaveLength(1); // no tour stands open any more: nothing to ask
  });

  it('opened anew with a connection: it ends with no card (LS W3)', async () => {
    await openHereSkippedThere();
    await close();
    await app();
    expect({ card: card(), status: status() }).toEqual({ card: false, status: 'paused' });
  });

  it('opened anew without a connection, which comes back later: gone at the front', async () => {
    await openHereSkippedThere();
    await close();
    mockAccount.up = false;
    await app();
    mockAccount.up = true;
    await front();
    expect(card()).toBe(false);
  });

  it('never started here, and only the read of the settings fails: no tour starts, then or once the answer is there', async () => {
    await askedBefore();
    Object.assign(mockAccount, { tour: { skipped: true, seen: [] }, up: false });
    await app();
    expect({ card: card(), status: status(), waits: useTutorialStore.getState().pendingStart }).toEqual({ card: false, status: 'not_started', waits: { restart: false } });
    mockAccount.up = true;
    await front();
    expect({ card: card(), waits: useTutorialStore.getState().pendingStart }).toEqual({ card: false, waits: null });
  });

  it('the same, and nobody skipped: the waiting start goes on once the answer is there', async () => {
    await askedBefore();
    mockAccount.up = false;
    await app();
    expect(card()).toBe(false);
    mockAccount.up = true;
    await front();
    expect(card()).toBe(true);
  });
});

// Fix round 1 (LO C2): version 0.5 went out with the tour and a Skip that only the phone knew.
describe('a tour of version 0.5, which left no copy on the phone', () => {
  it.each([
    ['skipped', 'paused', { skipped: true }],
    ['seen to its end', 'completed', { seen: ['story'] }],
  ] as const)('%s there: the account is told once, and a new phone starts no tour', async (_name, was, told) => {
    await saved(was);
    await app();
    await front();
    await close();
    await app();
    expect({ card: card(), status: status(), sent: mockAccount.sent }).toEqual({ card: false, status: was, sent: [told] });
    await close();
    await AsyncStorage.clear();
    await app();
    expect({ card: card(), status: status() }).toEqual({ card: false, status: 'not_started' });
  });

  it('still open: it goes on, and nothing is told', async () => {
    await saved('active');
    await app();
    expect({ card: card(), sent: mockAccount.sent }).toEqual({ card: true, sent: [] });
  });

  it('the first opening after the update has no connection: told at the next one', async () => {
    await saved('paused');
    mockAccount.up = false;
    await app();
    await close();
    mockAccount.up = true;
    await app();
    expect({ card: card(), sent: mockAccount.sent }).toEqual({ card: false, sent: [{ skipped: true }] });
  });

  it('told once only: tips brought back on another phone stay, whatever this phone sends afterwards', async () => {
    await saved('paused');
    await app();
    mockAccount.tour = { skipped: false, seen: [] };
    await act(async () => markSeen('home'));
    await settle();
    expect({ sent: mockAccount.sent, account: mockAccount.tour }).toEqual({ sent: [{ skipped: true }, { seen: ['home'] }], account: { skipped: false, seen: ['home'] } });
  });

  it('the account knows the Skip already: asked once, and nothing is told', async () => {
    await saved('paused');
    mockAccount.tour = { skipped: true, seen: [] };
    let answer = () => {};
    mockAccount.held = new Promise<void>((r) => { answer = r; });
    await app();
    await act(async () => answer());
    await settle();
    expect({ reads: mockAccount.reads, sent: mockAccount.sent }).toEqual({ reads: ['/users/me/preferences'], sent: [] });
  });

  it('a saved tour of somebody else says nothing about this person', async () => {
    useTutorialStore.setState({ userId: 'u2', hydrated: true, tutorial: { ...initialTutorialState(), status: 'paused' } });
    useTourStore.setState({ userId: 'u1', known: true, answered: true, fresh: true });
    settleTour();
    expect(useTourStore.getState().skipped).toBe(false);
  });

  it('a paused tour with a copy beside it is not of 0.5: tips brought back on another phone are not taken away again', async () => {
    await saved('paused');
    await askedBefore();
    await app();
    expect({ card: card(), sent: mockAccount.sent, account: mockAccount.tour }).toEqual({ card: false, sent: [], account: { skipped: false, seen: [] } });
  });
});

describe('not skipped: the tour comes as before, once the account has answered', () => {
  it.each(WAYS.slice(0, 2))('%s: nothing before the answer, then the first card, after one read of the settings', async (_name, setUp) => {
    let answer = () => {};
    mockAccount.held = new Promise<void>((r) => { answer = r; });
    await setUp();
    await app();
    expect({ card: card(), waits: useTutorialStore.getState().pendingStart }).toEqual({ card: false, waits: { restart: false } });
    await act(async () => answer());
    await settle();
    expect(String(screen.getByTestId('tutorial-line').props.children)).toMatch(/^Welcome, Maya\. I am Roman\./);
    expect(mockAccount.reads.filter((p) => p === '/users/me/preferences')).toHaveLength(1);
  });

  it('without a connection a start waits, and goes on when the app comes back to the front', async () => {
    mockAccount.up = false;
    startClientTutorial(RESULT);
    await app();
    expect(card()).toBe(false);
    mockAccount.up = true;
    await front();
    expect(card()).toBe(true);
  });

  it('opened again in the middle of the tour, without a connection: it goes on where it was', async () => {
    await app();
    await press('Begin');
    expect(currentStep(useTutorialStore.getState().tutorial)?.id).toBe('plan');
    await close();
    mockAccount.up = false;
    await app();
    expect(card()).toBe(true);
    expect(currentStep(useTutorialStore.getState().tutorial)?.id).toBe('plan');
  });
});

describe('the sheet and the row in Settings', () => {
  it('Skip tips ends it here and on the account, and the sheet says so', async () => {
    await app();
    await press('Skip');
    expect(screen.getByText('Skip the tips?')).toBeTruthy();
    expect(screen.getByText('They will not come back on their own. You can see them again in Settings.')).toBeTruthy();
    await press('Keep going');
    expect({ card: card(), sent: mockAccount.sent }).toEqual({ card: true, sent: [] });
    await press('Skip');
    await press('Skip tips');
    expect({ card: card(), status: status(), sent: mockAccount.sent }).toEqual({ card: false, status: 'paused', sent: [{ skipped: true }] });
  });

  it('closed after the skip was written and before the place in the tour was: it does not come back', async () => {
    await app();
    await press('Skip');
    await press('Skip tips');
    await close();
    await saved('active');
    mockAccount.up = false;
    await app();
    expect({ card: card(), status: status() }).toEqual({ card: false, status: 'paused' });
    expect((await loadTutorial('u1'))?.state.status).toBe('paused');
  });

  it('"Show the tips again" after a skip: from the first card, on Home, and the account forgets the skip', async () => {
    mockAccount.tour = { skipped: true, seen: ['story'] };
    await app();
    await press('Show the tips again');
    expect(mockNavigate).toHaveBeenCalledWith('Home', { screen: 'HomeMain', pop: true });
    expect({ step: currentStep(useTutorialStore.getState().tutorial)?.id, card: card() }).toEqual({ step: 'welcome', card: true });
    expect(mockAccount.tour).toEqual({ skipped: false, seen: [] });
    await press('Begin');
    await press('Show the tips again'); // never dead, in the middle of the tour too
    expect({ step: currentStep(useTutorialStore.getState().tutorial)?.id, notice: useTutorialStore.getState().notice }).toEqual({ step: 'welcome', notice: null });
  });

  it('a finished tour, opened without a connection: the row works at once', async () => {
    await saved('completed');
    await askedBefore();
    mockAccount.up = false;
    await app();
    await press('Show the tips again');
    expect({ card: card(), step: currentStep(useTutorialStore.getState().tutorial)?.id }).toEqual({ card: true, step: 'welcome' });
  });

  it('tapped before the saved tour is read, without a connection: it does not wait for the account', async () => {
    mockAccount.up = false;
    startClientTutorial(null, { restart: true });
    await app();
    expect(card()).toBe(true);
  });

  it('on a new phone, before the account has answered: the tap counts, and the old answer does not end the tour', async () => {
    mockAccount.tour = { skipped: true, seen: [] };
    let answer = () => {};
    mockAccount.held = new Promise<void>((r) => { answer = r; });
    await app();
    await press('Show the tips again');
    expect(card()).toBe(true);
    await act(async () => answer());
    await settle();
    expect({ card: card(), account: mockAccount.tour.skipped }).toEqual({ card: true, account: false });
  });
});

describe('the end of the tour', () => {
  it('is kept on the account as "story", and a phone where it never started does not start it', async () => {
    await app();
    await act(async () => useTutorialStore.setState((s) => ({ tutorial: { ...s.tutorial, stepIndex: TUTORIAL_STEPS.length - 1, gateIndex: 0 } })));
    await press('Got it');
    expect({ status: status(), account: mockAccount.tour }).toEqual({ status: 'completed', account: { skipped: false, seen: ['story'] } });
    await close();
    await AsyncStorage.clear();
    await app();
    expect({ card: card(), status: status() }).toEqual({ card: false, status: 'not_started' });
    await press('Show the tips again');
    expect(card()).toBe(true);
  });
});
