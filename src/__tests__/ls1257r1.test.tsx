// @ts-nocheck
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

// ─── LS seat, round 1 of growth-project-mobile#1257: attacks on the head. Throwaway. ─────────────────────────────────
const CREDITS = 'Your AI credits are used up.';
const REFUSED = refused(402, { message: CREDITS });
/** A program is found at second 210 and not opened. */
const readyProgram = async () => {
  const v = await open(file('c1'));
  await generate(v);
  lands(200);
  await at(215);
  expect(shown(v)).toBe('ready');
  return v;
};
const refusedClosed = async (v: View, kind: Kind = PROGRAM) => {
  ending = { second: 2, error: REFUSED };
  await generate(v, kind);
  await close(v);
  await at(4);
};
const never = async (v: View, kind: Kind) => {
  ending = { second: 120, error: GAVE_UP };
  await generate(v, kind);
  await at(341);
};
type Pages = ReturnType<Awaited<ReturnType<typeof realStack>>['pages']>;
const names = (pages: Pages) => pages.map((r) => (r.name === 'ClientDetail' ? (r.params as { clientId: string }).clientId : r.name));

describe('pay twice after a failed second ask of the same kind', () => {
  it('refused, asked again in the same form, refused again: the ready one is still there, no form over it, and it opens once', async () => {
    const v = await readyProgram();
    ending = { second: 2, error: REFUSED };
    await generate(v);
    await at(3);
    expect([formOpen(v), v.queryByText(CREDITS) !== null]).toEqual([true, true]);
    await act(async () => { void fireEvent.press(v.getByText('Generate')); });
    await at(6);
    expect(asks()).toBe(3);
    await close(v);
    expect(shown(v)).toBe('ready');
    await build(v);
    expect(formOpen(v)).toBe(false);
    await review(v);
    expect([opened(), shown(v)]).toEqual([[['AIWorkoutDraft', 'asked']], 'no line']);
    await build(v);
    expect(formOpen(v)).toBe(true);
  });

  it('refused, an insight never comes, an insight is refused, a program is refused: one row all along, gone at the first tap, also after the file was left', async () => {
    const v = await readyProgram();
    await refusedClosed(v);
    expect(shown(v)).toBe('ready and other words');
    await never(v, INSIGHT);
    expect(shown(v)).toBe('ready and nothing came');
    await refusedClosed(v, INSIGHT);
    expect(shown(v)).toBe('ready and other words');
    await refusedClosed(v);
    expect(shown(v)).toBe('ready and other words');
    await build(v);
    expect(formOpen(v)).toBe(false);
    await review(v);
    expect([opened(), shown(v)]).toEqual([[['AIWorkoutDraft', 'asked']], 'other words']);
    await v.unmount();
    const w = await open(file('c1'));
    expect(shown(w)).toBe('no line');
    await build(w);
    expect(formOpen(w)).toBe(true);
  });

  it('an insight never comes beside it, and the file is left: one row, gone at the first tap', async () => {
    const v = await readyProgram();
    await never(v, INSIGHT);
    await never(v, INSIGHT);
    await v.unmount();
    const w = await open(file('c1'));
    expect(shown(w)).toBe('ready');
    await review(w);
    expect(shown(w)).toBe('no line');
  });

  it('the refusal comes while the file is closed: nothing is read meanwhile, and the file says both when it is opened again', async () => {
    const v = await readyProgram();
    ending = { second: 60, error: REFUSED };
    await generate(v);
    await at(15);
    await v.unmount();
    const n = reads.length;
    await at(200);
    expect(reads).toHaveLength(n);
    const w = await open(file('c1'));
    expect([shown(w), locked(w)]).toEqual(['ready and other words', FREE]);
    await at(400);
    expect(reads).toHaveLength(n);
    await w.unmount();
    const x = await open(file('c1'));
    expect(shown(x)).toBe('ready');
    await build(x);
    expect(formOpen(x)).toBe(false);
  });

  it('two quick taps on Generate for the second program: one ask', async () => {
    const v = await readyProgram();
    ending = { second: 2, error: REFUSED };
    await fireEvent.press(v.getByTestId('coach-ai-cta-workout'));
    const button = v.getByText('Generate');
    await act(async () => { void fireEvent.press(button); void fireEvent.press(button); });
    await tick(5000); // the second press shuts the form, as before this change, so the page says the refusal
    expect([asks(), formOpen(v), shown(v)]).toEqual([2, false, 'ready and other words']);
    await build(v);
    expect(formOpen(v)).toBe(false);
  });

  it('refused for the consent: "Try again" opens the form, and the ready one stands after it', async () => {
    const v = await readyProgram();
    ending = { second: 2, error: refused(403, { code: 'ai_consent_required' }) };
    await generate(v);
    await close(v);
    await at(4);
    expect(shown(v)).toContain('ready');
    await fireEvent.press(v.getByText('Try again'));
    expect([formOpen(v), asks()]).toEqual([true, 2]);
    await close(v);
    await build(v);
    expect([formOpen(v), shown(v)]).toEqual([false, 'ready']);
  });

  it('the program of A, and a refused program for B: B has no row, A keeps its own', async () => {
    const v = await readyProgram();
    await v.unmount();
    const b = await open(file('c2'));
    await refusedClosed(b);
    expect(shown(b)).toBe('other words');
    await b.unmount();
    const a = await open(file('c1'));
    expect(shown(a)).toBe('ready');
  });
});

describe('"ready" for what was opened, or for ever', () => {
  it('the second is found among the pending ones while the phone waits, and then its ask ends with an error: the second is the ready one, and the first does not come back behind it', async () => {
    const v = await readyProgram();
    ending = { second: 60, error: refused(504, {}) };
    await generate(v);
    lands(30, draft('second', PROGRAM, 245));
    await at(35);
    await lookAtPending(v);
    expect(shown(v)).toBe('ready');
    await at(61);
    await review(v);
    expect([opened(), shown(v)]).toEqual([[['AIWorkoutDraft', 'second']], 'no line']);
  });

  it('the second is answered: its page opens, no row is left, and the first stands among the pending ones', async () => {
    const v = await readyProgram();
    ending = { second: 30, draftId: 'second' };
    await generate(v);
    lands(29, draft('second', PROGRAM, 244));
    await at(31);
    expect([opened(), shown(v)]).toEqual([[['AIWorkoutDraft', 'second']], 'no line']);
    await fireEvent.press(v.getByRole('button', { name: 'Check pending drafts' }));
    await tick(0);
    expect(v.queryAllByText('Workout program')).toHaveLength(2);
  });

  it('both kinds ready and the second program is answered: the insight keeps its row, and then nothing is left', async () => {
    const v = await readyProgram();
    ending = { second: 120, error: GAVE_UP };
    await generate(v, INSIGHT);
    lands(140, draft('insight', INSIGHT, 355));
    await at(155);
    ending = { second: 30, draftId: 'second' };
    await generate(v);
    expect(shown(v)).toBe('ready');
    await at(31);
    expect(shown(v)).toBe('ready');
    await review(v);
    expect([opened(), shown(v)]).toEqual([[['AIWorkoutDraft', 'second'], ['ClientInsight', 'insight']], 'no line']);
  });

  it('no list can be read until second 155 of the second ask; the first is opened there, and then the second is written: the second is the ready one', async () => {
    const v = await readyProgram();
    unread = (s) => counting && s < 155;
    ending = { second: 120, error: GAVE_UP };
    await generate(v);
    await at(125);
    await at(152);
    unread = () => false;
    await openPending(v);
    lands(48, draft('second', PROGRAM, 420));
    await at(215);
    await review(v);
    expect([opened(), shown(v)]).toEqual([[['AIWorkoutDraft', 'asked'], ['AIWorkoutDraft', 'second']], 'no line']);
  });

  it('a sign-out while the second is on its way, and then it is refused: nothing of either for the second coach, whose own ask is left alone', async () => {
    const v = await readyProgram();
    ending = { second: 60, error: REFUSED };
    await generate(v);
    await at(10);
    await act(async () => { authEvents.emit('logout'); });
    await v.unmount();
    const n = reads.length;
    await at(40);
    expect(reads).toHaveLength(n);
    const w = await open(file('c1'));
    ending = { second: 120, error: GAVE_UP };
    await generate(w, INSIGHT); // 40 less from here on
    await close(w);
    await tab(w, 'Logs');
    await tab(w, 'Summary');
    await at(25);
    expect([shown(w), locked(w)]).toEqual(['looking', SHUT]);
  });

  it('... and then it is answered: no page opens, and the ask of the second coach goes on', async () => {
    const v = await readyProgram();
    ending = { second: 60, draftId: 'second' };
    await generate(v);
    await at(10);
    await act(async () => { authEvents.emit('logout'); });
    await v.unmount();
    await at(40);
    const w = await open(file('c1'));
    ending = { second: 120, error: GAVE_UP };
    await generate(w);
    await close(w);
    await tab(w, 'Logs');
    await tab(w, 'Summary');
    await at(25);
    expect([opened(), shown(w), locked(w)]).toEqual([[], 'looking', SHUT]);
  });
});

describe('the form over an unread line, while the server still thinks about whether the AI is on', () => {
  const slowly = async (end: typeof ending, tapAt: number, until: number) => {
    const v = await open(file('c1'));
    ending = end;
    await generate(v);
    if (end.second > tapAt) await close(v);
    await at(tapAt - 1);
    await tab(v, 'Workouts');
    await at(tapAt);
    aiTakes = 8000;
    await build(v);
    await at(until);
    return v;
  };

  it('the answer comes in that moment: its page opens and no form opens behind it; the next tap opens the form', async () => {
    const v = await slowly({ second: 20, draftId: 'asked' }, 15, 30);
    expect([opened(), formOpen(v), shown(v)]).toEqual([[['AIWorkoutDraft', 'asked']], false, 'no line']);
    aiTakes = 0;
    await build(v);
    expect(formOpen(v)).toBe(true);
  });

  it('a refusal comes in that moment: its words, no form; the next tap opens the form', async () => {
    const v = await slowly({ second: 20, error: REFUSED }, 15, 30);
    expect([formOpen(v), shown(v)]).toEqual([false, 'other words']);
    aiTakes = 0;
    await build(v);
    expect(formOpen(v)).toBe(true);
  });

  it('the program is found in that moment: the row, no form', async () => {
    lands(231);
    const v = await slowly({ second: 120, error: GAVE_UP }, 235, 250);
    expect([formOpen(v), shown(v)]).toEqual([false, 'ready']);
  });

  it('a second program beside a ready one is refused in that moment: the row and the words, no form', async () => {
    const v = await readyProgram();
    ending = { second: 20, error: REFUSED };
    await generate(v);
    await close(v);
    await at(14);
    await tab(v, 'Workouts');
    aiTakes = 8000;
    await build(v);
    await at(30);
    expect([formOpen(v), shown(v)]).toEqual([false, 'ready and other words']);
  });

  // Known before the run: the look ends without a word there, so the tap leads to the foot of Summary and nothing is said.
  it('the coach has opened the one that may be it, and the look ends in that moment: what the tap does', async () => {
    pending = [OLD_PROGRAM];
    unread = (s) => counting && s < 155;
    const v = await open(file('c1'));
    await generate(v);
    await at(152);
    unread = () => false;
    await openPending(v);
    await at(327);
    await tab(v, 'Workouts');
    aiTakes = 8000;
    await build(v);
    await at(345);
    process.stdout.write(`SILENT END form ${formOpen(v)} line ${shown(v)}\n`);
    aiTakes = 0;
    await build(v);
    expect(formOpen(v)).toBe(true);
  });
});

describe('the box after an approve, and another page over it', () => {
  const draftOfA = async (overList = false) => {
    ending = { second: 90, draftId: 'asked' };
    const s = await realStack();
    await s.go('c1', 'Sam Lee');
    const first = s.pages()[1].key;
    await generate(s.v);
    await at(20);
    await close(s.v);
    if (overList) await s.back();
    await at(91);
    expect(names(s.pages())).toEqual(overList ? ['Clients', 'AIWorkoutDraft'] : ['Clients', 'c1', 'AIWorkoutDraft']);
    return { ...s, first };
  };
  const press = async (nth = 0) => {
    const { calls } = jest.mocked(Alert.alert).mock;
    await act(async () => { calls[calls.length - 1][2]?.[nth].onPress?.(); });
    await tick(0);
  };

  it.each([[false, ['Clients', 'c1', 'c1']], [true, ['Clients', 'c1', 'c1']]])('a push message opens the file of A itself over it (over the list: %s): the draft goes, that file stays in front', async (overList, after) => {
    const { go, approve, back, pages, first } = await draftOfA(overList);
    let front = '';
    await approve(async () => { await go('c1', 'Sam Lee'); front = pages()[pages().length - 1].key; });
    expect(names(pages())).toEqual(after);
    expect(pages()[2].key).toBe(front);
    await back();
    if (!overList) expect(pages()[1].key).toBe(first);
  });

  it.each([false, true])('the coach goes Back while the approve is on its way and opens the file of B (over the list: %s): OK leaves B in front, and nothing below it changes', async (overList) => {
    const { v, go, back, pages } = await draftOfA(overList);
    const real = jest.mocked(api.post).getMockImplementation() as (url: string) => Promise<unknown>;
    jest.mocked(api.post).mockImplementation(async (url: string) => {
      if (url.endsWith('/approve')) await new Promise((r) => { setTimeout(r, 3000); });
      return real(url) as never;
    });
    await fireEvent.press(v.getByLabelText('Approve draft'));
    await tick(500);
    await back();
    if (!overList) await back();
    await go('c2', 'Kim Doe');
    const before = pages();
    expect(names(before)).toEqual(['Clients', 'c2']);
    await tick(4000);
    await press();
    expect(pages()).toEqual(before);
  });

  it('two messages, B and then C, over it: OK takes the draft alone, and Back leads down through both', async () => {
    const { nav, approve, back, pages } = await draftOfA();
    const put = (clientId: string) => act(async () => { nav.dispatch({ type: 'PUSH', payload: { name: 'ClientDetail', params: { clientId, clientName: clientId } } }); });
    await approve(async () => { await put('c2'); await put('c3'); });
    expect(names(pages())).toEqual(['Clients', 'c1', 'c2', 'c3']);
    await back();
    await back();
    expect(names(pages())).toEqual(['Clients', 'c1']);
  });

  // The same fault in the two other ways out of the draft; not part of this change. Known before the run from the router's code.
  it('after a reject, with the file of B opened over the box "Rejected": what OK does', async () => {
    const { v, go, pages } = await draftOfA();
    jest.mocked(api.post).mockImplementation(async () => ({ data: { rejected: true } }) as never);
    await fireEvent.press(v.getByLabelText('Reject draft'));
    await fireEvent.changeText(v.getByLabelText('Rejection reason'), 'Too long');
    const buttons = v.getAllByText('Reject');
    await fireEvent.press(buttons[buttons.length - 1]);
    await tick(0);
    await go('c2', 'Kim Doe');
    const box = jest.mocked(Alert.alert).mock.calls.slice(-1)[0]?.[0];
    await press();
    process.stdout.write(`REJECT box ${box} pages ${names(pages()).join(' ')}\n`);
    expect([box, names(pages())]).toEqual(['Rejected', ['Clients', 'c1', 'c2']]);
  });
});
