/** LS seat, round 2 of growth-project-mobile#1250: the same with the fixes tried. Throwaway. */
import React from 'react';
import { Alert, ScrollView } from 'react-native';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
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
jest.mock('../components/coach/useDraftLook', () => jest.requireActual('../components/coach/useDraftLook.lscure'));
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

// ─── LS seat, round 2 ────────────────────────────────────────────────────────
const CURED: boolean = true;
const CREDITS = 'Your AI credits are used up.';
const readyProgram = async () => {
  const v = await open(file('c1'));
  await generate(v);
  lands(200);
  await at(215);
  expect(shown(v)).toBe('ready');
  return v;
};

describe('a second program is asked for beside a ready one, and nothing is written', () => {
  it.each<[string, object, boolean]>([
    ['refused, the form open', refused(402, { message: CREDITS }), false],
    ['refused, the form closed', refused(402, { message: CREDITS }), true],
    ['an HTTP error, the form closed', refused(503, {}), true],
    ['no signal at second 2, the form open', BROKE, false],
  ])('%s: the ready program keeps its row, and no form opens over it from Workouts', async (_, error, closed) => {
    const v = await readyProgram();
    ending = { second: 2, error };
    await generate(v);
    if (closed) await close(v);
    await at(4);
    if (!closed) await close(v);
    expect(shown(v)).toContain('ready');
    await build(v);
    expect(formOpen(v)).toBe(false);
    await review(v);
    expect(opened()).toEqual([['AIWorkoutDraft', 'asked']]);
  });
});

it('a program found in the pending ones while the phone waits, then an insight, then the answer opens the program: its row goes', async () => {
  ending = { second: 110, draftId: 'asked' };
  const v = await open(file('c1'));
  await generate(v);
  lands(50);
  await at(55);
  await lookAtPending(v);
  await tab(v, 'Logs');
  await tab(v, 'Summary');
  const t0 = started;
  ending = { second: 120, error: GAVE_UP };
  await generate(v, INSIGHT);
  await tick(112_000 - (performance.now() - t0));
  expect(opened()).toEqual([['AIWorkoutDraft', 'asked']]);
  expect(shown(v)).toBe('no line');
});

it('the insight is refused with a notice: "Try again" opens its form, and the ready program stands behind it and after it', async () => {
  const v = await readyProgram();
  ending = { second: 5, error: refused(403, { code: 'ai_consent_required' }) };
  await generate(v, INSIGHT);
  await close(v);
  await at(6);
  expect([shown(v), v.queryByTestId('coach-ai-refusal') !== null]).toEqual(['ready', true]);
  await fireEvent.press(v.getByText('Try again'));
  expect([formOpen(v), asks()]).toEqual([true, 2]);
  await close(v);
  await build(v);
  expect([formOpen(v), shown(v)]).toEqual([false, 'ready']);
});

it('an insight is ready, and a program asked for on Summary is refused: the insight keeps its row', async () => {
  const v = await open(file('c1'));
  await generate(v, INSIGHT);
  lands(200, draft('insight', INSIGHT, 200));
  await at(215);
  ending = { second: 5, error: refused(402, { message: CREDITS }) };
  await generate(v);
  await close(v);
  await at(6);
  expect(shown(v)).toBe('ready and other words');
  await review(v);
  expect([opened(), shown(v)]).toEqual([[['ClientInsight', 'insight']], 'other words']);
});

it('two quick taps on Generate for the insight beside a ready program: one ask, and the program keeps its row', async () => {
  const v = await readyProgram();
  await fireEvent.press(v.getByTestId('coach-ai-cta-insight'));
  const button = v.getByText('Generate');
  await act(async () => { void fireEvent.press(button); void fireEvent.press(button); });
  await tick(0);
  expect([asks(), shown(v)]).toEqual([2, 'ready and looking']);
});

it('sign-out with a ready program beside an insight on its way: nothing of either for the second coach, no timer, and the late answer opens nothing', async () => {
  const v = await readyProgram();
  ending = { second: 90, draftId: 'insight' };
  await generate(v, INSIGHT);
  await at(20);
  await act(async () => { authEvents.emit('logout'); });
  await v.unmount();
  const before = reads.length;
  await at(60);
  expect(reads).toHaveLength(before);
  const w = await open(file('c1'));
  expect([shown(w), locked(w)]).toEqual(['no line', FREE]);
  await at(100);
  expect([opened(), shown(w)]).toEqual([[], 'no line']);
  await build(w);
  expect(formOpen(w)).toBe(true);
});

it('the look ends while the section of the first tap from Workouts still asks whether the AI is on: the line, not the form', async () => {
  const v = await open(file('c1'));
  await generate(v);
  await at(125);
  await tab(v, 'Workouts');
  await at(329);
  const real = jest.mocked(api.get).getMockImplementation() as (url: string) => Promise<unknown>;
  jest.mocked(api.get).mockImplementation(async (url: string) => {
    if (url === '/coach/ai/status') await new Promise((r) => { setTimeout(r, 3000); });
    return real(url) as never;
  });
  await build(v);
  await at(333);
  expect([formOpen(v), shown(v)]).toEqual([false, 'nothing came']);
});

describe('after the approve, on a real page stack', () => {
  const names = (pages: ReturnType<Awaited<ReturnType<typeof realStack>>['pages']>) => pages.map((r) => `${r.name}:${(r.params as { clientId?: string } | undefined)?.clientId ?? ''}`);

  it('the file of A lies deeper, that of B between: A lies on B, and Back goes B, then A as it was', async () => {
    ending = { second: 90, draftId: 'asked' };
    const { v, nav, go, approve, back, pages } = await realStack();
    await go('c1', 'Sam Lee');
    await generate(v);
    await at(20);
    await close(v);
    const first = pages()[1].key;
    await act(async () => { nav.dispatch({ type: 'PUSH', payload: { name: 'ClientDetail', params: { clientId: 'c2', clientName: 'Kim Doe' } } }); });
    await at(91);
    expect(names(pages())).toEqual(['Clients:', 'ClientDetail:c1', 'ClientDetail:c2', 'AIWorkoutDraft:c1']);
    await approve();
    expect(names(pages())).toEqual(['Clients:', 'ClientDetail:c1', 'ClientDetail:c2', 'ClientDetail:c1']);
    await back();
    await back();
    expect([names(pages()), pages()[1].key]).toEqual([['Clients:', 'ClientDetail:c1'], first]);
  });

  it('a push message turned the open file of A into the file of B: the draft of A leaves B alone', async () => {
    ending = { second: 90, draftId: 'asked' };
    const { v, go, approve, back, pages } = await realStack();
    await go('c1', 'Sam Lee');
    await generate(v);
    await at(20);
    await close(v);
    await go('c2', 'Kim Doe'); // the same page takes the new client, as a link does
    expect(names(pages())).toEqual(['Clients:', 'ClientDetail:c2']);
    await at(91);
    await approve();
    expect(names(pages())).toEqual(['Clients:', 'ClientDetail:c2', 'ClientDetail:c1']);
    await back();
    expect(names(pages())).toEqual(['Clients:', 'ClientDetail:c2']);
  });

  it('a push message opens the file of B over the "Approved" alert: OK leaves B in front, and Back leads to A, never to the approved draft', async () => {
    pending = [OLD_PROGRAM];
    const { v, nav, go, back, pages } = await realStack();
    await go('c1', 'Sam Lee');
    await fireEvent.press(v.getByRole('button', { name: 'Check pending drafts' }));
    await tick(0);
    await fireEvent.press(v.getAllByText('Workout program')[0]);
    await tick(0);
    await fireEvent.press(v.getByLabelText('Approve draft'));
    await tick(0);
    await act(async () => { nav.navigate('ClientDetail', { clientId: 'c2', clientName: 'Kim Doe' }); });
    const calls = jest.mocked(Alert.alert).mock.calls;
    await act(async () => { calls[calls.length - 1][2]?.[0].onPress?.(); });
    await tick(0);
    expect(names(pages()).pop()).toBe('ClientDetail:c2');
    expect(names(pages())).not.toContain('AIWorkoutDraft:c1');
    await back();
    expect(names(pages()).pop()).toBe('ClientDetail:c1');
  });

  it('edits not saved, "Discard and approve" over the file of B: no second question, B stays', async () => {
    ending = { second: 90, draftId: 'asked' };
    const real = jest.mocked(api.get).getMockImplementation() as (url: string) => Promise<unknown>;
    jest.mocked(api.get).mockImplementation(async (url: string) => (url.startsWith('/coach/ai/drafts/')
      ? { data: { draftId: 'asked', generatedPayload: { weeks: [{ week: 1, notes: '', days: [] }] } } } : real(url)) as never);
    const { v, go, back, pages } = await realStack();
    await go('c1', 'Sam Lee');
    await generate(v);
    await at(20);
    await close(v);
    await back();
    await go('c2', 'Kim Doe');
    await at(91);
    await fireEvent.changeText(v.getByLabelText('Week 1 notes'), 'easy');
    await fireEvent.press(v.getByLabelText('Approve draft'));
    const calls = jest.mocked(Alert.alert).mock.calls;
    expect(calls[calls.length - 1][0]).toBe('Save edits first?');
    await act(async () => { calls[calls.length - 1][2]?.[1].onPress?.(); });
    await tick(0);
    const n = calls.length;
    await act(async () => { calls[n - 1][2]?.[0].onPress?.(); });
    await tick(0);
    expect([calls.length, names(pages())]).toEqual([n, ['Clients:', 'ClientDetail:c2', 'ClientDetail:c1']]);
  });
});

// ─── Made-up coaches: both kinds, ready rows left standing, errors, closed files, sign-outs ───────────────────────────
type Row = { id: string; kind: Kind };
interface Ask { kind: Kind; tap: number; before: number | null; found: Row | null; dropped: Row | null; ended?: boolean; told?: boolean; perhaps?: string; perhapsOpened?: boolean }
interface Book { ask: Ask | null; kept: Row | null }

function dice(seed: number) {
  let a = seed * 2654435761 >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

async function coach(seed: number): Promise<{ log: string[]; stats: Record<string, number> }> {
  const real = [global.setInterval, global.clearInterval] as const;
  try { return await walk(seed); } finally { [global.setInterval, global.clearInterval] = real; }
}
async function walk(seed: number): Promise<{ log: string[]; stats: Record<string, number> }> {
  const r = dice(seed);
  const between = (a: number, b: number) => a + Math.floor(r() * (b - a + 1));
  const stats: Record<string, number> = { posts: 0, rowHeld: 0, keptRow: 0, unreadEnd: 0, forms: 0 };
  const log: string[] = [];
  const rows: { id: string; type: Kind; clientId: string; createdAt: string }[] = [];
  let books: Record<string, Book> = { c1: { ask: null, kept: null }, c2: { ask: null, kept: null } };
  let here = 'c1';
  let fileOpen = false;
  let onSummary = false;
  let section = 0;
  let form = false;
  let posts = 0;
  let nth = 0;
  let kindOfForm: Kind = PROGRAM;
  let badReads = 0;
  let inInbox = false;
  let fault = '';
  const wrong = (what: string) => { throw new Error(`coach ${seed}: ${what}\n${log.join('\n')}`); };
  const alive = new Set<unknown>();
  const [set, clear] = [global.setInterval, global.clearInterval];
  global.setInterval = ((f: () => void, ms: number) => { const id = set(f, ms); if (ms === 10_000) alive.add(id); return id; }) as typeof setInterval;
  global.clearInterval = ((id: never) => { alive.delete(id); clear(id); }) as typeof clearInterval;

  const listed = (c: string, list: typeof rows) => {
    const { ask } = books[c];
    if (!ask) return;
    const own = list.filter((d) => d.type === ask.kind);
    if (ask.before === null) {
      ask.before = Math.max(...list.map((d) => Date.parse(d.createdAt)));
      if (performance.now() - ask.tap >= 10_000) ask.perhaps = own[0]?.id;
      return;
    }
    const before = ask.before;
    const d = own.find((x) => Date.parse(x.createdAt) > before);
    if (d) ask.found = { id: d.id, kind: d.type };
    else if (ask.perhapsOpened && !inInbox && performance.now() - ask.tap >= 330_000) books[c].ask = null; // the look ends without a word
  };
  const write = (c: string, type: Kind, id: string) => { rows.unshift({ id, type, clientId: c, createdAt: new Date(Date.now()).toISOString() }); };
  jest.mocked(api.get).mockImplementation((async (url: string) => {
    if (url === '/coach/ai/status') return { data: { ready: true } };
    if (!url.startsWith('/coach/ai/drafts?')) return { data: {} };
    const q = new URLSearchParams(url.split('?')[1]);
    const c = q.get('clientId') as string;
    if (!fileOpen || c !== here) fault = `a list of ${c} was read while its file was closed`; // the app swallows what is thrown here
    if (!books[c].ask?.perhapsOpened && r() < badReads) throw BROKE;
    const data = rows.filter((d) => d.clientId === c).slice(0, 20);
    listed(c, data);
    return { data };
  }) as never);
  jest.mocked(api.post).mockImplementation((async () => new Promise((resolve, reject) => {
    posts += 1;
    nth += 1;
    const id = `d${nth}`;
    const c = here;
    const kind = kindOfForm;
    const mineBook = books[c];
    const mine = mineBook.ask as Ask;
    const at0 = section;
    const what = r();
    const end = (s: number, how: 'lost' | 'answer' | 'refused', go: () => void) => setTimeout(() => {
      const book = books[c];
      const same = at0 === section && fileOpen && onSummary;
      if (how !== 'refused' && same) form = false;
      if (how === 'answer' && book.ask === mine) book.ask = null;
      else if (how === 'answer' && CURED && books[c] === mineBook) { if (book.kept?.id === id) book.kept = null; if (book.ask?.dropped?.id === id) book.ask.dropped = null; }
      if (how === 'refused' && book.ask === mine && !mine.found) {
        if (CURED && !book.kept) book.kept = mine.dropped;
        if (same && form) book.ask = null; else mine.ended = true;
      }
      log.push(`  ${c} ${id} ${how}`);
      go();
    }, s * 1000);
    const wrote = (s: number) => setTimeout(() => { write(c, kind, id); log.push(`  ${c} ${id} ${kind} written`); }, s * 1000);
    if (what < 0.45) { end(120, 'lost', () => reject(GAVE_UP)); if (r() < 0.8) wrote(between(100, 325)); }
    else if (what < 0.55) { const s = between(11, 100); end(s, 'lost', () => reject(BROKE)); if (r() < 0.7) wrote(between(5, 300)); }
    else if (what < 0.7) { const s = between(5, 118); wrote(s - 1); end(s, 'answer', () => resolve({ data: { draftId: id } })); }
    else { const s = between(2, 110); if (r() < 0.25) wrote(Math.max(1, s - 5)); end(s, 'refused', () => reject(r() < 0.5 ? refused(402, { message: CREDITS }) : refused(504, {}))); }
  })) as never);

  let v = null as View | null;
  const live = (a: Ask | null) => a !== null && !a.ended && !a.found && !a.told;
  const standing = (b: Book) => [b.ask?.found, b.kept].filter(Boolean) as Row[];
  const look = () => {
    const book = books[here];
    const { ask } = book;
    if (fault) wrong(fault);
    if (posts !== stats.posts) wrong(`${stats.posts} presses, ${posts} asks`);
    if (alive.size > (fileOpen && ask && !ask.ended && !ask.found ? 1 : 0)) wrong(`${alive.size} timers`);
    if (!v || !onSummary) return;
    const s = shown(v);
    const row = standing(book);
    if (s.includes('ready') !== row.length > 0) wrong(`the page says "${s}", ready are ${JSON.stringify(row)}`);
    if (row.length) stats.rowHeld += 1;
    if (row.length && ask && !ask.found) stats.keptRow += 1;
    if (s.includes('looking') && !live(ask)) wrong(`"${s}" with no ask on its way`);
    if (s.includes('nothing came')) {
      if (!ask || ask.found || ask.ended || performance.now() - ask.tap < 330_000) wrong(`"${s}" too early or untrue`);
      (ask as Ask).told = true;
    }
    if (ask?.ended && !ask.found) { if (!s.includes('other words')) wrong(`"${s}", and the refusal is not said`); ask.told = true; }
    if (asks() !== posts || posts !== nth) wrong('asks');
  };
  const openedRow = (id: string) => {
    const book = books[here];
    if (book.ask?.dropped?.id === id) book.ask.dropped = null;
    if (book.kept?.id === id) book.kept = null;
    else if (book.ask?.found?.id === id) book.ask = null;
    else if (book.ask?.perhaps === id) { if (book.ask.told) book.ask = null; else book.ask.perhapsOpened = true; }
    const i = rows.findIndex((d) => d.id === id);
    if (r() < 0.5 && i >= 0) rows.splice(i, 1);
  };
  const shut = async () => {
    if (!v) return;
    await v.unmount();
    v = null;
    fileOpen = false;
    onSummary = false;
    form = false;
    const { ask } = books[here];
    if (ask?.told && !ask.found) books[here].ask = null;
  };
  const enter = async (c: string) => {
    here = c;
    fileOpen = true;
    onSummary = true;
    section += 1;
    v = await open(file(c));
  };
  await enter('c1');
  for (let step = 0; step < 26; step += 1) {
    badReads = r() < 0.25 ? 0.7 : 0;
    const book = books[here];
    const pick = r();
    if (!v) {
      if (pick < 0.12) {
        log.push('sign-out');
        await act(async () => { authEvents.emit('logout'); });
        books = { c1: { ask: null, kept: null }, c2: { ask: null, kept: null } };
      } else { const c = r() < 0.7 ? 'c1' : 'c2'; log.push(`open ${c}`); await enter(c); }
    } else if (form) {
      if (v.queryByText('Generate') && pick < 0.75) {
        const prev = standing(book);
        const kind = kindOfForm;
        log.push(`generate ${kind} over ${JSON.stringify(prev)}`);
        if (live(book.ask) && !book.ask?.perhapsOpened) wrong('a form over an ask on its way');
        book.kept = prev.find((d) => d.kind !== kind) ?? null;
        book.ask = { kind, tap: performance.now(), before: null, found: null, dropped: prev.find((d) => d.kind === kind) ?? null };
        stats.posts += 1;
        const button = v.getByText('Generate');
        await act(async () => { void fireEvent.press(button); if (r() < 0.2) void fireEvent.press(button); });
        await tick(0);
        form = formOpen(v);
      } else { log.push('close the form'); await close(v); form = false; }
    } else if (pick < 0.3) {
      log.push(`Build, ready ${JSON.stringify(standing(book))}`);
      const row = standing(book).length > 0;
      const { ask } = book;
      const wasLive = live(ask);
      const free = ask?.perhapsOpened === true;
      if (onSummary) { onSummary = false; }
      section += 1;
      onSummary = true;
      await build(v);
      form = formOpen(v);
      if (form) stats.forms += 1;
      if (form && (row || (wasLive && !free))) wrong('a form over a ready draft, an ask on its way or an end nobody has read');
      if (!form && !row && !wasLive && standing(book).length === 0) wrong('no form, and nothing to say');
      if (!form && !row && shown(v).includes('nothing came')) stats.unreadEnd += 1;
      kindOfForm = PROGRAM;
    } else if (!onSummary) {
      log.push('Summary');
      onSummary = true;
      section += 1;
      await tab(v, 'Summary');
    } else if (pick < 0.42) { log.push('Workouts'); onSummary = false; await tab(v, 'Workouts'); }
    else if (pick < 0.52) { log.push('close the file'); await shut(); }
    else if (pick < 0.62 && standing(book).length) {
      const want = standing(book)[0];
      log.push(`review ${want.id}`);
      mockNavigate.mockClear();
      await review(v);
      if (opened()[0][1] !== want.id) wrong(`opened ${opened()[0][1]}, not ${want.id}`);
      openedRow(want.id);
    } else if (pick < 0.75) {
      log.push('pending');
      inInbox = true;
      await fireEvent.press(v.queryByRole('button', { name: 'Check pending drafts' }) ?? v.queryByRole('button', { name: 'View pending drafts' }) ?? v.getByTestId('coach-ai-cta-insight'));
      await tick(0);
      inInbox = false;
      if (formOpen(v)) { kindOfForm = INSIGHT; form = true; } else {
        const all = v.queryAllByRole('button', { name: /^Open .* draft$/ });
        if (all.length && r() < 0.4) {
          const place = between(0, all.length - 1);
          mockNavigate.mockClear();
          await fireEvent.press(all[place]);
          const id = opened()[0][1] as string;
          log.push(`  opened ${id} there`);
          openedRow(id);
        } else await close(v);
      }
    } else if (!locked(v)[0]) {
      kindOfForm = r() < 0.65 ? INSIGHT : PROGRAM;
      log.push(`form ${kindOfForm}`);
      await fireEvent.press(v.getByTestId(kindOfForm === PROGRAM ? 'coach-ai-cta-workout' : 'coach-ai-cta-insight'));
      form = true;
    }
    look();
    const wait = r() < 0.25 ? 0 : between(1, r() < 0.3 ? 130 : 25);
    for (let s = 0; s < wait; s += 5) { await tick(Math.min(5, wait - s) * 1000); if (v && form) form = formOpen(v); look(); }
    log.push(`+${wait}s ${v && onSummary ? shown(v) : ''}`);
  }
  await shut();
  if (alive.size) wrong('a timer after the file was closed');
  await tick(400_000);
  await act(async () => { authEvents.emit('logout'); });
  if (alive.size) wrong('a timer at the end');
  return { log, stats };
}

describe('made-up coaches with both kinds', () => {
  it.each([...Array(6)].map((_, i) => i))('lot %d', async (lot) => {
    const sum: Record<string, number> = {};
    const bad: string[] = [];
    for (let i = 0; i < 25; i += 1) {
      try {
        const { stats } = await coach(lot * 1000 + i + 1);
        Object.entries(stats).forEach(([k, n]) => { sum[k] = (sum[k] ?? 0) + n; });
      } catch (e) { bad.push(String((e as Error).message).slice(0, 2500)); }
      await act(async () => { authEvents.emit('logout'); });
      await cleanup();
      jest.clearAllTimers();
      jest.mocked(api.post).mockClear();
    }
    process.stdout.write(`LOT ${lot} ${JSON.stringify(sum)} bad ${bad.length}\n`);
    expect(bad.slice(0, 2)).toEqual([]);
    expect(sum.keptRow).toBeGreaterThan(0);
  }, 240_000);
});
