/**
 * DRAFT-FOUND-M: a coach asks for a program or an insight, and the phone gives up waiting before the server has written it.
 * The page then looks for the draft that was asked for. These tests drive the real Coach AI section, and the real client
 * file around it, against a small server with a list and a clock of its own. Every second below is counted from the tap.
 */
import React from 'react';
jest.mock('../screens/coach/AIWorkoutDraftScreen', () => jest.requireActual('../screens/coach/AIWorkoutDraftScreen.lscure'));\njest.mock('../components/coach/useDraftLook', () => jest.requireActual('../components/coach/useDraftLook.lscure'));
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

// ===== LS lens, growth-project-mobile#1250 round 1 =====
/** The timers of the look that are still running. */
let running: Set<unknown>;
beforeEach(() => {
  running = new Set();
  const [set, clear] = [global.setInterval, global.clearInterval];
  jest.spyOn(global, 'setInterval').mockImplementation(((fn: () => void, ms?: number) => {
    const id = set(fn, ms);
    if (ms === 10_000) running.add(id);
    return id;
  }) as never);
  jest.spyOn(global, 'clearInterval').mockImplementation(((id: never) => { running.delete(id); clear(id); }) as never);
});
const close = (v: View) => fireEvent.press(v.getByRole('button', { name: 'Close' }));

describe('SWEEP the file is left and opened again', () => {
  const cases: [number, number, number | null][] = [];
  for (const left of [1, 20, 130, 200, 329]) for (const back of [20, 130, 200, 329, 331, 400]) for (const prog of [100, 119, 200, 290, 329, null]) if (left < back) cases.push([left, back, prog]);
  it.each(cases)('left %d back %d program %s', async (left, back, prog) => {
    pending = [OLD_INSIGHT, OLD_PROGRAM];
    const v = await open(file('c1'));
    await generate(v);
    if (prog !== null) lands(prog);
    await at(left);
    await v.unmount();
    expect(running.size).toBe(0);
    const n = reads.length;
    await at(back);
    expect([reads.length, running.size]).toEqual([n, 0]);
    const w = await open(file('c1'));
    const want = back < 120 ? 'looking' : prog !== null && prog <= back ? 'ready' : back >= 330 ? 'nothing came' : 'looking';
    expect([shown(w), running.size]).toEqual([want, want === 'looking' ? 1 : 0]);
    if (want !== 'nothing came') {
      await build(w);
      expect([formOpen(w), shown(w), asks()]).toEqual([false, want, 1]);
    }
    await at(prog === null ? Math.max(back, 341) : Math.max(back, prog + 10, 131));
    if (want === 'looking') expect([shown(w), locked(w)]).toEqual([prog === null ? 'nothing came' : 'ready', FREE]);
    if (prog !== null) {
      await build(w);
      expect([formOpen(w), asks()]).toEqual([false, 1]);
      await review(w);
      expect(opened()).toEqual([['AIWorkoutDraft', 'asked']]);
    }
    await w.unmount();
    const m = reads.length;
    await at(900);
    expect([reads.length, running.size]).toEqual([m, 0]);
  });
});

it('F1 found in the pending ones while the phone still waits, then the ask ends with a 504: the ready row stays', async () => {
  ending = { second: 100, error: refused(504, {}) };
  const v = await open(file('c1'));
  await generate(v);
  lands(50);
  await at(55);
  await close(v);
  await fireEvent.press(v.getByRole('button', { name: 'Check pending drafts' }));
  await tick(0);
  await close(v);
  expect(shown(v)).toBe('ready');
  await at(101);
  expect(shown(v)).toBe('ready');
});
it('F1b the same, and the coach is on Workouts then: "Build a program with AI" opens no form', async () => {
  ending = { second: 100, error: refused(504, {}) };
  const v = await open(file('c1'));
  await generate(v);
  lands(50);
  await at(55);
  await close(v);
  await fireEvent.press(v.getByRole('button', { name: 'Check pending drafts' }));
  await tick(0);
  await close(v);
  await tab(v, 'Workouts');
  await at(101);
  await build(v);
  expect([formOpen(v), shown(v)]).toEqual([false, 'ready']);
});
it('F1c the same with the form open again at the refusal', async () => {
  ending = { second: 100, error: refused(504, {}) };
  const v = await open(file('c1'));
  await generate(v);
  lands(50);
  await at(55);
  await close(v);
  await fireEvent.press(v.getByRole('button', { name: 'Check pending drafts' }));
  await tick(0);
  await close(v);
  await fireEvent.press(v.getByTestId('coach-ai-cta-workout'));
  await at(101);
  await close(v);
  expect(shown(v)).toBe('ready');
});

it('F6 the coach allows Roman in the form, the file goes before the grant is answered, and the file is opened again: one timer, none after the end', async () => {
  let grant: (v: unknown) => void = () => undefined;
  jest.spyOn(coachAiConsentApi, 'grant').mockImplementation(() => new Promise((r) => { grant = r as never; }) as never);
  ending = { second: 5, error: refused(403, { code: 'coach_ai_consent_required' }) };
  const v = await open(file('c1'));
  await generate(v);
  await at(6);
  await fireEvent.press(v.getByTestId('coach-ai-refusal-turn-on'));
  await fireEvent.press(v.getByTestId('coach-ai-refusal-coach-sheet-allow'));
  await v.unmount();
  ending = { second: 120, error: GAVE_UP };
  await act(async () => { grant({ kind: 'ok', status: { state: 'granted', granted: true, asked: true } }); });
  await tick(0);
  expect([asks(), running.size]).toEqual([2, 0]);
});
it('F6b as F6, then opened: nothing is read after the end', async () => {
  let grant: (v: unknown) => void = () => undefined;
  jest.spyOn(coachAiConsentApi, 'grant').mockImplementation(() => new Promise((r) => { grant = r as never; }) as never);
  ending = { second: 5, error: refused(403, { code: 'coach_ai_consent_required' }) };
  const v = await open(file('c1'));
  await generate(v);
  await at(6);
  await fireEvent.press(v.getByTestId('coach-ai-refusal-turn-on'));
  await fireEvent.press(v.getByTestId('coach-ai-refusal-coach-sheet-allow'));
  await v.unmount();
  ending = { second: 120, error: GAVE_UP };
  await act(async () => { grant({ kind: 'ok', status: { state: 'granted', granted: true, asked: true } }); });
  await tick(0);
  const w = await open(file('c1'));
  await at(400);
  const n = reads.length;
  await at(1000);
  expect([shown(w), reads.length - n, running.size]).toEqual(['nothing came', 0, 0]);
});

describe('two at once', () => {
  it('two files of two clients open at the same time, both asked: each reads its own and finds its own', async () => {
    const v = await open(<>{file('c1')}{file('c2')}</>);
    const lists = () => jest.mocked(api.get).mock.calls.map(([u]) => String(u)).filter((u) => u.includes('drafts?')).map((u) => new URLSearchParams(u.split('?')[1]).get('clientId'));
    for (const i of [0, 1]) {
      await fireEvent.press(v.getAllByTestId('coach-ai-cta-workout')[i]);
      if (i === 0) { counting = true; started = performance.now(); second = 0; }
      await act(async () => { void fireEvent.press(v.getByText('Generate')); });
      await tick(0);
      await fireEvent.press(v.getByRole('button', { name: 'Close' }));
    }
    expect([asks(), running.size]).toEqual([2, 2]);
    lands(200, draft('of-a', PROGRAM, 200));
    lands(250, draft('of-b', PROGRAM, 250, 'c2'));
    await at(215);
    expect([v.getAllByTestId('coach-ai-draft-ready-banner').length, v.getAllByText(LOOKING).length, running.size]).toEqual([1, 1, 1]);
    const n = lists().length;
    await at(245);
    expect(new Set(lists().slice(n))).toEqual(new Set(['c2']));
    await at(265);
    expect([v.getAllByTestId('coach-ai-draft-ready-banner').length, running.size]).toEqual([2, 0]);
    await fireEvent.press(v.getAllByTestId('coach-ai-draft-ready-banner')[1]);
    expect(mockNavigate.mock.calls.map(([, p]) => [p.clientId, p.draftId])).toEqual([['c2', 'of-b']]);
    expect(v.getAllByTestId('coach-ai-draft-ready-banner')).toHaveLength(1);
  });
  it('of two copies the first one is closed: the look goes on with one timer, and stops with the second', async () => {
    const one = await open(file('c1'));
    await generate(one);
    await at(130);
    const two = await open(file('c1'));
    await one.unmount();
    expect(running.size).toBe(1);
    await two.unmount();
    expect(running.size).toBe(0);
  });
  it('the file is opened and closed twenty times during the look: one timer', async () => {
    let v = await open(file('c1'));
    await generate(v);
    for (let i = 0; i < 20; i += 1) { await at(125 + i); await v.unmount(); v = await open(file('c1')); }
    expect(running.size).toBe(1);
    const n = reads.length;
    await at(195);
    expect(reads.length - n).toBe(5);
  });
  it('React in strict mode: one timer', async () => {
    const v = await open(<React.StrictMode>{file('c1')}</React.StrictMode>);
    await generate(v);
    await at(130);
    expect(running.size).toBe(1);
    await v.unmount();
    expect(running.size).toBe(0);
  });
});

describe('sign-out', () => {
  it('a list of the first coach is still on its way at the sign-out; the second coach asks for the same client: only the second ask counts', async () => {
    slow = (s) => (s === 130 ? 8_000 : 0);
    const v = await open(file('c1'));
    await generate(v);
    lands(128, draft('of-first', PROGRAM, 128));
    await at(131);
    await act(async () => { authEvents.emit('logout'); });
    await v.unmount();
    slow = () => 0;
    pending = [];
    const w = await open(file('c1'));
    await generate(w);
    await at(119);
    expect([shown(w), opened(), running.size]).toEqual(['no line', [], 1]);
    await at(200);
    expect([shown(w), locked(w), running.size]).toEqual(['looking', SHUT, 1]);
  });
  it.each([
    ['a ready row', 200, 215], ['the end', null, 341],
  ])('%s stands at the sign-out: the second coach sees nothing of it, and the form opens', async (_, prog, when) => {
    const v = await open(file('c1'));
    await generate(v);
    if (prog) lands(prog as number);
    await at(when as number);
    await act(async () => { authEvents.emit('logout'); });
    await v.unmount();
    const w = await open(file('c1'));
    expect(shown(w)).toBe('no line');
    await build(w);
    expect(formOpen(w)).toBe(true);
  });
  it('a refusal nobody read, then a sign-out: gone', async () => {
    ending = { second: 60, error: refused(402, { message: 'Your AI credits are used up.' }) };
    const v = await open(file('c1'));
    await generate(v);
    await at(10);
    await v.unmount();
    await at(61);
    await act(async () => { authEvents.emit('logout'); });
    const w = await open(file('c1'));
    expect(shown(w)).toBe('no line');
  });
});

describe('refusals', () => {
  const CREDITS = 'Your AI credits are used up.';
  it('another client is open when it comes: nothing there, and it is said in the right file', async () => {
    ending = { second: 60, error: refused(402, { message: CREDITS }) };
    const v = await open(file('c1'));
    await generate(v);
    await at(10);
    await v.unmount();
    const b = await open(file('c2'));
    await at(61);
    expect(b.queryByText(CREDITS) === null).toBe(true);
    await b.unmount();
    const a = await open(file('c1'));
    expect(a.queryAllByText(CREDITS)).toHaveLength(1);
  });
  it('the file opened again shows another tab first: the refusal is kept until Summary was seen', async () => {
    ending = { second: 60, error: refused(402, { message: CREDITS }) };
    const v = await open(file('c1'));
    await generate(v);
    await at(10);
    await v.unmount();
    await at(61);
    const a = await open(file('c1'));
    await tab(a, 'Summary');
    expect(a.queryAllByText(CREDITS)).toHaveLength(1);
  });
  it('N the other form (weekly insight) is open when the program is refused: the words are on the page once it is closed', async () => {
    ending = { second: 60, error: refused(402, { message: CREDITS }) };
    const v = await open(file('c1'));
    await generate(v);
    await at(10);
    await close(v);
    await fireEvent.press(v.getByTestId('coach-ai-cta-insight'));
    await at(61);
    expect(v.queryAllByText(CREDITS)).toHaveLength(1);
    await close(v);
    expect(v.queryAllByText(CREDITS)).toHaveLength(1);
  });
});

describe('the real pages', () => {
  const alert = () => jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const nav = createNavigationContainerRef<ParamListBase>();
  const Stack = createNativeStackNavigator();
  const app = () => (
    <NavigationContainer ref={nav}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Clients">{() => null}</Stack.Screen>
        <Stack.Screen name="ClientDetail" component={ClientDetailScreen as React.ComponentType<object>} />
        <Stack.Screen name="AIWorkoutDraft" component={AIWorkoutDraftScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
  const pages = () => nav.getRootState().routes.map((r) => `${r.name}:${(r.params as { clientId?: string } | undefined)?.clientId ?? ''}`);
  const go = async (name: string, params?: object) => { await act(async () => { (nav as never as { navigate: (n: string, p?: object) => void }).navigate(name, params); }); await tick(0); };
  const press = async (a: ReturnType<typeof alert>, text: string) => {
    const buttons = a.mock.calls[a.mock.calls.length - 1][2] ?? [];
    await act(async () => { await buttons.find((b) => b.text === text)?.onPress?.(); });
    await tick(0);
  };
  beforeEach(() => { mockRealStack = true; });

  it('F3 the answer for A opens its draft over the file of B; after the approve the file of B is still there', async () => {
    const a = alert();
    ending = { second: 60, draftId: 'answer' };
    const v = await open(app());
    await go('ClientDetail', { clientId: 'c1', clientName: 'Sam Lee', initialTab: 'summary' });
    await generate(v);
    await at(10);
    await close(v);
    await act(async () => { nav.goBack(); });
    await go('ClientDetail', { clientId: 'c2', clientName: 'Kim Doe', initialTab: 'logs' });
    await at(61);
    expect(pages()).toEqual(['Clients:', 'ClientDetail:c2', 'AIWorkoutDraft:c1']);
    await fireEvent.press(v.getByLabelText('Approve draft'));
    await tick(0);
    await press(a, 'OK');
    expect(pages()).toContain('ClientDetail:c2');
    a.mockRestore();
  });
  it('the draft of A over the list of clients: after the approve the file of A lies on the list', async () => {
    const a = alert();
    ending = { second: 60, draftId: 'answer' };
    const v = await open(app());
    await go('ClientDetail', { clientId: 'c1', clientName: 'Sam Lee', initialTab: 'summary' });
    await generate(v);
    await at(10);
    await close(v);
    await act(async () => { nav.goBack(); });
    await at(61);
    await fireEvent.press(v.getByLabelText('Approve draft'));
    await tick(0);
    await press(a, 'OK');
    expect(pages()).toEqual(['Clients:', 'ClientDetail:c1']);
    a.mockRestore();
  });
  it('edits that are discarded, then the approve: no second question, back on the file', async () => {
    const a = alert();
    const real = jest.mocked(api.get).getMockImplementation()!;
    jest.mocked(api.get).mockImplementation(async (url: string, ...rest) => (url.startsWith('/coach/ai/drafts/')
      ? { data: { draftId: 'old-program', generatedPayload: { weeks: [{ week: 1, notes: '', days: [{ day: 1, focus: 'Push', exercises: [] }] }] } } } as never
      : real(url, ...rest)));
    pending = [OLD_PROGRAM];
    const v = await open(app());
    await go('ClientDetail', { clientId: 'c1', clientName: 'Sam Lee', initialTab: 'summary' });
    await fireEvent.press(v.getByRole('button', { name: 'Check pending drafts' }));
    await tick(0);
    await fireEvent.press(v.getByText('Workout program'));
    await tick(0);
    await fireEvent.changeText(v.getByLabelText('Week 1 notes'), 'easy');
    await fireEvent.press(v.getByLabelText('Approve draft'));
    await press(a, 'Discard and approve');
    await press(a, 'OK');
    expect(pages()).toEqual(['Clients:', 'ClientDetail:c1']);
    expect(a.mock.calls.map(([t]) => t)).not.toContain('Discard edits?');
    a.mockRestore();
  });
});

describe('the phone is put away', () => {
  it.each([[60, 100], [60, 400], [10, 340], [130, 331], [200, 900]])('from second %d for %d seconds, with the file closed or open: the program of second 200 is ready, or the end is said, and one ask was sent', async (from, long) => {
    for (const left of [false, true]) {
      pending = [OLD_PROGRAM];
      ending = { second: 120, error: GAVE_UP };
      const v = await open(file('c1'));
      await generate(v);
      const n = asks();
      await at(from);
      if (left) await v.unmount();
      pending = [draft('asked', PROGRAM, 200), OLD_PROGRAM];
      const awake = putAway(long * 1000);
      const w = left ? await open(file('c1')) : v;
      await at(from + 135);
      expect([shown(w), locked(w), asks() - n]).toEqual(['ready', FREE, 0]);
      await review(w);
      await w.unmount();
      awake.mockRestore();
      await act(async () => { authEvents.emit('logout'); });
      expect(running.size).toBe(0);
    }
  });
});

it('the last reading fails while the file is closed under it: opened again it tries twice, then says the end', async () => {
  unread = (s) => s >= 330;
  slow = (s) => (s >= 330 ? 5_000 : 0);
  const v = await open(file('c1'));
  await generate(v);
  await at(332);
  await v.unmount();
  await at(340);
  const w = await open(file('c1'));
  expect(shown(w)).toBe('looking');
  await at(346);
  expect(shown(w)).toBe('looking');
  await at(356);
  expect([shown(w), locked(w), running.size]).toEqual(['nothing came', FREE, 0]);
});


it('N4 the list could not be read at the tap, the coach opens an older program from the pending ones, and the asked one never comes: the end is said', async () => {
  pending = [OLD_PROGRAM];
  unread = (s) => s < 10;
  const v = await open(file('c1'));
  await generate(v);
  await at(150);
  await openPending(v);
  expect([opened(), shown(v)]).toEqual([[['AIWorkoutDraft', 'old-program']], 'looking']);
  await at(341);
  expect(shown(v)).toBe('nothing came');
});
it('the open page changes from client A to B and back to A during the look: the look of A stands still and goes on, one timer', async () => {
  const v = await open(file('c1'));
  await generate(v);
  lands(170);
  await at(130);
  await v.rerender(file('c2'));
  await tick(0);
  const n = reads.length;
  expect([shown(v), running.size]).toEqual(['no line', 0]);
  await at(180);
  expect(reads).toHaveLength(n);
  await v.rerender(file('c1'));
  await tick(0);
  expect([shown(v), running.size]).toEqual(['ready', 0]);
});
