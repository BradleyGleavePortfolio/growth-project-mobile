/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/Los_Angeles"}
 *
 * ONE-WEIGHT-M: "they should be able to log weight in the app and get the line regardless of apple health" (#ALM-E256). One line of
 * weights on Progress, on Body weight of Health and on the card of Health and sleep. The real pages, sheet, API client, phone queue
 * and store; only the server is a model (its samples have its own filter and its limit of 90 days), and the chart is what it is
 * handed. The phone stands in Los Angeles. The number in a name is the point of the order it holds.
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
let mockLinked: object[] = [];
jest.mock('../../../../config/featureFlags', () => ({ __esModule: true, featureFlags: { clientProgressV2: true, clientTimelineV2: true, offlineFoodInDay: true, healthPages: true } }));
jest.mock('../../../../lib/userCache', () => ({ ...jest.requireActual('../../../../lib/userCache'), readUserCacheSync: () => ({ id: 'u1' }) }));
jest.mock('../../../../api/workoutBuilderApi', () => ({ workoutBuilderApi: { listMyAssignments: async () => [] } }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u1', coach_id: 'c1', profile: { weight_unit: mockUnit } }) }));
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
jest.mock('../../../../components/progress/WeightTrendChartDark', () => { const Real = jest.requireActual('../../../../components/progress/WeightTrendChartDark').default; return (props: object) => { mockChart(props); return require('react').createElement(Real, props); }; });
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
type Reading = { at: string; lbs: number; kg?: number; provider?: string };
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
const server = async (config: InternalAxiosRequestConfig) => {
  const [method, url] = [String(config.method).toUpperCase(), String(config.url)];
  const p = (config.params ?? {}) as Record<string, string>;
  const answer = (status: number, data: unknown = '') => ({ status, data, statusText: '', headers: {}, config });
  const samples = url.startsWith('/v1/wearables/samples');
  const weights = samples && p.metric === 'BODY_WEIGHT_KG'; // the question of the line; the page around the card asks its own
  if (down === 'all' || down === (weights ? 'scale' : url.startsWith('/weight') ? 'typed' : '')) throw new AxiosError('Network Error', 'ERR_NETWORK', config, {});
  if (method === 'GET') asked.push({ url, params: p }); else sent.push({ is: `${method} ${url}`, body: config.data && JSON.parse(config.data) });
  if (samples) {
    if (weights) await hold;
    const [from, to] = [Date.parse(p.from), Date.parse(p.to)];
    if (to - from > 90 * DAY) throw new AxiosError('HTTP 400', 'ERR', config, {});
    const inTime = p.metric === 'RESTING_HEART_RATE_BPM' ? [] : scale.filter((r) => Date.parse(r.at) < to && Date.parse(r.at) > from);
    const by = (r: Reading) => r.provider ?? 'APPLE_HEALTHKIT';
    // Unless every source is asked for, the server takes the one with the newest reading.
    const seen = String(p.preferredOnly) === 'false' ? inTime : inTime.filter((r) => by(r) === by(inTime[inTime.length - 1]));
    const sources = [...new Set(seen.map(by))];
    return answer(200, { version: 1, user_id: 'u1', bucket: p.bucket, window: { from: p.from, to: p.to }, freshness: { providers: [] },
      series: seen.length ? [{ metric: 'BODY_WEIGHT_KG', unit: 'kg', provider_used: sources.length === 1 ? sources[0] : null, sample_count: seen.length,
        samples: seen.map((r) => ({ start_at: r.at, end_at: r.at, value: r.kg ?? r.lbs * KG, provider: by(r) })) }] : [] });
  }
  if (!url.startsWith('/weight')) return answer(200, []);
  if (method === 'GET') return answer(200, { logs: rows.map((r) => ({ ...r, date: `${r.date}T00:00:00.000Z` })) });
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


describe('walk', () => {
  const news = () => { rows.push({ id: 'd', date: '2026-12-23', weight_lbs: 168.4, notes: null }); };
  it('P1 a pull on Health and sleep brings a weigh-in that came meanwhile (typed on another phone)', async () => {
    mockLinked = [{ provider: 'WITHINGS', status: 'connected', last_synced_at: null }];
    await open('Tab'); expect(says()).toMatch(/170\.2 lb Latest weight/);
    news(); asked = [];
    await pull('health-fitness-tab'); await wait(2000);
    console.log('P1 asked on pull', JSON.stringify(asked.map((a) => a.url + ' ' + (a.params.metric ?? ''))));
    expect(says()).toMatch(/168\.4 lb Latest weight/);
  });
  it('P2 a pull on Health and sleep brings a weight a cloud scale sent meanwhile', async () => {
    mockLinked = [{ provider: 'WITHINGS', status: 'connected', last_synced_at: null }];
    await open('Tab'); expect(says()).toMatch(/170\.2 lb Latest weight/);
    scale.push({ at: '2026-12-23T15:00:00.000Z', lbs: 169.1, provider: 'WITHINGS' });
    await wait(120000); await pull('health-fitness-tab'); await wait(2000);
    expect(says()).toMatch(/169\.1 lb Latest weight/);
  });
  it('P2b the same when the app comes back to the front after ten minutes', async () => {
    mockLinked = [{ provider: 'WITHINGS', status: 'connected', last_synced_at: null }];
    await open('Tab');
    scale.push({ at: '2026-12-23T15:00:00.000Z', lbs: 169.1, provider: 'WITHINGS' });
    await wait(600000); await act(async () => { front.forEach((f) => f('active')); }); await wait(2000);
    expect(says()).toMatch(/169\.1 lb Latest weight/);
  });
  it('P3 the typed read fails for a client without a device: what the card says', async () => {
    scale = []; down = 'typed';
    await open('Tab'); await wait(5000);
    console.log('P3', says().slice(-420));
    expect(says()).not.toMatch(/Connect a smart scale/);
  });
  it('P3b after the failure a pull with the signal back shows the weight', async () => {
    down = 'typed'; mockLinked = [{ provider: 'WITHINGS', status: 'connected', last_synced_at: null }];
    await open('Tab'); await wait(5000); down = 'no';
    await pull('health-fitness-tab'); await wait(2000);
    expect(says()).toMatch(/170\.2 lb Latest weight/);
  });
  it('P4 Log weight sends the same from Body weight as from Progress', async () => {
    const got: any[] = [];
    for (const page of ['Health', 'Progress']) {
      both(); cache = newCache(); sent = []; await open(page);
      await press('Log weight');
      await act(async () => { fireEvent.changeText(v.getByLabelText('Weight in pounds'), '169.3'); });
      await press('Save weight log entry');
      got.push([sent.map((s: any) => ({ ...s, body: { ...s.body, client_uuid: typeof s.body.client_uuid } })), says().match(/Weigh-in saved.*?lb(?= Week)/)?.[0], line()]);
      await v.unmount();
    }
    console.log('P4', JSON.stringify(got[0]));
    expect(got[1]).toEqual(got[0]);
  });
  it('P5 a device lost: a pull does not take the typed line away', async () => {
    down = 'scale'; await open('Health'); await wait(8000);
    expect(says()).toMatch(/lb trend/);
    let r: () => void = () => undefined; hold = new Promise((x) => { r = x; }); down = 'no';
    await pull('metric-detail'); await wait(500);
    const during = says(); r(); await wait(100);
    console.log('P5 during', during.slice(0, 300));
    expect(during).toMatch(/lb trend/);
  });
  it('P6 undo stays while another weigh-in is changed, with the card under the page', async () => {
    await open('Tab', 'Health');
    const list_ = v.getByTestId('progress-weigh-ins');
    console.log('P6', text(list_));
  });
  it('P7 words for a Samsung with typed and Health Connect, and for an iPhone', async () => {
    for (const os_ of ['android', 'ios'] as const) { Platform.OS = os_; scale = scale.map((r) => ({ ...r, provider: os_ === 'android' ? 'HEALTH_CONNECT' : 'APPLE_HEALTHKIT' })); cache = newCache(); await open('Health'); console.log('P7', os_, says().slice(-420)); await v.unmount(); }
  });
  it('P8 a device is connected but knows no weight yet', async () => {
    rows = []; scale = []; mockLinked = [{ provider: 'HEALTH_CONNECT', status: 'connected', last_synced_at: null }];
    await open('Health'); console.log('P8 page', says()); await v.unmount(); cache = newCache(); await open('Tab'); console.log('P8 card', says().slice(-260));
  });
  it('P9 the first weigh-in of a new client on Body weight', async () => {
    rows = []; scale = []; await open('Health'); await press('Log weight');
    await act(async () => { fireEvent.changeText(v.getByLabelText('Weight in pounds'), '180'); }); await press('Save weight log entry');
    console.log('P9', says());
  });
  it('P10 slow devices: how long a typed-only client looks at nothing', async () => {
    scale = []; let r: () => void = () => undefined; hold = new Promise((x) => { r = x; });
    await open('Progress'); await wait(10000); console.log('P10', says().slice(0, 200)); r(); await wait(50); expect(says()).toMatch(/lb trend/);
  });
});
