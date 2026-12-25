/** LS round 2: random walks through the real host, card and stores; one phone, two people, their other phones, version 0.5 states. */
import React from 'react';
import { AppState, Text, type AppStateStatus } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, render, screen } from '@testing-library/react-native';

jest.mock('../../config/featureFlags', () => ({
  featureFlags: { clientTutorial: true, consultationOnboarding: true, communityTab: true, clientCalendar: true, romanChat: true, clientHomeRings: true },
}));
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 20, bottom: 34, left: 0, right: 0 }),
}));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ getParent: () => ({ navigate: jest.fn() }) }) }));
type Tour = { skipped: boolean; seen: string[] };
type Body = { seen?: string[]; skipped?: true; restart?: true };
const mockUsers: Record<string, { id: string; firstName: string; coach_id: string }> = {
  a: { id: 'a', firstName: 'Ann', coach_id: 'c1' }, b: { id: 'b', firstName: 'Bo', coach_id: 'c1' },
};
const mockW = {
  user: 'a', line: 'up', gates: [] as Array<() => void>, bad: [] as string[],
  tour: { a: { skipped: false, seen: [] }, b: { skipped: false, seen: [] } } as Record<string, Tour>,
  sent: { a: [], b: [] } as Record<string, Body[]>, reads: [] as string[],
};
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUsers[mockW.user] }));
jest.mock('../../hooks/useMacros', () => ({ useCurrentMacrosForSelf: () => ({ data: undefined }) }));
jest.mock('../../ui/haptics/haptics.service', () => ({
  HapticService: { selection: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), success: jest.fn(), warning: jest.fn(), error: jest.fn() },
}));
jest.mock('../../tutorial/pushPriming', () => ({ shouldOfferPushPriming: async () => false, answerPushPriming: async () => undefined }));

const RESULT = {
  macros: { calories: 1789, protein_g: 150, carbs_g: 185, fat_g: 50 },
  program: { id: 'p1', name: 'Foundations', days_per_week: 3, weeks: 4, why: [] }, spaces: [], coach: { id: 'c1', display_name: 'Sam' },
};
const mockAnswer = async (tour: Tour) => {
  const { line } = mockW;
  if (line === 'late') await new Promise<void>((r) => { mockW.gates.push(r); });
  if (line === 'lost') throw new Error('Network Error');
  if (line === 'junk') return { data: '<html></html>' };
  return { data: line === 'older' ? { units: 'imperial' } : { units: 'imperial', tour } };
};
const mockRefused = () => {
  if (mockW.line === 'down') throw new Error('Network Error');
  if (mockW.line === 'locked') throw Object.assign(new Error('403'), { response: { status: 403 } });
};
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: {
    get: async (path: string) => {
      mockW.reads.push(path);
      mockRefused();
      if (path === '/me/onboarding') return { data: { completed: true, result: RESULT } };
      return mockAnswer(mockW.tour[mockW.user]);
    },
    patch: async (_p: string, body: { tour: Body }) => {
      const who = mockW.user;
      const { tour } = body;
      if (Object.keys(body).join() !== 'tour' || Object.keys(tour).length === 0) mockW.bad.push(JSON.stringify(body));
      mockW.sent[who].push(tour);
      mockRefused();
      if (mockW.line !== 'older' && mockW.line !== 'junk') {
        const before = tour.restart ? { skipped: false, seen: [] } : mockW.tour[who];
        mockW.tour[who] = { skipped: before.skipped || tour.skipped === true, seen: [...new Set([...before.seen, ...(tour.seen ?? [])])] };
      }
      return mockAnswer(mockW.tour[who]);
    },
  },
}));

import TutorialHost from '../../components/tutorial/TutorialHost';
import { initialTutorialState } from '../../tutorial/tutorialMachine';
import { saveTutorial } from '../../tutorial/tutorialStorage';
import { __resetTutorialStoreForTests, dispatchTutorial, startClientTutorial, useTutorialStore } from '../../tutorial/tutorialStore';
import { TUTORIAL_STEPS } from '../../tutorial/tutorialSteps';
import { restartTour, skipTour, tourCopyKey, useTourStore } from '../tourStore';

const handlers = new Set<(s: AppStateStatus) => void>();
const settle = () => act(async () => { for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0)); });
const card = () => !!screen.queryByTestId('tutorial-overlay');
const open = async () => { await render(<TutorialHost tabs={['Home', 'WorkoutTab', 'Log']} onNavigate={jest.fn()}><Text>Home</Text></TutorialHost>); await settle(); };
const front = async () => { await act(async () => { handlers.forEach((h) => { h('background'); h('active'); }); }); await settle(); };
const close = async () => { await cleanup(); __resetTutorialStoreForTests(); useTourStore.setState(useTourStore.getInitialState(), true); };
const release = async () => { await act(async () => { mockW.gates.splice(0).forEach((g) => g()); }); await settle(); };

const rng = (seed: number) => { let s = seed; return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; };
type Was = 'none' | 'active' | 'paused' | 'completed';
interface Life { was: Was; last: 'none' | 'skip' | 'row' | 'finish' | 'awaySkip' | 'awayRow' | 'awayFinish'; sure: boolean; over: boolean; asks: number }

beforeEach(async () => {
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_t, h) => {
    handlers.add(h as (s: AppStateStatus) => void);
    return { remove: () => handlers.delete(h as (s: AppStateStatus) => void) } as ReturnType<typeof AppState.addEventListener>;
  });
});
afterEach(cleanup);

const WALKS = 160;
const LINES = ['up', 'up', 'up', 'down', 'lost', 'late', 'older', 'locked', 'junk'];
const seen: Record<string, number> = {};
async function walk(seed: number, steps: number): Promise<string[]> {
  const r = rng(seed);
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
  const log: string[] = [];
  const wrong: string[] = [];
  const say = (what: string) => wrong.push(`seed ${seed}: ${what} | ${log.join(' ')}`);
  await close();
  await release();
  await AsyncStorage.clear();
  Object.assign(mockW, { user: 'a', line: 'up', bad: [], tour: { a: { skipped: false, seen: [] }, b: { skipped: false, seen: [] } }, sent: { a: [], b: [] }, reads: [] });
  const life: Record<string, Life> = {};
  for (const who of ['a', 'b']) {
    const was = pick(['none', 'active', 'paused', 'completed'] as const);
    life[who] = { was, last: was === 'paused' ? 'skip' : was === 'completed' ? 'finish' : 'none', sure: true, over: was === 'paused' || was === 'completed', asks: 1 };
    if (was !== 'none') await saveTutorial(who, { state: { ...initialTutorialState(), status: was, stepIndex: was === 'completed' ? TUTORIAL_STEPS.length - 1 : 1 }, payload: RESULT });
    log.push(`${who}:${was}`);
  }
  const unsentRestart = async (who: string) => {
    if (useTourStore.getState().userId === who && useTourStore.getState().unsent.restart) return true;
    const copy = await AsyncStorage.getItem(tourCopyKey(who));
    return !!copy && JSON.parse(copy).unsent?.restart === true;
  };
  const check = async (fresh: boolean, before: boolean, row = false) => {
    const who = mockW.user;
    const t = useTourStore.getState();
    if (card() && t.userId === who && t.skipped) say('a card over a Skip this phone knows');
    if (card() && life[who].over) say('a card though the tour was over here and nobody brought it back');
    if (fresh && before && mockW.line === 'up' && mockW.gates.length === 0 && !row && !t.unsent.restart && card()) say('a card after the account said skipped');
    if (t.answered && t.fresh && useTutorialStore.getState().hydrated) say('fresh stays');
  };
  await open(); life.a.asks += 1; await check(true, false);
  for (let i = 0; i < steps; i++) {
    const who = mockW.user;
    const l = life[who];
    const before = mockW.tour[who].skipped;
    const row = await unsentRestart(who); // still on its way: it is said later than what the account holds
    const act1 = pick(['front', 'front', 'reopen', 'switch', 'skip', 'row', 'finish', 'line', 'line', 'awaySkip', 'awayRow', 'awayFinish', 'release'] as const);
    let fresh = false;
    if (act1 === 'line') { mockW.line = pick(LINES); log.push(`line=${mockW.line}`); continue; }
    if (act1 === 'release') { log.push('release'); await release(); }
    if (act1 === 'front') { log.push('front'); l.asks += 1; await front(); fresh = true; }
    if (act1 === 'reopen') { log.push('reopen'); l.asks += 1; await close(); await open(); fresh = true; }
    if (act1 === 'switch') { const to = who === 'a' ? 'b' : 'a'; log.push(`to-${to}`); life[to].asks += 1; const was = mockW.tour[to].skipped; const on = await unsentRestart(to); await close(); mockW.user = to; await open(); await check(true, was, on); continue; }
    if ((act1 === 'skip' || act1 === 'finish') && !card()) continue;
    if (act1 === 'skip') { log.push('SKIP'); l.asks += 1; await act(async () => { skipTour(); dispatchTutorial({ type: 'PAUSE' }); }); await settle(); Object.assign(l, { last: 'skip', sure: true, over: true }); }
    if (act1 === 'finish') {
      log.push('FINISH'); l.asks += 1;
      await act(async () => { useTutorialStore.setState({ tutorial: { ...useTutorialStore.getState().tutorial, stepIndex: TUTORIAL_STEPS.length - 1, gateIndex: 0 } }); dispatchTutorial({ type: 'ACK' }); });
      await settle();
      if (useTutorialStore.getState().tutorial.status !== 'completed') say('the walk itself: not finished');
      Object.assign(l, { last: 'finish', sure: true, over: true });
    }
    if (act1 === 'row') { log.push('ROW'); l.asks += 1; await act(async () => { restartTour(); startClientTutorial(null, { restart: true }); }); await settle(); Object.assign(l, { last: 'row', sure: true, over: false }); if (!card()) say('the row does nothing'); }
    if (act1 === 'awaySkip') { log.push('awaySkip'); mockW.tour[who] = { ...mockW.tour[who], skipped: true }; Object.assign(l, { last: 'awaySkip', sure: !(await unsentRestart(who)) }); }
    if (act1 === 'awayRow') { log.push('awayRow'); mockW.tour[who] = { skipped: false, seen: [] }; Object.assign(l, { last: 'awayRow', sure: false, over: l.over && useTutorialStore.getState().tutorial.status !== 'not_started' }); }
    if (act1 === 'awayFinish') { log.push('awayFinish'); mockW.tour[who] = { ...mockW.tour[who], seen: [...new Set([...mockW.tour[who].seen, 'story'])] }; Object.assign(l, { last: 'awayFinish', sure: false }); }
    await check(fresh, before, row);
  }
  // The end: a good line, each person opens the app twice.
  mockW.line = 'up';
  await release();
  for (const who of ['a', 'b']) {
    const l = life[who];
    log.push(`END-${who}`);
    for (let n = 0; n < 2; n++) { await close(); mockW.user = who; l.asks += 1; await open(); }
    const t = useTourStore.getState();
    const account = mockW.tour[who];
    const status = useTutorialStore.getState().tutorial.status;
    if (t.unsent.restart || t.unsent.skipped || t.unsent.seen.length) say(`${who}: still unsent`);
    if (t.skipped !== account.skipped || [...t.seen].sort().join() !== [...account.seen].sort().join()) say(`${who}: phone and account differ`);
    if (account.skipped && card()) say(`${who}: a card over a Skip`);
    if (l.last === 'skip' && !account.skipped) say(`${who}: a Skip here (or of 0.5) is not on the account`);
    if (l.last === 'finish' && !account.seen.includes('story')) say(`${who}: an end here (or of 0.5) is not on the account`);
    if (l.last === 'row' && (account.skipped || !card())) say(`${who}: the row was tapped last and there is no tour (${status})`);
    if (l.last === 'awaySkip' && l.sure && (!account.skipped || card())) say(`${who}: a Skip elsewhere is lost`);
    if (l.last === 'none') { if (!card()) say(`${who}: never skipped or finished, and no tour`); if (mockW.sent[who].length) say(`${who}: said nothing, and something was sent`); }
    if (mockW.sent[who].length > l.asks) say(`${who}: ${mockW.sent[who].length} sent for ${l.asks} reasons`);
    const n = mockW.sent[who].length;
    for (let k = 0; k < 3; k++) await front();
    if (mockW.sent[who].length !== n) say(`${who}: sends for ever`);
    seen[`${l.was}/${l.last}`] = (seen[`${l.was}/${l.last}`] ?? 0) + 1;
  }
  if (mockW.bad.length) say(`bad body ${mockW.bad[0]}`);
  return wrong;
}

it.each([1, 2, 3])('walks, part %i', async (part) => {
  const wrong: string[] = [];
  for (let i = 0; i < WALKS; i++) wrong.push(...(await walk(part * 700001 + i * 104729, 16)));
  expect(wrong.slice(0, 6)).toEqual([]);
}, 240000);
it('every beginning met every end', () => {
  expect(Object.keys(seen)).toHaveLength(26); // 4 beginnings by 7 ends, less skipped/none and finished/none
});
