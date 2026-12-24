/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/Los_Angeles"}
 *
 * WEIGH-IN-NOW-M: a client steps on the scale at 7:05 and opens Weight at 7:10. The page asked the server for readings up
 * to the last full hour, so it named the weigh-in of the day before until 8:00, while the Fitness tab had the new one. And
 * a page that stays open asked for the hour it was opened in, all day.
 *
 * The real pages in the real navigation, over the real read of the samples; only the server is a model, with its own
 * filter (it began before `to`, it ended after `from`) and its days in UTC. weighInNow.newYork and weighInNow.kolkata run
 * the same cases in their zones.
 */
import React from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import type { GetSamplesParams } from '../../../../api/wearablesSamplesApi';

type Ask = GetSamplesParams;
const mockOnline = { on: true };
const mockAsk = jest.fn<Promise<object>, [Ask]>();
jest.mock('../../../../api/wearablesSamplesApi', () => ({
  ...jest.requireActual('../../../../api/wearablesSamplesApi'),
  wearablesSamplesApi: { getSamples: (p: Ask) => mockAsk(p) },
}));
jest.mock('../../../../config/featureFlags', () => ({ featureFlags: { healthPages: true } }));
jest.mock('../../../../hooks/useWearableConnections', () => ({
  useWearableConnections: () => ({ data: [{ provider: 'APPLE_HEALTHKIT', status: 'connected', last_synced_at: null }], refetch: jest.fn() }),
}));
jest.mock('../../../../hooks/useWearablePreference', () => ({
  useWearablePreference: () => ({ mutate: jest.fn(), isPending: false }), useOptimisticPreferredProvider: () => null,
}));
jest.mock('../../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => mockOnline.on }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u1', coach_id: null }) }));
jest.mock('../../../../hooks/useWearableInsight', () => ({
  useCoachInsight: () => ({ data: undefined, isLoading: true, isError: false }),
  useApproveDraft: () => ({ mutate: jest.fn(), isPending: false, reset: jest.fn() }),
}));
jest.mock('../../../../ui/haptics/haptics.service', () => ({
  HapticService: { selection: jest.fn(), softImpact: jest.fn(), error: jest.fn(), success: jest.fn() },
}));
jest.mock('../components/useReduceMotion', () => ({ useReduceMotion: () => true }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

import MetricDetailScreen from '../MetricDetailScreen';
import FitnessTab from '../HealthFitnessTab';
import FitnessOverview from '../HealthFitnessScreen';
import { HealthFitnessTab as CoachView } from '../../../coach/client-detail/HealthFitnessTab';

// ── The server ──
type Reading = { metric: 'BODY_WEIGHT_KG' | 'STEPS'; at: number; value: number };
let readings: Reading[] = [];
let down = false;
let hold: Promise<void> | null = null;
const DAY = 24 * 60 * 60 * 1000;
const utcDay = (at: number) => Math.floor(at / DAY) * DAY;
const answer = async (p: Ask) => {
  const [from, to] = [Date.parse(p.from), Date.parse(p.to)];
  await hold;
  if (down) throw new Error('Network Error');
  const series = (['BODY_WEIGHT_KG', 'STEPS'] as const).filter((m) => !p.metric || p.metric === m).map((metric) => {
    const rows = readings.filter((r) => r.metric === metric && r.at < to && r.at > from && r.at <= Date.now()).sort((a, b) => a.at - b.at);
    const days = [...new Set(rows.map((r) => utcDay(r.at)))];
    return {
      metric, unit: metric === 'STEPS' ? 'count' : 'kg', provider_used: rows.length ? 'APPLE_HEALTHKIT' : null, sample_count: rows.length,
      samples: rows.map((r) => ({ start_at: new Date(r.at).toISOString(), end_at: new Date(r.at).toISOString(), value: r.value, provider: 'APPLE_HEALTHKIT' })),
      buckets: days.map((d) => {
        const own = rows.filter((r) => utcDay(r.at) === d);
        const agg = metric === 'STEPS' ? own.reduce((n, r) => n + r.value, 0) : own[own.length - 1].value;
        return { bucket_start: new Date(d).toISOString(), bucket_end: new Date(d + DAY).toISOString(), agg, count: own.length };
      }),
    };
  });
  return { version: 1, user_id: 'u1', bucket: p.bucket, window: { from: p.from, to: p.to }, series: p.bucket === 'HEALTH_FITNESS' ? series : [], freshness: { providers: [] } };
};
/** What the pages asked about Fitness, one line a question; the resting heart rate is a question of its own. */
const asked = () => mockAsk.mock.calls.map(([p]) => p).filter((p) => p.bucket === 'HEALTH_FITNESS').map((p) => `${p.metric ?? 'all'} to ${p.to}`);

// ── The phone ──
const at = (day: number, hour: number, minute: number) => new Date(2026, 11, day, hour, minute).getTime();
const clock = (now: number) => jest.setSystemTime(now);
/** A weigh-in of 79.3 kg and 4,321 steps, on the server five minutes ago. */
const fiveMinutesAgo = () => readings.push(
  { metric: 'BODY_WEIGHT_KG', at: Date.now() - 5 * 60_000, value: 79.3 }, { metric: 'STEPS', at: Date.now() - 5 * 60_000, value: 4321 });
let app: Array<(s: AppStateStatus) => void> = [];
const foreground = () => act(async () => { app.slice().forEach((f) => f('active')); });

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();
const nav = createNavigationContainerRef<Record<string, object | undefined>>();
const WEIGHT = { metric: 'BODY_WEIGHT_KG', bucket: 'HEALTH_FITNESS' };
const PAGES: Array<[name: string, route: string, params: object | undefined, shown: RegExp]> = [
  ['Weight', 'WearableMetricDetail', WEIGHT, /79\.3 kg/],
  ['Steps', 'WearableMetricDetail', { metric: 'STEPS', bucket: 'HEALTH_FITNESS' }, /4,321 steps/],
  ['the Fitness tab', 'Fitness', undefined, /79\.3 kg/],
  ['the earlier Fitness page', 'Overview', undefined, /79\.3 kg/],
  ["the coach's view of a client", 'Coach', undefined, /79\.3 kg/],
];
const Nothing = () => null;
const Coach = () => <CoachView clientId="c1" styles={{ sectionTitle: {} } as never} />;
let client: QueryClient;
const open = async (route: string, params?: object) => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const You = () => (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Fitness" component={FitnessTab} />
      <Stack.Screen name="Overview" component={FitnessOverview} />
      <Stack.Screen name="Coach" component={Coach} />
      <Stack.Screen name="WearableMetricDetail" component={MetricDetailScreen} />
    </Stack.Navigator>
  );
  const page = await render(
    <SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 34, left: 0, right: 0 }}>
      <QueryClientProvider client={client}>
        <NavigationContainer ref={nav} initialState={{ index: 0, routes: [{ name: 'You', state: { index: 0, routes: [{ name: route, params }] } }, { name: 'Chat' }] }}>
          <Tab.Navigator screenOptions={{ headerShown: false }}>
            <Tab.Screen name="You" component={You} />
            <Tab.Screen name="Chat" component={Nothing} />
          </Tab.Navigator>
        </NavigationContainer>
      </QueryClientProvider>
    </SafeAreaInsetsContext.Provider>,
  );
  await settled();
  return page;
};
/** Every answer is in and drawn. */
const settled = async () => {
  await waitFor(() => expect(client.isFetching()).toBe(0));
  await act(async () => { await new Promise((r) => { setTimeout(r, 20); }); });
};
const goTo = (route: string, params?: object) => act(async () => { nav.navigate(route, params); });
const awayAndBack = async (between: () => void) => { await goTo('Chat'); between(); await goTo('You'); };
const pull = () => act(async () => {
  const lists = screen.root!.queryAll((n) => n.props.refreshControl != null);
  lists[lists.length - 1].props.refreshControl.props.onRefresh();
});

beforeEach(() => {
  jest.useFakeTimers({
    now: at(22, 7, 5),
    doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'queueMicrotask', 'nextTick', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame'],
  });
  [down, hold, app] = [false, null, []];
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_type: string, f: (s: AppStateStatus) => void) => {
    app.push(f);
    return { remove: () => { app = app.filter((x) => x !== f); } };
  }) as never);
  mockAsk.mockReset().mockImplementation(answer);
  // A weigh-in and some steps on each of the ten mornings before.
  readings = Array.from({ length: 10 }, (_, i) => at(12 + i, 7, 0)).flatMap((d, i): Reading[] => [
    { metric: 'BODY_WEIGHT_KG', at: d, value: 82 - i / 10 }, { metric: 'STEPS', at: d, value: 1000 + i }]);
});
afterEach(() => { client.clear(); jest.restoreAllMocks(); jest.useRealTimers(); });


const log = (what: string, x: unknown) => process.stdout.write(`LOSEE ${what}: ${JSON.stringify(x)}\n`);
const kilos = () => [...new Set(JSON.stringify(screen.toJSON()).match(/\d\d\.\d(?= kg)/g) ?? [])];
const net = (on: boolean) => act(async () => { mockOnline.on = on; down = !on; });
const sync = () => act(async () => { void client.invalidateQueries({ queryKey: ['wearables', 'samples'] }); });
afterEach(() => { mockOnline.on = true; });

it('B1 no signal when the client comes back in a new hour: the tab keeps its answer and says from when; a pull brings the weigh-in', async () => {
  await open('Fitness');
  await net(false);
  await awayAndBack(() => { clock(at(22, 8, 10)); fiveMinutesAgo(); });
  await settled();
  expect(screen.getByText('81.1 kg')).toBeTruthy();
  expect(screen.getByText(/Showing your last synced data from 7:05/)).toBeTruthy();
  await net(true);
  await awayAndBack(() => clock(at(22, 8, 20))); await settled();
  log('B1 back at 8:20 with signal', { kilos: kilos(), says: screen.queryAllByText(/last synced data/).length, asked: asked() });
  await pull(); await settled();
  expect(screen.getByText('79.3 kg')).toBeTruthy();
});

it('B2 the same on Weight: back at 8:20 with signal, then opened again', async () => {
  await open('Fitness');
  await goTo('WearableMetricDetail', WEIGHT); await settled();
  await net(false);
  await awayAndBack(() => { clock(at(22, 8, 10)); fiveMinutesAgo(); });
  await settled();
  expect(screen.getByLabelText('Latest reading, 21 Dec: 81.1 kg')).toBeTruthy();
  await net(true);
  await awayAndBack(() => clock(at(22, 8, 20))); await foreground(); await settled();
  log('B2 back at 8:20 with signal', { kilos: kilos(), asked: asked() });
  await act(async () => nav.goBack()); await settled();
  await goTo('WearableMetricDetail', WEIGHT); await settled();
  expect(screen.getByLabelText('Latest reading, 22 Dec: 79.3 kg')).toBeTruthy();
});

it('B3 weighed in before the turn, sent after it: what the tab under Weight shows on the way back', async () => {
  clock(at(22, 7, 50));
  await open('Fitness');
  await goTo('WearableMetricDetail', WEIGHT); await settled();
  clock(at(22, 8, 2)); await foreground();
  readings.push({ metric: 'BODY_WEIGHT_KG', at: at(22, 7, 58), value: 79.3 });
  await sync(); await settled();
  expect(screen.getByLabelText('Latest reading, 22 Dec: 79.3 kg')).toBeTruthy();
  let go = () => {};
  hold = new Promise((r) => { go = r; });
  await act(async () => nav.goBack());
  log('B3 tab before its answer', kilos());
  down = true;
  await act(async () => go()); await settled();
  log('B3 tab when no answer comes', { kilos: kilos(), says: screen.queryAllByText(/last synced data/).length });
  down = false;
  await pull(); await settled();
  expect(screen.getByText('79.3 kg')).toBeTruthy();
});

it('B4 the app comes to the front on another tab in a new hour: nothing is asked until the page is opened', async () => {
  await open('Fitness');
  await goTo('Chat');
  clock(at(22, 8, 10)); fiveMinutesAgo();
  await foreground(); await settled();
  const n = asked().length;
  await goTo('You'); await settled();
  log('B4', { front: n, back: asked().length });
  expect([n, asked().length]).toEqual([1, 2]);
  expect(screen.getByText('79.3 kg')).toBeTruthy();
});

it('B5 the earlier Fitness page: tab, Weight, back within the hour, then over the turn', async () => {
  await open('Overview');
  clock(at(22, 7, 9)); await goTo('WearableMetricDetail', WEIGHT); await settled();
  clock(at(22, 7, 12)); await act(async () => nav.goBack()); await settled();
  const n = mockAsk.mock.calls.length;
  await goTo('WearableMetricDetail', WEIGHT); await settled();
  const again = mockAsk.mock.calls.length;
  clock(at(22, 8, 6)); fiveMinutesAgo(); await act(async () => nav.goBack()); await settled();
  log('B5', { n, again, end: mockAsk.mock.calls.length });
  expect(screen.getByText('79.3 kg')).toBeTruthy();
});

it('B6 the coach goes from one client to another and back over the turn: each keeps its own numbers', async () => {
  mockAsk.mockImplementation(async (p: Ask) => {
    const a = await answer(p) as { series: Array<{ metric: string; samples: Array<{ value: number }>; buckets: Array<{ agg: number }> }> };
    if (p.clientId !== undefined) a.series = a.series.map((s) => (s.metric !== 'BODY_WEIGHT_KG' ? s : { ...s, buckets: s.buckets.map((b) => ({ ...b, agg: b.agg - 20 })) }));
    return a;
  });
  await open('Coach');
  await goTo('Fitness'); await settled();
  expect(screen.getByText('81.1 kg')).toBeTruthy();
  let go = () => {};
  hold = new Promise((r) => { go = r; });
  clock(at(22, 8, 10)); fiveMinutesAgo();
  await foreground();
  expect(screen.getByText('81.1 kg')).toBeTruthy();
  await act(async () => nav.goBack());
  expect(screen.getByText('61.1 kg')).toBeTruthy();
  await act(async () => go()); await settled();
  expect(screen.getByText('59.3 kg')).toBeTruthy();
});
