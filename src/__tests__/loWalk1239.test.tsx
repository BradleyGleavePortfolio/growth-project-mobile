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

it('W1 first evening: 8 weeks of 5 days, last week\'s insight waiting, the program at second 200', async () => {
  pending = [OLD_INSIGHT];
  const v = await open(file('c1'));
  out('W1'); out(`  before ${see(v)}`);
  await fireEvent.press(v.getByTestId('coach-ai-cta-workout'));
  for (let i = 0; i < 4; i += 1) await fireEvent.press(v.getByRole('button', { name: 'Increase' }));
  await fireEvent.press(v.getByTestId('coach-ai-workout-dpw-5'));
  second = 0; counting = true; started = performance.now();
  await act(async () => { void fireEvent.press(v.getByText('Generate')); });
  await tick(0);
  expect(jest.mocked(api.post).mock.calls[0]).toEqual(['/coach/ai/workout-program', expect.objectContaining({ clientId: 'c1', weeks: 8, daysPerWeek: 5 }), { timeout: 120000 }]);
  lands(200);
  await walk(v, 360);
  await review(v);
  out(`  opened ${JSON.stringify(opened())}`); out(`  after ${see(v)}`);
  expect(opened()).toEqual([['AIWorkoutDraft', 'asked']]);
  expect(api.post).toHaveBeenCalledTimes(1);
});

it('W2 a program that never comes, then a second client', async () => {
  pending = [OLD_INSIGHT, OLD_PROGRAM, draft('b-old', PROGRAM, -60, 'c2')];
  const v = await open(file('c1'));
  out('W2 client A');
  await generate(v);
  await walk(v, 400);
  await v.rerender(file('c2')); await tick(0);
  out(`W2 client B ${see(v)}`);
  counting = false;
  await generate(v);
  lands(140, draft('b-asked', PROGRAM, 540, 'c2'));
  await walk(v, 200);
  await review(v);
  expect(opened()).toEqual([['AIWorkoutDraft', 'b-asked']]);
});

it('W3 A looks at second 150, the coach goes to B and asks there: each has its own', async () => {
  const v = await open(file('c1'));
  await generate(v);
  lands(170);
  await at(150);
  await v.rerender(file('c2')); await tick(0);
  out(`W3 B at 150 ${see(v)}`);
  await generate(v);
  lands(130, draft('b-asked', PROGRAM, 280, 'c2'));
  await walk(v, 200);
  await review(v);
  expect(opened()).toEqual([['AIWorkoutDraft', 'b-asked']]);
});

it('W4 the draft lands at 340, after the end: the coach does as the line says, opens it and comes back', async () => {
  const v = await open(file('c1'));
  await generate(v);
  lands(340);
  out('W4');
  await walk(v, 345);
  await fireEvent.press(v.getByRole('button', { name: 'View pending drafts' })); await tick(0);
  await fireEvent.press(v.getByText('Workout program')); await tick(0);
  out(`  opened ${JSON.stringify(opened())}, back on the file: ${see(v)}`);
  pending = [];
  await walk(v, 700);
});

it('W5 the form is closed, another tab, back; the server refuses at second 90', async () => {
  ending = { second: 90, error: refused(500, {}) };
  const v = await open(file('c1'));
  await generate(v);
  out('W5');
  await walk(v, 20);
  await fireEvent.press(v.getByRole('button', { name: 'Close' }));
  out(`  form closed: ${see(v)}`);
  await tab(v, 'Workouts'); await tab(v, 'Summary');
  await walk(v, 140);
  out(`  any word of the refusal: ${v.queryByText('The service is temporarily unavailable. Try again in a moment.') !== null}`);
});

it('W5b the form is closed on the same tab; the server refuses at second 90', async () => {
  ending = { second: 90, error: refused(500, {}) };
  const v = await open(file('c1'));
  await generate(v);
  out('W5b');
  await at(20);
  await fireEvent.press(v.getByRole('button', { name: 'Close' }));
  await walk(v, 140);
  await fireEvent.press(v.getByTestId('coach-ai-cta-workout'));
  out(`  form again: ${see(v)}, word of the refusal: ${v.queryByText('The service is temporarily unavailable. Try again in a moment.') !== null}`);
});

it('W6 leaves the page at 130 as the line says, back at 200, looks, asks again', async () => {
  const v = await open(file('c1'));
  await generate(v);
  lands(290, draft('first', PROGRAM, 290));
  await at(130);
  out(`W6 at 130 ${see(v)}`);
  await v.unmount();
  await at(200);
  const again = await open(file('c1'));
  out(`  back at 200 ${see(again)}`);
  await fireEvent.press(again.getByRole('button', { name: 'Check pending drafts' })); await tick(0);
  out(`  pending: ${see(again)}`);
  await fireEvent.press(again.getByRole('button', { name: 'Close' }));
  await generate(again);
  lands(300, draft('second', PROGRAM, 500));
  await walk(again, 400);
  await review(again);
  out(`  asks sent ${jest.mocked(api.post).mock.calls.length}, opened ${JSON.stringify(opened())}`);
});

it.each([119, 120, 121, 290, 319, 321, 329, 331, 400])('W7 a program written at second %d, the answer lost at 120', async (when) => {
  pending = [OLD_INSIGHT, OLD_PROGRAM];
  const v = await open(file('c1'));
  await generate(v);
  lands(when);
  out(`W7 ${when}`);
  await walk(v, 420);
});

it.each([5, 9, 10, 10.001, 11, 60, 119])('W8 the connection breaks at second %d, the program is written at 92', async (when) => {
  ending = { second: when, error: BROKE };
  const v = await open(file('c1'));
  await generate(v);
  lands(92);
  out(`W8 ${when}`);
  await walk(v, 200);
  out(`  could not be reached: ${v.queryByText(UNREACHED) !== null}`);
});

it('W9 the end line goes with the next tap on Generate, also of the other kind', async () => {
  const v = await open(file('c1'));
  await generate(v);
  await at(335);
  out(`W9 ${see(v)}`);
  await generate(v, INSIGHT);
  out(`  insight asked ${see(v)}`);
  lands(4, draft('ins', INSIGHT, 340));
  ending = { second: 5, draftId: 'ins' };
  await walk(v, 130);
});

it('W10 three asks in a row never came: one line each, and no timer is left', async () => {
  const v = await open(file('c1'));
  for (let i = 0; i < 3; i += 1) { await generate(v); await at(340); expect(shown(v)).toBe('nothing came'); }
  const n = reads.length;
  await at(1000);
  expect(reads).toHaveLength(n);
  await v.unmount();
  expect(jest.getTimerCount()).toBe(0);
});
