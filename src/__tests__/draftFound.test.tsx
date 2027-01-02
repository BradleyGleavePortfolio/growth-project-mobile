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
const mockWeek = { read: { kind: 'error' }, retry: jest.fn(), refresh: jest.fn(), readBehind: jest.fn() };
jest.mock('../screens/coach/client-detail/useThisWeek', () => ({ useThisWeek: () => mockWeek }));
const mockGate = { open: true, closed: false, reload: jest.fn() };
jest.mock('../screens/coach/client-detail/useNudgeGate', () => ({ useNudgeGate: () => mockGate }));
jest.mock('../screens/coach/client-detail/ConsultationSummaryCard', () => ({ ConsultationSummaryCard: () => null }));
jest.mock('../screens/coach/client-detail/ProgressTab', () => ({ ProgressTab: () => null }));
jest.mock('../screens/coach/client-detail/WorkoutsTab', () => ({ WorkoutsTab: ({ onBuildWithAi }: { onBuildWithAi: () => void }) =>
  jest.requireActual('react').createElement(jest.requireActual('react-native').Text, { onPress: onBuildWithAi }, 'Build a program') }));
jest.mock('../screens/coach/client-detail/NudgeModal', () => ({ NudgeModal: () => null }));
jest.mock('../components/coach/ai-execution/AskAiActionSheet', () => ({ AskAiActionSheet: () => null }));
jest.mock('../components/coach/DisputePausedPlansCard', () => ({ DisputePausedPlansCard: () => null }));

const LOOKING = 'Still generating. This can take up to 5 minutes. You can leave this page. The draft waits here.';
const NOTHING = 'No draft arrived. Tap View pending drafts before you generate again.';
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
/** "Build a program with Roman" on Workouts. */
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
  await fireEvent.press(v.getByRole('button', { name: "Roman's drafts" }));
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

// ─── Only the draft that was asked for ───────────────────────────────────────
describe('"Your draft is ready" stands only for the draft that was asked for', () => {
  it.each([
    ['an insight of last week', [OLD_INSIGHT]],
    ['an older program', [OLD_PROGRAM]],
    ['both', [OLD_INSIGHT, OLD_PROGRAM]],
    ['nothing', []],
  ])('%s is pending: it never counts, and the program that was asked for does', async (_, before) => {
    pending = before;
    const v = await open();
    await generate(v);
    lands(235);
    await at(232);
    expect(shown(v)).toBe('looking');
    await at(240);
    expect(shown(v)).toBe('ready');
    await review(v);
    expect(opened()).toEqual([['AIWorkoutDraft', 'asked']]);
  });

  it('the weekly job writes an insight in the middle of the look for a program: the look goes on to the program', async () => {
    const v = await open();
    await generate(v);
    lands(150, draft('job', INSIGHT, 150));
    await at(200);
    expect(shown(v)).toBe('looking');
    lands(10, draft('asked', PROGRAM, 210));
    await at(220);
    await review(v);
    expect(opened()).toEqual([['AIWorkoutDraft', 'asked']]);
  });

  it('an insight that was asked for is not last week\'s, nor a program', async () => {
    pending = [OLD_INSIGHT, OLD_PROGRAM];
    const v = await open();
    await generate(v, INSIGHT);
    lands(125, draft('other', PROGRAM, 125));
    lands(140, draft('asked', INSIGHT, 140));
    await at(139);
    expect(shown(v)).toBe('looking');
    await at(150);
    await review(v);
    expect(opened()).toEqual([['ClientInsight', 'asked']]);
  });

  it('the newest program is turned down during the look: the one under it does not take its place', async () => {
    pending = [draft('newer', PROGRAM, -3600), OLD_PROGRAM];
    const v = await open();
    await generate(v);
    setTimeout(() => { pending = [OLD_PROGRAM]; }, 150_000);
    await at(200);
    expect(shown(v)).toBe('looking');
  });

  it.each([5 * HOUR, -5 * HOUR])('the phone\'s clock is off by %d ms, or is set right by that much during the look', async (off) => {
    jest.setSystemTime(TAP + off);
    pending = [OLD_PROGRAM];
    const v = await open();
    await generate(v);
    lands(235);
    await at(200);
    expect(shown(v)).toBe('looking');
    jest.setSystemTime(TAP + 200_000);
    await at(230);
    expect(shown(v)).toBe('looking');
    await at(240);
    expect(shown(v)).toBe('ready');
  });
});

// ─── How long ────────────────────────────────────────────────────────────────
describe('the look goes on until the server can no longer be at work', () => {
  it.each([130, 235, 290, 325])('a draft of second %d is found within 10 seconds', async (when) => {
    const v = await open();
    await generate(v);
    lands(when);
    await at(when - 1);
    expect([shown(v), locked(v)]).toEqual(['looking', [true, true]]);
    await at(when + 10);
    expect([shown(v), locked(v)]).toEqual(['ready', [false, false]]);
    const before = reads.length;
    await at(400);
    expect(reads).toHaveLength(before);
  });

  it.each([PROGRAM, INSIGHT] as const)('%s never comes: the line says so, the buttons work again, and it goes with the next Generate', async (kind) => {
    pending = [OLD_INSIGHT, OLD_PROGRAM];
    const v = await open();
    await generate(v, kind);
    await at(328);
    expect([shown(v), locked(v)]).toEqual(['looking', [true, true]]);
    await at(331);
    expect([shown(v), locked(v)]).toEqual(['nothing came', [false, false]]);
    expect(reads.filter((s) => s > 120)).toEqual([...Array(21)].map((_, i) => 130 + i * 10));
    await fireEvent.press(v.getByRole('button', { name: 'View pending drafts' }));
    await tick(0);
    expect(v.getByText('Weekly insight')).toBeTruthy();
    await fireEvent.press(v.getByRole('button', { name: 'Close' }));
    await generate(v, kind);
    expect(shown(v)).toBe('no line');
  });

  it('while it looks neither button opens a form, so nothing is paid for twice', async () => {
    const v = await open();
    await generate(v);
    await at(125);
    expect(formOpen(v)).toBe(false);
    expect(v.queryByTestId('coach-ai-inbox-btn') === null).toBe(true); // the line has a button to the pending ones of its own
    for (const k of ['workout', 'insight']) await fireEvent.press(v.getByTestId(`coach-ai-cta-${k}`));
    expect(formOpen(v)).toBe(false);
    expect(api.post).toHaveBeenCalledTimes(1);
  });

  it('an answer within the 120 seconds goes straight to the draft, and nothing is looked for', async () => {
    ending = { second: 40, draftId: 'answer' };
    const v = await open();
    await generate(v);
    await at(41);
    expect(opened()).toEqual([['AIWorkoutDraft', 'answer']]);
    const before = reads.length;
    await at(400);
    expect([shown(v), reads.length]).toEqual(['no line', before]);
  });
});

// ─── The connection ──────────────────────────────────────────────────────────
describe('a connection that breaks without an answer', () => {
  it('at second 5: as before, the form says that the service could not be reached', async () => {
    ending = { second: 5, error: BROKE };
    const v = await open();
    await generate(v);
    await at(6);
    expect([v.queryByText(UNREACHED) !== null, shown(v), locked(v)]).toEqual([true, 'no line', [false, false]]);
  });

  it.each([15, 60])('at second %d: the look starts and finds the draft of second 92', async (when) => {
    pending = [OLD_PROGRAM];
    ending = { second: when, error: BROKE };
    const v = await open();
    await generate(v);
    lands(92);
    await at(when + 1);
    expect([shown(v), v.queryByText(UNREACHED) !== null, locked(v)]).toEqual(['looking', false, [true, true]]);
    await at(91);
    expect(shown(v)).toBe('looking');
    await at(100);
    await review(v);
    expect(opened()).toEqual([['AIWorkoutDraft', 'asked']]);
  });

  it('at second 15, and the insight was written at second 8: it is found', async () => {
    pending = [OLD_INSIGHT];
    ending = { second: 15, error: BROKE };
    const v = await open();
    await generate(v, INSIGHT);
    lands(8, draft('asked', INSIGHT, 8));
    await at(20);
    await review(v);
    expect(opened()).toEqual([['ClientInsight', 'asked']]);
  });

  it.each([
    ['402', refused(402, { message: 'Your AI credits are used up.' }), 'Your AI credits are used up.'],
    ['422', refused(422, { message: 'This program is too long.' }), 'This program is too long.'],
    ['500', refused(500, {}), 'The service is temporarily unavailable. Try again in a moment.'],
    ['504', refused(504, {}), 'The service is temporarily unavailable. Try again in a moment.'],
    ['504 that speaks of a timeout', { ...refused(504, {}), message: 'Gateway timeout' }, 'The service is temporarily unavailable. Try again in a moment.'],
    ['none, the app itself called it off', { ...lost('ERR_CANCELED'), message: 'canceled' }, 'canceled'],
    ['401, and the sign-in could not be renewed', lost('ERR_NETWORK', 401), UNREACHED],
  ])('a real answer never starts the look: %s at second 60', async (_, error, words) => {
    ending = { second: 60, error };
    const v = await open();
    await generate(v);
    await at(61);
    expect([v.queryByText(words) !== null, shown(v)]).toEqual([true, 'no line']);
    const before = reads.length;
    await at(200);
    expect([shown(v), reads.length]).toEqual(['no line', before]);
  });

  it.each([
    ['for a while', 140, 300, 200, 310],
    ['until just before the end', 140, 325, 200, 330],
  ])('the phone has no signal %s: the look goes on quietly and finds the draft', async (_, from, to, when, found) => {
    pending = [OLD_PROGRAM];
    unread = (s) => s >= from && s < to;
    const v = await open();
    await generate(v);
    lands(when);
    await at(to - 1);
    expect(shown(v)).toBe('looking');
    await at(found);
    expect(shown(v)).toBe('ready');
  });
});

describe('the list cannot be read at the tap', () => {
  it.each([1, 2])('%d time(s): it is read again while the phone waits, and the draft is found', async (times) => {
    pending = [OLD_PROGRAM];
    unread = (_, nth) => nth <= times;
    const v = await open();
    await generate(v);
    lands(125);
    await at(124);
    expect(shown(v)).toBe('looking');
    await at(130);
    await review(v);
    expect(opened()).toEqual([['AIWorkoutDraft', 'asked']]);
  });

  it.each([
    ['never', () => true, 340],
    ['not before the program has landed', (s: number) => s < 145, 330],
  ])('%s: no draft is called ready, old or new, and the end sends the coach to the pending ones', async (_, noAnswer, end) => {
    pending = [OLD_PROGRAM];
    unread = noAnswer;
    const v = await open();
    await generate(v);
    lands(140);
    await at(end - 2);
    expect(shown(v)).toBe('looking');
    await at(end + 1);
    expect([shown(v), locked(v)]).toEqual(['nothing came', [false, false]]);
  });
});

// ─── The page ────────────────────────────────────────────────────────────────
describe('the page', () => {
  const section = (id: string) => <CoachAiSection clientId={id} clientName="Sam Lee" />;
  it.each([
    ['the section', section, 60, 'no line'],
    ['the section', section, 150, 'looking'],
    ['the section', section, 210, 'ready'],
    ['the file', file, 150, 'looking'],
  ])('%s of client A, then of client B: nothing of A shows on B', async (_, page, when, line) => {
    pending = [draft('b-old', PROGRAM, -3600, 'c2')];
    const v = await open(page('c1'));
    await generate(v);
    lands(200);
    lands(220, draft('b-new', PROGRAM, 220, 'c2'));
    await at(when);
    expect(shown(v)).toBe(line);
    await v.rerender(page('c2'));
    await tick(0);
    const before = reads.length;
    expect([shown(v), locked(v)]).toEqual(['no line', [false, false]]);
    await at(400);
    expect([shown(v), reads.length]).toEqual(['no line', before]);
  });

  it('another tab of the same file and back: the look has gone on, and the buttons stayed shut', async () => {
    const v = await open(file('c1'));
    await generate(v);
    await at(130);
    await tab(v, 'Progress');
    lands(105, draft('asked', PROGRAM, 235));
    await at(200);
    await tab(v, 'Summary');
    await tick(0);
    expect([shown(v), locked(v)]).toEqual(['looking', [true, true]]);
    await tab(v, 'Progress');
    await at(250);
    await tab(v, 'Summary');
    await tick(0);
    await review(v);
    expect(opened()).toEqual([['AIWorkoutDraft', 'asked']]);
  });

  it('the form is closed and another tab opened while the phone still waits: back on the tab the buttons are shut and the line says why', async () => {
    ending = { second: 90, draftId: 'answer' };
    const v = await open(file('c1'));
    await generate(v);
    await at(30);
    await fireEvent.press(v.getByRole('button', { name: 'Close' }));
    await tab(v, 'Progress');
    await tab(v, 'Summary');
    await tick(0);
    expect([shown(v), locked(v)]).toEqual(['looking', [true, true]]);
    await at(91);
    expect([opened(), shown(v), locked(v)]).toEqual([[['AIWorkoutDraft', 'answer']], 'no line', [false, false]]);
  });

  it('"Build a program with Roman" on Workouts during the look opens no form, now or later: the line is brought into sight', async () => {
    const toEnd = jest.spyOn(ScrollView.prototype as unknown as { scrollToEnd: () => void }, 'scrollToEnd');
    const v = await open(file('c1'));
    await generate(v);
    await at(130);
    await tab(v, 'Workouts');
    toEnd.mockClear();
    await fireEvent.press(v.getByText('Build a program'));
    await tick(0);
    expect([formOpen(v), shown(v), toEnd.mock.calls.length]).toEqual([false, 'looking', 1]);
    await at(340);
    expect([formOpen(v), shown(v)]).toEqual([false, 'nothing came']);
    await tab(v, 'Workouts');
    await fireEvent.press(v.getByText('Build a program'));
    await tick(0);
    expect([formOpen(v), toEnd.mock.calls.length]).toEqual([true, 1]);
    toEnd.mockRestore();
  });

  it('the coach finds it first, in the pending drafts: the look is over, and nothing calls it ready once it was opened', async () => {
    pending = [OLD_PROGRAM];
    const v = await open();
    await generate(v);
    lands(202);
    await at(203);
    await fireEvent.press(v.getByRole('button', { name: 'View pending drafts' }));
    await tick(0);
    await fireEvent.press(v.getAllByText('Workout program')[0]);
    expect(opened()).toEqual([['AIWorkoutDraft', 'asked']]);
    await at(400);
    expect([shown(v), locked(v)]).toEqual(['no line', [false, false]]);
  });

  it.each<[string, typeof ending]>([
    ['is lost', { second: 120, error: GAVE_UP }],
    ['comes after all', { second: 115, draftId: 'asked' }],
  ])('the coach closes the form, and the draft stands in the pending ones before the answer, which %s: it is found once', async (_, how) => {
    ending = how;
    const v = await open();
    await generate(v);
    lands(90);
    await at(100);
    await fireEvent.press(v.getByRole('button', { name: 'Close' }));
    await fireEvent.press(v.getByRole('button', { name: "Roman's drafts" }));
    await tick(0);
    if (how.draftId) await fireEvent.press(v.getByRole('button', { name: 'Close' }));
    else await fireEvent.press(v.getByText('Workout program'));
    expect(shown(v)).toBe(how.draftId ? 'ready' : 'no line');
    await at(200);
    expect([opened(), shown(v), locked(v)]).toEqual([[['AIWorkoutDraft', 'asked']], 'no line', [false, false]]);
  });

  it('a draft that was found and not opened goes with the next Generate, and does not count for it', async () => {
    const v = await open();
    await generate(v);
    lands(150);
    await at(160);
    expect(shown(v)).toBe('ready');
    await generate(v);
    expect(shown(v)).toBe('no line');
    await at(200);
    expect(shown(v)).toBe('looking');
  });

  it.each([['before', 160], ['after', 215]])('the coach opens an older one there, %s the one that was asked for is found: that one is still called ready', async (_, when) => {
    pending = [OLD_PROGRAM];
    const v = await open();
    await generate(v);
    lands(200);
    await at(150);
    await fireEvent.press(v.getByRole('button', { name: 'View pending drafts' }));
    await at(when);
    await fireEvent.press(v.getByText('Workout program'));
    expect(opened()).toEqual([['AIWorkoutDraft', 'old-program']]);
    await at(216);
    expect(shown(v)).toBe('ready');
  });
});

// ─── A ready draft is not paid for again ─────────────────────────────────────
describe('a draft that is ready and not opened yet', () => {
  it.each([PROGRAM, INSIGHT] as const)('%s, found while the coach is on Workouts: "Build a program with Roman" goes to its row and opens no form; once it was opened the next tap opens the form', async (kind) => {
    const toEnd = jest.spyOn(ScrollView.prototype as unknown as { scrollToEnd: () => void }, 'scrollToEnd');
    const v = await open(file('c1'));
    await generate(v, kind);
    lands(200, draft('asked', kind, 200));
    await at(130);
    await tab(v, 'Workouts');
    await at(215);
    toEnd.mockClear();
    await build(v);
    expect([formOpen(v), shown(v), toEnd.mock.calls.length]).toEqual([false, 'ready', 1]);
    await review(v);
    await build(v);
    expect([formOpen(v), shown(v), toEnd.mock.calls.length, asks()]).toEqual([true, 'no line', 1, 1]);
    toEnd.mockRestore();
  });
});

it.each([
  ['over the file of A', ['Clients', 'c1'], ['Clients', 'c1', 'c2']],
  ['over the list', ['Clients'], ['Clients', 'c1', 'c2']],
])('a push message opens the file of client B while the box "approved" is up, the draft of A %s: OK takes the draft away and leaves B in front', async (_, below, after) => {
  ending = { second: 90, draftId: 'asked' };
  const { v, go, approve, back, pages } = await realStack();
  const names = () => pages().map((r) => (r.name === 'ClientDetail' ? (r.params as { clientId: string }).clientId : r.name));
  await go('c1', 'Sam Lee');
  await generate(v);
  await at(20);
  await close(v);
  if (below.length === 1) await back();
  const before = pages();
  await at(91);
  expect(names()).toEqual([...below, 'AIWorkoutDraft']);
  await approve(() => go('c2', 'Kim Doe'));
  expect(names()).toEqual(after);
  await back();
  expect(pages().slice(0, before.length)).toEqual(before);
  expect(names()).toEqual(['Clients', 'c1']);
});

describe('a ready program that was not opened, and then a second program', () => {
  const CREDITS = 'Your AI credits are used up.';
  /** The program is found at second 210; from the next Generate on the seconds are those of the second ask. */
  async function readyProgram() {
    const v = await open(file('c1'));
    await generate(v);
    lands(200);
    await at(215);
    expect(shown(v)).toBe('ready');
    return v;
  }

  it.each<[string, object, boolean]>([
    ['is refused, the form open', refused(402, { message: CREDITS }), false],
    ['is refused, the form closed', refused(402, { message: CREDITS }), true],
    ['ends with an HTTP error, the form closed', refused(503, {}), true],
    ['finds no signal, the form open', BROKE, false],
  ])('which %s: the ready one keeps its row, and no form opens over it from Workouts', async (_, error, closed) => {
    const v = await readyProgram();
    ending = { second: 2, error };
    await generate(v);
    if (closed) await close(v);
    await at(4);
    if (!closed) await close(v);
    expect(shown(v)).toBe(closed ? 'ready and other words' : 'ready');
    await build(v);
    expect([formOpen(v), asks()]).toEqual([false, 2]);
    await review(v);
    expect(opened()).toEqual([['AIWorkoutDraft', 'asked']]);
    await build(v);
    expect(formOpen(v)).toBe(true);
  });

  it.each([['open', false, 'no line'], ['closed', true, 'other words']])('an insight is ready too, and the second program is refused, the form %s: both keep their row, one after the other', async (_, closed, line) => {
    const v = await readyProgram();
    ending = { second: 120, error: GAVE_UP };
    await generate(v, INSIGHT);
    lands(140, draft('insight', INSIGHT, 355));
    await at(155);
    ending = { second: 2, error: refused(402, { message: CREDITS }) };
    await generate(v);
    if (closed) await close(v);
    await at(4);
    if (!closed) await close(v);
    await review(v);
    await review(v);
    expect([opened(), shown(v)]).toEqual([[['ClientInsight', 'insight'], ['AIWorkoutDraft', 'asked']], line]);
  });

  it('the second is found and not opened either, and then an insight is refused: the second keeps its row, and the first does not come back', async () => {
    const v = await readyProgram();
    ending = { second: 120, error: GAVE_UP };
    await generate(v);
    lands(140, draft('second', PROGRAM, 355));
    await at(155);
    ending = { second: 2, error: refused(402, { message: CREDITS }) };
    await generate(v, INSIGHT);
    await close(v);
    await at(4);
    await review(v);
    expect([opened(), shown(v)]).toEqual([[['AIWorkoutDraft', 'second']], 'other words']);
  });

  it('the ready one is opened and left as it is, and the coach looks at the pending ones: it is not called ready again', async () => {
    const v = await readyProgram();
    await review(v);
    await fireEvent.press(v.getByRole('button', { name: "Roman's drafts" }));
    await tick(0);
    expect(v.queryAllByText('Workout program')).toHaveLength(1);
    await close(v);
    expect(shown(v)).toBe('no line');
  });

  it('the ready one is opened from the pending ones while the second is on its way, which is then refused: it does not come back', async () => {
    const v = await readyProgram();
    ending = { second: 60, error: refused(402, { message: CREDITS }) };
    await generate(v);
    await at(10);
    await close(v);
    await fireEvent.press(v.getByRole('button', { name: "Roman's drafts" }));
    await tick(0);
    await fireEvent.press(v.getByText('Workout program'));
    await at(61);
    expect([opened(), shown(v)]).toEqual([[['AIWorkoutDraft', 'asked']], 'other words']);
  });

  it.each([
    ['is found', true, 'ready'],
    ['never comes: the older one is not called ready, or it would pass for the one that was asked for', false, 'nothing came'],
  ])('which %s', async (_, came, line) => {
    const v = await readyProgram();
    ending = { second: 120, error: GAVE_UP };
    await generate(v);
    if (came) lands(140, draft('second', PROGRAM, 355));
    await at(341);
    expect(shown(v)).toBe(line);
    if (!came) return;
    await review(v);
    expect([opened(), shown(v)]).toEqual([[['AIWorkoutDraft', 'second']], 'no line']);
  });

  // AI-DRAFT-EDITS-KEPT-M, point 7: a program that was ready before the tap is never the answer to it.
  it.each([
    ['was not opened yet', 'ready', false, 'nothing came'],
    ['was opened from its row', 'opened', false, 'nothing came'],
    ['came as the answer and opened by itself', 'answered', false, 'nothing came'],
    ['was not opened yet, and the second one landed and is the one the coach opens', 'ready', true, 'no line'],
  ])('7: no list can be read at the second tap, and the coach opens a program from the pending ones meanwhile; the first one %s', async (_, first, came, line) => {
    if (first === 'answered') ending = { second: 200, draftId: 'asked' };
    const v = await (first === 'answered' ? open(file('c1')) : readyProgram());
    if (first === 'opened') await review(v);
    if (first === 'answered') {
      await generate(v);
      lands(199);
      await at(215);
      expect([opened(), shown(v)]).toEqual([[['AIWorkoutDraft', 'asked']], 'no line']);
    }
    mockNavigate.mockClear();
    unread = (s) => s < 121;
    ending = { second: 120, error: GAVE_UP };
    await generate(v);
    if (came) lands(50, draft('second', PROGRAM, 265));
    await at(125);
    await openPending(v);
    expect([opened(), shown(v)]).toEqual([[['AIWorkoutDraft', came ? 'second' : 'asked']], 'looking']);
    await at(341);
    expect([shown(v), locked(v)]).toEqual([line, FREE]);
  });

  it('7: the files of two clients at once: the second program of one never comes, the first of the other landed, and the coach opens the newest of each: only the one says so', async () => {
    const both = await open(<><Box testID="c1">{file('c1')}</Box><Box testID="c2">{file('c2')}</Box></>);
    const [one, other] = ['c1', 'c2'].map((id) => within(both.getByTestId(id)) as unknown as View);
    await generate(one);
    lands(200);
    await at(215);
    expect([shown(one), shown(other)]).toEqual(['ready', 'no line']);
    unread = (s) => s < 121;
    await generate(one);
    await generate(other); // no second passes between the two taps
    lands(50, draft('of-other', PROGRAM, 265, 'c2'));
    await at(125);
    await openPending(one);
    await openPending(other);
    expect(opened()).toEqual([['AIWorkoutDraft', 'asked'], ['AIWorkoutDraft', 'of-other']]);
    await at(341);
    expect([shown(one), shown(other)]).toEqual(['nothing came', 'no line']);
  });
});

it('a program is found in the pending ones while the phone waits, an insight is asked for, and then the first answer opens the program: its row goes', async () => {
  ending = { second: 110, draftId: 'asked' };
  const v = await open(file('c1'));
  await generate(v);
  lands(50);
  await at(55);
  await lookAtPending(v);
  await tab(v, 'Progress');
  await tab(v, 'Summary');
  ending = { second: 120, error: GAVE_UP };
  await generate(v, INSIGHT); // from here on the seconds of the insight: 55 less
  await close(v);
  await at(50);
  expect(shown(v)).toBe('ready');
  await at(57);
  expect([opened(), shown(v)]).toEqual([[['AIWorkoutDraft', 'asked']], 'no line']);
});

describe('a ready program that was not opened, and then the weekly insight', () => {
  const CREDITS = 'Your AI credits are used up.';
  /** The program is found at second 210; from the next Generate on the seconds are those of the insight. */
  async function readyThenInsight(how: typeof ending) {
    const v = await open(file('c1'));
    await generate(v);
    lands(200);
    await at(215);
    expect(shown(v)).toBe('ready');
    ending = how;
    await generate(v, INSIGHT);
    return v;
  }

  it.each<[string, typeof ending]>([
    ['is written in 10 seconds', { second: 10, draftId: 'insight' }],
    ['is refused, the credits are used up', { second: 10, error: refused(402, { message: CREDITS }) }],
  ])('the insight %s: "Build a program with Roman" still goes to the program, until it was opened', async (_, how) => {
    const v = await readyThenInsight(how);
    await at(12);
    if (formOpen(v)) await close(v);
    await build(v);
    expect([formOpen(v), shown(v)]).toEqual([false, 'ready']);
    await review(v);
    expect(opened().pop()).toEqual(['AIWorkoutDraft', 'asked']);
    await build(v);
    expect([formOpen(v), shown(v)]).toEqual([true, 'no line']);
  });

  it('the insight is refused after the form was closed: its words and the ready program both stand, and the program outlives them', async () => {
    const v = await readyThenInsight({ second: 10, error: refused(402, { message: CREDITS }) });
    await close(v);
    await at(12);
    expect([v.queryAllByText(CREDITS).length, v.queryByTestId('coach-ai-draft-ready-banner') !== null]).toEqual([1, true]);
    await v.unmount();
    const again = await open(file('c1'));
    expect([again.queryAllByText(CREDITS).length, shown(again)]).toEqual([0, 'ready']);
  });

  it('the insight is lost on its way: both stand in the look; the insight is found first, then the program, each until it was opened', async () => {
    const v = await readyThenInsight({ second: 120, error: GAVE_UP });
    lands(140, draft('insight', INSIGHT, 355));
    await at(130);
    expect([shown(v), locked(v)]).toEqual(['ready and looking', SHUT]);
    await at(155);
    await review(v);
    expect([opened().pop(), shown(v)]).toEqual([['ClientInsight', 'insight'], 'ready']);
    await v.unmount();
    const again = await open(file('c1'));
    await review(again);
    expect([opened().pop(), shown(again)]).toEqual([['AIWorkoutDraft', 'asked'], 'no line']);
  });

  it('the program is opened while the insight is on its way: its row goes, and the look goes on to the insight', async () => {
    const v = await readyThenInsight({ second: 120, error: GAVE_UP });
    lands(140, draft('insight', INSIGHT, 355));
    await at(130);
    await review(v);
    expect([opened().pop(), shown(v), locked(v)]).toEqual([['AIWorkoutDraft', 'asked'], 'looking', SHUT]);
    await at(155);
    await review(v);
    expect([opened().pop(), shown(v)]).toEqual([['ClientInsight', 'insight'], 'no line']);
  });

  it('the insight is found while the pending ones are open, and the coach opens the program there: the insight is still called ready', async () => {
    const v = await readyThenInsight({ second: 120, error: GAVE_UP });
    lands(140, draft('insight', INSIGHT, 355));
    await at(130);
    await fireEvent.press(v.getByRole('button', { name: 'View pending drafts' }));
    await at(155);
    await fireEvent.press(v.getByText('Workout program'));
    expect([opened().pop(), shown(v)]).toEqual([['AIWorkoutDraft', 'asked'], 'ready']);
    await review(v);
    expect([opened().pop(), shown(v)]).toEqual([['ClientInsight', 'insight'], 'no line']);
  });

  it('two copies of the file are open, and the program is opened in one: its row goes in the other too', async () => {
    const under = await readyThenInsight({ second: 120, error: GAVE_UP });
    await at(130);
    const over = await open(file('c1'));
    expect(shown(over)).toBe('ready and looking');
    await review(over);
    expect(shown(under)).toBe('looking');
  });

  it('a list of the pending ones that comes late, with a newer program from elsewhere, does not take the place of the one that was kept', async () => {
    const v = await readyThenInsight({ second: 120, error: GAVE_UP });
    lands(140, draft('insight', INSIGHT, 355));
    slow = (s) => (s === 131 ? 30_000 : 0);
    await at(131);
    pending = [draft('elsewhere', PROGRAM, 340), ...pending];
    await act(async () => { void fireEvent.press(v.getByRole('button', { name: 'View pending drafts' })); }); // the press ends with the list
    await close(v);
    await at(155);
    await review(v); // the insight
    await at(165);
    await review(v);
    expect(opened()).toEqual([['ClientInsight', 'insight'], ['AIWorkoutDraft', 'asked']]);
  });

  it('the insight never comes: the end is said, and the program stands after it, also behind a second insight', async () => {
    const v = await readyThenInsight({ second: 120, error: GAVE_UP });
    await at(345);
    expect(shown(v)).toBe('ready and nothing came');
    lands(150, draft('insight', INSIGHT, 710));
    await generate(v, INSIGHT);
    await at(160);
    expect(shown(v)).toBe('ready');
    await generate(v, INSIGHT); // the one that was found is not kept beside a new one of its kind, the program is
    await at(130);
    expect(shown(v)).toBe('ready and looking');
    await review(v);
    expect(opened()).toEqual([['AIWorkoutDraft', 'asked']]);
  });
});

describe('the program was found in the pending ones while the phone still waited, and then the ask ends with an error', () => {
  it.each([['the form closed', false], ['the form open again', true]])('%s: the ready row stays, and no form opens over it from Workouts', async (_, formAgain) => {
    ending = { second: 100, error: refused(504, {}) };
    const v = await open(file('c1'));
    await generate(v);
    lands(50);
    await at(55);
    await lookAtPending(v);
    expect(shown(v)).toBe('ready');
    if (formAgain) await fireEvent.press(v.getByTestId('coach-ai-cta-workout'));
    await at(101);
    if (formAgain) await close(v);
    expect(shown(v)).toBe('ready');
    await build(v);
    expect([formOpen(v), shown(v), asks()]).toEqual([false, 'ready', 1]);
  });
});

it('no reading comes from second 130 on, and the end comes while the coach is on Workouts: the first tap on "Build a program with Roman" goes to the line, the next one opens the form', async () => {
  const toEnd = jest.spyOn(ScrollView.prototype as unknown as { scrollToEnd: () => void }, 'scrollToEnd');
  unread = (s) => s >= 130 && s < 345;
  const v = await open(file('c1'));
  await generate(v);
  lands(200);
  await at(125);
  await tab(v, 'Workouts');
  await at(360);
  toEnd.mockClear();
  await build(v);
  expect([formOpen(v), shown(v), toEnd.mock.calls.length]).toEqual([false, 'nothing came', 1]);
  await build(v);
  expect([formOpen(v), shown(v), toEnd.mock.calls.length]).toEqual([true, 'nothing came', 1]);
  toEnd.mockRestore();
});

it('the look ends just after that tap, before the server has said that the AI is on: the line, not the form', async () => {
  unread = (s) => s >= 130;
  const v = await open(file('c1'));
  await generate(v);
  lands(200);
  await at(125);
  await tab(v, 'Workouts');
  await at(338);
  aiTakes = 4000;
  await build(v);
  await at(344);
  expect([formOpen(v), shown(v)]).toEqual([false, 'nothing came']);
  await build(v);
  await at(349);
  expect(formOpen(v)).toBe(true);
});

// ─── The file is left and opened again ───────────────────────────────────────
describe('the coach leaves the client file and opens it again', () => {
  it.each([[60, 80], [130, 200]])('left at second %d and back at %d: the line stands, the buttons are shut, nothing was read meanwhile, and the program of second 290 is found', async (left, back) => {
    const v = await open(file('c1'));
    await generate(v);
    lands(290);
    await at(left);
    await v.unmount();
    const before = reads.length;
    await at(back);
    expect(reads).toHaveLength(before);
    const again = await open(file('c1'));
    expect([shown(again), locked(again)]).toEqual(['looking', SHUT]);
    await at(289);
    expect([shown(again), locked(again), asks()]).toEqual(['looking', SHUT, 1]);
    await at(300);
    expect([shown(again), locked(again)]).toEqual(['ready', FREE]);
    await review(again);
    expect([opened(), shown(again)]).toEqual([[['AIWorkoutDraft', 'asked']], 'no line']);
    const after = reads.length;
    await at(500);
    expect(reads).toHaveLength(after);
  });

  it.each([['the program of second 200', true, 'ready', 'ready'], ['nothing', false, 'nothing came', 'no line']])('left at second 130 and back at 400, with %s: it says so, the end once, and a ready one until it is opened', async (_, came, line, later) => {
    pending = [OLD_PROGRAM];
    const v = await open(file('c1'));
    await generate(v);
    if (came) lands(200);
    await at(130);
    await v.unmount();
    await at(400);
    const again = await open(file('c1'));
    expect([shown(again), locked(again)]).toEqual([line, FREE]);
    await again.unmount();
    const before = reads.length;
    const third = await open(file('c1'));
    await at(500);
    expect([shown(third), locked(third), reads.length]).toEqual([later, FREE, before]);
  });

  it('the end comes while another tab is open, and the file is closed there: opened again, it still says so, once', async () => {
    const v = await open(file('c1'));
    await generate(v);
    await at(130);
    await tab(v, 'Progress');
    await at(340);
    await v.unmount();
    const again = await open(file('c1'));
    expect(shown(again)).toBe('nothing came');
    await tab(again, 'Progress');
    await tab(again, 'Summary');
    expect(shown(again)).toBe('nothing came');
    await again.unmount();
    expect(shown(await open(file('c1')))).toBe('no line');
  });

  it('left at second 60, and the answer comes at 90, after the file was opened again: it goes to the draft as before, and the line and the shut buttons go', async () => {
    ending = { second: 90, draftId: 'answer' };
    const v = await open(file('c1'));
    await generate(v);
    await at(60);
    await v.unmount();
    const again = await open(file('c1'));
    expect([shown(again), locked(again)]).toEqual(['looking', SHUT]);
    await at(91);
    expect([opened(), shown(again), locked(again)]).toEqual([[['AIWorkoutDraft', 'answer']], 'no line', FREE]);
  });

  it('client A is left, client B is opened and asked for, A is opened again: each file has its own ask, and only that', async () => {
    const a = await open(file('c1'));
    await generate(a);
    lands(200, draft('of-a', PROGRAM, 200));
    lands(300, draft('of-b', PROGRAM, 300, 'c2'));
    await at(130);
    await a.unmount();
    const b = await open(file('c2'));
    expect([shown(b), locked(b)]).toEqual(['no line', FREE]);
    await generate(b); // from here on the seconds of B: 130 less than those of A
    await at(150);
    expect([shown(b), locked(b)]).toEqual(['looking', SHUT]);
    await b.unmount();
    const aAgain = await open(file('c1'));
    expect(shown(aAgain)).toBe('ready');
    await at(180);
    expect(shown(aAgain)).toBe('ready');
    await review(aAgain);
    await aAgain.unmount();
    const bAgain = await open(file('c2'));
    expect(shown(bAgain)).toBe('ready');
    await review(bAgain);
    expect(mockNavigate.mock.calls.map(([, p]) => [p.clientId, p.draftId])).toEqual([['c1', 'of-a'], ['c2', 'of-b']]);
    expect(asks()).toBe(2);
  });

  it.each<[number, string, typeof ending]>([
    [60, 'is lost', { second: 120, error: GAVE_UP }],
    [60, 'comes', { second: 90, draftId: 'asked' }],
    [60, 'is a refusal', { second: 90, error: refused(402, { message: 'Your AI credits are used up.' }) }],
    [130, 'is lost', { second: 120, error: GAVE_UP }],
    [210, 'is lost', { second: 120, error: GAVE_UP }],
  ])('a sign-out at second %d, the answer %s, and a second coach opens the same client on this phone: nothing is left of the ask', async (when, _, how) => {
    ending = how;
    const v = await open(file('c1'));
    await generate(v);
    lands(200);
    await at(when);
    await act(async () => { authEvents.emit('logout'); });
    expect(shown(v)).toBe('no line');
    await v.unmount();
    const before = reads.length;
    const next = await open(file('c1'));
    expect([shown(next), locked(next)]).toEqual(['no line', FREE]);
    await at(400);
    expect([shown(next), locked(next), next.queryByText('Your AI credits are used up.') === null, opened(), reads.length]).toEqual(['no line', FREE, true, [], before]);
  });

  it.each([['stays open', false], ['was left before', true]])('the app is put away from second 130 to 570, the file %s: the program of second 200 is there when the coach is back', async (_, left) => {
    pending = [OLD_PROGRAM];
    const v = await open(file('c1'));
    await generate(v);
    await at(130);
    if (left) await v.unmount();
    pending = [draft('asked', PROGRAM, 200), OLD_PROGRAM];
    const awake = putAway(440_000);
    const back = left ? await open(file('c1')) : v;
    await at(140);
    expect([shown(back), locked(back)]).toEqual(['ready', FREE]);
    awake.mockRestore();
  });

  it('a second copy of the file over the first tells the same, and the list is read once for both', async () => {
    const under = await open(file('c1'));
    await generate(under);
    await at(135);
    const over = await open(file('c1'));
    expect([shown(over), locked(over)]).toEqual(['looking', SHUT]);
    await at(165);
    await over.unmount();
    lands(7, draft('asked', PROGRAM, 172));
    await at(180);
    expect([shown(under), reads.filter((s) => s > 120)]).toEqual(['ready', [130, 140, 150, 160, 170, 180]]);
  });
});

it('after the approve of an older draft the coach is back on the open file and its tab, not on a second copy, and the look goes on there', async () => {
  pending = [OLD_PROGRAM];
  const { v, go, approve, pages } = await realStack();
  await go('c1', 'Sam Lee');
  const before = pages();
  await generate(v);
  lands(200);
  await at(150);
  await openPending(v);
  await tick(0);
  await approve();
  expect(jest.mocked(api.post).mock.calls.map(([url]) => url)).toEqual(['/coach/ai/workout-program', '/coach/ai/drafts/old-program/approve']);
  expect(pages()).toEqual(before);
  expect([shown(v), locked(v)]).toEqual(['looking', SHUT]);
  await at(200);
  await at(210);
  expect(shown(v)).toBe('ready');
});

it.each([
  ['the file of client B, which stays as it was', ['Clients', 'c2'], true],
  ['the list of clients', ['Clients'], false],
])('the answer for client A opens its draft over %s: after the approve the file of A lies on it', async (_, below, overB) => {
  ending = { second: 90, draftId: 'asked' };
  const { v, go, approve, back, pages } = await realStack();
  const names = () => pages().map((r) => (r.name === 'ClientDetail' ? (r.params as { clientId: string }).clientId : r.name));
  await go('c1', 'Sam Lee');
  await generate(v);
  await at(20);
  await close(v);
  await back();
  if (overB) await go('c2', 'Kim Doe');
  const before = pages();
  await at(91);
  expect(names()).toEqual([...below, 'AIWorkoutDraft']);
  await approve();
  expect(names()).toEqual([...below, 'c1']);
  await back();
  expect(pages()).toEqual(before);
});

it('the ask is sent after its file was closed (the coach turned Roman on in the form, and left before that was answered): nothing is read until the file is opened, and nothing after the end', async () => {
  let grant: (answer: unknown) => void = () => undefined;
  jest.spyOn(coachAiConsentApi, 'grant').mockImplementation(() => new Promise((resolve) => { grant = resolve as typeof grant; }));
  ending = { second: 5, error: refused(403, { code: 'coach_ai_consent_required' }) };
  const v = await open(file('c1'));
  await generate(v);
  await at(6);
  await fireEvent.press(v.getByTestId('coach-ai-refusal-turn-on'));
  await fireEvent.press(v.getByTestId('coach-ai-refusal-coach-sheet-allow'));
  await v.unmount();
  const before = reads.length;
  ending = { second: 120, error: GAVE_UP };
  await act(async () => { grant({ kind: 'ok', status: { state: 'granted', granted: true, asked: true } }); });
  await at(60);
  expect([asks(), reads.length]).toEqual([2, before]);
  const again = await open(file('c1'));
  expect([shown(again), locked(again)]).toEqual(['looking', SHUT]);
  await at(400);
  expect(shown(again)).toBe('nothing came');
  const after = reads.length;
  await at(1000);
  expect(reads).toHaveLength(after);
});

describe('one ask for each client', () => {
  it('Generate is tapped twice before the form is drawn again: one ask is sent, and the page says that it is on its way', async () => {
    const v = await open(file('c1'));
    await fireEvent.press(v.getByTestId('coach-ai-cta-workout'));
    const button = v.getByText('Generate');
    await act(async () => {
      void fireEvent.press(button);
      void fireEvent.press(button);
    });
    await tick(0);
    expect([asks(), formOpen(v), shown(v), locked(v)]).toEqual([1, false, 'looking', SHUT]);
  });

  it('the coach asks in one of two open copies of the file: the other says so at once, and its buttons are shut', async () => {
    const v = await open(<>{file('c1')}{file('c1')}</>);
    await fireEvent.press(v.getAllByTestId('coach-ai-cta-workout')[1]);
    await act(async () => { void fireEvent.press(v.getByText('Generate')); });
    await tick(0);
    expect([asks(), shown(v), v.getAllByTestId('coach-ai-cta-workout').map((b) => b.props.accessibilityState.disabled)]).toEqual([1, 'looking', [true, false]]);
  });

  it.each<[string, Partial<typeof ending>]>([
    ['is refused', { error: refused(504, {}) }],
    ['is answered', { draftId: 'asked' }],
  ])('the first one was found while the phone still waited, and %s after the next one was sent: the next one keeps its line and its shut buttons', async (_, how) => {
    ending = { second: 100, ...how };
    const v = await open(file('c1'));
    await generate(v);
    lands(50);
    await at(55);
    await fireEvent.press(v.getByRole('button', { name: 'Close' }));
    await fireEvent.press(v.getByRole('button', { name: "Roman's drafts" }));
    await tick(0);
    await fireEvent.press(v.getByRole('button', { name: 'Close' }));
    expect(shown(v)).toBe('ready');
    await tab(v, 'Progress');
    await tab(v, 'Summary');
    ending = { second: 120, error: GAVE_UP };
    await generate(v); // from here on the seconds of the next one: 55 less
    await fireEvent.press(v.getByRole('button', { name: 'Close' }));
    await tab(v, 'Progress');
    await tab(v, 'Summary');
    await at(50);
    expect([asks(), shown(v), locked(v)]).toEqual([2, 'looking', SHUT]);
  });
});

// ─── The last reading ────────────────────────────────────────────────────────
describe('one more try when the last reading fails', () => {
  it('the phone wakes at second 500 and its first reading fails: the program of second 200 is found ten seconds later', async () => {
    pending = [OLD_PROGRAM];
    const v = await open(file('c1'));
    await generate(v);
    await at(125);
    pending = [draft('asked', PROGRAM, 200), OLD_PROGRAM];
    const next = reads.length + 1;
    unread = (_, nth) => nth === next;
    const awake = putAway(370_000);
    await at(135);
    expect([shown(v), locked(v)]).toEqual(['looking', SHUT]);
    await at(145);
    expect([shown(v), locked(v)]).toEqual(['ready', FREE]);
    awake.mockRestore();
  });

  it('the reading of second 320 brings the program at 332, after the one of 330 failed: it is still found', async () => {
    slow = (s) => (s === 320 ? 12_000 : 0);
    unread = (s) => s === 330;
    const v = await open(file('c1'));
    await generate(v);
    lands(315);
    await at(331);
    expect(shown(v)).toBe('looking');
    await at(333);
    expect(shown(v)).toBe('ready');
  });

  it('the last readings hang for 30 seconds and fail: one more, then the end, and nothing is read after it', async () => {
    slow = (s) => (s >= 330 ? 30_000 : 0);
    unread = (s) => s >= 330;
    const v = await open(file('c1'));
    await generate(v);
    await at(369);
    expect([shown(v), locked(v)]).toEqual(['looking', SHUT]);
    await at(371);
    expect([shown(v), locked(v)]).toEqual(['nothing came', FREE]);
    const before = reads.length;
    await at(600);
    expect([shown(v), reads.length]).toEqual(['nothing came', before]);
  });
});

it('the phone\'s own wait never ends: the look has its end all the same, and the buttons work again', async () => {
  ending = { second: 100_000 };
  const v = await open(file('c1'));
  await generate(v);
  await at(20);
  await v.unmount();
  const again = await open(file('c1'));
  await at(329);
  expect([shown(again), locked(again)]).toEqual(['looking', SHUT]);
  await at(341);
  expect([shown(again), locked(again)]).toEqual(['nothing came', FREE]);
});

// ─── "No draft arrived" goes with the draft ──────────────────────────────────
describe('the coach opens a draft from the pending ones', () => {
  it.each([['that very draft, which came at second 345', true, 'no line'], ['an older one', false, 'nothing came']])('after the end, %s', async (_, came, line) => {
    pending = [OLD_PROGRAM];
    const v = await open(file('c1'));
    await generate(v);
    if (came) lands(345);
    await at(350);
    expect(shown(v)).toBe('nothing came');
    await openPending(v);
    expect([opened(), shown(v)]).toEqual([[['AIWorkoutDraft', came ? 'asked' : 'old-program']], line]);
  });

  it('after the end the coach only looks at the pending ones, and the program is there: the page says ready in place of "No draft arrived", also when the file is opened again', async () => {
    const v = await open(file('c1'));
    await generate(v);
    lands(345);
    await at(350);
    await fireEvent.press(v.getByRole('button', { name: 'View pending drafts' }));
    await tick(0);
    await fireEvent.press(v.getByRole('button', { name: 'Close' }));
    expect(shown(v)).toBe('ready');
    await v.unmount();
    expect(shown(await open(file('c1')))).toBe('ready');
  });

  it.each([155, 345])('no list could be read until the coach opened the pending ones at second %d, and that very draft there: no "No draft arrived" stands or comes', async (when) => {
    pending = [OLD_PROGRAM];
    unread = (s) => s < when;
    const v = await open(file('c1'));
    await generate(v);
    lands(140);
    await at(when);
    await openPending(v);
    expect(opened()).toEqual([['AIWorkoutDraft', 'asked']]);
    await at(360);
    expect([shown(v), locked(v)]).toEqual(['no line', FREE]);
  });

  it('no list could be read until then, and the coach opens an older one while the program is on its way: the look goes on and finds it', async () => {
    pending = [OLD_PROGRAM];
    unread = (s) => s < 155;
    const v = await open(file('c1'));
    await generate(v);
    lands(200);
    await at(155);
    await openPending(v);
    expect([opened(), shown(v), locked(v)]).toEqual([[['AIWorkoutDraft', 'old-program']], 'looking', SHUT]);
    await at(215);
    expect(shown(v)).toBe('ready');
  });
});

// ─── A refusal is not lost ───────────────────────────────────────────────────
describe('the server refuses after the coach closed the form', () => {
  const OFF = 'Roman is not available right now. Try again later.';
  /** What stands of these words, how often, and whether the line of the look is gone. */
  const said = (v: View, words: string) => [v.queryAllByText(words).length, v.queryByText(LOOKING) === null, formOpen(v), locked(v)];
  const CREDITS = 'Your AI credits are used up.';

  it.each<[string, Kind, object, string]>([
    ['a 402', PROGRAM, refused(402, { message: CREDITS }), CREDITS],
    ['a 422, for an insight', INSIGHT, refused(422, { message: 'This is too long.' }), 'This is too long.'],
    ['a 500 without words', PROGRAM, refused(500, {}), 'The service is temporarily unavailable. Try again in a moment.'],
    ['a client without AI help', PROGRAM, refused(403, { code: 'ai_consent_required' }), 'AI help is off for this client'],
  ])('%s: its words stand where the line stood, on the same tab and after another one, until the next Generate', async (_, kind, error, words) => {
    ending = { second: 60, error };
    const v = await open(file('c1'));
    await generate(v, kind);
    await at(20);
    await close(v);
    await at(61);
    expect(said(v, words)).toEqual([1, true, false, FREE]);
    await tab(v, 'Progress');
    await tab(v, 'Summary');
    expect(said(v, words)).toEqual([1, true, false, FREE]);
    await fireEvent.press(v.getByTestId('coach-ai-cta-workout'));
    await close(v);
    expect(said(v, words)).toEqual([1, true, false, FREE]);
    await generate(v);
    expect(v.queryAllByText(words)).toHaveLength(0);
  });

  it('while another tab is open, or the file is closed: the words stand there when the coach is back, after a closed file once', async () => {
    ending = { second: 60, error: refused(402, { message: CREDITS }) };
    const v = await open(file('c1'));
    await generate(v);
    await at(20);
    await close(v);
    await tab(v, 'Progress');
    await tab(v, 'Summary');
    expect([shown(v), locked(v)]).toEqual(['looking', SHUT]);
    await tab(v, 'Progress');
    await at(61);
    await tab(v, 'Summary');
    expect(said(v, CREDITS)).toEqual([1, true, false, FREE]);
    await generate(v);
    await at(20);
    await v.unmount();
    await at(61);
    const again = await open(file('c1'));
    expect(said(again, CREDITS)).toEqual([1, true, false, FREE]);
    await again.unmount();
    expect(said(await open(file('c1')), CREDITS)).toEqual([0, true, false, FREE]);
  });

  it.each([
    [CREDITS, refused(402, { message: CREDITS })],
    ['AI help is off for this client', refused(403, { code: 'ai_consent_required' })],
  ])('the form is still open: it says "%s" itself, as before, and nothing stands under it once it is closed', async (words, error) => {
    ending = { second: 60, error };
    const v = await open(file('c1'));
    await generate(v);
    await at(61);
    expect(said(v, words)).toEqual([1, true, true, FREE]);
    await close(v);
    expect(said(v, words)).toEqual([0, true, false, FREE]);
  });

  it('the AI is off: the page says so once, not twice', async () => {
    ending = { second: 60, error: refused(503, { error: 'ai_disabled' }) };
    const v = await open(file('c1'));
    await generate(v);
    await close(v);
    aiOn = false;
    await at(61);
    expect(said(v, OFF)).toEqual([1, true, false, SHUT]);
  });

  it('a client without AI help, "Try again" under the words: it opens the form, and nothing is sent before Generate', async () => {
    ending = { second: 60, error: refused(403, { code: 'ai_consent_required' }) };
    const v = await open(file('c1'));
    await generate(v, INSIGHT);
    await close(v);
    await at(61);
    await fireEvent.press(v.getByText('Try again'));
    expect([v.queryByText('Window') !== null, asks(), v.queryAllByText('AI help is off for this client').length]).toEqual([true, 1, 0]);
  });
});

it('the coach turns Roman on under a refusal: its words go, no form opens over the closing sheet, and nothing is sent', async () => {
  jest.spyOn(coachAiConsentApi, 'grant').mockResolvedValue({ kind: 'ok', status: { state: 'granted', granted: true, asked: true } } as never);
  ending = { second: 60, error: refused(403, { code: 'coach_ai_consent_required' }) };
  const v = await open(file('c1'));
  await generate(v);
  await fireEvent.press(v.getByRole('button', { name: 'Close' }));
  await at(61);
  expect(v.queryAllByText('Roman is off')).toHaveLength(1);
  await fireEvent.press(v.getByTestId('coach-ai-refusal-turn-on'));
  await fireEvent.press(v.getByTestId('coach-ai-refusal-coach-sheet-allow'));
  await tick(0);
  expect([v.queryAllByText('Roman is off').length, formOpen(v), locked(v), asks()]).toEqual([0, false, FREE, 1]);
});

// ─── What the tests of DRAFT-FOUND-M did not catch ───────────────────────────
describe('the values of the look', () => {
  it.each([[9, false], [11, true]])('a connection that breaks at second %d starts the look: %s', async (when, starts) => {
    ending = { second: when, error: BROKE };
    const v = await open(file('c1'));
    await generate(v);
    await at(when);
    expect([shown(v), v.queryByText(UNREACHED) !== null, locked(v)]).toEqual(starts ? ['looking', false, SHUT] : ['no line', true, FREE]);
  });

  it('the program and then the weekly insight land between two readings: the program is found', async () => {
    const v = await open(file('c1'));
    await generate(v);
    lands(131);
    lands(135, draft('job', INSIGHT, 135));
    await at(140);
    await review(v);
    expect(opened()).toEqual([['AIWorkoutDraft', 'asked']]);
  });

  it('two programs land between two readings: the newest is the ready one', async () => {
    const v = await open(file('c1'));
    await generate(v);
    lands(131, draft('first', PROGRAM, 131));
    lands(135, draft('newest', PROGRAM, 135));
    await at(140);
    await review(v);
    expect(opened()).toEqual([['AIWorkoutDraft', 'newest']]);
  });

  it('21 drafts are pending, a newer one is turned down, and the oldest program moves up into the 20: it never counts', async () => {
    pending = [...[...Array(20)].map((_, i) => draft(`p${i}`, PROGRAM, -3600 * (i + 1))), OLD_PROGRAM];
    const v = await open(file('c1'));
    await generate(v);
    setTimeout(() => { pending = pending.slice(1); }, 140_000);
    await at(200);
    expect(shown(v)).toBe('looking');
  });
});
