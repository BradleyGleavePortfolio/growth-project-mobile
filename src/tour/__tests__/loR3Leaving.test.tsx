/**
 * LO lens, round 3 (attack, never merge): the real sign-out with the real host on the screen, for seven kinds of a
 * person, with the answers landing and the app coming to the front at every step of it. Leaving for good and ordinary.
 */
import React from 'react';
import { AppState, Text, type AppStateStatus } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, render, screen } from '@testing-library/react-native';

jest.mock('../../config/featureFlags', () => {
  const real = jest.requireActual('../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, clientTutorial: true, consultationOnboarding: true, romanChat: true, clientHomeRings: true } };
});
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 20, bottom: 34, left: 0, right: 0 }),
}));
type Who = { id: string; firstName: string; coach_id: string } | null;
const mockWho = { now: null as Who, subs: new Set<() => void>() };
const setWho = (w: Who) => { mockWho.now = w; mockWho.subs.forEach((f) => f()); };
jest.mock('../../hooks/useCurrentUser', () => ({
  useCurrentUser: () => jest.requireActual('react').useSyncExternalStore(
    (f: () => void) => { mockWho.subs.add(f); return () => mockWho.subs.delete(f); }, () => mockWho.now),
}));
jest.mock('../../hooks/useMacros', () => ({ useCurrentMacrosForSelf: () => ({ data: undefined }) }));
jest.mock('../../ui/haptics/haptics.service', () => ({
  setHapticsEnabled: jest.fn(),
  HapticService: { selection: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), success: jest.fn(), warning: jest.fn(), error: jest.fn() },
}));
jest.mock('../../tutorial/pushPriming', () => ({ shouldOfferPushPriming: async () => false, answerPushPriming: async () => undefined }));

type T = { skipped: boolean; seen: string[] };
const RESULT = {
  macros: { calories: 1789, protein_g: 150, carbs_g: 185, fat_g: 50 },
  program: { id: 'p1', name: 'Foundations', days_per_week: 3, weeks: 4, why: [] }, spaces: [], coach: { id: 'c1', display_name: 'Coachname' },
};
const mockNet = {
  asked: [] as string[], tour: {} as Record<string, T>, completed: {} as Record<string, boolean>,
  offline: false, holdSetup: null as Promise<void> | null, holdTour: null as Promise<void> | null, onPush: null as null | (() => Promise<void>), released: false,
};
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: {
    get: async (path: string) => {
      const id = mockWho.now?.id ?? 'nobody';
      mockNet.asked.push(`GET ${path} ${id}`);
      if (path === '/me/onboarding') {
        await mockNet.holdSetup;
        if (mockNet.offline) throw new Error('no connection');
        return { data: mockNet.completed[id] ? { completed: true, result: RESULT } : { completed: false } };
      }
      await mockNet.holdTour;
      if (mockNet.offline) throw new Error('no connection');
      return { data: { tour: mockNet.tour[id] ?? { skipped: false, seen: [] } } };
    },
    patch: async (path: string, body: { tour: { restart?: boolean; skipped?: boolean; seen?: string[] } }) => {
      const id = mockWho.now?.id ?? 'nobody';
      mockNet.asked.push(`PATCH ${JSON.stringify(body.tour)} ${id}`);
      await mockNet.holdTour;
      if (mockNet.offline) throw new Error('no connection');
      const was = body.tour.restart ? { skipped: false, seen: [] } : mockNet.tour[id] ?? { skipped: false, seen: [] };
      mockNet.tour[id] = { skipped: was.skipped || !!body.tour.skipped, seen: [...new Set([...was.seen, ...(body.tour.seen ?? [])])] };
      return { data: { tour: mockNet.tour[id] } };
    },
  },
  usersApi: { updatePushToken: jest.fn(async () => { await mockNet.onPush?.(); return { data: {} }; }) },
  profileApi: { get: jest.fn(async () => ({ data: {} })), update: jest.fn(async () => ({ data: {} })) },
}));
jest.mock('../../services/messageOutbox', () => {
  const real = jest.requireActual('../../services/messageOutbox');
  return { ...real, releaseOutbox: () => { mockNet.released = true; real.releaseOutbox(); } };
});
jest.mock('../../services/sentry', () => ({ setSentryUser: jest.fn() }));
jest.mock('../../lib/analytics', () => ({ reset: jest.fn(), track: jest.fn() }));
jest.mock('../../lib/userCache', () => ({
  readUserCacheSync: jest.fn(() => ({ id: 'person-A' })), readUserCache: jest.fn(async () => ({ id: 'person-A' })),
  clearUserCache: jest.fn(async () => undefined), patchUserCache: jest.fn(async () => undefined),
}));
jest.mock('../../offline/sync/sync-engine', () => ({
  countQueuedWorkouts: jest.fn(async () => 0), deleteWorkoutLogsForUser: jest.fn(async () => 0), pushQueuedWorkouts: jest.fn(async () => undefined),
}));
jest.mock('../../storage/mmkv', () => {
  const store = { getAllKeys: jest.fn(async () => []), delete: jest.fn(async () => undefined), getString: () => undefined };
  return { clearAllStorage: jest.fn(async () => undefined), prefsStorage: store, cacheStorage: store };
});
jest.mock('../../db/fastingDb', () => ({
  getActiveFast: jest.fn(async () => null), getFastingHistory: jest.fn(async () => []), startFast: jest.fn(async () => undefined), endFast: jest.fn(async () => undefined),
}));

import TutorialHost from '../../components/tutorial/TutorialHost';
import { signOut } from '../../services/authActions';
import { noteDeletionState } from '../../services/deletionSchedule';
import { authEvents } from '../../utils/authEvents';
import { tutorialStorageKey } from '../../tutorial/tutorialStorage';
import { __resetTutorialStoreForTests, dispatchTutorial, startClientTutorial, useTutorialStore } from '../../tutorial/tutorialStore';
import { restartTour, skipTour, tourCopyKey, useTourStore } from '../tourStore';

const A = { id: 'person-A', firstName: 'Maya', coach_id: 'c1' };
const B = { id: 'person-B', firstName: 'Noor', coach_id: 'c2' };
const appState = new Set<(s: AppStateStatus) => void>();
const front = () => [...appState].forEach((h) => { h('background'); h('active'); });
const ticks = async (n = 5) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
const status = () => useTutorialStore.getState().tutorial.status;
const drawn = () => !!screen.queryByTestId('tutorial-overlay');
let view: Awaited<ReturnType<typeof render>> | null = null;
const open = async (who: Who) => {
  mockWho.now = who;
  view = await render(<TutorialHost tabs={['Home', 'WorkoutTab', 'Log']} onNavigate={jest.fn()}><Text>Home</Text></TutorialHost>);
  await act(ticks);
};
const close = async () => { await view?.unmount(); view = null; __resetTutorialStoreForTests(); };
let letGo: Array<() => void> = [];
const held = () => new Promise<void>((r) => { letGo.push(r); });
const answer = () => { letGo.forEach((f) => f()); letGo = []; mockNet.holdSetup = null; mockNet.holdTour = null; };

const onLogout = () => { setWho(null); };
beforeEach(async () => {
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
    appState.add(handler as (s: AppStateStatus) => void);
    return { remove: () => appState.delete(handler as (s: AppStateStatus) => void) } as ReturnType<typeof AppState.addEventListener>;
  });
  __resetTutorialStoreForTests();
  await AsyncStorage.clear();
  answer();
  Object.assign(mockNet, { asked: [], tour: {}, completed: { 'person-A': true }, offline: false, onPush: null });
  noteDeletionState('none');
  authEvents.on('logout', onLogout);
});
afterEach(async () => { authEvents.off('logout', onLogout); await cleanup(); answer(); });

/** Each brings one kind of person to the moment before the tap on Sign out, with an answer still on its way. */
const KINDS: Record<string, { over: boolean; begin: () => Promise<void> }> = {
  'skipped on another phone': { over: true, begin: async () => {
    mockNet.tour['person-A'] = { skipped: true, seen: [] }; mockNet.holdSetup = held(); await open(A);
    expect([status(), useTourStore.getState().skipped]).toEqual(['not_started', true]);
  } },
  'finished on another phone': { over: true, begin: async () => {
    mockNet.tour['person-A'] = { skipped: false, seen: ['story'] }; mockNet.holdSetup = held(); await open(A);
    expect([status(), useTourStore.getState().seen]).toEqual(['not_started', ['story']]);
  } },
  'half way, a question on its way': { over: false, begin: async () => {
    await open(A); expect(status()).toBe('active'); expect(drawn()).toBe(true);
    mockNet.holdTour = held(); await act(async () => { front(); await ticks(); });
  } },
  'half way without the numbers, they are on their way': { over: false, begin: async () => {
    await open(A); await close();
    const saved = JSON.parse((await AsyncStorage.getItem(tutorialStorageKey('person-A')))!);
    await AsyncStorage.setItem(tutorialStorageKey('person-A'), JSON.stringify({ ...saved, payload: null }));
    mockNet.holdSetup = held(); await open(A); expect(status()).toBe('active'); expect(useTutorialStore.getState().payload).toBeNull();
  } },
  'skipped here, the message on its way': { over: true, begin: async () => {
    await open(A); mockNet.holdTour = held();
    await act(async () => { dispatchTutorial({ type: 'PAUSE' }); skipTour(); await ticks(); });
  } },
  'skipped here without a connection': { over: true, begin: async () => {
    await open(A); mockNet.offline = true;
    await act(async () => { dispatchTutorial({ type: 'PAUSE' }); skipTour(); await ticks(); });
    expect(useTourStore.getState().unsent.skipped).toBe(true);
  } },
  'new, the start waits for the account': { over: false, begin: async () => {
    mockNet.holdTour = held(); await open(A);
    expect([status(), !!useTutorialStore.getState().pendingStart]).toEqual(['not_started', true]);
  } },
};
const EVENTS: Record<string, () => void> = {
  'the answers land': answer, 'the app comes to the front': front, 'both': () => { answer(); front(); }, 'front, then the answers': () => { front(); answer(); },
};
const STEPS = ['push token', 'keys read', 'keys gone', 'logout'] as const;

/** The real sign-out; `event` happens at `step`. What is on the screen, asked and left is read from the emptying on. */
async function leave(step: typeof STEPS[number], event: () => void, how: 'deleted' | 'scheduled' | 'ordinary', gone: () => void = () => undefined) {
  const seen = { drawn: false, started: false }; let watching = false; let askedAt = 0;
  const look = () => { if (watching) seen.started = seen.started || status() === 'active'; };
  const happen = async (at: typeof STEPS[number]) => { if (at === step) event(); await ticks(); look(); if (watching) seen.drawn = seen.drawn || drawn(); };
  const remove = AsyncStorage.removeMany.bind(AsyncStorage); const all = AsyncStorage.getAllKeys.bind(AsyncStorage);
  mockNet.onPush = () => happen('push token');
  let first = true; mockNet.released = false; // the health part reads the keys earlier; the emptying stands right after releaseOutbox
  const spyAll = jest.spyOn(AsyncStorage, 'getAllKeys').mockImplementation(async () => {
    if (first && mockNet.released) { first = false; watching = how !== 'ordinary'; askedAt = mockNet.asked.length; await happen('keys read'); }
    return all();
  });
  const spyRemove = jest.spyOn(AsyncStorage, 'removeMany').mockImplementation(async (keys: string[]) => {
    await remove(keys); if (keys.includes('onboarding_complete')) { gone(); await happen('keys gone'); }
  });
  const onOut = () => { if (step === 'logout') event(); };
  authEvents.on('logout', onOut);
  const stop = useTutorialStore.subscribe(look);
  if (how === 'scheduled') noteDeletionState('confirmed');
  await act(async () => { await signOut('person-A', how === 'deleted' ? { accountDeleted: true } : {}); });
  expect(first).toBe(false);
  await act(ticks); answer(); await act(ticks); look();
  stop(); authEvents.off('logout', onOut); spyAll.mockRestore(); spyRemove.mockRestore(); mockNet.onPush = null;
  const keys = await AsyncStorage.getAllKeys(); const text = JSON.stringify(await Promise.all(keys.map((k) => AsyncStorage.getItem(k))));
  return {
    ...seen, asked: mockNet.asked.slice(askedAt),
    keys: keys.filter((k) => k.includes('person-A')).sort(), words: ['Foundations', 'Coachname', '1789'].filter((w) => text.includes(w)),
    stores: useTutorialStore.getState().userId ?? useTourStore.getState().userId, payload: useTutorialStore.getState().payload,
  };
}

const table = Object.keys(KINDS).flatMap((kind) => STEPS.flatMap((step) => Object.keys(EVENTS).map((event) => [kind, step, event] as const)));

describe('an account that leaves for good', () => {
  it.each(table)('%s; at "%s" %s: nothing drawn, started, asked or left', async (kind, step, event) => {
    await KINDS[kind].begin();
    expect(await leave(step, EVENTS[event], table.findIndex((t) => t[0] === kind && t[1] === step && t[2] === event) % 2 ? 'scheduled' : 'deleted'))
      .toEqual({ drawn: false, started: false, asked: [], keys: [], words: [], stores: null, payload: null });
  });
});

describe('an ordinary sign-out', () => {
  it.each(table)('%s; at "%s" %s: the place and the copy stay, the next person sees nothing, the same one goes on', async (kind, step, event) => {
    await KINDS[kind].begin();
    const before = status();
    const end = await leave(step, EVENTS[event], 'ordinary');
    expect([end.stores, end.payload]).toEqual([null, null]);
    expect(end.keys).toEqual(expect.arrayContaining([tutorialStorageKey('person-A'), tourCopyKey('person-A')].filter((k) => kind !== 'new, the start waits for the account' || k !== tourCopyKey('person-A'))));
    await close(); mockNet.offline = false; mockNet.asked = [];
    await open(B);
    expect({ s: status(), skipped: useTourStore.getState().skipped, payload: useTutorialStore.getState().payload, drawn: drawn() }).toEqual({ s: 'not_started', skipped: false, payload: null, drawn: false });
    expect(mockNet.asked.filter((a) => a.startsWith('PATCH'))).toEqual([]);
    await close();
    await open(A);
    if (KINDS[kind].over) { expect(drawn()).toBe(false); expect(status()).toBe(before); } else expect(drawn()).toBe(true);
    if (kind.startsWith('skipped')) expect(mockNet.tour['person-A'].skipped).toBe(true);
  });
});

describe('the life of a person around it', () => {
  it('skipped, deletion scheduled, signed out, signed in again without a connection, then with one: no tour; the row brings it back each time', async () => {
    await KINDS['skipped here, the message on its way'].begin(); answer(); await act(ticks);
    await leave('keys gone', front, 'scheduled'); await close(); noteDeletionState('none');
    mockNet.offline = true; await open(A); expect(drawn()).toBe(false);
    await act(async () => { front(); await ticks(); }); expect(drawn()).toBe(false);
    mockNet.offline = false; await act(async () => { front(); await ticks(); }); expect([drawn(), useTourStore.getState().skipped]).toEqual([false, true]);
    for (const offline of [true, false, true]) {
      mockNet.offline = offline;
      await act(async () => { restartTour(); startClientTutorial(null, { restart: true }); await ticks(); }); expect(drawn()).toBe(true);
      await act(async () => { dispatchTutorial({ type: 'PAUSE' }); skipTour(); await ticks(); }); expect(drawn()).toBe(false);
    }
    mockNet.offline = false; await act(async () => { front(); await ticks(); });
    expect([drawn(), mockNet.tour['person-A'].skipped]).toEqual([false, true]);
  });

  it('the tap on the row in the middle of the sign-out starts nothing for the next person', async () => {
    await KINDS['skipped on another phone'].begin();
    const end = await leave('keys read', () => { restartTour(); startClientTutorial(null, { restart: true }); }, 'deleted');
    expect(end).toEqual({ drawn: false, started: false, asked: [], keys: [], words: [], stores: null, payload: null });
    await close(); await open(B); expect([status(), drawn()]).toEqual(['not_started', false]);
  });

  // A change of the name or the coach reads the saved tour anew (TutorialHost, hydrateTutorial). In that same moment it finds nobody.
  it.each([['at once', false], ['after the keys are gone', true]] as const)('GAP? the name changes right after the emptying, the numbers come %s', async (_when, late) => {
    await KINDS['skipped on another phone'].begin(); answer();
    if (late) mockNet.holdSetup = held();
    const end = await leave('keys read', () => setWho({ ...A, firstName: 'Maia' }), 'deleted', answer);
    expect(end).toEqual({ drawn: false, started: false, asked: [], keys: [], words: [], stores: null, payload: null });
  });
});
