/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/Los_Angeles"}
 *
 * ONE-WEIGHT-M, seat LS: the points that do not block (C), each with the case that shows it. The server, the phone and the helpers are
 * those of oneWeight.test.tsx.
 */
import React from 'react';
import { AccessibilityInfo, Alert, AppState, Platform, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider, dehydrate, hydrate } from '@tanstack/react-query';
import { AxiosError, type InternalAxiosRequestConfig } from 'axios';

const mockFocus = new Set<{ leave: () => void; back: () => void }>();
const mockNavigate = jest.fn();
const mockChart = jest.fn();
const mockSpark = jest.fn();
let mockParams: Record<string, unknown> = {};
let mockUnit = 'lb';
let mockMe = 'u1';
let mockLinked: object[] = [];
jest.mock('../../../../config/featureFlags', () => ({ __esModule: true, featureFlags: { clientProgressV2: true, clientTimelineV2: true, offlineFoodInDay: true, healthPages: true } }));
jest.mock('../../../../lib/userCache', () => ({ ...jest.requireActual('../../../../lib/userCache'), readUserCacheSync: () => ({ id: mockMe }) }));
jest.mock('../../../../api/workoutBuilderApi', () => ({ workoutBuilderApi: { listMyAssignments: async () => [] } }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: mockMe, coach_id: 'c1', profile: { weight_unit: mockUnit } }) }));
jest.mock('../../../../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => false }));
jest.mock('../../../../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: [{ coach_id: 'c1', name: 'Kim Vance', timezone: null }] }) }));
jest.mock('../../../../hooks/useWearableConnections', () => ({ useWearableConnections: () => ({ data: mockLinked, refetch: jest.fn() }) }));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn(), canGoBack: () => true }),
  useRoute: () => ({ params: mockParams }),
  useIsFocused: () => true,
  useFocusEffect: (enter: () => void | (() => void)) => require('react').useEffect(() => {
    let end = enter();
    const page = { leave: () => { end?.(); end = undefined; }, back: () => { end = enter(); } };
    mockFocus.add(page);
    return () => { mockFocus.delete(page); end?.(); };
  }, [enter]),
}));
jest.mock('../../wearables/components/useReduceMotion', () => ({ useReduceMotion: () => true }));
jest.mock('../../../../components/progress/WeightTrendChartDark', () => (props: object) => { mockChart(props); return null; });
jest.mock('../../../../ui/charts/TgpSparkline', () => (props: { data: object[] }) => { mockSpark(props.data.length); return null; });
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: () => null }));

import api from '../../../../services/api';
import { notifyPendingFoodLogs } from '../../../../services/foodLogSync';
import { useClientStore } from '../../../../store/clientStore';
import MetricDetailScreen from '../../wearables/MetricDetailScreen';
import HealthFitnessTab from '../../wearables/HealthFitnessTab';
import ProgressV2 from '../ProgressV2';

// ── The server ──
type Row = { id: string; date: string; weight_lbs: number; notes?: string | null; client_uuid?: string };
type Reading = { at: string; lbs: number; provider?: string };
const KG = 0.45359237;
const DAY = 86_400_000;
let rows: Row[] = [];
let scale: Reading[] = [];
let asked: { url: string; params: Record<string, string> }[] = [];
let sent: { is: string; body: unknown }[] = [];
let down: 'no' | 'all' | 'typed' | 'scale' = 'no';
let lastDelete = false; // the signal goes right after the server took a weigh-in away
let hold: Promise<void> | null = null; // of the readings of a device
let front: ((state: string) => void)[] = [];
let slowHistory: (Promise<void> | undefined)[] = [];
let failSpan = -1;
let span = 0;
const server = async (config: InternalAxiosRequestConfig) => {
  const [method, url] = [String(config.method).toUpperCase(), String(config.url)];
  const p = (config.params ?? {}) as Record<string, string>;
  const answer = (status: number, data: unknown = '') => ({ status, data, statusText: '', headers: {}, config });
  const samples = url.startsWith('/v1/wearables/samples');
  const weights = samples && p.metric === 'BODY_WEIGHT_KG'; // the question of the line; the page around the card asks its own
  if (down === 'all' || down === (weights ? 'scale' : url.startsWith('/weight') ? 'typed' : '')) throw new AxiosError('Network Error', 'ERR_NETWORK', config, {});
  if (method === 'GET') asked.push({ url, params: p }); else sent.push({ is: `${method} ${url}`, body: config.data && JSON.parse(config.data) });
  if (samples) {
    if (weights) { await hold; span += 1; if (span === failSpan) throw new AxiosError('HTTP 503', 'ERR', config, {}); }
    const [from, to] = [Date.parse(p.from), Date.parse(p.to)];
    if (to - from > 90 * DAY) throw new AxiosError('HTTP 400', 'ERR', config, {});
    const inTime = p.metric === 'RESTING_HEART_RATE_BPM' ? [] : scale.filter((r) => Date.parse(r.at) < to && Date.parse(r.at) > from);
    const by = (r: Reading) => r.provider ?? 'APPLE_HEALTHKIT';
    // Unless every source is asked for, the server takes the one with the newest reading.
    const seen = String(p.preferredOnly) === 'false' ? inTime : inTime.filter((r) => by(r) === by(inTime[inTime.length - 1]));
    const sources = [...new Set(seen.map(by))];
    return answer(200, { version: 1, user_id: 'u1', bucket: p.bucket, window: { from: p.from, to: p.to }, freshness: { providers: [] },
      series: seen.length ? [{ metric: 'BODY_WEIGHT_KG', unit: 'kg', provider_used: sources.length === 1 ? sources[0] : null, sample_count: seen.length,
        samples: seen.map((r) => ({ start_at: r.at, end_at: r.at, value: r.lbs * KG, provider: by(r) })) }] : [] });
  }
  if (!url.startsWith('/weight')) return answer(200, []);
  if (method === 'GET') { const now = rows.map((r) => ({ ...r })); await slowHistory.shift(); return answer(200, { logs: now.map((r) => ({ ...r, date: `${r.date}T00:00:00.000Z` })) }); }
  const body = config.data ? JSON.parse(config.data) : undefined;
  if (method === 'POST') { rows.push({ id: `s${rows.length + 100}`, notes: null, ...body }); return answer(201, rows[rows.length - 1]); }
  const at = rows.findIndex((r) => url === `/weight/${r.id}`);
  if (method === 'PATCH') { Object.assign(rows[at], body); return answer(200, rows[at]); }
  rows.splice(at, 1);
  if (lastDelete) down = 'all';
  return answer(204);
};

// ── The phone ──
type Page = Awaited<ReturnType<typeof render>>;
let v: Page;
let cache: QueryClient;
const newCache = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
const wait = (ms = 0) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const net = jest.requireMock('@react-native-community/netinfo') as { __setState: (s: object) => void; __reset: () => void };
const signal = async (on: boolean) => { down = on ? 'no' : 'all'; await act(async () => { net.__setState({ isConnected: on, isInternetReachable: on }); }); await wait(20); };
const WEIGHT = { metric: 'BODY_WEIGHT_KG', bucket: 'HEALTH_FITNESS' };
const PAGES: Record<string, () => React.ReactElement> = { Progress: () => <ProgressV2 />, Health: () => <MetricDetailScreen />, Tab: () => <HealthFitnessTab /> };
const tree = (names: string[]) => <QueryClientProvider client={cache}>{names.map((n) => <React.Fragment key={n}>{PAGES[n]()}</React.Fragment>)}</QueryClientProvider>;
const open = async (...names: string[]) => {
  mockParams = { ...WEIGHT, ...mockParams };
  mockChart.mockClear();
  v = await render(tree(names));
  await wait(60);
};
const press = async (name: string) => { await act(async () => { fireEvent.press(v.getByRole('button', { name })); }); await wait(20); };
const pull = async (id: string) => { await act(async () => { (v.getByTestId(id).props.refreshControl as React.ReactElement<{ onRefresh: () => void }>).props.onRefresh(); }); await wait(60); };
const day = (x: number) => new Date(x).toISOString().slice(5, 10);
/** The line as the chart gets it: "12-18 171.0". */
const line = () => (mockChart.mock.calls.at(-1)?.[0] as { data: { x: number; y: number; pending?: boolean }[] } | undefined)?.data
  .map((d) => `${day(d.x)} ${d.y.toFixed(1)}${d.pending ? ' waits' : ''}`);
type Node_ = { props: Record<string, unknown>; children: (Node_ | string)[] };
const words = (n: Node_): string[] => n.children.flatMap((c) => (typeof c === 'string' ? [c] : words(c)));
const text = (n: unknown) => words(n as Node_).join(' ').replace(/[\s\uE000-\uF8FF]+/g, ' ').trim(); // without the icons
const says = () => text(v.container);
const list = () => text(v.getByTestId('progress-weigh-ins'));
const APPLE = 'These weights come from Apple Health. To change or remove one, open the Health app.';
const MARKED = 'The weights marked Apple Health come from there. To change or remove one, open the Health app.';
const os = Platform.OS;
const ONE_LINE = ['12-14 172.0', '12-16 171.6', '12-18 171.0', '12-20 170.6', '12-22 170.2'];
/** Typed: 14, 18 and 22 December. The scale: 16, 18 (which was typed too) and 20 December, there once at six and once at half past nine in the evening. */
const both = () => {
  rows = [
    { id: 'a', date: '2026-12-14', weight_lbs: 172, notes: null },
    { id: 'b', date: '2026-12-18', weight_lbs: 171, notes: 'After the gym' },
    { id: 'c', date: '2026-12-22', weight_lbs: 170.2, notes: null },
  ];
  scale = [
    { at: '2026-12-16T15:00:00.000Z', lbs: 171.6 }, { at: '2026-12-18T15:10:00.000Z', lbs: 175 },
    { at: '2026-12-20T14:00:00.000Z', lbs: 172 }, { at: '2026-12-21T05:30:00.000Z', lbs: 170.6 },
  ];
};

beforeEach(async () => {
  [mockMe, slowHistory, failSpan, span] = ['u1', [], -1, 0];
  jest.useFakeTimers({ now: new Date(2026, 11, 23, 9, 0), doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
  await AsyncStorage.clear();
  net.__reset();
  [asked, sent, down, hold, lastDelete, mockParams, mockUnit, mockLinked] = [[], [], 'no', null, false, {}, 'lb', []];
  both();
  api.defaults.adapter = server as never;
  useClientStore.getState().reset();
  mockNavigate.mockClear();
  mockSpark.mockClear();
  cache = newCache();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(false);
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  front = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_e, to) => { front.push(to as never); return { remove: () => { front = front.filter((f) => f !== to); } } as never; });
});
afterEach(async () => { await cleanup(); Platform.OS = os; jest.restoreAllMocks(); jest.useRealTimers(); });


import { queryClient as real } from '../../../../services/queryClient';
const production = () => new QueryClient({ defaultOptions: real.getDefaultOptions() });
const gate = () => { let go: () => void = () => undefined; const p = new Promise<void>((r) => { go = r; }); return { p, go }; };
const type = async (n: string) => { await act(async () => { fireEvent.changeText(v.getByLabelText('Weight in pounds'), n); }); };

import { syncFoodLogQueue } from '../../../../services/foodLogSync';
import { clearQueue } from '../../../../services/foodLogQueue';
import { settleWeighInsHeld } from '../offlineWeighIn';
import { parseWeightLogRow } from '../weightHistory';

describe('late answers', () => {
  it.each(['Progress', 'Health'])('R1: %s: the first read answers after the read that follows a new weigh-in', async (page) => {
    const first = gate();
    slowHistory = [first.p];
    cache = production();
    await open(page);
    await press('Log weight');
    await type('169');
    await press('Save weight log entry');
    await wait(60);
    expect(line()?.at(-1)).toBe('12-23 169.0');
    await act(async () => { first.go(); });
    await wait(60);
    expect(line()?.at(-1)).toBe('12-23 169.0');
  });
  it('R5: the device read failed for good; the app comes to the front with a slow answer: the typed number stays', async () => {
    cache = production();
    down = 'scale';
    await open('Health');
    await wait(5000);
    expect(says()).toMatch(/lb trend/);
    down = 'no';
    const slow = gate();
    hold = slow.p;
    await act(async () => { front.forEach((f) => f('active')); });
    await wait(10_000);
    const during = { number: /lb trend/.test(says()), list: !!v.queryByTestId('progress-weigh-ins') };
    slow.go();
    await wait(60);
    expect(during).toEqual({ number: true, list: true });
  });
});

describe('U: Undo', () => {
  it.each([['Health', ['Health']], ['Health over Health and sleep', ['Tab', 'Health']], ['Progress over Health and sleep', ['Tab', 'Progress']]])('U1: %s: one removed, another changed within the eight seconds: Undo is still there', async (_n, pages) => {
    cache = production();
    await open(...pages);
    await press('December 22, 170.2 pounds');
    await press('Remove weigh-in');
    await press('December 14, 172.0 pounds');
    await type('173');
    await press('Save');
    await wait(60);
    expect({ sent: sent.map((x) => x.is), undo: !!v.queryByRole('button', { name: 'Undo' }) }).toEqual({ sent: ['PATCH /weight/a'], undo: true });
  });
});

describe('a reading that is no weight of this person', () => {
  it.each<[string, Reading, RegExp]>([
    ['0 lb', { at: '2026-12-23T15:00:00.000Z', lbs: 0 }, /\b0\.0 lb/],
    ['1.5 lb', { at: '2026-12-23T15:00:00.000Z', lbs: 1.5 }, /\b1\.5 lb/],
    ['2000 lb', { at: '2026-12-23T15:00:00.000Z', lbs: 2000 }, /2000\.0 lb/],
  ])('D1: %s on Progress', async (_n, r, bad) => {
    scale.push(r);
    await open('Progress');
    const trend = /[\d.]+ lb trend/.exec(says())?.[0];
    expect({ trend, shown: bad.test(says()) }).toEqual({ trend: '171.6 lb trend', shown: false });
  });
});

it('E1: typed without a signal, sent while Home is open (Home reads it back and lets the phone forget it); no signal again: it is still on the line', async () => {
  cache = production();
  await clearQueue();
  await open('Health');
  await signal(false);
  await press('Log weight'); await type('169'); await press('Save weight log entry');
  await act(async () => { await notifyPendingFoodLogs(); }); await wait(30);
  expect(line()?.at(-1)).toBe('12-23 169.0 waits');
  await v.unmount();
  await signal(true);
  await act(async () => { await syncFoodLogQueue(); }); await wait(60);
  expect(rows.at(-1)?.weight_lbs).toBe(169);
  // HomeTiles.tsx: its own read holds the key, so the phone's copy goes.
  await act(async () => { await settleWeighInsHeld(rows.map((r) => parseWeightLogRow(r, 'u1')).filter((r): r is NonNullable<typeof r> => !!r)); }); await wait(30);
  await signal(false);
  await open('Health');
  expect(line()).toEqual([...ONE_LINE, '12-23 169.0']);
});
