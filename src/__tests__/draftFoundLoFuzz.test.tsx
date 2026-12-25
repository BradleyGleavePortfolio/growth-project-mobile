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

// ─── LO seat: a coach goes about it in every way ─────────────────────────────
/** The 10 second timers that are alive. */
let alive: Set<unknown>;
beforeEach(() => {
  alive = new Set();
  const [set, clear] = [global.setInterval, global.clearInterval];
  jest.spyOn(global, 'setInterval').mockImplementation(((fn: () => void, ms: number) => { const id = set(fn, ms); if (ms === 10_000) alive.add(id); return id; }) as never);
  jest.spyOn(global, 'clearInterval').mockImplementation(((id: never) => { alive.delete(id); clear(id); }) as never);
});
const close = (v: View) => fireEvent.press(v.getByRole('button', { name: 'Close' }));
const CREDITS = 'Your AI credits are used up.';

// ─── 500 coaches who do as they like, with two clients ───────────────────────
const random = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
let formsAllowed = 0;
let kept = 0;
let count: Record<string, number> = {};

it.each([...Array(500)].map((_, i) => [i + 1]))('coach %d: no form over an ask that is on its way or ready, every line is true, no timer without a page', async (seed) => {
  const rnd = random(seed * 7919);
  const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
  const t0 = performance.now();
  counting = true;
  started = t0;
  const now = () => Math.round((performance.now() - t0) / 1000);
  type Asked = { at: number; lands: number; end: string; endAt: number };
  const did: Record<string, Asked | undefined> = {};
  const seen = new Set<string>();
  const quiet = rnd() < 0.3 ? [100 + rnd() * 200, 60] : [0, 0];
  unread = (s) => s >= quiet[0] && s < quiet[0] + quiet[1];
  pending = [draft('old1', PROGRAM, -90_000), draft('old2', PROGRAM, -80_000, 'c2')];
  const wrong: string[] = [];
  const log: string[] = [];
  let who = 'c1';
  let v: View | null = await open(file(who));
  let onSummary = true;
  const opens = () => mockNavigate.mock.calls.forEach(([, p]) => seen.add(p.draftId));
  const look = (where: string) => {
    if (!v || !onSummary) return;
    opens();
    const a = did[who];
    const line = shown(v);
    count[line] = (count[line] ?? 0) + 1;
    const own = a ? now() - a.at : -1;
    const landed = !!a && a.lands > 0 && own >= a.lands;
    const id = `new-${who}`;
    const bad = (why: string) => wrong.push(`${where} ${who} at ${now()} (own ${own}): ${line}: ${why}`);
    if (line === 'ready' && (!landed || seen.has(id))) bad('not true');
    if (line === 'looking' && (!a || seen.has(id) || own > 345 || (a.end !== 'lost' && own > a.endAt))) bad('not true');
    if (line === 'nothing came' && (!a || own < 330 || seen.has(id))) bad('not true');
    if (line === 'nothing came' && landed && !quiet[0]) bad('it is there');
    if (line === 'other words' && a?.end !== 'refused') bad('no refusal');
    if (line === 'no line' && a && !seen.has(id) && v.queryByText('Generating…') === null && a.end === 'lost' && own >= 121 && own < 330) bad('says nothing');
    if (v.queryByText('Generate') !== null) { // a form that would send
      const free = !a || seen.has(id) || (a.end === 'refused' && own >= a.endAt) || own >= 330;
      if (!free) bad('a form that would send');
      else if (landed && !seen.has(id) && !quiet[0]) bad('a form over a program that is there');
      else formsAllowed += 1;
    }
  };
  for (let i = 0; i < 40 && now() < 520; i += 1) {
    const what = pick(['wait', 'wait', 'leave', 'other', 'tab', 'summary', 'build', 'inbox', 'row', 'ask', 'ask', 'close', 'app']);
    log.push(`${now()} ${what} ${who}`);
    const shut = async () => { const x = v!.queryAllByRole('button', { name: 'Close' }); if (x.length) await fireEvent.press(x[0]); };
    if (what === 'wait') await tick(Math.floor(rnd() * 25_000));
    else if (what === 'app') { const ms = Math.floor(rnd() * 60_000); await tick(ms); }
    else if (what === 'leave' || what === 'other') {
      if (v) { await v.unmount(); v = null; if (alive.size) wrong.push(`${now()}: a timer lives`); }
      const before = reads.length;
      if (what === 'leave') { await tick(Math.floor(rnd() * 90_000)); if (reads.length !== before) wrong.push(`${now()}: read while closed`); } else who = who === 'c1' ? 'c2' : 'c1';
      v = await open(file(who));
      onSummary = true;
    } else if (v) {
      await shut();
      if (what === 'tab') { await tab(v, pick(['Logs', 'Workouts', 'Progress'])); onSummary = false; }
      if (what === 'summary') { await tab(v, 'Summary'); onSummary = true; }
      if (what === 'build') { await build(v); onSummary = true; look('build'); await shut(); }
      if (what === 'close') look('close');
      if (onSummary) {
        if (what === 'row' && v.queryByTestId('coach-ai-draft-ready-banner')) { await review(v); opens(); }
        if (what === 'inbox') {
          const b = v.queryByRole('button', { name: 'View pending drafts' }) ?? v.queryByRole('button', { name: 'Check pending drafts' });
          if (b) { await fireEvent.press(b); await tick(0); const rows = v.queryAllByText('Workout program'); if (rows.length && rnd() < 0.5) { await fireEvent.press(pick(rows)); opens(); } else await shut(); }
        }
        if (what === 'ask' && !did[who]) {
          const end = pick(['lost', 'lost', 'lost', 'refused', 'answer', 'broke']);
          const endAt = end === 'lost' ? 120 : 11 + Math.floor(rnd() * 100);
          ending = end === 'lost' ? { second: 120, error: GAVE_UP } : end === 'broke' ? { second: endAt, error: BROKE } : end === 'refused' ? { second: endAt, error: refused(402, { message: CREDITS }) } : { second: endAt, draftId: `new-${who}` };
          const l = end === 'refused' ? 0 : end === 'answer' ? endAt : rnd() < 0.75 ? 121 + Math.floor(rnd() * 200) : 0;
          const [id, mine] = [who, { at: now(), lands: l, end: end === 'broke' ? 'lost' : end, endAt }];
          did[id] = mine;
          if (l) setTimeout(() => { pending = [draft(`new-${id}`, PROGRAM, mine.at + l, id), ...pending]; }, l * 1000);
          await fireEvent.press(v.getByTestId('coach-ai-cta-workout'));
          await act(async () => { void fireEvent.press(v!.getByText('Generate')); });
          await tick(0);
        }
      }
    }
    if (alive.size > 1) wrong.push(`${now()}: ${alive.size} timers`);
    look(what);
  }
  kept += 1;
  if (v) await v.unmount();
  if (alive.size) wrong.push('a timer lives at the end');
  const perClient = jest.mocked(api.post).mock.calls.map(([, b]) => (b as { clientId: string }).clientId);
  if (new Set(perClient).size !== perClient.length) wrong.push('paid twice');
  expect({ wrong: wrong.slice(0, 3), log: wrong.length ? log : [] }).toEqual({ wrong: [], log: [] });
});

it('the walks met every line', () => {
  expect({ kept, formsAllowed: formsAllowed > 50, lines: Object.keys(count).sort() }).toEqual({ kept: 500, formsAllowed: true, lines: ['looking', 'no line', 'nothing came', 'other words', 'ready'] });
  expect(Object.values(count).every((n) => n > 20) || JSON.stringify(count)).toBe(true);
});
