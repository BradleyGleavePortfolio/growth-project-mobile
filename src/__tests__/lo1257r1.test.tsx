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

// ─── LO seat, round 1 of #1257 ───────────────────────────────────────────────
const CREDITS = 'Your AI credits are used up.';
const REFUSED = refused(402, { message: CREDITS });
const P1 = ['AIWorkoutDraft', 'asked'];
const banner = (v: View) => v.queryByTestId('coach-ai-draft-ready-banner') !== null;
const inbox = async (v: View) => {
  await fireEvent.press(v.queryByRole('button', { name: 'Check pending drafts' }) ?? v.getByRole('button', { name: 'View pending drafts' }));
  await tick(0);
};
async function readyProgram(v?: View) {
  const w = v ?? await open(file('c1'));
  await generate(w);
  lands(200);
  await at(215);
  expect(shown(w)).toBe('ready');
  return w;
}
/** Workouts, the button: did a form open? */
const buildOpens = async (v: View) => {
  await build(v);
  const is = formOpen(v);
  if (is) await close(v);
  return is;
};

describe('LO1257 a coach with a ready, unopened program asks for another one', () => {
  it.each<[string, typeof ending]>([
    ['refused', { second: 40, error: REFUSED }],
    ['an HTTP error', { second: 40, error: refused(504, {}) }],
    ['no signal', { second: 5, error: BROKE }],
  ])('%s while the file is closed: the words and the ready one on the way back, then the ready one alone, one tap away, and one ask for each press', async (_, how) => {
    const v = await readyProgram();
    ending = how;
    await generate(v);
    await at(1);
    await close(v);
    expect([shown(v), locked(v)]).toEqual(['no line', FREE]);
    expect(await buildOpens(v)).toBe(false); // on its way: the line, no form
    expect(shown(v)).toBe('looking');
    await v.unmount();
    const r = reads.length;
    await at(80);
    expect(reads).toHaveLength(r);
    const w = await open(file('c1'));
    expect([shown(w), locked(w)]).toEqual(['ready and other words', FREE]);
    expect(await buildOpens(w)).toBe(false);
    await w.unmount();
    const x = await open(file('c1'));
    expect([shown(x), asks()]).toEqual(['ready', 2]);
    expect(await buildOpens(x)).toBe(false);
    await tick(400_000);
    expect(reads).toHaveLength(r);
    await review(x);
    expect([opened(), shown(x)]).toEqual([[P1], 'no line']);
    expect(await buildOpens(x)).toBe(true);
  });

  it('it never comes: the line alone, the ready one stands in the pending ones behind the button of that very line; what stands after the file was closed', async () => {
    const v = await readyProgram();
    ending = { second: 120, error: GAVE_UP };
    await generate(v);
    await at(341);
    expect([shown(v), locked(v)]).toEqual(['nothing came', FREE]);
    await inbox(v);
    expect(v.queryAllByText('Workout program')).toHaveLength(1);
    await close(v);
    await v.unmount();
    const w = await open(file('c1'));
    const back = shown(w);
    const form = await buildOpens(w);
    process.stdout.write(`LO never: back "${back}", form over the first one ${form}\n`);
    expect(asks()).toBe(2);
  });

  it('it comes by the answer: its page opens, and neither of the two is called ready; an insight that was ready too keeps its row', async () => {
    const v = await readyProgram();
    ending = { second: 120, error: GAVE_UP };
    await generate(v, INSIGHT);
    lands(140, draft('insight', INSIGHT, 355));
    await at(155);
    ending = { second: 30, draftId: 'second' };
    await generate(v);
    await at(31);
    expect([opened(), shown(v), formOpen(v)]).toEqual([[['AIWorkoutDraft', 'second']], 'ready', false]);
    await review(v);
    expect([opened()[1], shown(v)]).toEqual([['ClientInsight', 'insight'], 'no line']);
  });

  it('it comes by the look, an insight was ready too: the second program, then the insight, and not the first program', async () => {
    const v = await readyProgram();
    ending = { second: 120, error: GAVE_UP };
    await generate(v, INSIGHT);
    lands(140, draft('insight', INSIGHT, 355));
    await at(155);
    await generate(v);
    await close(v);
    expect(shown(v)).toBe('ready'); // the insight
    lands(140, draft('second', PROGRAM, 520));
    await at(155);
    await review(v);
    await review(v);
    expect([opened(), shown(v)]).toEqual([[['AIWorkoutDraft', 'second'], ['ClientInsight', 'insight']], 'no line']);
  });

  it('refused four times, the form open and closed in turn: one row, one tap, and it does not come back after a fifth', async () => {
    const v = await readyProgram();
    for (const closed of [true, false, true, true]) {
      ending = { second: 2, error: REFUSED };
      await generate(v);
      if (closed) await close(v);
      await at(4);
      if (!closed) await close(v);
      expect(shown(v)).toBe(closed ? 'ready and other words' : 'ready');
    }
    await review(v);
    expect([opened(), banner(v)]).toEqual([[P1], false]);
    await generate(v, INSIGHT);
    await close(v);
    await at(4);
    expect([shown(v), asks()]).toEqual(['other words', 6]);
    await inbox(v);
    await close(v);
    expect(banner(v)).toBe(false);
  });

  it('the server answers 504 and writes the second one all the same: the pending ones make it the ready one, and the first follows it', async () => {
    const v = await readyProgram();
    ending = { second: 60, error: refused(504, {}) };
    await generate(v);
    await close(v);
    lands(100, draft('second', PROGRAM, 315));
    await at(61);
    expect(shown(v)).toBe('ready and other words');
    await at(110);
    await inbox(v);
    await close(v);
    expect(shown(v)).toBe('ready');
    await review(v);
    await review(v);
    expect([opened(), shown(v)]).toEqual([[['AIWorkoutDraft', 'second'], P1], 'no line']);
  });

  it('refused for want of consent, the form closed: "Try again" opens the form, the first program stands behind it, nothing more is asked for', async () => {
    const v = await readyProgram();
    ending = { second: 5, error: refused(403, { code: 'ai_consent_required' }) };
    await generate(v);
    await close(v);
    await at(6);
    await fireEvent.press(v.getByText('Try again'));
    expect([formOpen(v), asks()]).toEqual([true, 2]);
    await close(v);
    expect(shown(v)).toBe('ready');
    expect(await buildOpens(v)).toBe(false);
  });

  it('sign-out while the second is on its way, then its refusal: the second coach sees nothing of it, and an own refusal brings nothing back', async () => {
    const v = await readyProgram();
    ending = { second: 60, error: REFUSED };
    await generate(v);
    await at(20);
    await act(async () => { authEvents.emit('logout'); });
    await v.unmount();
    pending = [];
    const w = await open(file('c1'));
    const r = reads.length;
    await at(70);
    expect([shown(w), locked(w), reads.length]).toEqual(['no line', FREE, r]);
    ending = { second: 2, error: REFUSED };
    await generate(w);
    await close(w);
    await at(4);
    expect(shown(w)).toBe('other words');
  });

  it('client B is asked for and refused, client A has a ready one: nothing of A on B, and A keeps its row', async () => {
    const v = await readyProgram();
    await v.unmount();
    const b = await open(file('c2'));
    ending = { second: 2, error: REFUSED };
    await generate(b);
    await close(b);
    await at(4);
    expect(shown(b)).toBe('other words');
    await b.unmount();
    const w = await open(file('c1'));
    expect(shown(w)).toBe('ready');
  });

  it('the list cannot be read at the tap, the coach opens the first program from the pending ones, and the second never comes: the page says so', async () => {
    const v = await readyProgram();
    const from = reads.length;
    unread = (_, nth) => nth === from + 1;
    ending = { second: 120, error: GAVE_UP };
    await generate(v);
    await at(15);
    await close(v);
    await inbox(v);
    await fireEvent.press(v.getByText('Workout program'));
    expect(opened()).toEqual([P1]);
    await at(345);
    expect(shown(v)).toBe('nothing came');
  });
});

it('LO1257 an insight is on its way at the tap on Workouts and is refused before the AI is known to be on: its words, not a form; the next tap opens the form', async () => {
  ending = { second: 60, error: REFUSED };
  const v = await open(file('c1'));
  await generate(v, INSIGHT);
  await at(10);
  await tab(v, 'Workouts');
  await at(58);
  aiTakes = 4000;
  await build(v);
  await at(63);
  expect([formOpen(v), shown(v)]).toEqual([false, 'other words']);
  aiTakes = 0;
  await build(v);
  expect(formOpen(v)).toBe(true);
});

describe('LO1257 the boxes of the draft page, on a real page stack', () => {
  const names = (pages: () => { name: string; params?: object }[]) => pages().map((r) => (r.name === 'ClientDetail' ? (r.params as { clientId: string }).clientId : r.name));
  async function draftOfA() {
    ending = { second: 30, draftId: 'asked' };
    const s = await realStack();
    await s.go('c1', 'Sam Lee');
    await generate(s.v);
    await at(31);
    expect(names(s.pages)).toEqual(['Clients', 'c1', 'AIWorkoutDraft']);
    return s;
  }

  it('a push message opens A itself while the box "approved" is up: OK takes the draft page away, A stays in front', async () => {
    const { v, approve, go, pages } = await draftOfA();
    await approve(() => go('c1', 'Sam Lee'));
    expect(names(pages)).toEqual(['Clients', 'c1', 'c1']);
    expect(banner(v)).toBe(false);
  });

  it('the draft page is gone before OK: nothing else goes', async () => {
    const { nav, approve, pages } = await draftOfA();
    const quiet = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await approve(() => act(async () => { nav.dispatch({ type: 'POP_TO_TOP' }); }));
    quiet.mockRestore();
    expect(names(pages)).toEqual(['Clients']);
  });

  it('rejected: a push message opens B while the box "Rejected" is up, and OK takes the draft page away, not B', async () => {
    const post = jest.mocked(api.post).getMockImplementation()!;
    const { v, go, pages } = await draftOfA();
    jest.mocked(api.post).mockImplementation(async (url: string, ...rest) => (url.endsWith('/reject') ? { data: {} } : post(url, ...rest)) as never);
    await fireEvent.press(v.getByLabelText('Reject draft'));
    await tick(0);
    await fireEvent.changeText(v.getByLabelText('Rejection reason'), 'too hard');
    await fireEvent.press(v.getByText('Reject'));
    await tick(0);
    const calls = jest.mocked(Alert.alert).mock.calls;
    expect(calls[calls.length - 1][0]).toBe('Rejected');
    await go('c2', 'Kim Doe');
    await act(async () => { calls[calls.length - 1][2]?.[0].onPress?.(); });
    await tick(0);
    expect(names(pages)).toEqual(['Clients', 'c1', 'c2']);
  });
});
