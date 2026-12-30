/** LS-FIRST-WEEK-1-M: the real Calendar screen, reads that fail, wait and come back; new year; zones. */
import React from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';

const mockNet = { isOnline: true, isInternetReachable: true };
const mockReads: Record<string, () => Promise<unknown>> = {};
jest.mock('../api/schedulingApi', () => ({ ...jest.requireActual('../api/schedulingApi'), schedulingApi: { listMySessions: jest.fn(async () => []), listMyCoaches: jest.fn(async () => []), listSessionTypes: jest.fn(async () => []) } }));
jest.mock('../api/workoutBuilderApi', () => ({ workoutBuilderApi: { listMyAssignments: jest.fn(() => mockReads.plans()) } }));
jest.mock('../services/api', () => ({ __esModule: true, default: {}, workoutApi: { getAll: jest.fn(() => mockReads.logs()) }, checkInsApi: { list: jest.fn(() => mockReads.checks()) } }));
jest.mock('../entitlements/withProtectedScreen', () => ({ withProtectedScreen: (component: unknown) => component }));
jest.mock('../components/coachless/JoinCoachState', () => ({ useClientNeedsCoach: () => true }));
jest.mock('../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => mockNet }));
jest.mock('../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../config/featureFlags', () => { const real = jest.requireActual('../config/featureFlags'); return { ...real, featureFlags: { ...real.featureFlags, clientHomeRings: true, clientTrainV2: true } }; });
jest.mock('../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), error: jest.fn(), softImpact: jest.fn() } }));
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn() }), useFocusEffect: jest.fn(), useIsFocused: () => true }));
import CalendarWeekRoot from '../screens/client/calendar/CalendarWeekScreen';
import { allAnswered, drawn } from '../testSupport/answers';
import { addDays, getLocalWeekStart, getTodayString } from '../utils/date';

let client: QueryClient;
const boom = async () => { throw new Error('gone'); };
beforeEach(() => { client = new QueryClient({ defaultOptions: { queries: { retry: false } } }); Object.assign(mockNet, { isOnline: true, isInternetReachable: true }); mockReads.plans = async () => []; mockReads.logs = async () => ({ data: [] }); mockReads.checks = async () => ({ data: [] }); });
afterEach(async () => { await cleanup(); client.clear(); jest.useRealTimers(); });
const tree = () => <SafeAreaProvider initialMetrics={{ insets: { top: 24, bottom: 0, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 360, height: 780 } }}><QueryClientProvider client={client}>
  <CalendarWeekRoot navigation={{ navigate: jest.fn() } as never} route={{ key: 'k', name: 'CalendarHome' } as never} /></QueryClientProvider></SafeAreaProvider>;
const bars = (v: Awaited<ReturnType<typeof render>>) => v.queryAllByTestId('week-loading').length > 0;
const wrong = (v: Awaited<ReturnType<typeof render>>) => v.queryAllByTestId('week-error').length > 0;

it('one read fails while another still runs: words, no bars; Try again: bars while it asks, then the week', async () => {
  let late: (v: unknown) => void = () => undefined;
  mockReads.plans = boom; mockReads.logs = () => new Promise((r) => { late = r; });
  const v = await render(tree());
  await drawn(client);
  expect([wrong(v), bars(v)]).toEqual([true, false]);
  expect(v.queryByText('Rest day')).toBeNull();
  await act(async () => late({ data: [] })); await allAnswered(client);
  expect([wrong(v), bars(v)]).toEqual([true, false]);
  let answer: (x: unknown) => void = () => undefined;
  mockReads.plans = () => new Promise((r) => { answer = r; }); mockReads.logs = async () => ({ data: [] });
  await act(async () => { fireEvent.press(v.getByTestId('week-retry')); }); await drawn(client);
  expect([wrong(v), bars(v)]).toEqual([false, true]);
  await act(async () => answer([])); await allAnswered(client);
  expect([wrong(v), bars(v)]).toEqual([false, false]);
});

it('a kept old week, then every read fails: the week stays, words, no bars; the next answer takes the words away', async () => {
  const today = getTodayString();
  const row = { id: 'w', scheduled_for: `${today}T00:00:00.000Z`, completed_at: null, workout_plan: { name: 'Week 1 · Steady Foundations · Session A' } };
  mockReads.plans = async () => [row];
  const v = await render(tree()); await allAnswered(client);
  expect(v.getByText('Session A')).toBeTruthy();
  mockReads.plans = boom; mockReads.logs = boom; mockReads.checks = boom;
  await act(async () => { await client.refetchQueries(); }); await allAnswered(client);
  expect([wrong(v), bars(v)]).toEqual([true, false]);
  expect(v.getByText('Session A')).toBeTruthy();
  Object.assign(mockNet, { isOnline: false }); await v.rerender(tree()); await drawn(client);
  expect([wrong(v), bars(v)]).toEqual([false, false]);
  expect(v.getByText('Session A')).toBeTruthy();
  Object.assign(mockNet, { isOnline: true }); mockReads.plans = async () => [row]; mockReads.logs = async () => ({ data: [] }); mockReads.checks = async () => ({ data: [] });
  await act(async () => { await client.refetchQueries(); }); await v.rerender(tree()); await allAnswered(client);
  expect([wrong(v), bars(v)]).toEqual([false, false]);
});

it.each(['2026-12-31T23:59:00', '2027-01-01T00:01:00', '2027-01-03T23:59:00', '2027-01-04T00:01:00'])('the week around new year at %s: seven columns, Monday first, each day once', async (at) => {
  jest.useFakeTimers({ now: new Date(at), doNotFake: ['setTimeout', 'setInterval', 'setImmediate', 'clearTimeout', 'clearInterval', 'clearImmediate', 'nextTick', 'queueMicrotask', 'performance'] as never });
  const start = getLocalWeekStart(); const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  mockReads.plans = async () => days.map((d, i) => ({ id: `w${i}`, scheduled_for: `${d}T00:00:00.000Z`, completed_at: null, workout_plan: { name: `Week 1 · Strength & Balance · Upper ${i}` } }));
  const v = await render(tree()); await allAnswered(client);
  const ids = v.getAllByTestId(/^week-day-\d/).map((d) => d.props.testID as string);
  expect(ids).toEqual(days.map((d) => `week-day-${d}`));
  const names = v.getAllByTestId(/^week-day-\d/).map((d) => d.props.accessibilityLabel as string);
  expect(names[0]).toMatch(/^Mon/); expect(names[6]).toMatch(/^Sun/);
  expect(names.filter((n) => /Today/.test(n))).toHaveLength(1);
  // From today on every workout stands under its own day, with its short name.
  const left = days.filter((d) => d >= getTodayString());
  expect(v.getAllByText(/^Upper \d$/)).toHaveLength(left.length);
});

it('names with odd shapes: only the seeded shape is shortened, nothing is ever empty', async () => {
  const today = getTodayString();
  const names = ['Week 1 · Steady Foundations · Session A', 'Week 1 ·  · X', 'Week 2 · Legs', 'Push · Pull · Legs', 'Week 10 · A · B · C', 'A'.repeat(180), 'Week 1 · Block · ' + 'B'.repeat(180)];
  mockReads.plans = async () => names.map((name, i) => ({ id: `w${i}`, scheduled_for: `${today}T00:00:00.000Z`, completed_at: null, workout_plan: { name } }));
  mockReads.logs = async () => ({ data: [{ id: 'l', user_id: 'me', date: `${today}T00:00:00.000Z`, workout_name: null, exercises: [], created_at: `${today}T18:00:00.000Z` }] });
  const v = await render(tree()); await allAnswered(client);
  const said = names.map((_, i) => v.getByTestId(`week-workout-w${i}`).props.accessibilityLabel);
  expect(said).toEqual(['Session A, Planned', 'Week 1 ·  · X, Planned', 'Week 2 · Legs, Planned', 'Push · Pull · Legs, Planned', 'Week 10 · A · B · C, Planned', `${'A'.repeat(180)}, Planned`, `${'B'.repeat(180)}, Planned`]);
  expect(v.getByTestId('week-log-l').props.accessibilityLabel).toMatch(/^\S.*, /);
});
