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
let mockUser = 'u1';
jest.mock('../../../../config/featureFlags', () => ({ __esModule: true, featureFlags: { clientProgressV2: true, clientTimelineV2: true, offlineFoodInDay: true, healthPages: true } }));
jest.mock('../../../../lib/userCache', () => ({ ...jest.requireActual('../../../../lib/userCache'), readUserCacheSync: () => ({ id: 'u1' }) }));
jest.mock('../../../../api/workoutBuilderApi', () => ({ workoutBuilderApi: { listMyAssignments: async () => [] } }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: mockUser, coach_id: 'c1', profile: { weight_unit: mockUnit } }) }));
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
import { notifyPendingFoodLogs, syncFoodLogQueue } from '../../../../services/foodLogSync';
import { createIdentityPersistence, queryClient as ofApp } from '../../../../services/queryClient';
import { useClientStore } from '../../../../store/clientStore';
import HomeTiles from '../../../../components/home/rings/HomeTiles';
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
let slowDelete: Promise<void> | null = null;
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
        samples: seen.map((r) => ({ start_at: r.at, end_at: r.at, value: r.lbs * KG, provider: by(r) })) }] : [] });
  }
  if (!url.startsWith('/weight')) return answer(200, []);
  if (method === 'GET') return answer(200, { logs: rows.map((r) => ({ ...r, date: `${r.date}T00:00:00.000Z` })) });
  const body = config.data ? JSON.parse(config.data) : undefined;
  if (method === 'POST') { rows.push({ id: `s${rows.length + 100}`, notes: null, ...body }); return answer(201, rows[rows.length - 1]); }
  const at = rows.findIndex((r) => url === `/weight/${r.id}`);
  if (method === 'PATCH') { Object.assign(rows[at], body); return answer(200, rows[at]); }
  await slowDelete;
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
let pulled = false;
const Home = () => <HomeTiles day={{ ready: true, carbs: 0, simple: false, waterOz: 0 }} checkIn={null} refreshing={pulled} noSource={false}
  sleep={{ value: '—', small: '', sub: '', progress: null, source: 'unknown' }} />;
const PAGES: Record<string, () => React.ReactElement> = { Progress: () => <ProgressV2 />, Health: () => <MetricDetailScreen />, Tab: () => <HealthFitnessTab />, Home };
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
  [asked, sent, down, hold, slowDelete, lastDelete, mockParams, mockUnit, mockLinked] = [[], [], 'no', null, null, false, {}, 'lb', []];
  [mockUser, pulled] = ['u1', false];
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

describe('1: Body weight on Health, without a device', () => {
  beforeEach(() => { scale = []; });

  it.each(['ios', 'android'] as const)('1: on %s the typed weigh-ins are the line, and nothing asks for a device', async (phone) => {
    Platform.OS = phone;
    await open('Health');
    expect(v.getByRole('header', { name: 'Body weight' })).toBeTruthy();
    expect(line()).toEqual(['12-14 172.0', '12-18 171.0', '12-22 170.2']);
    expect(says()).toMatch(/171\.7 lb trend/);
    expect(v.getByText('Down 0.3 lb in 30 days.')).toBeTruthy();
    expect(says()).not.toMatch(/connect|source/i);
  });

  it('1: Log weight stands there, with the same sheet and the same saved moment, and the first day hears of it', async () => {
    const onSaved = jest.fn();
    PAGES.Health = () => <MetricDetailScreen onSaved={onSaved} />;
    await open('Health');
    PAGES.Health = () => <MetricDetailScreen />;
    await press('Log weight');
    await act(async () => { fireEvent.changeText(v.getByLabelText('Weight in pounds'), '169'); });
    await press('Save weight log entry');
    expect(sent).toEqual([{ is: 'POST /weight', body: expect.objectContaining({ weight_lbs: 169, date: '2026-12-23' }) }]);
    expect(says()).toMatch(/Weigh-in saved .*169\.0 lb at 9:00 am\. Kim sees it\. Trend down 0\.3 lb/);
    expect(line()?.at(-1)).toBe('12-23 169.0');
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('1: no weigh-in at all: the words of Progress and Log weight; a source is only offered', async () => {
    rows = [];
    await open('Health');
    expect(v.getByText('No weigh-ins yet. The first one sets the starting point.')).toBeTruthy();
    expect(v.getByRole('button', { name: 'Log weight' })).toBeTruthy();
    await act(async () => { fireEvent.press(v.getByRole('button', { name: /^Connect a source/ })); });
    expect(mockNavigate).toHaveBeenCalledWith('Connections');
  });

  it("1: the client's own unit, as on Progress", async () => {
    mockUnit = 'kg';
    await open('Health');
    expect(says()).toMatch(/77\.9 kg trend/);
    expect(mockChart.mock.calls.at(-1)?.[0]).toMatchObject({ unit: 'kg' });
    await v.unmount();
    await open('Tab');
    expect(v.getByText('77.2 kg')).toBeTruthy();
  });

  it('1: Health and sleep has the door: the card shows the typed weight and opens the page, also before the first one', async () => {
    await open('Tab');
    expect(v.getByText('170.2 lb')).toBeTruthy();
    expect(mockSpark).toHaveBeenLastCalledWith(3);
    await press('Body');
    expect(mockNavigate).toHaveBeenLastCalledWith('WearableMetricDetail', WEIGHT);
    await v.unmount();
    [rows, cache] = [[], newCache()];
    await open('Tab');
    expect(v.getByText('No weigh-ins yet. The first one sets the starting point.')).toBeTruthy();
    await press('Body');
    expect(mockNavigate).toHaveBeenCalledTimes(2);
  });
});

it('1: the green of the page goes on into the chart, and ends round without one', async () => {
  const foot = () => (StyleSheet.flatten(v.getByTestId('metric-masthead').props.style) as { borderBottomLeftRadius: number }).borderBottomLeftRadius;
  await open('Health');
  expect(foot()).toBe(0);
  await v.unmount();
  [rows, scale, cache] = [[], [], newCache()];
  await open('Health');
  expect(foot()).toBeGreaterThan(0);
});

describe('2: one line, not two', () => {
  it('2: Progress and Health show the same days, the same trend number and the same sentence', async () => {
    const seen: unknown[] = [];
    for (const page of ['Progress', 'Health']) {
      cache = newCache();
      await open(page);
      seen.push([line(), /[\d.]+ lb trend/.exec(says())?.[0], v.getByText(/in 30 days\.$/).children.join(''), list()]);
      await v.unmount();
    }
    expect(seen[0]).toEqual([ONE_LINE, '171.6 lb trend', 'Down 0.4 lb in 30 days.', expect.any(String)]);
    expect(seen[1]).toEqual(seen[0]);
  });

  it('2: the card of Health and sleep names the newest weight of that line', async () => {
    // This second, by the clock of a scale that is a little ahead of the phone.
    scale.push({ at: '2026-12-23T17:00:40.000Z', lbs: 169.4 }, { at: '2026-11-01T15:00:00.000Z', lbs: 176 });
    await open('Tab');
    expect(v.getByText('169.4 lb')).toBeTruthy();
    expect(mockSpark).toHaveBeenLastCalledWith(6); // its little line is of 30 days
  });

  it('2: a day both know: the typed one counts and the reading of the scale is nowhere', async () => {
    await open('Health');
    expect(line()?.filter((d) => d.startsWith('12-18'))).toEqual(['12-18 171.0']);
    expect(says()).not.toMatch(/175/);
  });

  it('2: a weigh-in of the evening is of that day for the phone, though the server files it under the next one', async () => {
    rows = [{ id: 'e', date: '2026-12-20', weight_lbs: 170, notes: null }];
    await open('Health');
    expect(line()).toEqual(['12-16 171.6', '12-18 175.0', '12-20 170.0']);
    expect(list()).toMatch(/Dec 18 Apple Health 175\.0 lb/); // with its tenth, as every row
  });

  it('2: when the typed one is taken away the reading of that day stands there again, and Undo brings the typed one back', async () => {
    await open('Health');
    await press('December 18, 171.0 pounds, After the gym');
    await press('Remove weigh-in');
    expect(line()?.[2]).toBe('12-18 175.0');
    await press('Undo');
    expect(line()).toEqual(ONE_LINE);
  });

  it('2: a second device: the last reading of a day counts, whichever it came from', async () => {
    scale.push({ at: '2026-12-16T20:00:00.000Z', lbs: 171.2, provider: 'WITHINGS' });
    await open('Health');
    expect(line()?.[1]).toBe('12-16 171.2');
    expect(v.getByLabelText('Preferred data source')).toBeTruthy();
    await v.unmount();
    scale[scale.length - 1].at = '2026-11-01T15:00:00.000Z'; // not in the last 30 days: nothing to choose between
    cache = newCache();
    await open('Health');
    expect(line()?.[0]).toBe('11-01 171.2');
    expect(v.queryByTestId('metric-sources')).toBeNull();
  });

  it.each([0, 1.5, 22, 2000])('2: %d lb from a device is no weight: not a point, not a row, not the reading of its day', async (lbs) => {
    scale.push({ at: '2026-12-21T06:00:00.000Z', lbs }, { at: '2026-12-23T15:00:00.000Z', lbs });
    await open('Progress');
    expect(line()).toEqual(ONE_LINE);
    expect(says()).toMatch(/171\.6 lb trend/);
    expect(list()).not.toContain('December 23');
  });

  it('2: older readings are read too, 90 days at a time, over a pause, and the asking ends', async () => {
    scale.push({ at: '2026-11-01T15:00:00.000Z', lbs: 176 }, { at: '2026-05-20T15:00:00.000Z', lbs: 180 });
    await open('Health');
    expect(line()?.slice(0, 2)).toEqual(['05-20 180.0', '11-01 176.0']);
    const spans = asked.filter((a) => a.url.startsWith('/v1/wearables/samples')).map(({ params: p }) => [Date.parse(p.from), Date.parse(p.to)]);
    expect(spans.length).toBe(5);
    expect(spans.every(([from, to]) => to - from <= 90 * DAY)).toBe(true);
    // No moment is between two of them.
    expect(spans.slice(1).every(([, to], i) => to > spans[i][0])).toBe(true);
  });

  it('2: no number is said before both have answered', async () => {
    let let_go: () => void = () => undefined;
    hold = new Promise((r) => { let_go = r; });
    await open('Progress', 'Tab');
    expect(says()).not.toMatch(/lb trend|No weigh-ins|\d lb/);
    await act(async () => { let_go(); });
    await wait(60);
    expect(line()).toEqual(ONE_LINE);
    expect(says()).toMatch(/170\.2 lb Latest weight/);
  });

  it('2: a weight that Apple Health brings or takes back while the page is open is on it at once', async () => {
    await open('Health');
    scale = [{ at: '2026-12-16T15:00:00.000Z', lbs: 171.6 }];
    await act(async () => { await cache.invalidateQueries({ queryKey: ['wearables', 'samples'] }); });
    await wait(60);
    expect(line()).toEqual(['12-14 172.0', '12-16 171.6', '12-18 171.0', '12-22 170.2']);
  });

  it('2: a page left open reads the devices again when the app comes back, and not within the minute', async () => {
    await open('Health');
    scale.push({ at: '2026-12-23T16:58:00.000Z', lbs: 169.4 });
    const back = async (ms: number) => { await wait(ms); await act(async () => { front.forEach((f) => f('active')); }); await wait(60); };
    await back(10_000);
    expect(line()).toEqual(ONE_LINE);
    await back(60_000);
    expect(line()?.at(-1)).toBe('12-23 169.4');
  });

  it('2: coming back from another page reads both again', async () => {
    await open('Health');
    await act(async () => { mockFocus.forEach((f) => f.leave()); });
    rows.push({ id: 'd', date: '2026-12-19', weight_lbs: 170.9, notes: null });
    scale.push({ at: '2026-12-23T16:58:00.000Z', lbs: 169.4 });
    await act(async () => { mockFocus.forEach((f) => f.back()); });
    await wait(60);
    expect(line()?.slice(3)).toEqual(['12-19 170.9', '12-20 170.6', '12-22 170.2', '12-23 169.4']);
  });

  it.each(['Health', 'Tab'])('2: a removal that Progress still holds for Undo goes out before %s reads', async (page) => {
    await open('Progress');
    await press('December 22, 170.2 pounds');
    await press('Remove weigh-in');
    expect(sent).toEqual([]);
    cache.removeQueries({ queryKey: ['weight', 'history'] }); // what was kept says nothing about what is read
    let answer: () => void = () => undefined;
    slowDelete = new Promise((r) => { answer = r; });
    asked = [];
    await v.rerender(tree(['Progress', page]));
    await wait(60);
    expect(sent.map((x) => x.is)).toEqual(['DELETE /weight/c']);
    expect(asked.filter((a) => a.url.startsWith('/weight'))).toEqual([]); // before the answer the server still has it
    await act(async () => { answer(); });
    await wait(60);
    expect(line()).toEqual(ONE_LINE.slice(0, 4));
    if (page === 'Tab') expect(says()).toMatch(/170\.6 lb Latest weight/);
  });

  it.each(['Health', 'Progress'])('2: %s over Health and sleep: one taken away and another changed right after, and Undo is still there', async (page) => {
    await open('Tab', page);
    await press('December 22, 170.2 pounds');
    await press('Remove weigh-in');
    await press('December 14, 172.0 pounds');
    await act(async () => { fireEvent.changeText(v.getByLabelText('Weight in pounds'), '173'); });
    await press('Save');
    await wait(60);
    expect(sent.map((x) => x.is)).toEqual(['PATCH /weight/a']);
    await press('Undo');
    await wait(9000);
    expect(sent.map((x) => x.is)).toEqual(['PATCH /weight/a']);
    expect(line()?.at(-1)).toBe('12-22 170.2');
  });

  it('2: logged on Body weight, it is on the card of Health and sleep that lies under it', async () => {
    await open('Tab', 'Health');
    await press('Log weight');
    await act(async () => { fireEvent.changeText(v.getByLabelText('Weight in pounds'), '169'); });
    await press('Save weight log entry');
    await wait(60);
    expect(text(v.getByTestId('health-fitness-tab'))).toMatch(/169\.0 lb Latest weight/);
  });
});

describe('3: which weights come from Apple Health', () => {
  it('3: those rows are marked and are no button; a typed one is changed here', async () => {
    await open('Health');
    expect(list()).toBe('Tue, Dec 22 170.2 lb Sun, Dec 20 Apple Health 170.6 lb Fri, Dec 18 After the gym 171.0 lb Wed, Dec 16 Apple Health 171.6 lb Mon, Dec 14 172.0 lb');
    const rowsNow = within(v.getByTestId('progress-weigh-ins'));
    expect(rowsNow.getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual([
      'December 22, 170.2 pounds', 'December 18, 171.0 pounds, After the gym', 'December 14, 172.0 pounds']);
    await press('December 14, 172.0 pounds');
    expect(v.getByText('Change weigh-in')).toBeTruthy();
  });

  it.each<[string, string, Partial<{ rows: Row[]; scale: Reading[]; phone: 'ios' | 'android' }>, string | null]>([
    ['Health', 'only weights of Apple Health', { rows: [] }, APPLE],
    ['Health', 'both kinds', {}, MARKED],
    ['Progress', 'both kinds', {}, MARKED],
    ['Health', 'only typed ones', { scale: [] }, null],
    ['Health', 'an Android phone, with the weights of an iPhone from before', { phone: 'android' }, null],
    ['Health', 'another source', { scale: [{ at: '2026-12-16T15:00:00.000Z', lbs: 171, provider: 'WITHINGS' }] }, null],
  ])('3: %s, %s', async (page, _name, now, said) => {
    [rows, scale, Platform.OS] = [now.rows ?? rows, now.scale ?? scale, now.phone ?? 'ios'];
    await open(page);
    expect(v.queryAllByText(/open the Health app/).map((n) => n.children.join(''))).toEqual(said ? [said] : []);
  });

  it("3: a coach on a client's page sees what they saw: no Log weight, and the coach's own weigh-ins are not asked for", async () => {
    mockParams = { clientId: 'c9' };
    await open('Health');
    expect(v.getByTestId('metric-detail')).toBeTruthy();
    expect(v.queryByRole('button', { name: 'Log weight' })).toBeNull();
    expect(asked.filter((a) => a.url.startsWith('/weight'))).toEqual([]);
  });
});

describe('4: without a signal', () => {
  /** The app was closed: what the phone wrote down of its answers is all there is (queryClient.ts, hasAnswer). */
  const again = () => { const kept = JSON.parse(JSON.stringify(dehydrate(cache, { shouldDehydrateQuery: (q) => q.state.status !== 'pending' }))); cache = newCache(); hydrate(cache, kept); };

  it.each(['Progress', 'Health'])('4: %s opens with the line it had, and says so', async (page) => {
    await open('Progress');
    await v.unmount();
    again();
    await signal(false);
    await open(page);
    expect(line()).toEqual(ONE_LINE);
    expect(says()).toMatch(/No connection\. Weigh-ins are kept on this phone.*171\.6 lb trend Updated 9:00 am/);
  });

  it('4: what the phone kept from another day says that day', async () => {
    await open('Health');
    await v.unmount();
    again();
    jest.setSystemTime(new Date(2026, 11, 24, 8, 0));
    await signal(false);
    await open('Health');
    expect(v.getByText('Updated December 23')).toBeTruthy();
    expect(mockChart.mock.calls.at(-1)?.[0]).toMatchObject({ through: Date.UTC(2026, 11, 24) });
  });

  it('4: a weigh-in typed on Health without a signal waits on the phone and is on the line, and on the card', async () => {
    await open('Tab', 'Health');
    await signal(false);
    await press('Log weight');
    await act(async () => { fireEvent.changeText(v.getByLabelText('Weight in pounds'), '169'); });
    await press('Save weight log entry');
    await act(async () => { await notifyPendingFoodLogs(); });
    await wait(20);
    expect(line()?.at(-1)).toBe('12-23 169.0 waits');
    expect(mockChart.mock.calls.at(-1)?.[0]).toMatchObject({ phoneLine: 'On this phone. Goes to Kim when you are back online.' });
    expect(text(v.getByTestId('health-fitness-tab'))).toMatch(/169\.0 lb Latest weight/);
  });

  it.each(['Progress', 'Health'])('4: %s, never read before: it did not load, and Try again reads both', async (page) => {
    down = 'all';
    await open(page);
    expect(v.getByText('The weight chart did not load. Pull down to try again.')).toBeTruthy();
    expect(says()).not.toMatch(/No weigh-ins|Connect a source/);
    down = 'no';
    await press('Try again');
    await wait(60);
    expect(line()).toEqual(ONE_LINE);
  });

  it('4: only the readings of the device do not come: the typed line stands at the first failed try and the page says what is missing', async () => {
    down = 'scale';
    cache = new QueryClient();
    await open('Health');
    expect(line()).toEqual(['12-14 172.0', '12-18 171.0', '12-22 170.2']);
    expect(v.getByText('Weights from a connected device may be missing here. Pull down to try again.')).toBeTruthy();
    [down, asked] = ['no', []];
    await pull('metric-detail-scroll');
    expect(asked.some((a) => a.url.startsWith('/weight/history'))).toBe(true); // the pull reads the typed ones anew too
    await wait(1000); // the read that is waiting for its own second try is the one the pull waits for
    expect(line()).toEqual(ONE_LINE);
    expect(says()).not.toMatch(/did not load|may be missing/);
    down = 'scale';
    await v.unmount();
    [rows, cache] = [[], newCache()];
    await open('Health');
    expect(v.getByText('The weight chart did not load. Pull down to try again.')).toBeTruthy();
    expect(says()).not.toMatch(/No weigh-ins/);
    await v.unmount();
    await open('Tab');
    expect(says()).not.toMatch(/No weigh-ins/);
  });

  it('4: the readings of the device did not come at all: what stands there stays while they are asked for again', async () => {
    down = 'scale';
    await open('Health');
    const typed = ['12-14 172.0', '12-18 171.0', '12-22 170.2'];
    expect(line()).toEqual(typed);
    down = 'no';
    let answer: () => void = () => undefined;
    hold = new Promise((r) => { answer = r; });
    await pull('metric-detail-scroll');
    expect(says()).toMatch(/171\.7 lb trend/);
    expect(v.getByTestId('progress-weigh-ins')).toBeTruthy();
    expect(v.getByText('Weights from a connected device may be missing here. Pull down to try again.')).toBeTruthy();
    await act(async () => { answer(); });
    await wait(60);
    expect(line()).toEqual(ONE_LINE);
    expect(says()).not.toMatch(/may be missing/);
  });

  it('4: without a signal the card on top says it all: not a word about a device that this client may not have', async () => {
    down = 'scale';
    await open('Health');
    await v.unmount();
    again();
    await signal(false);
    await open('Health');
    expect(line()).toEqual(['12-14 172.0', '12-18 171.0', '12-22 170.2']);
    expect(says()).not.toMatch(/connected device/);
  });

  it('4: only the typed ones do not come: no number of half a line', async () => {
    down = 'typed';
    await open('Health');
    expect(says()).not.toMatch(/lb trend/);
    expect(v.getByText('The weight chart did not load. Pull down to try again.')).toBeTruthy();
  });

  it('4: the card of Health and sleep, when the typed ones do not come: what the device has, as before', async () => {
    down = 'typed';
    await open('Tab');
    expect(v.getByText('170.6 lb')).toBeTruthy();
    expect(says()).not.toMatch(/No weigh-ins/);
  });

  it('4: the first opening after the update without a signal: the card still has the weight that the phone kept for Health and sleep', async () => {
    await open('Tab');
    await v.unmount();
    cache.removeQueries({ queryKey: ['weight', 'history'] });
    cache.removeQueries({ queryKey: ['wearables', 'samples', 'weights'] });
    again();
    await signal(false);
    await open('Tab');
    expect(says()).toMatch(/You're offline\..* 170\.6 lb Latest weight/);
  });

  describe('what was read stays for the day, with the settings and the saved file of the app (queryClient.ts)', () => {
    const MINUTE = 60_000;
    let file: ReturnType<typeof createIdentityPersistence>;
    const start = async () => {
      cache = new QueryClient({ defaultOptions: ofApp.getDefaultOptions() });
      file = createIdentityPersistence('u1', { client: cache });
      return file.restore();
    };
    const end = async () => { await wait(3000); file.retire(); await act(async () => { await file.drain(); }); cache.clear(); };
    const look = async (page: string) => { await open(page); await v.unmount(); };

    it('4: the first start: a quarter of an hour later, without a signal, the line stands', async () => {
      expect(await start()).toBe('empty');
      await look('Progress');
      await wait(15 * MINUTE);
      await signal(false);
      await open('Progress');
      expect(line()).toEqual(ONE_LINE);
      await v.unmount();
      await end();
    });

    it.each(['Progress', 'Health', 'Tab'])('4: the second start and %s: a quarter of an hour later, and the next morning, without a signal, the line stands', async (page) => {
      await start();
      await look('Progress');
      await end();
      expect(await start()).toBe('restored');
      await look(page);
      await wait(15 * MINUTE);
      await signal(false);
      await open('Progress');
      expect(line()).toEqual(ONE_LINE);
      await v.unmount();
      await end();
      await wait(20 * 60 * MINUTE);
      expect(await start()).toBe('restored');
      await open('Health');
      expect(line()).toEqual(ONE_LINE);
      expect(says()).not.toMatch(/did not load/);
      await v.unmount();
      await end();
    });
  });

  it('4: a weigh-in that was taken away is not in what the phone keeps, also when the signal goes in that moment', async () => {
    lastDelete = true;
    await open('Health');
    await press('December 22, 170.2 pounds');
    await press('Remove weigh-in');
    await wait(9000);
    await v.unmount();
    again();
    await signal(false);
    await open('Health');
    expect(line()).toEqual(ONE_LINE.slice(0, 4));
  });
});

describe("5: Home's tile Weight says what Progress says", () => {
  /** What a screen reader hears of the tile, and it holds all that is seen there but the small line. */
  const tile = () => v.getByTestId('home-tile-weight').props.accessibilityLabel as string;
  /** The heights of the small line from left to right, a larger one is further down; null: none is drawn. */
  const small = () => {
    const drawn = (n: Node_): string[] => [n.props.d, ...n.children.flatMap((c) => (typeof c === 'string' ? [] : drawn(c)))].filter((d): d is string => typeof d === 'string');
    const at = v.queryByTestId('home-tile-weight-trend') as unknown as Node_ | null;
    return at && (drawn(at).join(' ').match(/[\d.]+[ ,]+-?[\d.]+/g) ?? []).map((xy) => Number(xy.split(/[ ,]+/)[1]));
  };
  /** The questions asked since the last look: how often for the typed weigh-ins, and for the weights of the devices. */
  const questions = () => {
    const of = [asked.filter((a) => a.url.startsWith('/weight')).length, asked.filter((a) => a.params.metric === 'BODY_WEIGHT_KG').length];
    asked = [];
    return of;
  };
  const leave = () => act(async () => { mockFocus.forEach((f) => f.leave()); });
  const back = async () => { await act(async () => { mockFocus.forEach((f) => f.back()); }); await wait(60); };
  const SECOND = 1000;
  const NEW = { at: '2026-12-23T16:58:00.000Z', lbs: 169.4 };

  it.each<[string, () => void, string, string]>([
    ['typed only', () => { scale = []; }, 'Weight, 170.2 lb, Trend down 0.3 lb in 30 days', 'Down 0.3 lb in 30 days.'],
    ['a scale only', () => { rows = []; scale = [{ at: '2026-12-16T15:00:00.000Z', lbs: 176.4 }, { at: '2026-12-20T15:00:00.000Z', lbs: 171.4 }]; }, 'Weight, 171.4 lb, Trend down 0.5 lb in 30 days', 'Down 0.5 lb in 30 days.'],
    ['both, the newest one typed', () => undefined, 'Weight, 170.2 lb, Trend down 0.4 lb in 30 days', 'Down 0.4 lb in 30 days.'],
    ['both, the newest one from the scale', () => { scale.push(NEW); }, 'Weight, 169.4 lb, Trend down 0.6 lb in 30 days', 'Down 0.6 lb in 30 days.'],
    ['a whole number', () => { scale = []; rows[2].weight_lbs = 170; }, 'Weight, 170.0 lb, Trend down 0.3 lb in 30 days', 'Down 0.3 lb in 30 days.'],
  ])('5: %s: the newest weigh-in of the line and the words of its trend', async (_which, has, home, sentence) => {
    has();
    await open('Home');
    expect(tile()).toBe(home);
    await v.unmount();
    cache = newCache();
    await open('Progress');
    expect(v.getByText(sentence)).toBeTruthy();
    expect(list()).toMatch(new RegExp(`^\\w+, Dec \\d+ (Apple Health )?${/[\d.]+ lb/.exec(home)?.[0]}`));
  });

  it('5: no weigh-in at all says what a tap does (FIRST-WEEK-M), and no line', async () => {
    [rows, scale] = [[], []];
    await open('Home');
    expect(tile()).toBe('Weight, Log weight');
    expect(small()).toBeNull();
  });

  it("5: the unit is the client's own, as on Progress", async () => {
    mockUnit = 'kg';
    await open('Home');
    expect(tile()).toBe('Weight, 77.2 kg, Trend down 0.2 kg in 30 days');
  });

  it('5: a trend that went up, or stood still, has its number and its line, and no words, as Home was drawn', async () => {
    rows = [{ id: 'a', date: '2026-12-14', weight_lbs: 170 }, { id: 'b', date: '2026-12-22', weight_lbs: 172 }];
    scale = [];
    await open('Home');
    expect(tile()).toBe('Weight, 172.0 lb');
    expect(small()).not.toBeNull();
  });

  it('5: the small line is the line of Progress: it falls where the words say down, though the last morning was a high one', async () => {
    scale = [];
    rows = [['12-10', 180], ['12-12', 172], ['12-14', 172], ['12-22', 180.6]].map(([d, lbs]) => ({ id: `${d}`, date: `2026-${d}`, weight_lbs: Number(lbs) }));
    await open('Home');
    expect(tile()).toBe('Weight, 180.6 lb, Trend down 1.3 lb in 30 days');
    const y = small() ?? [];
    expect(y.length).toBe(14); // each day from the first weigh-in to today, as the chart has them
    expect(y.at(-1)).toBeGreaterThan(y[0]); // down on the page is a larger number
  });

  it('5: the newest weigh-in is older than 30 days: its number as on Progress, no line and no words of 30 days nobody weighed in', async () => {
    rows = [{ id: 'a', date: '2026-10-01', weight_lbs: 180 }, { id: 'b', date: '2026-10-20', weight_lbs: 176 }];
    scale = [];
    await open('Home');
    expect(tile()).toBe('Weight, 176.0 lb');
    expect(small()).toBeNull();
  });

  it('5: a weigh-in that waits on this phone counts, and beats the scale of its day', async () => {
    scale.push(NEW);
    await open('Home', 'Progress');
    await signal(false);
    await press('Log weight');
    await act(async () => { fireEvent.changeText(v.getByLabelText('Weight in pounds'), '168.8'); });
    await press('Save weight log entry');
    await act(async () => { await notifyPendingFoodLogs(); });
    await wait(20);
    expect(tile()).toBe('Weight, 168.8 lb, Trend down 0.7 lb in 30 days');
  });

  it('5: one that waited is sent under Home: Home reads it back for Body weight too, also without a signal again', async () => {
    await open('Home', 'Progress');
    await signal(false);
    await press('Log weight');
    await act(async () => { fireEvent.changeText(v.getByLabelText('Weight in pounds'), '168.8'); });
    await press('Save weight log entry');
    await v.rerender(tree(['Home']));
    await signal(true);
    await act(async () => { await syncFoodLogQueue(); });
    await wait(60);
    expect(rows.at(-1)).toMatchObject({ weight_lbs: 168.8 });
    expect(useClientStore.getState()).toMatchObject({ queuedWaterWeight: [], sentWaterWeight: [] });
    expect(tile()).toMatch(/^Weight, 168\.8 lb/);
    await signal(false);
    await v.rerender(tree(['Home', 'Health']));
    await wait(60);
    expect(tile()).toMatch(/^Weight, 168\.8 lb/);
    expect(line()?.at(-1)).toBe('12-23 168.8');
  });

  it('5: logged, changed and taken away on Progress, it is on the tile under it, without a new opening', async () => {
    await open('Home', 'Progress');
    await press('Log weight');
    await act(async () => { fireEvent.changeText(v.getByLabelText('Weight in pounds'), '169'); });
    await press('Save weight log entry');
    await wait(60);
    expect(tile()).toMatch(/^Weight, 169\.0 lb/);
    await press('December 23, 169.0 pounds');
    await act(async () => { fireEvent.changeText(v.getByLabelText('Weight in pounds'), '168'); });
    await press('Save');
    await wait(60);
    expect(tile()).toMatch(/^Weight, 168\.0 lb/);
    await press('December 23, 168.0 pounds');
    await press('Remove weigh-in');
    await wait(9 * SECOND);
    expect(tile()).toBe('Weight, 170.2 lb, Trend down 0.4 lb in 30 days');
  });

  describe('as fast as it was', () => {
    it('5: nothing kept yet: the typed number is there while the device is still asked, and says no change of half a line', async () => {
      let let_go: () => void = () => undefined;
      hold = new Promise((r) => { let_go = r; });
      scale.push(NEW);
      await open('Home');
      expect(tile()).toBe('Weight, 170.2 lb');
      expect(small()).toBeNull();
      await act(async () => { let_go(); });
      await wait(60);
      expect(tile()).toBe('Weight, 169.4 lb, Trend down 0.6 lb in 30 days');
      expect(small()).not.toBeNull();
    });

    it('5: what the phone kept is there at once, while both are asked anew, and stays when neither answers', async () => {
      await open('Home');
      await v.unmount();
      hold = new Promise(() => undefined);
      await wait(2 * 60 * SECOND);
      v = await render(tree(['Home']));
      expect(tile()).toBe('Weight, 170.2 lb, Trend down 0.4 lb in 30 days');
      down = 'all';
      await wait(60);
      expect(tile()).toBe('Weight, 170.2 lb, Trend down 0.4 lb in 30 days');
    });

    it('5: the device does not answer: the typed line has its words from the first failed try on, and the next opening asks again', async () => {
      down = 'scale';
      cache = new QueryClient(); // tries again by itself, later
      await open('Home');
      expect(tile()).toBe('Weight, 170.2 lb, Trend down 0.3 lb in 30 days');
      await wait(20 * SECOND);
      down = 'no';
      await leave();
      await back();
      expect(tile()).toBe('Weight, 170.2 lb, Trend down 0.4 lb in 30 days');
    });

    it('5: the typed ones do not come: a dash and no number of half a line, until they do', async () => {
      down = 'typed';
      await open('Home');
      expect(tile()).toBe('Weight, —');
      down = 'no';
      await leave();
      await back();
      expect(tile()).toBe('Weight, 170.2 lb, Trend down 0.4 lb in 30 days');
    });

    it('5: an opening asks for the typed ones once, as before, and for the devices only when there can be something new', async () => {
      await open('Home');
      expect(questions()).toEqual([1, 3]); // 90 days with readings and two such spans without
      await leave();
      await wait(5 * 60 * SECOND);
      await back();
      expect(questions()).toEqual([1, 0]);
      // Steps came from the watch: every page of Health that is open reads again. No weight is among them.
      await act(async () => { await cache.invalidateQueries({ queryKey: ['wearables', 'samples'] }); });
      await wait(60);
      expect(questions()).toEqual([0, 0]);
      // The client stepped on the scale: the seven days of Fitness, which Home reads anyway, tell of it.
      scale.push(NEW);
      await leave();
      await back();
      expect(questions()).toEqual([1, 3]);
      expect(tile()).toMatch(/^Weight, 169\.4 lb/);
      // Taken away again in the Health app.
      scale.pop();
      await act(async () => { await cache.invalidateQueries({ queryKey: ['wearables', 'samples'] }); });
      await wait(60);
      expect(questions()).toEqual([0, 3]);
      expect(tile()).toMatch(/^Weight, 170\.2 lb/);
    });

    it('5: an answer of the devices that is an hour old is asked for again at the next opening, and a pull asks at once', async () => {
      await open('Home');
      questions();
      scale.push({ at: '2026-12-01T16:00:00.000Z', lbs: 190 }); // of a second device, or sent late: not in the seven days
      await leave();
      await wait(61 * 60 * SECOND);
      await back();
      expect(questions()).toEqual([1, 3]);
      expect(tile()).toBe('Weight, 170.2 lb, Trend down 7.8 lb in 30 days');
      scale.pop();
      pulled = true;
      await v.rerender(tree(['Home']));
      await wait(60);
      expect(questions()).toEqual([1, 3]);
      expect(tile()).toBe('Weight, 170.2 lb, Trend down 0.4 lb in 30 days');
    });

    it('5: the devices did not answer the last time: the kept line stays, and the next opening asks again', async () => {
      await open('Home');
      down = 'scale';
      pulled = true;
      await v.rerender(tree(['Home']));
      await wait(60);
      expect(tile()).toBe('Weight, 170.2 lb, Trend down 0.4 lb in 30 days');
      down = 'no';
      questions();
      await leave();
      await back();
      expect(questions()).toEqual([1, 3]);
    });

    it('5: Home opened anew asks for both once; Progress over it asks as it did, and Home behind it for nothing twice', async () => {
      await open('Home');
      await v.unmount();
      await wait(2 * 60 * SECOND);
      questions();
      v = await render(tree(['Home']));
      await wait(60);
      expect(questions()).toEqual([1, 3]);
      await v.rerender(tree(['Home', 'Progress']));
      await wait(60);
      expect(questions()).toEqual([1, 0]); // the devices answered this minute
    });

    it('5: the next morning without a signal, from the saved file of the app: the number and its words, no dash', async () => {
      const start = async () => {
        cache = new QueryClient({ defaultOptions: ofApp.getDefaultOptions() });
        const file = createIdentityPersistence('u1', { client: cache });
        return { file, was: await file.restore() };
      };
      const end = async (file: ReturnType<typeof createIdentityPersistence>) => { await wait(3 * SECOND); file.retire(); await act(async () => { await file.drain(); }); cache.clear(); };
      scale.push(NEW);
      const first = await start();
      await open('Home');
      await v.unmount();
      await end(first.file);
      await wait(20 * 60 * 60 * SECOND);
      await signal(false);
      const second = await start();
      expect(second.was).toBe('restored');
      v = await render(tree(['Home']));
      expect(tile()).toBe('Weight, 169.4 lb, Trend down 0.6 lb in 30 days');
      await wait(30 * SECOND);
      expect(tile()).toBe('Weight, 169.4 lb, Trend down 0.6 lb in 30 days');
      await v.unmount();
      await end(second.file);
    });

    it('5: another person on this phone never sees the number of the first one', async () => {
      await open('Home');
      expect(tile()).toMatch(/170\.2/);
      [mockUser, down] = ['u2', 'all'];
      await v.rerender(tree(['Home']));
      await wait(60);
      expect(tile()).toBe('Weight, —');
      [mockUser, down, rows, scale] = ['u3', 'no', [{ id: 'z', date: '2026-12-21', weight_lbs: 142 }], [{ at: '2026-12-22T16:00:00.000Z', lbs: 140 }]];
      await v.rerender(tree(['Home'])); // the devices of the new one are asked for at once too
      await wait(60);
      expect(tile()).toBe('Weight, 140.0 lb, Trend down 0.2 lb in 30 days');
    });
  });
});

describe('6: Log weight never saves a number of a device as typed', () => {
  const TODAY = { at: '2026-12-23T15:00:00.000Z', lbs: 169.4 };
  const field = () => v.getByTestId('log-weight-input').props as { value: string; placeholder?: string; accessibilityHint?: string };
  const saveIsOff = () => (v.getByRole('button', { name: 'Save weight log entry' }).props.accessibilityState as { disabled?: boolean }).disabled === true;
  const type = (words_: string) => act(async () => { fireEvent.changeText(v.getByTestId('log-weight-input'), words_); });
  const save = () => press('Save weight log entry');

  it.each(['Progress', 'Health'])("6: on %s the scale's number stands pale in an empty field, and Save does nothing until the client typed or stepped", async (page) => {
    scale.push(TODAY);
    await open(page);
    await press('Log weight');
    expect(field()).toMatchObject({ value: '', placeholder: '169.4' });
    // A screen reader hears whose number it is, as of the row below: the day, the weight, the device.
    expect(field().accessibilityHint).toBe('December 23, 169.4 pounds, Apple Health');
    expect(saveIsOff()).toBe(true);
    await save();
    await act(async () => { fireEvent.changeText(v.getByLabelText('Enter optional notes'), 'Before breakfast'); });
    expect(saveIsOff()).toBe(true);
    await save();
    await press('Close log weight modal');
    await wait(60_000);
    expect(sent).toEqual([]);
    expect(rows).toHaveLength(3);
  });

  it.each([['0.1 lb more', 169.5], ['0.1 lb less', 169.3]])('6: "%s" counts from it, and from then on it is the number of the client', async (step, lbs) => {
    scale.push(TODAY);
    await open('Progress');
    await press('Log weight');
    await press(step);
    expect(field().value).toBe(String(lbs));
    expect(field().accessibilityHint).toBeUndefined();
    expect(saveIsOff()).toBe(false);
    await save();
    expect(sent).toEqual([{ is: 'POST /weight', body: expect.objectContaining({ weight_lbs: lbs, date: '2026-12-23' }) }]);
  });

  it('6: typed and taken out again, the field is as it was: pale, and Save is off', async () => {
    scale.push(TODAY);
    await open('Progress');
    await press('Log weight');
    await type('168');
    expect(saveIsOff()).toBe(false);
    await type('');
    expect(field()).toMatchObject({ value: '', placeholder: '169.4' });
    expect(saveIsOff()).toBe(true);
    await type('169.4'); // the same number, entered by the client, is a weigh-in
    await save();
    expect(sent).toEqual([{ is: 'POST /weight', body: expect.objectContaining({ weight_lbs: 169.4 }) }]);
  });

  it('6: without a signal nothing waits on the phone, and nothing is sent when it comes back', async () => {
    scale.push(TODAY);
    await open('Progress');
    await signal(false);
    await press('Log weight');
    expect(field()).toMatchObject({ value: '', placeholder: '169.4' });
    await save();
    expect(useClientStore.getState().queuedWaterWeight).toEqual([]);
    await signal(true);
    await act(async () => { await notifyPendingFoodLogs(); });
    await wait(60_000);
    expect(sent).toEqual([]);
  });

  it('6: the reading comes while the sheet is open: a number nobody touched makes room for it', async () => {
    let let_go: () => void = () => undefined;
    await open('Health');
    scale.push(TODAY);
    hold = new Promise((r) => { let_go = r; });
    await pull('metric-detail-scroll');
    await press('Log weight');
    expect(field()).toMatchObject({ value: '170.2' });
    await act(async () => { let_go(); });
    await wait(60);
    expect(field()).toMatchObject({ value: '', placeholder: '169.4' });
    expect(saveIsOff()).toBe(true);
  });

  it("6: in the client's own unit", async () => {
    mockUnit = 'kg';
    scale.push(TODAY);
    await open('Progress');
    await press('Log weight');
    expect(field()).toMatchObject({ value: '', placeholder: '76.8', accessibilityHint: 'December 23, 76.8 kilograms, Apple Health' });
    await press('0.1 kg more');
    expect(field().value).toBe('76.9');
  });

  it('6: Change weigh-in is of the typed one, also under a newer number of the scale', async () => {
    scale.push(TODAY);
    await open('Progress');
    await press('December 22, 170.2 pounds');
    expect(field()).toMatchObject({ value: '170.2' });
    expect(field().placeholder).toBeUndefined();
    expect(field().accessibilityHint).toBeUndefined();
  });

  it('6: the newest one is typed: the sheet is as it was, one tap on Save', async () => {
    await open('Progress');
    await press('Log weight');
    expect(field()).toMatchObject({ value: '170.2' });
    expect(field().placeholder).toBeUndefined();
    expect(field().accessibilityHint).toBeUndefined();
    expect(saveIsOff()).toBe(false);
    await save();
    expect(sent).toEqual([{ is: 'POST /weight', body: expect.objectContaining({ weight_lbs: 170.2, date: '2026-12-23' }) }]);
  });
});
