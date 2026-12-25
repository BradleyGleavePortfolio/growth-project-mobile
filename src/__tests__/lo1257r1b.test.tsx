/**
 * DRAFT-FOUND-M: a coach asks for a program or an insight, and the phone gives up waiting before the server has written it.
 * The page then looks for the draft that was asked for. These tests drive the real Coach AI section, and the real client
 * file around it, against a small server with a list and a clock of its own. Every second below is counted from the tap.
 */
import React from 'react';
import { Alert, ScrollView, View as Box } from 'react-native';
import { act, fireEvent, render, within } from '@testing-library/react-native';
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
/** The coach's AI is on, and how many ms the server takes to say so. */
let aiOn: boolean;
let aiTakes: number;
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
  aiTakes = 0;
  ending = { second: 120, error: GAVE_UP };
  jest.mocked(api.get).mockReset().mockImplementation(async (url: string) => {
    if (url === '/coach/ai/status') {
      if (aiTakes) await new Promise((r) => { setTimeout(r, aiTakes); });
      return { data: { ready: aiOn } };
    }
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
  /** `meanwhile`: what happens while the box that says "approved" is up. */
  const approve = async (meanwhile?: () => Promise<void>) => {
    await fireEvent.press(v.getByLabelText('Approve draft'));
    await tick(0);
    await meanwhile?.();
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

// ─── LO seat, round 1 of #1257, second file: the draft page and a second answer; made-up coaches on a real stack ────
const REFUSED = refused(402, { message: 'Your AI credits are used up.' });
type Route = { key: string; name: string; params?: object };
const Clients = () => null;
const Insight = () => null;
const File = (p: Props) => <Box testID={`file-${p.route.key}`}><ClientDetailScreen {...p} /></Box>;
async function stack(keyed: boolean) {
  mockRealStack = true;
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  alert.mockClear();
  const nav = createNavigationContainerRef<ParamListBase>();
  const Stack = createNativeStackNavigator();
  const id = keyed ? { getId: ({ params }: { params?: object }) => (params as { draftId?: string } | undefined)?.draftId } : {};
  const v = await open(
    <NavigationContainer ref={nav}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Clients" component={Clients} />
        <Stack.Screen name="ClientDetail" component={File as unknown as React.ComponentType<object>} />
        <Stack.Screen name="AIWorkoutDraft" component={AIWorkoutDraftScreen} {...id} />
        <Stack.Screen name="ClientInsight" component={Insight} {...id} />
      </Stack.Navigator>
    </NavigationContainer>,
  );
  const go = async (clientId: string) => {
    await act(async () => { nav.navigate('ClientDetail', { clientId, clientName: clientId === 'c1' ? 'Sam Lee' : 'Kim Doe', initialTab: 'summary' }); });
    await tick(0);
  };
  const pages = () => nav.getRootState().routes as Route[];
  const names = () => pages().map((r) => { const p = r.params as { clientId?: string; draftId?: string } | undefined; return p?.draftId ?? p?.clientId ?? r.name; });
  const ok = async () => { await act(async () => { alert.mock.calls[alert.mock.calls.length - 1][2]?.[0].onPress?.(); }); await tick(0); };
  return { v, nav, alert, go, pages, names, ok, back: async () => { await act(async () => { nav.goBack(); }); await tick(0); } };
}

describe.each([['as the app is', false], ['with one page for each draft (getId)', true]])('LO1257b the answer for one program comes while the coach works in the draft page of another, %s', (_, keyed) => {
  beforeEach(() => {
    const real = jest.mocked(api.get).getMockImplementation() as (url: string) => Promise<unknown>;
    jest.mocked(api.get).mockImplementation(async (url: string) => (url.startsWith('/coach/ai/drafts/')
      ? { data: { draftId: url.split('/').pop(), generatedPayload: { weeks: [{ week: 1, notes: '', days: [] }] } } } : real(url)) as never);
  });
  const openOnlyPending = async (v: View) => {
    await fireEvent.press(v.getByRole('button', { name: 'Check pending drafts' }));
    await tick(0);
    await fireEvent.press(v.getByText('Workout program'));
    await tick(0);
  };

  it.each([['of client B', 'c2'], ['of the same client, the first program', 'c1']])('edits typed into a draft %s are still there', async (__, whose) => {
    pending = [draft('open-one', PROGRAM, -3600, whose)];
    ending = { second: 60, draftId: 'new-one' };
    const { v, go, back, names, alert } = await stack(keyed);
    await go('c1');
    await generate(v);
    await at(5);
    await close(v);
    if (whose === 'c2') { await back(); await go('c2'); }
    await openOnlyPending(v);
    await fireEvent.changeText(v.getByLabelText('Week 1 notes'), 'easy');
    await at(61);
    const now = names();
    if (now.includes('open-one')) await back();
    const note = v.queryAllByLabelText('Week 1 notes').map((b) => b.props.value);
    expect([now, note, alert.mock.calls.length]).toEqual([['Clients', whose, 'open-one', 'new-one'], ['easy'], 0]);
  });

  it('the box "approved" of B is up: OK takes the page of B away, the new program of A stays in front', async () => {
    pending = [draft('open-one', PROGRAM, -3600, 'c2')];
    ending = { second: 60, draftId: 'new-one' };
    const { v, go, back, names, ok } = await stack(keyed);
    await go('c1');
    await generate(v);
    await at(5);
    await close(v);
    await back();
    await go('c2');
    await openOnlyPending(v);
    await fireEvent.press(v.getByLabelText('Approve draft'));
    await at(61);
    await ok();
    expect(names()).toEqual(['Clients', 'c2', 'new-one']);
  });
});

// Made-up coaches with a real page stack: files of two clients, drafts opened, approved with a push message over the box.
interface Row { id: string; kind: Kind }
interface Ask { id: string; kind: Kind; snap: Row[]; state: 'waiting' | 'found' | 'failed' | 'over'; tap: number }
describe('LO1257b made-up coaches on a real page stack', () => {
  const rng = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  it.each([...Array(60)].map((_, i) => i))('coach %d', async (seed) => {
    const rnd = rng(seed * 7919 + 3);
    const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
    const log: string[] = [];
    const wrong = (what: string) => { throw new Error(`${what}\n${log.join('\n')}`); };
    const asked: Record<string, Ask | null> = { c1: null, c2: null };
    const left: Record<string, Row[]> = { c1: [], c2: [] };
    const rows: { id: string; type: Kind; clientId: string; createdAt: string }[] = [];
    const visible = (c: string): Row[] => {
      const a = asked[c];
      if (!a) return left[c];
      if (a.state === 'failed') return a.snap;
      return [...(a.state === 'found' ? [{ id: a.id, kind: a.kind }] : []), ...a.snap.filter((r) => r.kind !== a.kind)];
    };
    const openedRow = (c: string, id: string) => {
      const a = asked[c];
      left[c] = left[c].filter((r) => r.id !== id);
      if (!a) return;
      a.snap = a.snap.filter((r) => r.id !== id);
      if (a.id === id) { left[c] = a.snap.filter((r) => r.kind !== a.kind); asked[c] = null; }
    };
    let presses = 0;
    let posts = 0;
    let next: { how: string; s: number; w: number; id: string; c: string; kind: Kind };
    const { v, alert, go, pages, names, ok, back } = await stack(true);
    const filesOf = (c: string) => pages().filter((r) => r.name === 'ClientDetail' && (r.params as { clientId: string }).clientId === c).length;
    let fault = '';
    jest.mocked(api.get).mockImplementation((async (url: string) => {
      if (url === '/coach/ai/status') return { data: { ready: true } };
      if (url.startsWith('/coach/ai/drafts/')) return { data: { draftId: url.split('/').pop(), generatedPayload: { weeks: [] } } };
      const c = new URLSearchParams(url.split('?')[1]).get('clientId') as string;
      if (!filesOf(c)) fault = `the list of ${c} was read with none of its files open`;
      const data = rows.filter((d) => d.clientId === c);
      const a = asked[c];
      if (a?.state === 'waiting') {
        if (data.some((d) => d.id === a.id)) a.state = 'found';
        else if (performance.now() - a.tap >= 330_000) a.state = 'over';
      }
      return { data };
    }) as never);
    jest.mocked(api.post).mockImplementation((async (url: string) => {
      if (url.endsWith('/approve')) return { data: {} };
      posts += 1;
      const n = next;
      const a = asked[n.c] as Ask;
      if (n.w) setTimeout(() => { rows.unshift({ id: n.id, type: n.kind, clientId: n.c, createdAt: new Date(Date.now()).toISOString() }); }, n.w * 1000);
      return new Promise((resolve, reject) => { setTimeout(() => {
        log.push(`   ${n.id} ${n.how}`);
        if (n.how === 'answer') { openedRow(n.c, n.id); resolve({ data: { draftId: n.id } }); return; }
        if (n.how === 'refused' || n.how === 'broke') { a.state = 'failed'; reject(n.how === 'broke' ? BROKE : REFUSED); return; }
        reject(GAVE_UP);
      }, n.s * 1000); });
    }) as never);
    const alive = new Set<unknown>();
    const [set, clear] = [global.setInterval, global.clearInterval];
    global.setInterval = ((f: () => void, ms: number) => { const id = set(f, ms); if (ms === 10_000) alive.add(id); return id; }) as typeof setInterval;
    global.clearInterval = ((id: never) => { alive.delete(id); clear(id); }) as typeof clearInterval;
    let approvals = 0;
    let rowsSeen = 0;
    try {
      for (let step = 0; step < 30; step += 1) {
        const front = pages()[pages().length - 1];
        const c = (front.params as { clientId?: string } | undefined)?.clientId ?? '';
        const w = front.name === 'ClientDetail' ? within(v.getByTestId(`file-${front.key}`)) : null;
        const todo = pick(['go', 'back', 'wait', 'wait', 'act', 'act', 'act', 'act']);
        if (todo === 'go' || front.name === 'Clients') { const to = pick(['c1', 'c1', 'c2']); log.push(`go ${to}`); await go(to); }
        else if (todo === 'back') { log.push('back'); await back(); }
        else if (todo === 'wait') { const s = pick([5, 20, 60, 130]); log.push(`wait ${s}`); for (let i = 0; i < s; i += 5) await tick(5000); }
        else if (front.name === 'AIWorkoutDraft') {
          const before = pages();
          const under = before[before.length - 2];
          const own = under.name === 'ClientDetail' && (under.params as { clientId: string }).clientId === c;
          await fireEvent.press(v.getAllByLabelText('Approve draft').pop()!);
          await tick(0);
          if (alert.mock.calls.length !== approvals + 1) wrong('no box after the approve');
          approvals += 1;
          const push = pick([null, 'c1', 'c2']);
          log.push(`approve ${names().pop()}, over it ${push}`);
          if (push) await go(push);
          const over = pages().slice(before.length);
          await ok();
          const after = pages();
          if (after.some((r) => r.key === front.key)) wrong(`the approved page is still there: ${names()}`);
          if (after.slice(0, before.length - 1).some((r, i) => r.key !== before[i].key)) wrong('a page below has gone');
          const rest = after.slice(before.length - 1);
          const file2 = own ? [] : rest.splice(0, 1);
          if (!own && (file2[0]?.params as { clientId?: string })?.clientId !== c) wrong(`no file of ${c}: ${names()}`);
          if (rest.map((r) => r.key).join() !== over.map((r) => r.key).join()) wrong(`what lay over it has changed: ${names()}`);
        } else if (w) {
          const seen = visible(c);
          if (seen.length && rnd() < 0.35) {
            log.push(`review ${seen[0].id}`);
            await fireEvent.press(w.getByTestId('coach-ai-draft-ready-banner'));
            await tick(0);
            if (names().pop() !== seen[0].id) wrong(`opened ${names().pop()}, not ${seen[0].id}`);
            openedRow(c, seen[0].id);
          } else if (rnd() < 0.3) {
            log.push('build');
            await fireEvent.press(w.getByRole('tab', { name: 'Workouts' }));
            await tick(0);
            await fireEvent.press(w.getByText('Build a program'));
            await tick(0);
            const form = w.queryByText('Generate') !== null;
            if (form && (seen.length || asked[c]?.state === 'waiting')) wrong(`a form over ${JSON.stringify(seen)}, ${asked[c]?.state}`);
            if (!form && !seen.length && !asked[c]) wrong('no form and nothing to say');
            if (form) await fireEvent.press(w.getByRole('button', { name: 'Close' }));
          } else if (asked[c]?.state !== 'waiting') {
            const kind = pick<Kind>([PROGRAM, PROGRAM, INSIGHT]);
            const how = pick(['answer', 'refused', 'refused', 'broke', 'lost', 'lost', 'never']);
            const s = how === 'lost' || how === 'never' ? 120 : how === 'broke' ? 5 : pick([5, 60, 100]);
            presses += 1;
            next = { how, s, w: how === 'answer' ? s - 1 : how === 'lost' ? pick([125, 200, 320]) : 0, id: `d${presses}`, c, kind };
            log.push(`${c} asks ${kind} ${next.id} ${how} over ${JSON.stringify(seen)}`);
            asked[c] = { id: next.id, kind, snap: seen, state: 'waiting', tap: performance.now() };
            left[c] = [];
            await fireEvent.press(w.getByTestId(kind === PROGRAM ? 'coach-ai-cta-workout' : 'coach-ai-cta-insight'));
            await act(async () => { void fireEvent.press(w.getByText('Generate')); });
            await tick(0);
            await fireEvent.press(w.getByRole('button', { name: 'Close' }));
          }
        }
        if (fault) wrong(fault);
        if (posts !== presses) wrong(`${presses} presses, ${posts} asks`);
        const looks = ['c1', 'c2'].filter((x) => asked[x]?.state === 'waiting' && filesOf(x)).length;
        if (alive.size !== looks) wrong(`${alive.size} timers, ${looks} looks`);
        for (const r of pages().filter((x) => x.name === 'ClientDetail')) {
          const whose = (r.params as { clientId: string }).clientId;
          const has = within(v.getByTestId(`file-${r.key}`, { includeHiddenElements: true })).queryByTestId('coach-ai-draft-ready-banner', { includeHiddenElements: true }) !== null;
          if (has) rowsSeen += 1;
          if (has !== visible(whose).length > 0) wrong(`${whose}: row ${has}, ready ${JSON.stringify(visible(whose))}, ${asked[whose]?.state}, at ${names()}`);
        }
      }
      process.stdout.write(`LOWALK ${seed} asks ${presses} approvals ${approvals} rows ${rowsSeen}\n`);
    } finally { [global.setInterval, global.clearInterval] = [set, clear]; }
  }, 60_000);
});
