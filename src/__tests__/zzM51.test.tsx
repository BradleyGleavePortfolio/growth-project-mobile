/**
 * DRAFT-FOUND-M: a coach asks for a program or an insight, and the phone gives up waiting before the server has written it.
 * The page then looks for the draft that was asked for. These tests drive the real Coach AI section, and the real client
 * file around it, against a small server with a list and a clock of its own. Every second below is counted from the tap.
 */
import React from 'react';
import { ScrollView } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import api from '../services/api';
import CoachAiSection from '../components/coach/CoachAiSection';
import ClientDetailScreen from '../screens/coach/ClientDetailScreen';
import type { Props } from '../screens/coach/client-detail/types';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));
jest.mock('../screens/coach/client-detail/SummaryTab', () => jest.requireActual('../screens/coach/client-detail/zzM51SummaryTab'));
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

describe('M51 the tab does not pass the ask on', () => {
beforeEach(() => {
  jest.useFakeTimers({ now: TAP });
  mockNavigate.mockReset();
  pending = [];
  reads = [];
  counting = false;
  unread = () => false;
  ending = { second: 120, error: GAVE_UP };
  jest.mocked(api.get).mockReset().mockImplementation(async (url: string) => {
    if (url === '/coach/ai/status') return { data: { ready: true } };
    const asked = new URLSearchParams(url.split('?')[1]);
    const now = counting ? Math.round((performance.now() - started) / 1000) : 0;
    reads.push(now);
    if (unread(now, reads.length)) throw BROKE;
    return { data: pending.filter((d) => d.clientId === asked.get('clientId')).slice(0, Number(asked.get('limit'))) };
  });
  jest.mocked(api.post).mockReset().mockImplementation(() => new Promise((resolve, reject) => {
    const { second: when, error, draftId } = ending;
    setTimeout(() => (error ? reject(error) : resolve({ data: { draftId } })), when * 1000);
  }));
});
afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
});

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
    ['never', () => true],
    ['not before the program has landed', (s: number) => s < 145],
  ])('%s: no draft is called ready, old or new, and the end sends the coach to the pending ones', async (_, noAnswer) => {
    pending = [OLD_PROGRAM];
    unread = noAnswer;
    const v = await open();
    await generate(v);
    lands(140);
    await at(328);
    expect(shown(v)).toBe('looking');
    await at(331);
    expect([shown(v), locked(v)]).toEqual(['nothing came', [false, false]]);
  });
});

// ─── The page ────────────────────────────────────────────────────────────────
describe('the page', () => {
  const file = (clientId: string) => {
    const props = {
      navigation: { navigate: mockNavigate, goBack: jest.fn(), addListener: () => () => undefined },
      route: { key: 'file', name: 'ClientDetail', params: { clientId, clientName: 'Sam Lee', initialTab: 'summary' } },
    };
    return <ClientDetailScreen {...props as unknown as Props} />;
  };
  const tab = (v: View, name: string) => fireEvent.press(v.getByRole('tab', { name }));

  it.each([60, 150])('left at second %d: nothing is looked for any more, and opened again it shows nothing of it', async (when) => {
    const v = await open(file('c1'));
    await generate(v);
    await at(when);
    await v.unmount();
    const before = reads.length;
    const again = await open(file('c1'));
    lands(200 - when, draft('asked', PROGRAM, 200));
    await at(400);
    expect([reads.length, shown(again), locked(again)]).toEqual([before, 'no line', [false, false]]);
  });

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
    await tab(v, 'Logs');
    lands(105, draft('asked', PROGRAM, 235));
    await at(200);
    await tab(v, 'Summary');
    await tick(0);
    expect([shown(v), locked(v)]).toEqual(['looking', [true, true]]);
    await tab(v, 'Logs');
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
    await tab(v, 'Logs');
    await tab(v, 'Summary');
    await tick(0);
    expect([shown(v), locked(v)]).toEqual(['looking', [true, true]]);
    await at(91);
    expect([opened(), shown(v), locked(v)]).toEqual([[['AIWorkoutDraft', 'answer']], 'no line', [false, false]]);
  });

  it('"Build a program with AI" on Workouts during the look opens no form, now or later: the line is brought into sight', async () => {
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
    await fireEvent.press(v.getByRole('button', { name: 'Check pending drafts' }));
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
});
