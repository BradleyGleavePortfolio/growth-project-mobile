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

jest.mock('../components/coach/useDraftLook', () => jest.requireActual('../components/lsbrk/useDraftLook_cure'));
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));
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

/** The list answers late: this many ms after it was asked for, with what the server had when it was asked. */
let slow: (second: number, nth: number) => number;
beforeEach(() => {
  slow = () => 0;
  const quick = jest.mocked(api.get).getMockImplementation()!;
  jest.mocked(api.get).mockImplementation(async (url: string) => {
    if (url === '/coach/ai/status') return quick(url);
    const now = counting ? Math.round((performance.now() - started) / 1000) : 0;
    const wait = slow(now, reads.length + 1);
    const answer = quick(url).then((a) => () => a, (e: unknown) => () => { throw e; });
    if (wait) await new Promise((r) => { setTimeout(r, wait); });
    return (await answer)();
  });
});
const file = (clientId: string, tabName = 'summary') => {
  const props = {
    navigation: { navigate: mockNavigate, goBack: jest.fn(), addListener: () => () => undefined },
    route: { key: 'file', name: 'ClientDetail', params: { clientId, clientName: 'Sam Lee', initialTab: tabName } },
  };
  return <ClientDetailScreen {...props as unknown as Props} />;
};
const tab = (v: View, name: string) => fireEvent.press(v.getByRole('tab', { name }));
const posts = () => jest.mocked(api.post).mock.calls.length;

describe('LS: the seconds', () => {
  it.each([[119, 130], [121, 130], [290, 300], [329, 330]])('a program of second %d is called ready at second %d', async (when, found) => {
    pending = [OLD_INSIGHT, OLD_PROGRAM];
    const v = await open();
    await generate(v);
    lands(when);
    await at(Math.max(found - 1, 121));
    expect(shown(v)).toBe('looking');
    await at(found);
    await review(v);
    expect(opened()).toEqual([['AIWorkoutDraft', 'asked']]);
  });

  it('a program of second 400: the line stays as it was, nothing is read any more, no ready', async () => {
    const v = await open();
    await generate(v);
    lands(400);
    await at(331);
    const before = reads.length;
    await at(900);
    expect([shown(v), reads.length, locked(v)]).toEqual(['nothing came', before, [false, false]]);
  });

  it.each([[5, false], [9, false], [11, true], [60, true], [119, true]])('the connection breaks at second %d: the look starts: %s', async (when, starts) => {
    pending = [OLD_PROGRAM];
    ending = { second: when, error: BROKE };
    const v = await open();
    await generate(v);
    await at(when);
    expect([shown(v), v.queryByText(UNREACHED) !== null, locked(v)]).toEqual(starts ? ['looking', false, [true, true]] : ['no line', true, [false, false]]);
    await at(331);
    expect(shown(v)).toBe(starts ? 'nothing came' : 'no line');
  });

  it('Android: the 120 seconds end as a broken connection, and the look starts all the same', async () => {
    ending = { second: 120, error: BROKE };
    const v = await open();
    await generate(v);
    lands(290);
    await at(121);
    expect([shown(v), locked(v)]).toEqual(['looking', [true, true]]);
    await at(300);
    expect(shown(v)).toBe('ready');
  });
});

describe('LS: a slow list', () => {
  it('the list of the tap comes after a later one: an older program never counts', async () => {
    pending = [OLD_PROGRAM];
    slow = (s, nth) => (nth === 1 ? 25_000 : 0);
    const v = await open();
    await generate(v);
    await at(200);
    expect(shown(v)).toBe('looking');
    lands(5, draft('asked', PROGRAM, 205));
    await at(210);
    await review(v);
    expect(opened()).toEqual([['AIWorkoutDraft', 'asked']]);
  });

  it('the last reading hangs for 30 seconds and fails: the look still ends, once', async () => {
    slow = (s) => (s >= 330 ? 30_000 : 0);
    unread = (s) => s >= 330;
    const v = await open();
    await generate(v);
    await at(359);
    expect([shown(v), locked(v)]).toEqual(['looking', [true, true]]);
    await at(361);
    expect([shown(v), locked(v)]).toEqual(['nothing came', [false, false]]);
    const before = reads.length;
    await at(600);
    expect([shown(v), reads.length]).toEqual(['nothing came', before]);
  });

  it('the page is closed while a reading is on its way: its answer changes nothing and nothing is read again', async () => {
    slow = (s) => (s === 200 ? 5000 : 0);
    const v = await open(file('c1'));
    await generate(v);
    lands(195);
    slow = (s) => (s >= 200 ? 5000 : 0);
    await at(201);
    const before = reads.length;
    await v.unmount();
    const again = await open(file('c1'));
    await at(600);
    expect([reads.length, shown(again)]).toEqual([before, 'no line']);
  });
});

describe('LS: the phone sleeps', () => {
  const asleep = (ms: number) => { const real = performance.now.bind(performance); return jest.spyOn(performance, 'now').mockImplementation(() => real() + ms); };
  it.each([['landed at second 200', true, 'ready'], ['never came', false, 'nothing came']])('from second 60 to 500, the ask breaks on waking, the program %s', async (_, came, line) => {
    pending = [OLD_PROGRAM];
    ending = { second: 61, error: BROKE };
    const v = await open();
    await generate(v);
    await at(60);
    if (came) pending = [draft('asked', PROGRAM, 200), OLD_PROGRAM];
    const spy = asleep(440_000);
    await at(61);
    expect(shown(v)).toBe('looking');
    await at(71);
    expect([shown(v), locked(v)]).toEqual([line, [false, false]]);
    spy.mockRestore();
  });
});

describe('LS: more than 20 pending drafts', () => {
  it('a newer one is turned down and an old program moves up into the 20: it never counts', async () => {
    pending = [...Array(20)].map((_, i) => draft(`p${i}`, PROGRAM, -3600 * (i + 1)));
    pending.push(OLD_PROGRAM);
    const v = await open();
    await generate(v);
    setTimeout(() => { pending = pending.slice(1); }, 140_000);
    await at(200);
    expect(shown(v)).toBe('looking');
  });

  it('the asked program and then the weekly insight land between two readings: the program is found', async () => {
    const v = await open();
    await generate(v);
    lands(131);
    lands(135, draft('job', INSIGHT, 135));
    await at(140);
    await review(v);
    expect(opened()).toEqual([['AIWorkoutDraft', 'asked']]);
  });
});

describe('LS: bought twice', () => {
  it('every way to the form during the wait and the look, over all tabs: one ask', async () => {
    const v = await open(file('c1'));
    await generate(v);
    await at(20);
    await fireEvent.press(v.getByRole('button', { name: 'Close' }));
    // the same page, the form opened again while the first ask runs
    await fireEvent.press(v.getByTestId('coach-ai-cta-workout'));
    await act(async () => { void fireEvent.press(v.getByText('Generating…')); });
    await fireEvent.press(v.getByRole('button', { name: 'Close' }));
    await fireEvent.press(v.getByTestId('coach-ai-cta-insight'));
    await act(async () => { void fireEvent.press(v.getByText('Generating…')); });
    for (const when of [40, 119, 121, 250, 329]) {
      await at(when);
      await tab(v, 'Workouts');
      await fireEvent.press(v.getByText('Build a program'));
      await tick(0);
      for (const k of ['workout', 'insight']) await fireEvent.press(v.getByTestId(`coach-ai-cta-${k}`));
      expect([when, formOpen(v), shown(v), posts()]).toEqual([when, false, 'looking', 1]);
    }
  });

  it('client A asks, then the file of client B: B may ask, and the end of A changes nothing on B', async () => {
    ending = { second: 120, error: GAVE_UP };
    const v = await open(file('c1'));
    await generate(v);
    await at(50);
    await v.rerender(file('c2'));
    await tick(0);
    ending = { second: 120, error: GAVE_UP };
    await fireEvent.press(v.getByTestId('coach-ai-cta-workout'));
    await act(async () => { void fireEvent.press(v.getByText('Generate')); });
    lands(75, draft('of-a', PROGRAM, 125));
    lands(150, draft('of-b', PROGRAM, 200, 'c2'));
    await at(130);
    expect([formOpen(v), shown(v)]).toEqual([true, 'no line']); // B still waits, in its form
    await at(180);
    expect(shown(v)).toBe('looking');
    await at(215);
    await review(v);
    expect(mockNavigate.mock.calls).toEqual([['AIWorkoutDraft', { draftId: 'of-b', clientId: 'c2', clientName: 'Sam Lee' }]]);
  });

  it('after "No draft arrived" the first program lands before the second ask: it does not count for the second', async () => {
    const v = await open();
    await generate(v);
    lands(340, draft('late', PROGRAM, 340));
    await at(345);
    await generate(v);
    await at(200);
    expect(shown(v)).toBe('looking');
    lands(5, draft('second', PROGRAM, 550));
    await at(210);
    await review(v);
    expect(opened()).toEqual([['AIWorkoutDraft', 'second']]);
  });
});

// What is said to be a limit, or was thought of here. Each expects what a coach would want.
describe('LS: probes', () => {
  it('P1 the server gives an empty list at the tap though an older program is pending (it hides a client when its check fails)', async () => {
    pending = [];
    const v = await open();
    await generate(v);
    pending = [OLD_PROGRAM];
    await at(200);
    expect(shown(v)).toBe('looking');
  });

  it('P2 no list came through until the coach opened the pending ones and the program there: the line does not go on', async () => {
    pending = [OLD_PROGRAM];
    unread = (s) => s < 155;
    const v = await open();
    await generate(v);
    lands(140);
    await at(155);
    await fireEvent.press(v.getByRole('button', { name: 'View pending drafts' }));
    await tick(0);
    await fireEvent.press(v.getAllByText('Workout program')[0]);
    expect(opened()).toEqual([['AIWorkoutDraft', 'asked']]);
    await at(331);
    expect(shown(v)).toBe('no line');
  });

  it('P3 the program lands after the end, and the coach opens it from the pending ones: "No draft arrived" is gone', async () => {
    const v = await open();
    await generate(v);
    lands(335);
    await at(340);
    await fireEvent.press(v.getByRole('button', { name: 'View pending drafts' }));
    await tick(0);
    await fireEvent.press(v.getByText('Workout program'));
    expect(opened()).toEqual([['AIWorkoutDraft', 'asked']]);
    expect(shown(v)).toBe('no line');
  });

  it('P4 the phone wakes at second 500 and its first reading fails: the program of second 200 is still found', async () => {
    pending = [OLD_PROGRAM];
    ending = { second: 61, error: BROKE };
    unread = (_, nth) => nth === 2;
    const v = await open();
    await generate(v);
    await at(60);
    pending = [draft('asked', PROGRAM, 200), OLD_PROGRAM];
    const real = performance.now.bind(performance);
    const spy = jest.spyOn(performance, 'now').mockImplementation(() => real() + 440_000);
    await at(90);
    expect(shown(v)).toBe('ready');
    spy.mockRestore();
  });

  it('P5 the reading of second 320 brings the program at second 332, after the one of 330 failed: it is still found', async () => {
    slow = (s) => (s === 320 ? 12_000 : 0);
    unread = (s) => s === 330;
    const v = await open();
    await generate(v);
    lands(315);
    await at(335);
    expect(shown(v)).toBe('ready');
  });

  it('P6 a second copy of the same client file (after an approve on the draft page) knows of the ask', async () => {
    const v = await open(file('c1'));
    await generate(v);
    await at(130);
    const second = await open(file('c1'));
    expect(locked(second)).toEqual([true, true]);
  });
});
