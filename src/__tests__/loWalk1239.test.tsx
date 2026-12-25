/**
 * LO seat walk. DRAFT-FOUND-M: a coach asks for a program or an insight, and the phone gives up waiting before the server has written it.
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


const file = (clientId: string) => {
  const props = {
    navigation: { navigate: mockNavigate, goBack: jest.fn(), addListener: () => () => undefined },
    route: { key: 'file', name: 'ClientDetail', params: { clientId, clientName: 'Sam Lee', initialTab: 'summary' } },
  };
  return <ClientDetailScreen {...props as unknown as Props} />;
};
const tab = async (v: View, name: string) => { await fireEvent.press(v.getByRole('tab', { name })); await tick(0); };
const out = (s: string) => process.stdout.write(`WALK| ${s}\n`);
/** What a coach has before the eyes: the open sheet, the line, the ready row, the two buttons. */
const see = (v: View) => {
  if (!v.queryByTestId('coach-ai-cta-workout')) return 'another tab';
  const sheet = v.queryByText('Generating…') ? 'FORM Generating' : v.queryByText('Generate') ? 'FORM open' : v.queryByText('No pending drafts for this client.') ? 'INBOX empty' : null;
  const [w, i] = locked(v);
  return [sheet, shown(v), `workout ${w ? 'shut' : 'open'}`, `insight ${i ? 'shut' : 'open'}`, v.queryByTestId('coach-ai-inbox-btn') ? 'row Pending AI drafts' : null].filter(Boolean).join(' | ');
};
/** Second by second, one line for each change. */
async function walk(v: View, to: number) {
  let last = '';
  for (let s = second; s <= to; s += 1) {
    await at(s);
    const now = `${see(v)}${opened().length ? ` | went to ${JSON.stringify(opened())}` : ''}`;
    if (now !== last) out(`  ${s}s ${now}`);
    last = now;
  }
}


it('T1 no timer of a look lives on: counted against a file on which nothing was asked', async () => {
  const quiet = await open(file('c1'));
  await tick(1000);
  await quiet.unmount();
  const every = jest.spyOn(global, 'setInterval'); const cleared = jest.spyOn(global, 'clearInterval');
  const looks = () => every.mock.results.filter((_, n) => every.mock.calls[n][1] === 10_000).map((r) => r.value);
  const alive = () => looks().filter((t) => !cleared.mock.calls.some(([c]) => c === t)).length;
  const v = await open(file('c1'));
  for (let i = 0; i < 3; i += 1) { await generate(v); expect(alive()).toBe(1); await at(340); expect([shown(v), alive()]).toEqual(['nothing came', 0]); }
  await generate(v); await at(150); expect(alive()).toBe(1);
  await v.unmount();
  expect([looks().length, alive()]).toEqual([4, 0]);
  every.mockRestore(); cleared.mockRestore();
});

it('T2 the list could not be read before the program landed, and the coach opens the program from the pending ones', async () => {
  pending = [OLD_INSIGHT];
  unread = (s) => s < 145;
  const v = await open(file('c1'));
  await generate(v);
  lands(140);
  out('T2');
  await walk(v, 160);
  await fireEvent.press(v.getByRole('button', { name: 'View pending drafts' })); await tick(0);
  await fireEvent.press(v.getByText('Workout program')); await tick(0);
  out(`  opened ${JSON.stringify(opened())}, back on the file: ${see(v)}`);
  await walk(v, 400);
});

it.each([['written meanwhile', 200, 'ready'], ['never written', 9999, 'nothing came']])('T3 the phone sleeps from second 3 to second 400, the connection is gone when it wakes; the program was %s', async (_, when, line) => {
  pending = [OLD_PROGRAM];
  ending = { second: 4, error: BROKE };
  const v = await open(file('c1'));
  await generate(v);
  await at(3);
  const real = performance.now.bind(performance);
  const awake = jest.spyOn(performance, 'now').mockImplementation(() => real() + 397_000);
  if (when < 400) pending = [draft('asked', PROGRAM, when), ...pending];
  await at(5);
  expect([shown(v), v.queryByText(UNREACHED) !== null]).toEqual(['looking', false]);
  await at(10);
  expect([shown(v), locked(v)]).toEqual([line, [false, false]]);
  awake.mockRestore();
});

it('T4 last week\'s insight is waiting, the coach asks for a new insight, and the page of today would have opened the old one', async () => {
  pending = [OLD_INSIGHT, OLD_PROGRAM];
  const v = await open(file('c1'));
  await generate(v, INSIGHT);
  lands(127, draft('new-insight', INSIGHT, 127));
  await at(131);
  await review(v);
  expect(opened()).toEqual([['ClientInsight', 'new-insight']]);
});

it('T5 every reading fails until the very end: no ready, the end line, and the pending ones hold it', async () => {
  unread = () => true;
  const v = await open(file('c1'));
  await generate(v);
  lands(150);
  await at(331);
  expect(shown(v)).toBe('nothing came');
  unread = () => false;
  await fireEvent.press(v.getByRole('button', { name: 'View pending drafts' })); await tick(0);
  expect(v.queryAllByText('Workout program')).toHaveLength(1);
});
