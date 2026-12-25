/**
 * LS round 3 (attack, never merged): the real sign-out with the real host, card, stores, user cache and phone storage.
 * Random walks: how the account signs out (ordinary, deleted, deletion scheduled, deleted while the session is fenced),
 * how the tour stood, and what lands at each storage step of the sign-out. Then the next person, or the same one, comes in.
 */
import React from 'react';
import { AppState, Text, type AppStateStatus } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, render, screen } from '@testing-library/react-native';

jest.setTimeout(240_000);
jest.mock('../../config/featureFlags', () => {
  const real = jest.requireActual('../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, clientTutorial: true, consultationOnboarding: true, romanChat: true, clientHomeRings: true } };
});
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 20, bottom: 34, left: 0, right: 0 }),
}));
const mockMacros = { data: undefined as unknown, subs: new Set<() => void>() };
jest.mock('../../hooks/useMacros', () => {
  const R = jest.requireActual('react');
  const sub = (f: () => void) => { mockMacros.subs.add(f); return () => { mockMacros.subs.delete(f); }; };
  return { useCurrentMacrosForSelf: () => ({ data: R.useSyncExternalStore(sub, () => mockMacros.data) }) };
});
jest.mock('../../ui/haptics/haptics.service', () => ({
  setHapticsEnabled: jest.fn(),
  HapticService: { selection: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), success: jest.fn(), warning: jest.fn(), error: jest.fn() },
}));
jest.mock('../../tutorial/pushPriming', () => ({ shouldOfferPushPriming: async () => false, answerPushPriming: async () => undefined }));

type Account = { tour: { skipped: boolean; seen: string[] }; onboarding: unknown };
type Sent = { seen?: string[]; skipped?: true; restart?: true };
const mockNet = { who: 'person-A', hold: false, pending: [] as Array<(ok: boolean) => void>, calls: [] as string[], accounts: {} as Record<string, Account> };
const mockAnswer = (path: string, data: unknown) => {
  mockNet.calls.push(`${mockNet.who} ${path}`);
  if (!mockNet.hold) return Promise.resolve({ data });
  return new Promise((yes, no) => { mockNet.pending.push((ok) => (ok ? yes({ data }) : no(new Error('Network Error')))); });
};
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: {
    get: (path: string) => {
      const a = mockNet.accounts[mockNet.who];
      return mockAnswer(path, path === '/me/onboarding' ? a.onboarding : { tour: { ...a.tour } });
    },
    patch: (path: string, { tour }: { tour: Sent }) => {
      const a = mockNet.accounts[mockNet.who];
      const before = tour.restart ? { skipped: false, seen: [] } : a.tour;
      a.tour = { skipped: before.skipped || tour.skipped === true, seen: [...new Set([...before.seen, ...(tour.seen ?? [])])] };
      return mockAnswer(`PATCH ${path}`, { tour: { ...a.tour } });
    },
  },
  usersApi: { updatePushToken: jest.fn(async () => ({ data: {} })) },
  profileApi: { get: jest.fn(async () => ({ data: {} })), update: jest.fn(async () => ({ data: {} })) },
}));
jest.mock('../../services/sentry', () => ({ setSentryUser: jest.fn() }));
jest.mock('../../lib/analytics', () => ({ reset: jest.fn(), track: jest.fn() }));
jest.mock('../../offline/sync/sync-engine', () => ({
  countQueuedWorkouts: jest.fn(async () => 0), deleteWorkoutLogsForUser: jest.fn(async () => 0), pushQueuedWorkouts: jest.fn(async () => undefined),
}));
jest.mock('../../db/fastingDb', () => ({
  getActiveFast: jest.fn(async () => null), getFastingHistory: jest.fn(async () => []), startFast: jest.fn(async () => undefined), endFast: jest.fn(async () => undefined),
}));

import TutorialHost from '../../components/tutorial/TutorialHost';
import { patchUserCache, setUserCache } from '../../lib/userCache';
import { signOut } from '../../services/authActions';
import { noteDeletionState } from '../../services/deletionSchedule';
import { holdSessionFence, sessionGeneration } from '../../services/sessionFence';
import { initialTutorialState } from '../../tutorial/tutorialMachine';
import { saveTutorial, tutorialStorageKey } from '../../tutorial/tutorialStorage';
import { __resetTutorialStoreForTests, dispatchTutorial, setTutorialRoute, startClientTutorial, useTutorialStore } from '../../tutorial/tutorialStore';
import type { TutorialStatus } from '../../tutorial/types';
import { restartTour, skipTour, tourCopyKey, useTourStore } from '../tourStore';

const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
const appState = new Set<(s: AppStateStatus) => void>();
const front = () => [...appState].forEach((h) => { h('background'); h('active'); });
const ticks = async (n = 5) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
const card = () => !!screen.queryByTestId('tutorial-overlay');
const plan = (who: string) => ({
  macros: { calories: who === 'person-A' ? 1789 : 2222, protein_g: 150, carbs_g: 185, fat_g: 50 },
  program: { id: 'p1', name: `Plan of ${who}`, days_per_week: 3, weeks: 4, why: [] }, spaces: [], coach: { id: 'c1', display_name: `Coach of ${who}` },
});
const account = (who: string): Account => ({ tour: { skipped: false, seen: [] }, onboarding: { completed: true, result: plan(who) } });
const person = (id: string, coach: string | null) => ({ id, email: `${id}@example.com`, firstName: 'Maya', role: 'student', coach_id: coach ?? undefined });
const saved = (who: string, status: TutorialStatus, stepIndex = 1) => saveTutorial(who, { state: { ...initialTutorialState(), status, stepIndex }, payload: plan(who) });
const copyOf = (who: string, skipped: boolean, seen: string[] = []) =>
  AsyncStorage.setItem(tourCopyKey(who), JSON.stringify({ skipped, seen, unsent: { restart: false, skipped: false, seen: [] } }));
const opened = async (who: string, coach: string | null = 'c1') => {
  mockNet.who = who;
  await setUserCache(person(who, coach) as Parameters<typeof setUserCache>[0]);
  await render(<TutorialHost tabs={['Home', 'WorkoutTab', 'Log']} onNavigate={jest.fn()}><Text>Home</Text></TutorialHost>);
  await act(async () => { await ticks(14); });
};
const keysOf = async (who: string) => (await AsyncStorage.getAllKeys()).filter((k: string) => k === tutorialStorageKey(who) || k === tourCopyKey(who)).sort();

beforeEach(async () => {
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
    appState.add(handler as (s: AppStateStatus) => void);
    return { remove: () => appState.delete(handler as (s: AppStateStatus) => void) } as ReturnType<typeof AppState.addEventListener>;
  });
  await fresh();
});
afterEach(async () => { env.IS_REACT_ACT_ENVIRONMENT = true; await cleanup(); jest.restoreAllMocks(); });
async function fresh() {
  __resetTutorialStoreForTests();
  noteDeletionState(null);
  await AsyncStorage.clear();
  Object.assign(mockNet, { who: 'person-A', hold: false, pending: [], calls: [], accounts: { 'person-A': account('person-A'), 'person-B': account('person-B') } });
  mockMacros.data = undefined;
}

type How = 'ordinary' | 'deleted' | 'scheduled' | 'fenced';
/** The real sign-out outside act(), so React and its effects run by the real scheduler while it goes on. `step` runs at each storage step. */
async function leave(how: How, step: (at: string, gone: boolean) => Promise<void> | void) {
  const seen = { gone: false, ranAfter: false, callsAtGone: 0, last: useTutorialStore.getState(), lastTour: useTourStore.getState(), steps: 0, open: true };
  const empty = useTutorialStore.getInitialState();
  const stop = useTutorialStore.subscribe((s, prev) => {
    if (s === empty && !seen.gone) Object.assign(seen, { gone: true, callsAtGone: mockNet.calls.length, last: prev, lastTour: useTourStore.getState() });
    else if (seen.gone && s.tutorial.status === 'active') seen.ranAfter = true;
  });
  const hook = async (at: string) => {
    if (!seen.open) return;
    seen.steps++;
    await step(at, seen.gone);
    await ticks(3);
    if (seen.gone && card()) seen.ranAfter = true;
  };
  const getAll = AsyncStorage.getAllKeys.bind(AsyncStorage);
  const remove = AsyncStorage.removeMany.bind(AsyncStorage);
  const a = jest.spyOn(AsyncStorage, 'getAllKeys').mockImplementation(async () => { const k = await getAll(); await hook('getAllKeys'); return k; });
  const b = jest.spyOn(AsyncStorage, 'removeMany').mockImplementation(async (keys: string[]) => {
    const main = keys.includes('onboarding_complete');
    if (main) await hook('before the keys go');
    await remove(keys);
    if (main) await hook('the keys are gone');
  });
  env.IS_REACT_ACT_ENVIRONMENT = false;
  try {
    if (how === 'scheduled') noteDeletionState('confirmed');
    const fence = how === 'fenced' ? holdSessionFence(sessionGeneration(), 'signout') : null;
    if (how === 'fenced' && !fence) throw new Error('rig: no fence');
    await signOut(how === 'fenced' ? undefined : 'person-A', { accountDeleted: how === 'deleted' || how === 'fenced', ...(fence && { sessionFence: fence.pass }) });
    fence?.release();
    seen.open = false;
    const callsAfter = mockNet.calls.slice(seen.callsAtGone);
    mockNet.pending.splice(0).forEach((land) => land(true)); // what was still on its way lands now
    await ticks(6);
    return { ...seen, callsAfter: [...callsAfter, ...mockNet.calls.slice(seen.callsAtGone + callsAfter.length)] };
  } finally {
    stop();
    a.mockRestore();
    b.mockRestore();
    env.IS_REACT_ACT_ENVIRONMENT = true;
  }
}

const rng = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const BEGIN = ['new', 'skipped elsewhere', 'half way', 'half way, skipped elsewhere', 'skipped', 'skipped in 0.5', 'finished'] as const;
const tally: Record<string, number> = {};
const count = (k: string) => { tally[k] = (tally[k] ?? 0) + 1; };

async function walk(seed: number, leaving: boolean) {
  await fresh();
  const r = rng(seed * 7919 + 17);
  const pick = <T,>(of: readonly T[]): T => of[Math.floor(r() * of.length)];
  const begin = pick(BEGIN);
  const how: How = leaving ? pick(['deleted', 'scheduled', 'fenced'] as const) : 'ordinary';
  const A = mockNet.accounts['person-A'];
  if (begin === 'skipped elsewhere' || begin === 'half way, skipped elsewhere') A.tour.skipped = true;
  if (begin.startsWith('half way')) { await saved('person-A', 'active'); await copyOf('person-A', false); }
  if (begin === 'skipped') { A.tour.skipped = true; await saved('person-A', 'paused'); await copyOf('person-A', true); }
  if (begin === 'skipped in 0.5') await saved('person-A', 'paused');
  if (begin === 'finished') { A.tour.seen = ['story']; await saved('person-A', 'completed'); await copyOf('person-A', false, ['story']); }
  await saved('person-B', 'active', 2);
  await copyOf('person-B', false);
  const held = r() < 0.6; // the answers of the opening are still on their way when the sign-out begins
  mockNet.hold = held;
  await opened('person-A');
  mockNet.hold = r() < 0.7;
  const said: string[] = [];
  const EVENTS: Array<[string, () => void]> = [
    ['front', front], ['front', front],
    ['land', () => { const i = Math.floor(r() * mockNet.pending.length); mockNet.pending.splice(i, 1)[0]?.(r() > 0.15); }],
    ['land all', () => mockNet.pending.splice(0).forEach((f) => f(true))],
    ['numbers', () => { mockMacros.data = { calories_kcal: 1500 + Math.floor(r() * 500), protein_g: 100, carbs_g: 100, fats_g: 40 }; mockMacros.subs.forEach((f) => f()); }],
    ['row', () => { restartTour(); startClientTutorial(null, { restart: true }); }],
    ['skip', () => { if (useTutorialStore.getState().tutorial.status === 'active') { skipTour(); dispatchTutorial({ type: 'PAUSE' }); } }],
    ...(leaving ? [['route', () => setTutorialRoute([pick(['Home', 'WorkoutTab', 'Log'])])] as [string, () => void]] : []),
  ];
  const end = await leave(how, async (at, gone) => {
    for (let n = Math.floor(r() * 4); n > 0; n--) {
      const [name, run] = pick(EVENTS);
      said.push(`${at}${gone ? '*' : ''}: ${name}`);
      count(`${leaving ? 'leaving' : 'ordinary'} ${gone ? 'after' : 'before'} the emptying: ${name}`);
      run();
      await ticks(1 + Math.floor(r() * 3));
    }
  });
  count(`${how}: ${begin}`);
  const story = `seed ${seed} ${how} ${begin} | ${said.join(' > ')}`;
  await cleanup();
  mockNet.hold = false;
  mockMacros.data = undefined;
  expect({ story, gone: end.gone, a: useTutorialStore.getState() === useTutorialStore.getInitialState(), b: useTourStore.getState().userId }).toEqual({ story, gone: true, a: true, b: null });
  expect(await keysOf('person-B')).toHaveLength(2);
  if (leaving) {
    expect({ story, ran: end.ranAfter, asked: end.callsAfter, left: await keysOf('person-A') }).toEqual({ story, ran: false, asked: [], left: [] });
  }
  if (r() < 0.5) {
    await opened('person-B');
    const s = useTutorialStore.getState();
    expect({ story, card: card(), step: s.tutorial.stepIndex, of: s.payload?.program?.name, live: s.liveMacros, told: mockNet.calls.filter((c) => c.startsWith('person-B PATCH')) })
      .toEqual({ story, card: true, step: 2, of: 'Plan of person-B', live: null, told: [] });
    const all = await Promise.all((await keysOf('person-B')).map((k: string) => AsyncStorage.getItem(k)));
    expect(all.join()).not.toContain('person-A');
    count('then the other person');
  } else {
    await opened('person-A');
    const s = useTutorialStore.getState();
    const { skipped, seen } = A.tour;
    const was = end.last.tutorial;
    const goesOn = !leaving && was.status === 'active';
    const over = skipped || (leaving || was.status === 'not_started' ? seen.includes('story') : was.status !== 'active');
    expect({ story, card: card(), step: over ? null : s.tutorial.stepIndex }).toEqual({ story, card: !over, step: over ? null : goesOn ? was.stepIndex : 0 });
    if (end.lastTour.skipped) expect({ story, told: skipped }).toEqual({ story, told: leaving ? skipped : true });
    count(`then the same person: ${over ? 'no tour' : goesOn ? 'goes on' : 'from the start'}`);
  }
  await cleanup();
}

const N = Number(process.env.LS3_N ?? 120);
it('an account that leaves for good: random walks', async () => { for (let i = 0; i < N; i++) await walk(i, true); });
it('an ordinary sign-out: random walks', async () => { for (let i = 0; i < N; i++) await walk(i, false); });
afterAll(() => { process.stderr.write(Object.keys(tally).sort().map((k) => `LS3| ${tally[k]} ${k}\n`).join('')); });

describe('one by one', () => {
  it.each(['deleted', 'scheduled', 'fenced'] as const)('%s, half way, the person in front, numbers new, every answer after the keys are gone: nothing left', async (how) => {
    await saved('person-A', 'active');
    mockNet.hold = true;
    await opened('person-A');
    expect(card()).toBe(true);
    const end = await leave(how, (at) => {
      front();
      if (at === 'the keys are gone') {
        mockMacros.data = { calories_kcal: 1600, protein_g: 100, carbs_g: 100, fats_g: 40 };
        mockMacros.subs.forEach((f) => f());
        mockNet.pending.splice(0).forEach((f) => f(true));
      }
    });
    expect({ ran: end.ranAfter, asked: end.callsAfter, left: await keysOf('person-A') }).toEqual({ ran: false, asked: [], left: [] });
  });

  it('N?: the coach of a web join is learned (hooks/useServerCoachRefresh) between the emptying and the end of the user cache', async () => {
    mockNet.accounts['person-A'].tour.skipped = true;
    await opened('person-A', null);
    expect({ card: card(), skipped: useTourStore.getState().skipped }).toEqual({ card: false, skipped: true });
    let done = false;
    const end = await leave('deleted', async (_at, gone) => {
      if (!gone || done) return;
      done = true;
      await patchUserCache({ coach_id: 'c1' });
      await ticks(6);
    });
    expect({ done, ran: end.ranAfter, asked: end.callsAfter, left: await keysOf('person-A') }).toEqual({ done: true, ran: false, asked: [], left: [] });
  });
});
