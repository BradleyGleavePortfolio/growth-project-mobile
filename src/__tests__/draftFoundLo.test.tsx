/**
 * DRAFT-FOUND-M: a coach asks for a program or an insight, and the phone gives up waiting before the server has written it.
 * The page then looks for the draft that was asked for. These tests drive the real Coach AI section, and the real client
 * file around it, against a small server with a list and a clock of its own. Every second below is counted from the tap.
 */
import React from 'react';
import { Alert, ScrollView } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { createNavigationContainerRef, NavigationContainer, type ParamListBase } from '@react-navigation/native';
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
/** The phone is put away for that long: its clock goes on, and nothing on the page runs. */
const putAway = (ms: number) => {
  const real = performance.now.bind(performance);
  return jest.spyOn(performance, 'now').mockImplementation(() => real() + ms);
};
const FREE: [boolean, boolean] = [false, false];
const SHUT: [boolean, boolean] = [true, true];

// ─── LO seat: a coach goes about it in every way ─────────────────────────────
/** The 10 second timers that are alive. */
let alive: Set<unknown>;
beforeEach(() => {
  alive = new Set();
  const [set, clear] = [global.setInterval, global.clearInterval];
  jest.spyOn(global, 'setInterval').mockImplementation(((fn: () => void, ms: number) => { const id = set(fn, ms); if (ms === 10_000) alive.add(id); return id; }) as never);
  jest.spyOn(global, 'clearInterval').mockImplementation(((id: never) => { alive.delete(id); clear(id); }) as never);
});
const close = (v: View) => fireEvent.press(v.getByRole('button', { name: 'Close' }));
const CREDITS = 'Your AI credits are used up.';

describe('walk 1: left and back at every hour', () => {
  const NEVER = 0;
  const cells: [number, number, number][] = [];
  for (const left of [10, 20, 119, 121, 130, 200, 329]) for (const back of [20, 130, 200, 329, 331, 400]) for (const came of [119, 200, 290, 325, NEVER]) if (back > left) cells.push([left, back, came]);
  it.each(cells)('left at %d, back at %d, the program at %d: every line is true, and one ask is sent', async (left, back, came) => {
    pending = [OLD_INSIGHT, OLD_PROGRAM];
    const v = await open(file('c1'));
    await generate(v);
    if (came) lands(came);
    await at(left);
    if (left < 120) await close(v);
    await v.unmount();
    expect(alive.size).toBe(0);
    const before = reads.length;
    await at(back);
    expect([reads.length, alive.size]).toEqual([before, 0]);
    const w = await open(file('c1'));
    const wrong: string[] = [];
    for (let t = back; t <= 430; t += 5) {
      await at(t);
      const line = shown(w);
      const free = !locked(w)[0];
      const there = came !== NEVER && t >= Math.max(came, 120);
      const must = there && t >= Math.max(came, 120, back - 10) + 10 ? ['ready'] : there ? ['looking', 'ready'] : t < 330 ? ['looking'] : t <= 345 ? ['looking', 'nothing came'] : ['nothing came'];
      if (!must.includes(line)) wrong.push(`${t}: ${line}, not ${must.join('/')}`);
      if (free !== (line !== 'looking')) wrong.push(`${t}: ${line} and buttons ${free}`);
      if (formOpen(w)) wrong.push(`${t}: a form`);
    }
    expect(wrong).toEqual([]);
    expect(asks()).toBe(1);
    await build(w);
    expect([formOpen(w), shown(w)]).toEqual(came ? [false, 'ready'] : [true, 'nothing came']);
    await w.unmount();
    expect(alive.size).toBe(0);
  });
});

it('walk 2: the way in from Workouts at every tenth second, with the file closed and opened between: no form before the end', async () => {
  const v = await open(file('c1'));
  await generate(v);
  lands(290);
  await at(15);
  await close(v);
  let w = v;
  for (let t = 20; t <= 420; t += 10) {
    await at(t);
    await build(w);
    expect([t, formOpen(w)]).toEqual([t, false]);
    if (t % 40 === 0) { await w.unmount(); w = await open(file('c1')); }
  }
  expect([shown(w), asks()]).toEqual(['ready', 1]);
});

it('walk 3: three clients, asked at 0, 7 and 14, another file every 7 seconds: each tells only its own', async () => {
  const [at0, lead]: Record<string, number>[] = [{ c1: 0, c2: 7, c3: 14 }, { c1: 200, c2: 150, c3: 0 }];
  for (const id of ['c1', 'c2']) lands(at0[id] + lead[id], draft(`of-${id}`, PROGRAM, at0[id] + lead[id], id));
  let v = await open(file('c1'));
  await generate(v);
  const wrong: string[] = [];
  let ended = 0;
  for (let i = 1; i < 66; i += 1) {
    await at(i * 7);
    await v.unmount();
    if (alive.size) wrong.push(`${i * 7}: a timer lives`);
    const id = ['c1', 'c2', 'c3'][i % 3];
    v = await open(file(id));
    if (i < 3) {
      if (shown(v) !== 'no line' || locked(v)[0]) wrong.push(`${id}: ${shown(v)} before its ask`);
      await fireEvent.press(v.getByTestId('coach-ai-cta-workout'));
      await act(async () => { void fireEvent.press(v.getByText('Generate')); });
      continue;
    }
    const own = i * 7 - at0[id];
    const line = shown(v);
    const must = lead[id] && own >= lead[id] ? 'ready' : own < 330 ? 'looking' : ended ? 'no line' : 'nothing came';
    if (line === 'nothing came') ended += 1;
    if (line !== must) wrong.push(`${id} ${own}: ${line}, not ${must}`);
  }
  expect([wrong.join(' | '), ended, asks()]).toEqual(['', 1, 3]);
});

describe('walk 4: a ready program, and then the weekly insight', () => {
  it.each<[string, typeof ending]>([
    ['is written in 10 seconds', { second: 10, draftId: 'insight' }],
    ['is refused, the credits are used up', { second: 10, error: refused(402, { message: CREDITS }) }],
  ])('C1: the program is ready and not opened, the insight %s, and "Build a program with AI" on Workouts goes to the ready program', async (_, how) => {
    const v = await open(file('c1'));
    await generate(v);
    lands(200);
    await at(215);
    expect(shown(v)).toBe('ready');
    ending = how;
    await generate(v, INSIGHT);
    await at(12);
    if (formOpen(v)) await close(v);
    await build(v);
    expect([formOpen(v), shown(v)]).toEqual([false, 'ready']);
    await review(v);
    expect(opened().pop()).toEqual(['AIWorkoutDraft', 'asked']);
    await build(v);
    expect([formOpen(v), shown(v)]).toEqual([true, 'no line']);
  });

  it('C1: the insight is lost on its way and found, too: the insight first, then the program, each until it was opened, also after the file was closed', async () => {
    const v = await open(file('c1'));
    await generate(v);
    lands(200);
    await at(215);
    await generate(v, INSIGHT);
    lands(140, draft('insight', INSIGHT, 355));
    await at(130);
    expect([shown(v), locked(v)]).toEqual(['looking', SHUT]);
    await at(155);
    await review(v);
    expect(opened().pop()).toEqual(['ClientInsight', 'insight']);
    await v.unmount();
    const w = await open(file('c1'));
    expect(shown(w)).toBe('ready');
    await review(w);
    expect(opened().pop()).toEqual(['AIWorkoutDraft', 'asked']);
    expect(shown(w)).toBe('no line');
  });

  it('C1: the insight never comes: the end is said, and the ready program stands after it', async () => {
    const v = await open(file('c1'));
    await generate(v);
    lands(200);
    await at(215);
    await generate(v, INSIGHT);
    await at(345);
    expect(shown(v)).toBe('ready and nothing came');
    await v.unmount();
    expect(shown(await open(file('c1')))).toBe('ready');
  });
});

it('walk 5, C2: no reading comes from second 130 to 345, the program was written at 200, and the coach is on Workouts: the tap on "Build a program with AI" shows "look before you generate again" and no form over it', async () => {
  unread = (s) => s >= 130 && s < 345;
  const v = await open(file('c1'));
  await generate(v);
  lands(200);
  await at(125);
  await tab(v, 'Workouts');
  await at(360);
  await build(v);
  expect([shown(v), formOpen(v)]).toEqual(['nothing came', false]);
});

const stack = async () => {
  mockRealStack = true;
  const nav = createNavigationContainerRef<ParamListBase>();
  const Stack = createNativeStackNavigator();
  const v = await open(
    <NavigationContainer ref={nav}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Clients">{() => null}</Stack.Screen>
        <Stack.Screen name="ClientDetail" component={ClientDetailScreen as React.ComponentType<object>} />
        <Stack.Screen name="AIWorkoutDraft" component={AIWorkoutDraftScreen} />
      </Stack.Navigator>
    </NavigationContainer>,
  );
  const go = async (clientId: string) => { await act(async () => { nav.navigate('ClientDetail', { clientId, clientName: clientId === 'c1' ? 'Sam Lee' : 'Bea Ray', initialTab: 'summary' }); }); await tick(0); };
  const pages = () => nav.getRootState().routes.map((r) => `${r.name}${r.params ? `:${(r.params as { clientId: string }).clientId}` : ''}`);
  const back = async () => { await act(async () => { nav.goBack(); }); await tick(0); };
  return { v, nav, go, pages, back };
};

it('walk 6: the coach has left A for B, the answer for A comes at 90: its page opens; after the approve the coach is on the file of A', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  ending = { second: 90, draftId: 'asked' };
  const { v, go, pages, back } = await stack();
  await go('c1');
  await generate(v);
  await at(20);
  await close(v);
  await back();
  await go('c2');
  expect(pages()).toEqual(['Clients', 'ClientDetail:c2']);
  await at(91);
  expect(pages()).toEqual(['Clients', 'ClientDetail:c2', 'AIWorkoutDraft:c1']);
  await fireEvent.press(v.getByLabelText('Approve draft'));
  await tick(0);
  await act(async () => { alert.mock.calls[alert.mock.calls.length - 1][2]?.[0].onPress?.(); });
  await tick(0);
  alert.mockRestore();
  expect(pages()).toEqual(['Clients', 'ClientDetail:c1']);
  expect([v.queryAllByText('Bea Ray').length, v.queryAllByText('Sam Lee').length > 0, shown(v), locked(v)]).toEqual([0, true, 'no line', FREE]);
});

it('walk 7: the answer comes at 90 under another bottom tab, and Home opens the file over it: what the new copy says (as on main)', async () => {
  ending = { second: 90, draftId: 'asked' };
  const { v, go, pages, back } = await stack();
  await go('c1');
  await generate(v);
  await at(20);
  await close(v);
  await at(91);
  expect(pages()).toEqual(['Clients', 'ClientDetail:c1', 'AIWorkoutDraft:c1']);
  await go('c1');
  expect(pages()).toEqual(['Clients', 'ClientDetail:c1', 'AIWorkoutDraft:c1', 'ClientDetail:c1']);
  expect([shown(v), locked(v)]).toEqual(['no line', FREE]);
  await back();
  expect(pages()).toEqual(['Clients', 'ClientDetail:c1', 'AIWorkoutDraft:c1']);
});

it.each<[string, typeof ending]>([
  ['the answer', { second: 90, draftId: 'of-one' }],
  ['a refusal', { second: 90, error: refused(402, { message: CREDITS }) }],
  ['nothing', { second: 120, error: GAVE_UP }],
])('walk 8: a second coach signs in and asks for the same client while %s of the first one is on its way: nothing of the first shows, and the second one keeps the line', async (_, how) => {
  ending = how;
  const v = await open(file('c1'));
  await generate(v);
  await at(60);
  await act(async () => { authEvents.emit('logout'); });
  await v.unmount();
  expect(alive.size).toBe(0);
  ending = { second: 120, error: GAVE_UP };
  const w = await open(file('c1'));
  await generate(w);
  await close(w);
  await tab(w, 'Logs');
  await tab(w, 'Summary');
  await at(100); // the first one's 160
  expect([shown(w), locked(w), opened(), w.queryByText(CREDITS) === null, alive.size]).toEqual(['looking', SHUT, [], true, 1]);
});

it('walk 9: A is left for the list, the answer comes at 90 and opens its page there; after the approve the coach is on the file of A, Back leads to the list', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  ending = { second: 90, draftId: 'asked' };
  const { v, go, pages, back } = await stack();
  await go('c1');
  await generate(v);
  await at(20);
  await close(v);
  await back();
  await at(91);
  expect(pages()).toEqual(['Clients', 'AIWorkoutDraft:c1']);
  await fireEvent.press(v.getByLabelText('Approve draft'));
  await tick(0);
  await act(async () => { alert.mock.calls[alert.mock.calls.length - 1][2]?.[0].onPress?.(); });
  await tick(0);
  alert.mockRestore();
  expect([pages(), locked(v)]).toEqual([['Clients', 'ClientDetail:c1'], FREE].map((x) => x));
});

it('walk 10: a refusal of today is still said the next time the file is opened, two days later, once', async () => {
  ending = { second: 60, error: refused(403, { code: 'ai_consent_required' }) };
  const v = await open(file('c1'));
  await generate(v);
  await at(20);
  await v.unmount();
  await at(172_800);
  const w = await open(file('c1'));
  expect(w.queryAllByText('AI help is off for this client')).toHaveLength(1);
});

it('walk 11: the refused coach comes back over Workouts: what stands there', async () => {
  ending = { second: 60, error: refused(422, { message: 'This program is too long.' }) };
  const v = await open(file('c1'));
  await generate(v);
  await at(20);
  await close(v);
  await tab(v, 'Workouts');
  await at(61);
  await build(v);
  expect([formOpen(v), v.queryAllByText('This program is too long.').length]).toEqual([true, 1]);
});

it('walk 12: the last reading fails once, and twice, on the page and after it was opened again', async () => {
  for (const [bad, line] of [[1, 'ready'], [2, 'nothing came']] as const) {
    pending = [];
    unread = () => false;
    const v = await open(file('c1'));
    await generate(v);
    await at(325);
    await v.unmount();
    pending = [draft('asked', PROGRAM, 300)];
    let left: number = bad;
    unread = () => { left -= 1; return left >= 0; };
    await at(332);
    const w = await open(file('c1'));
    expect(shown(w)).toBe('looking');
    await at(343);
    expect([bad, shown(w), locked(w)]).toEqual([bad, line, FREE]);
    // "Look in Pending AI drafts": it is there, and the page then says so.
    if (bad === 2) { await fireEvent.press(w.getByRole('button', { name: 'View pending drafts' })); await tick(0); expect(w.queryAllByText('Workout program')).toHaveLength(1); await close(w); expect(shown(w)).toBe('ready'); }
    await w.unmount();
    await act(async () => { authEvents.emit('logout'); });
  }
});
