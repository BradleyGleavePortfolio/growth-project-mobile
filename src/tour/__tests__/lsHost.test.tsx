/** LS attack: the real host, card, sheet, row, stores and the start sheet's gate, opening after opening. */
import React from 'react';
import { AppState, Platform, Text, type AppStateStatus } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';

jest.mock('../../config/featureFlags', () => {
  const actual = jest.requireActual('../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, clientTutorial: true, consultationOnboarding: true, communityTab: true, clientCalendar: true, romanChat: true, clientHomeRings: true } };
});
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 20, bottom: 34, left: 0, right: 0 }),
}));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ getParent: () => ({ navigate: jest.fn() }) }) }));
const mockUser = { id: 'u1', firstName: 'Maya', coach_id: 'c1' };
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../hooks/useMacros', () => ({ useCurrentMacrosForSelf: () => ({ data: undefined }) }));
jest.mock('../../ui/haptics/haptics.service', () => ({
  HapticService: { selection: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), success: jest.fn(), warning: jest.fn(), error: jest.fn() },
}));
jest.mock('../../tutorial/pushPriming', () => ({ shouldOfferPushPriming: async () => false, answerPushPriming: async () => undefined }));
jest.mock('../../lib/userCache', () => ({ readUserCache: async () => mockUser }));
jest.mock('../../api/clientPaymentsApi', () => ({ clientPaymentsApi: { getEntitlement: async () => ({ ok: true, data: { active: false, entitlement_active: false } }) } }));
jest.mock('../../entitlements/dunning/dunningApi', () => ({ dunningApi: { getStatus: async () => ({ state: 'none' }) } }));
jest.mock('../../api/consultationApi', () => ({ consultationApi: { getState: async () => mockAccount.onboarding } }));

const RESULT = {
  macros: { calories: 1789, protein_g: 150, carbs_g: 185, fat_g: 50 },
  program: { id: 'p1', name: 'Foundations', days_per_week: 3, weeks: 4, why: [] }, spaces: [], coach: { id: 'c1', display_name: 'Sam' },
};
const mockAccount = {
  tour: { skipped: false, seen: [] as string[] }, up: true, older: false, held: null as Promise<void> | null,
  onboarding: null as unknown, onboardingUp: true, log: [] as string[],
};
jest.mock('../../services/api', () => {
  const settings = async (tour?: { seen?: string[]; skipped?: true; restart?: true }) => {
    const { up, held, older } = mockAccount;
    mockAccount.log.push(tour ? JSON.stringify(tour) : 'read');
    if (tour && up && !older) {
      const b = tour.restart ? { skipped: false, seen: [] as string[] } : mockAccount.tour;
      mockAccount.tour = { skipped: b.skipped || tour.skipped === true, seen: [...new Set([...b.seen, ...(tour.seen ?? [])])] };
    }
    const answer = older ? { units: 'imperial' } : { units: 'imperial', tour: { ...mockAccount.tour } };
    await held;
    if (!up) throw new Error('Network Error');
    return { data: answer };
  };
  return {
    __esModule: true,
    default: {
      get: async (path: string) => {
        if (path !== '/me/onboarding') return settings();
        if (!mockAccount.onboardingUp) throw new Error('Network Error');
        return { data: mockAccount.onboarding };
      },
      patch: async (_p: string, body: { tour: { seen?: string[]; skipped?: true; restart?: true } }) => settings(body.tour),
      post: async () => ({ data: {} }),
    },
  };
});

import TutorialHost from '../../components/tutorial/TutorialHost';
import ClientTutorialSetting from '../../screens/client/settings/ClientTutorialSetting';
import { packagePromptDueAtStart } from '../../lib/packagePromptGate';
import { tutorialStorageKey } from '../../tutorial/tutorialStorage';
import { __resetTutorialStoreForTests, startClientTutorial, useTutorialStore } from '../../tutorial/tutorialStore';
import { TUTORIAL_STEPS } from '../../tutorial/tutorialSteps';
import { tourCopyKey, useTourStore } from '../tourStore';

const appState = new Set<(s: AppStateStatus) => void>();
const settle = () => act(async () => { for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0)); });
const front = async () => { await act(async () => { appState.forEach((h) => { h('inactive'); h('background'); h('active'); }); }); await settle(); };
const status = () => useTutorialStore.getState().tutorial.status;
const card = () => !!screen.queryByTestId('tutorial-overlay');
const app = async () => {
  await render(<TutorialHost tabs={['Home', 'WorkoutTab', 'Log']} onNavigate={jest.fn()}><Text>Home</Text><ClientTutorialSetting /></TutorialHost>);
  await settle();
};
const close = async () => { await cleanup(); __resetTutorialStoreForTests(); useTourStore.setState(useTourStore.getInitialState(), true); };
const press = async (label: string) => { await fireEvent.press(screen.getByLabelText(label)); await settle(); };
const skip = async () => { await press('Skip'); await press('Skip tips'); };
const finish = async () => {
  await act(async () => useTutorialStore.setState((s) => ({ tutorial: { ...s.tutorial, stepIndex: TUTORIAL_STEPS.length - 1, gateIndex: 0 } })));
  await press('Got it');
};
const realOS = Platform.OS;
beforeEach(async () => {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'ios' });
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_t, h) => {
    appState.add(h as (s: AppStateStatus) => void);
    return { remove: () => appState.delete(h as (s: AppStateStatus) => void) } as ReturnType<typeof AppState.addEventListener>;
  });
  await close();
  await AsyncStorage.clear();
  Object.assign(mockAccount, { tour: { skipped: false, seen: [] }, up: true, older: false, held: null, onboarding: { completed: true, result: RESULT }, onboardingUp: true, log: [] });
});
afterEach(async () => { await cleanup(); Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS }); });

describe('LS-C a tour that stands open here, skipped on the other phone', () => {
  const openHereSkippedThere = async () => { await app(); await press('Begin'); expect(card()).toBe(true); mockAccount.tour = { skipped: true, seen: [] }; };
  it('W1 back to the front: it goes', async () => { await openHereSkippedThere(); await front(); await front(); expect(card()).toBe(false); });
  it('W2 the next opening, the answer takes its time: nothing is drawn before it', async () => {
    await openHereSkippedThere(); await close();
    let go = () => {}; mockAccount.held = new Promise<void>((r) => { go = r; });
    await app(); const before = card();
    await act(async () => go()); await settle();
    expect({ before, after: card() }).toEqual({ before: false, after: false });
  });
  it('W3 the next opening online ends with no card', async () => { await openHereSkippedThere(); await close(); await app(); expect(card()).toBe(false); });
  it('W4 the next opening without a connection: no card', async () => { await openHereSkippedThere(); await close(); mockAccount.up = false; await app(); expect(card()).toBe(false); });
});

describe('LS-D never started here, the copy is of before the skip', () => {
  const copyOnly = async () => { mockAccount.onboardingUp = false; await app(); expect({ s: status(), k: useTourStore.getState().known }).toEqual({ s: 'not_started', k: true }); await close(); mockAccount.onboardingUp = true; mockAccount.tour = { skipped: true, seen: [] }; };
  it('X1 the settings read fails, the setup read does not: no card', async () => { await copyOnly(); mockAccount.up = false; await app(); expect(card()).toBe(false); });
  it('X2 both answer: no card at the end', async () => { await copyOnly(); await app(); expect(card()).toBe(false); });
});

it('LS-E a request that is dead when the app comes back to the front uses up that attempt', async () => {
  let go = () => {}; mockAccount.held = new Promise<void>((r) => { go = r; }); mockAccount.up = false;
  await app();
  mockAccount.held = null; mockAccount.up = true;
  await front(); // the old request has not failed yet
  await act(async () => go()); await settle();
  expect({ known: useTourStore.getState().known, card: card(), log: mockAccount.log }).toEqual({ known: true, card: true, log: ['read', 'read'] });
});

it('LS-F a skip that fails for ever: one request each time, none in between', async () => {
  await app(); mockAccount.up = false; await skip(); mockAccount.log = [];
  for (let i = 0; i < 10; i++) await front();
  await settle(); await settle();
  expect(mockAccount.log).toEqual(Array(10).fill('{"skipped":true}'));
  for (let i = 0; i < 5; i++) { await close(); await app(); }
  expect(mockAccount.log).toHaveLength(15);
  expect(card()).toBe(false);
});

it('LS-G the row in Settings, tapped five times fast, then Skip: the Skip stays, on the account too', async () => {
  await app();
  await act(async () => { for (let i = 0; i < 5; i++) fireEvent.press(screen.getByLabelText('Show the tips again')); });
  await settle(); await skip();
  expect({ card: card(), tour: mockAccount.tour, n: mockAccount.log.length <= 8 }).toEqual({ card: false, tour: { skipped: true, seen: [] }, n: true });
});

describe('LS-H the start sheet with the packages: at which opening', () => {
  const nothing = async () => undefined;
  const elsewhere = (tour: { skipped: boolean; seen: string[] }) => { mockAccount.tour = tour; };
  const WHO: Array<[string, () => unknown, Array<() => Promise<unknown> | unknown>, boolean]> = [
    ['skips at the first opening', nothing, [skip], true],
    ['finishes it at the first opening', nothing, [finish], true],
    ['skipped elsewhere', () => elsewhere({ skipped: true, seen: [] }), [], true],
    ['saw it elsewhere', () => elsewhere({ skipped: false, seen: ['story'] }), [], true],
    ['saw parts elsewhere, then skips here', () => elsewhere({ skipped: false, seen: ['home'] }), [skip], true],
    ['skipped elsewhere, brought it back elsewhere, skips here', () => elsewhere({ skipped: true, seen: [] }), [() => elsewhere({ skipped: false, seen: [] }), skip], true],
    ['skips, brings it back, skips', nothing, [skip, async () => { await press('Show the tips again'); await skip(); }], true],
    ['skips, brings it back, finishes', nothing, [skip, async () => { await press('Show the tips again'); await finish(); }], true],
    ['the settings cannot be read for three openings, then skipped elsewhere', () => { mockAccount.up = false; }, [nothing, nothing, () => { mockAccount.up = true; elsewhere({ skipped: true, seen: [] }); }], true],
    ['an older server, skips', () => { mockAccount.older = true; }, [skip], true],
    ['an older server for ever, skipped elsewhere: the tour starts as today, then skips', () => { mockAccount.older = true; }, [nothing, skip], true],
    ['"Show me around", skipped elsewhere', () => { startClientTutorial(RESULT); elsewhere({ skipped: true, seen: [] }); }, [], true],
    ['a damaged copy and a damaged tour', async () => { await AsyncStorage.setItem(tourCopyKey('u1'), '{"skipped":1'); await AsyncStorage.setItem(tutorialStorageKey('u1'), '{"state":{"version":9}}'); elsewhere({ skipped: true, seen: [] }); }, [], true],
    ['skips without a connection, for ever without one', nothing, [async () => { mockAccount.up = false; await skip(); }], true],
    ['tour open elsewhere and here, skipped elsewhere', nothing, [() => elsewhere({ skipped: true, seen: [] })], true],
    ['never did the setup questions', () => { mockAccount.onboarding = { completed: false }; }, [], true],
    ['leaves the tour open for ever', nothing, [], false],
    ['the settings can never be read on a new phone', () => { mockAccount.up = false; }, [], false],
  ];
  it.each(WHO)('%s', async (name, before, days, comes) => {
    await before();
    const NOW = Date.parse('2027-01-10T08:00:00Z');
    let at = 0;
    const seenCard: boolean[] = [];
    for (let n = 1; n <= 8 && !at; n++) {
      if (await packagePromptDueAtStart('u1', NOW + n * 25 * 3600 * 1000)) { at = n; break; }
      await app();
      seenCard.push(card());
      await days[n - 1]?.();
      await settle();
      await close();
    }
    console.log(`LSGATE ${name}: opening ${at || 'never in 8'}; card ${JSON.stringify(seenCard)}`);
    expect(at > 0).toBe(comes);
  });
});
