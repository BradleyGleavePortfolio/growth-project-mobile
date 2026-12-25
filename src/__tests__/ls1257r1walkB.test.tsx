// @ts-nocheck
import React from 'react';
import { Alert, ScrollView } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { createNavigationContainerRef, NavigationContainer, StackActions, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import api from '../services/api';
import CoachAiSection from '../components/coach/CoachAiSection';
import AIWorkoutDraftScreen from '../screens/coach/AIWorkoutDraftScreen';
import ClientDetailScreen from '../screens/coach/ClientDetailScreen';
import type { Props } from '../screens/coach/client-detail/types';
import { coachAiConsentApi } from '../api/coachAiConsentApi';
import { authEvents } from '../utils/authEvents';

const mockNavigate = jest.fn();
/** Set by the one case that opens the pages in a real stack. */
let mockRealStack = false;
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => (mockRealStack ? jest.requireActual('@react-navigation/native').useNavigation() : { navigate: mockNavigate }),
}));
jest.mock('../components/coach/ai-builder/useAiBuilder', () => ({ fireAiHaptic: jest.fn() }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../components/StatusBarBand', () => ({ ForestStatusBar: () => null }));
jest.mock('../config/featureFlags', () => ({ featureFlags: { coachTabsV2: true } }));
jest.mock('../theme/ThemeProvider', () => ({ useTheme: () => ({
  colors: jest.requireActual('../screens/client/wearables/recoveryTestColors').testColors,
  tokens: jest.requireActual('../theme/tokens').default,
  semanticColors: jest.requireActual('../theme/tokens').lightTokens,
}) }));
jest.mock('../services/api', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() }, coachApi: {} }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1' }) }));
jest.mock('../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ isLoading: false, flags: {} }) }));
jest.mock('../hooks/useMacros', () => ({ useCurrentMacrosForClient: () => ({ data: null, isLoading: false, isError: false }) }));
const mockFile = {
  profile: null, answer: 'read', totals: { calories: 0, protein: 0, carbs: 0, fat: 0 }, workoutSessions: [], weightLogs: [], timeline: [],
  weekSummaries: [], isLoading: false, refreshing: false, isArchived: false, loadData: jest.fn(), readAgain: jest.fn(), loadArchiveStatus: jest.fn(),
};
jest.mock('../screens/coach/client-detail/useClientDetailData', () => ({ useClientDetailData: () => mockFile }));
const mockWeek = { read: { kind: 'error' }, retry: jest.fn(), refresh: jest.fn() };
jest.mock('../screens/coach/client-detail/useThisWeek', () => ({ useThisWeek: () => mockWeek }));
const mockGate = { open: true, closed: false, reload: jest.fn() };
jest.mock('../screens/coach/client-detail/useNudgeGate', () => ({ useNudgeGate: () => mockGate }));
jest.mock('../screens/coach/client-detail/ConsultationSummaryCard', () => ({ ConsultationSummaryCard: () => null }));
jest.mock('../screens/coach/client-detail/FoodLogReviewSection', () => ({ FoodLogReviewSection: () => null }));
jest.mock('../screens/coach/client-detail/WorkoutsTab', () => ({ WorkoutsTab: ({ onBuildWithAi }: { onBuildWithAi: () => void }) =>
  jest.requireActual('react').createElement(jest.requireActual('react-native').Text, { onPress: onBuildWithAi }, 'Build a program') }));
jest.mock('../screens/coach/client-detail/NudgeModal', () => ({ NudgeModal: () => null }));
jest.mock('../components/coach/ai-execution/AskAiActionSheet', () => ({ AskAiActionSheet: () => null }));
jest.mock('../components/coach/DisputePausedPlansCard', () => ({ DisputePausedPlansCard: () => null }));

const LOOKING = 'Still generating. This can take up to 5 minutes. You can leave this page and find it under Pending AI drafts later.';
const NOTHING = 'No draft arrived. Look in Pending AI drafts before you generate again.';
const UNREACHED = 'The service could not be reached. Check your connection and try again.';
const HOUR = 3_600_000;

// ─── The server ──────────────────────────────────────────────────────────────
type Kind = 'WORKOUT_PROGRAM' | 'INSIGHT';
const [PROGRAM, INSIGHT] = ['WORKOUT_PROGRAM', 'INSIGHT'] as const;
/** The server's clock at the tap. */
const TAP = Date.parse('2026-12-25T12:00:00.000Z');
const draft = (id: string, type: Kind, second: number, clientId = 'c1') => ({ id, type, clientId, createdAt: new Date(TAP + second * 1000).toISOString() });
const OLD_INSIGHT = draft('old-insight', INSIGHT, -6 * 24 * 3600);
const OLD_PROGRAM = draft('old-program', PROGRAM, -9 * 24 * 3600);
/** The pending drafts, newest first, as GET /coach/ai/drafts gives them. */
let pending: ReturnType<typeof draft>[];
/** The seconds at which the list was asked for, and the ones at which no answer comes. */
let reads: number[];
let unread: (second: number, nth: number) => boolean;
/** How many ms the list asked for at that second takes to come; it holds what was pending when it was asked for. */
let slow: (second: number) => number;
/** The coach's AI is on. */
let aiOn: boolean;
/** How the ask ends on the phone: at which second, and with what. By itself the phone gives up at 120. */
let ending: { second: number; error?: object; draftId?: string };

const lost = (code: string, status = 0) => ({ isAxiosError: true, code, message: 'Cannot reach server. Please check your connection and try again.', request: { status } });
const GAVE_UP = lost('ECONNABORTED');
const BROKE = lost('ERR_NETWORK');
const refused = (status: number, data: object) => ({ isAxiosError: true, message: `Request failed with status code ${status}`, response: { status, data } });

// ─── The phone ───────────────────────────────────────────────────────────────
let second = 0;
let counting = false;
const tick = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
/** On to this second after the tap. */
async function at(to: number) {
  await tick((to - second) * 1000);
  second = to;
}
/** The server writes this draft at that second. */
const lands = (when: number, row = draft('asked', PROGRAM, when)) => setTimeout(() => { pending = [row, ...pending]; }, when * 1000);

type View = Awaited<ReturnType<typeof render>>;
async function open(node: React.ReactElement = <CoachAiSection clientId="c1" clientName="Sam Lee" />): Promise<View> {
  const v = await render(node);
  await tick(0);
  return v;
}
async function generate(v: View, kind: Kind = PROGRAM) {
  await fireEvent.press(v.getByTestId(kind === PROGRAM ? 'coach-ai-cta-workout' : 'coach-ai-cta-insight'));
  second = 0;
  counting = true;
  started = performance.now();
  await act(async () => { void fireEvent.press(v.getByText('Generate')); }); // the press ends with the answer
  await tick(0);
}
let started = 0;
/** What stands under the two buttons. Words only: a part of the page in a failed expect stops the whole run. */
const shown = (v: View) => [
  v.queryByTestId('coach-ai-draft-ready-banner') && 'ready',
  v.queryByTestId('coach-ai-timeout-banner') && (v.queryByText(LOOKING) ? 'looking' : v.queryByText(NOTHING) ? 'nothing came' : 'other words'),
].filter(Boolean).join(' and ') || 'no line';
const review = (v: View) => fireEvent.press(v.getByTestId('coach-ai-draft-ready-banner'));
const locked = (v: View) => ['workout', 'insight'].map((k) => v.getByTestId(`coach-ai-cta-${k}`).props.accessibilityState.disabled);
const formOpen = (v: View) => v.queryByText('Generate') !== null || v.queryByText('Generating…') !== null;
const opened = () => mockNavigate.mock.calls.map(([screen, p]) => [screen, p.draftId]);

beforeEach(() => {
  jest.useFakeTimers({ now: TAP });
  mockNavigate.mockReset();
  pending = [];
  reads = [];
  counting = false;
  unread = () => false;
  slow = () => 0;
  aiOn = true;
  ending = { second: 120, error: GAVE_UP };
  jest.mocked(api.get).mockReset().mockImplementation(async (url: string) => {
    if (url === '/coach/ai/status') return { data: { ready: aiOn } };
    if (url.startsWith('/coach/ai/drafts/')) return { data: { draftId: url.split('/').pop(), generatedPayload: { weeks: [] } } };
    const asked = new URLSearchParams(url.split('?')[1]);
    const now = counting ? Math.round((performance.now() - started) / 1000) : 0;
    reads.push(now);
    const lost = unread(now, reads.length);
    const data = pending.filter((d) => d.clientId === asked.get('clientId')).slice(0, Number(asked.get('limit')));
    if (slow(now)) await new Promise((r) => { setTimeout(r, slow(now)); });
    if (lost) throw BROKE;
    return { data };
  });
  jest.mocked(api.post).mockReset().mockImplementation(async (url: string) => (url.endsWith('/approve') ? { data: {} } : new Promise((resolve, reject) => {
    const { second: when, error, draftId } = ending;
    setTimeout(() => (error ? reject(error) : resolve({ data: { draftId } })), when * 1000);
  })));
});
afterEach(async () => {
  await act(async () => { authEvents.emit('logout'); }); // what is remembered of an ask outlives its page, so it would go on in the next case
  mockRealStack = false;
  jest.clearAllTimers();
  jest.useRealTimers();
});

/** The whole client file, and one of its tabs. */
const file = (clientId: string) => {
  const props = {
    navigation: { navigate: mockNavigate, goBack: jest.fn(), addListener: () => () => undefined },
    route: { key: 'file', name: 'ClientDetail', params: { clientId, clientName: 'Sam Lee', initialTab: 'summary' } },
  };
  return <ClientDetailScreen {...props as unknown as Props} />;
};
const tab = async (v: View, name: string) => {
  await fireEvent.press(v.getByRole('tab', { name }));
  await tick(0);
};
/** "Build a program with AI" on Workouts. */
async function build(v: View) {
  await tab(v, 'Workouts');
  await fireEvent.press(v.getByText('Build a program'));
  await tick(0);
}
/** The pending drafts are opened, and there the draft in this place, the newest first. */
async function openPending(v: View, place = 0) {
  await fireEvent.press(v.getByRole('button', { name: 'View pending drafts' }));
  await tick(0);
  await fireEvent.press(v.getAllByText('Workout program')[place]);
}
const asks = () => jest.mocked(api.post).mock.calls.length;
const close = (v: View) => fireEvent.press(v.getByRole('button', { name: 'Close' }));
/** The form is closed while the phone still waits, and the coach looks at the pending drafts without opening one. */
async function lookAtPending(v: View) {
  await close(v);
  await fireEvent.press(v.getByRole('button', { name: 'Check pending drafts' }));
  await tick(0);
  await close(v);
}
/** The client file and the draft page in a real stack, over the list of clients. */
async function realStack() {
  mockRealStack = true;
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const nav = createNavigationContainerRef<ParamListBase>();
  const Stack = createNativeStackNavigator();
  const v = await open(
    <NavigationContainer ref={nav}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Clients">{() => null}</Stack.Screen>
        <Stack.Screen name="ClientDetail" component={ClientDetailScreen as React.ComponentType<object>} />
        <Stack.Screen name="Notes">{() => null}</Stack.Screen>
        <Stack.Screen name="AIWorkoutDraft" component={AIWorkoutDraftScreen} />
      </Stack.Navigator>
    </NavigationContainer>,
  );
  const go = async (clientId: string, clientName: string) => {
    await act(async () => { nav.navigate('ClientDetail', { clientId, clientName, initialTab: 'summary' }); });
    await tick(0);
  };
  const approve = async () => {
    await fireEvent.press(v.getByLabelText('Approve draft'));
    await tick(0);
    await act(async () => { alert.mock.calls[alert.mock.calls.length - 1][2]?.[0].onPress?.(); });
    await tick(0);
  };
  return { v, nav, go, approve, back: () => act(async () => { nav.goBack(); }), pages: () => nav.getRootState().routes };
}
/** The phone is put away for that long: its clock goes on, and nothing on the page runs. */
const putAway = (ms: number) => {
  const real = performance.now.bind(performance);
  return jest.spyOn(performance, 'now').mockImplementation(() => real() + ms);
};
const FREE: [boolean, boolean] = [false, false];
const SHUT: [boolean, boolean] = [true, true];

const CREDITS = 'Your AI credits are used up.';
const REFUSED = refused(402, { message: CREDITS });
/** A program was asked for, lost on its way, found and not opened. */
async function readyProgram() {
  const v = await open(file('c1'));
  await generate(v);
  lands(200);
  await at(215);
  expect(shown(v)).toBe('ready');
  return v;
}

// 1. The same kind again.
describe('LO2 a ready program, then "Generate workout program" on Summary, and that ask brings nothing', () => {
  it.each<[string, typeof ending]>([
    ['refused, credits', { second: 3, error: REFUSED }],
    ['an HTTP error', { second: 3, error: refused(500, {}) }],
    ['no signal', { second: 3, error: BROKE }],
  ])('%s: the ready program keeps its row, and no form opens over it from Workouts', async (_, how) => {
    const v = await readyProgram();
    ending = how;
    await generate(v);
    await at(4);
    await close(v);
    const after = shown(v);
    await build(v);
    expect([after, formOpen(v), shown(v)]).toEqual(['ready', false, 'ready']);
  });
  it('opened from the pending ones while the second ask was on its way: it does not come back', async () => {
    const v = await readyProgram();
    ending = { second: 60, error: REFUSED };
    await generate(v);
    await close(v);
    await at(10);
    await fireEvent.press(v.getByRole('button', { name: 'Check pending drafts' }));
    await tick(0);
    await fireEvent.press(v.getAllByText('Workout program')[0]);
    await at(61);
    expect([opened(), shown(v)]).toEqual([[['AIWorkoutDraft', 'asked']], 'other words']);
  });
  it('the second one is written: its own row alone', async () => {
    const v = await readyProgram();
    ending = { second: 120, error: GAVE_UP };
    await generate(v);
    lands(140, draft('second', PROGRAM, 215 + 140));
    await at(160);
    await review(v);
    expect([opened(), shown(v)]).toEqual([[['AIWorkoutDraft', 'second']], 'no line']);
  });
});

// 2. The end falls between the tap on Workouts and the answer to "is the AI on".
it('LO2 the end comes just after the tap on Workouts, before the AI says it is on: no form over the line nobody has read', async () => {
  unread = (s) => s >= 130 && s < 345;
  const v = await open(file('c1'));
  await generate(v);
  lands(200);
  await at(125);
  await tab(v, 'Workouts');
  await at(338);
  const get = jest.mocked(api.get).getMockImplementation()!;
  jest.mocked(api.get).mockImplementation(async (url: string, ...rest) => {
    if (url === '/coach/ai/status') await new Promise((r) => { setTimeout(r, 4000); });
    return get(url, ...rest);
  });
  await fireEvent.press(v.getByText('Build a program'));
  await at(344);
  expect([formOpen(v), shown(v)]).toEqual([false, 'nothing came']);
});

// 3. The ordinary day of a coach, in a real stack.
describe('LO2 a day in a real stack', () => {
  const names = (pages: () => { name: string; params?: object }[]) => pages().map((r) => (r.name === 'ClientDetail' ? (r.params as { clientId: string }).clientId : r.name));
  const params = (pages: () => { params?: object }[]) => pages()[pages().length - 1].params as { draftId?: string; clientId?: string };

  it('asks for A, reads B, opens Workouts of A, the program is ready, an insight is refused, the program is opened and approved: back on A, one ask each', async () => {
    pending = [OLD_PROGRAM];
    const { v, go, approve, back, pages } = await realStack();
    await go('c1', 'Sam Lee');
    await generate(v);
    await at(10);
    await close(v);
    await at(15);
    await back();
    await go('c2', 'Kim Doe');
    expect([shown(v), locked(v)]).toEqual(['no line', FREE]);
    lands(185, draft('asked', PROGRAM, 200));
    await at(140);
    await back();
    const before = reads.length;
    await at(180);
    expect(reads).toHaveLength(before);
    await go('c1', 'Sam Lee');
    expect([shown(v), locked(v)]).toEqual(['looking', SHUT]);
    await build(v);
    expect([formOpen(v), shown(v)]).toEqual([false, 'looking']);
    await tab(v, 'Workouts');
    await at(230);
    await fireEvent.press(v.getByText('Build a program'));
    await tick(0);
    expect([formOpen(v), shown(v), asks()]).toEqual([false, 'ready', 1]);
    ending = { second: 5, error: REFUSED };
    await generate(v, INSIGHT);
    await close(v);
    await at(6);
    expect([v.queryAllByText(CREDITS).length, v.queryByTestId('coach-ai-draft-ready-banner') !== null]).toEqual([1, true]);
    await review(v);
    await tick(0);
    expect([names(pages), params(pages).draftId]).toEqual([['Clients', 'c1', 'AIWorkoutDraft'], 'asked']);
    await approve();
    expect([names(pages), v.queryByTestId('coach-ai-draft-ready-banner')]).toEqual([['Clients', 'c1'], null]);
    await build(v);
    expect([formOpen(v), asks()]).toEqual([true, 3]); // the program, the insight, the approve
    await close(v);
    await back();
    expect(names(pages)).toEqual(['Clients']);
  });

  it.each<[string, string[]]>([
    ['the own file', []],
    ['a page of this client over the own file', ['Notes']],
    ['the file of B over the own one', ['c2']],
    ['the file of B, and A again over it', ['c2', 'c1']],
  ])('the answer comes over %s: after the approve the file of A is on top, no file is taken away, Back leads to what lay below', async (_, over) => {
    ending = { second: 90, draftId: 'asked' };
    const { v, nav, approve, back, pages, go } = await realStack();
    await go('c1', 'Sam Lee');
    await generate(v);
    await at(20);
    await close(v);
    for (const p of over) await act(async () => { nav.dispatch(StackActions.push(p === 'Notes' ? 'Notes' : 'ClientDetail', { clientId: p, clientName: 'Kim Doe', initialTab: 'summary' })); });
    await tick(0);
    const before = pages();
    await at(91);
    expect(names(pages)).toEqual(['Clients', 'c1', ...over, 'AIWorkoutDraft']);
    await approve();
    const own = ['c1', undefined].includes(over[over.length - 1]);
    expect(names(pages)).toEqual(['Clients', 'c1', ...over, ...(own ? [] : ['c1'])]);
    expect(pages().slice(0, before.length)).toEqual(before);
    if (own) return;
    await back();
    expect(pages()).toEqual(before);
  });

  it('a push message opens the file of B over the draft of A, Back, approve: A as it was left', async () => {
    ending = { second: 90, draftId: 'asked' };
    const { v, go, approve, back, pages } = await realStack();
    await go('c1', 'Sam Lee');
    const before = pages();
    await generate(v);
    await at(91);
    await go('c2', 'Kim Doe');
    expect(names(pages)).toEqual(['Clients', 'c1', 'AIWorkoutDraft', 'c2']);
    await back();
    await approve();
    expect(pages()).toEqual(before);
  });
});

// 4. 150 coaches who do as they like. The oracle counts what was written, lost and not opened yet.
describe('LO2 any order of the ordinary taps', () => {
  const rng = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  it.each([...Array(150)].map((_, i) => i))('coach %d', async (seed) => {
    const rnd = rng((seed + 5000) * 104729 + 11);
    const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
    /** Ready and not opened, the last one found first. */
    let ready: { kind: Kind; id: string }[] = [];
    let v: View | null = await open(file('c1'));
    let clock = 0;
    const log: string[] = [];
    const fail = (what: string) => { throw new Error(`${what} after: ${log.join(', ')}`); };
    const wait = async (s: number) => { clock += s; await tick(s * 1000); };
    const summary = async () => { if (!v) v = await open(file('c1')); await tab(v, 'Summary'); return v; };
    const row = (p: View) => p.queryByTestId('coach-ai-draft-ready-banner') !== null;
    for (let n = 0; n < 4; n += 1) {
      const kind = pick<Kind>([PROGRAM, INSIGHT, INSIGHT]);
      const how = pick(['answer', 'refused', 'http', 'lost', 'lost', 'never']);
      const when = how === 'answer' || how === 'refused' || how === 'http' ? pick([2, 40, 100]) : 120;
      const id = `n${n}`;
      ending = how === 'answer' ? { second: when, draftId: id } : { second: when, error: how === 'refused' ? REFUSED : how === 'http' ? refused(500, {}) : GAVE_UP };
      let p = await summary();
      if (formOpen(p)) await close(p);
      log.push(`${kind} ${how} at ${when}`);
      const write = pick([130, 200, 290, 325]);
      const start = clock;
      const shape = draft(id, kind, clock + write);
      // A second one of a kind takes the place of a ready one; refused or ended with an error, it gives it back (DECISION 8063835392).
      const was = ready;
      const gone: string[] = [];
      const same = ready.find((r) => r.kind === kind);
      await generate(p, kind);
      if (how === 'answer' || how === 'lost') setTimeout(() => { pending = [shape, ...pending]; }, (how === 'answer' ? when - 1 : write) * 1000);
      ready = ready.filter((r) => r !== same);
      await close(p);
      let over = false;
      while (clock - start < 360) {
        await wait(pick([5, 10, 35, 60]));
        const now = clock - start;
        if (!over && how !== 'lost' && how !== 'never' && now >= when) {
          over = true;
          if (how !== 'answer') ready = was.filter((r) => !gone.includes(r.id));
        }
        const todo = pick(['build', 'leave', 'tab', 'other', 'row', 'pending', 'nothing']);
        log.push(`${now} ${todo}`);
        if (todo === 'leave' && v) { await v.unmount(); v = null; const r = reads.length; await wait(20); if (reads.length !== r) fail('read with no page open'); }
        if (todo === 'other') { if (v) { await v.unmount(); v = null; } const b = await open(file('c2')); if (shown(b) !== 'no line') fail('A on B'); await wait(10); await b.unmount(); }
        if (todo === 'tab' && v) await tab(v, pick(['Logs', 'Workouts', 'Summary']));
        if (todo === 'build') {
          if (!v) v = await open(file('c1'));
          const waiting = !over && (how === 'lost' || how === 'never') && now < 120;
          await build(v);
          if (formOpen(v) && (ready.length || waiting)) fail(`a form over ${JSON.stringify(ready)}`);
          if (ready.length && !row(v)) fail('no row');
          if (formOpen(v)) await close(v);
        }
        if (todo === 'row' && ready.length && now < 125) {
          p = await summary();
          if (!row(p)) fail('no ready row');
          mockNavigate.mockClear();
          await review(p);
          const got = opened()[0][1];
          if (got !== ready[0].id) fail(`opened ${got}, expected ${ready[0].id}`);
          gone.push(ready[0].id);
          ready = ready.slice(1);
        }
      }
      p = await summary();
      await wait(25); // the file opened again after the end reads once more
      if (how === 'lost') {
        // Found and not opened: at the end of the walk it is the first one, unless the walk has opened it from the page.
        ready = [{ kind, id }, ...ready];
      }
      if (row(p) !== ready.length > 0) fail(`row ${row(p)}, expected ${JSON.stringify(ready)}`);
      if (p.queryByText(LOOKING)) fail('still looking');
      if (locked(p).some(Boolean)) fail('shut buttons');
      if (jest.mocked(api.post).mock.calls.length !== n + 1) fail('asks');
    }
    // Every ready one opens, one tap each, and nothing else.
    const p = await summary();
    mockNavigate.mockClear();
    for (const r of ready) { await review(p); if (opened().pop()?.[1] !== r.id) fail(`expected ${r.id}`); }
    if (row(p)) fail('a row too many');
    await build(p);
    if (!formOpen(p) && !p.queryByText(NOTHING)) fail('no form');
  });
});
