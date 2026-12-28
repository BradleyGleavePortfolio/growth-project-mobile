import { notifyManager as lateBy } from '@tanstack/react-query';
const lateClock = setTimeout;
lateBy.setScheduler((told) => { lateClock(told, 10); });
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
import api from '../../../../services/api';

type Ask = GetSamplesParams;
const mockAsk = jest.fn<Promise<object>, [Ask]>();
jest.mock('../../../../api/wearablesSamplesApi', () => ({
  ...jest.requireActual('../../../../api/wearablesSamplesApi'),
  wearablesSamplesApi: { getSamples: (p: Ask) => mockAsk(p) },
}));
jest.mock('../../../../config/featureFlags', () => ({ featureFlags: { healthPages: true, shareSendV1: true } }));
jest.mock('../../../../hooks/useWearableConnections', () => ({
  useWearableConnections: () => ({ data: [{ provider: 'APPLE_HEALTHKIT', status: 'connected', last_synced_at: null }], refetch: jest.fn() }),
}));
jest.mock('../../../../hooks/useWearablePreference', () => ({
  useWearablePreference: () => ({ mutate: jest.fn(), isPending: false }), useOptimisticPreferredProvider: () => null,
}));
jest.mock('../../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => true }));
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
/** A weigh-in of 79.3 kg (174.8 lb) and 4,321 steps, on the server five minutes ago. */
const fiveMinutesAgo = () => readings.push(
  { metric: 'BODY_WEIGHT_KG', at: Date.now() - 5 * 60_000, value: 79.3 }, { metric: 'STEPS', at: Date.now() - 5 * 60_000, value: 4321 });
let app: Array<(s: AppStateStatus) => void> = [];
const foreground = () => act(async () => { app.slice().forEach((f) => f('active')); });

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();
const nav = createNavigationContainerRef<Record<string, object | undefined>>();
const WEIGHT = { metric: 'BODY_WEIGHT_KG', bucket: 'HEALTH_FITNESS' };
const PAGES: Array<[name: string, route: string, params: object | undefined, shown: RegExp]> = [
  ['Weight', 'WearableMetricDetail', WEIGHT, /174\.8 lb/],
  ['Steps', 'WearableMetricDetail', { metric: 'STEPS', bucket: 'HEALTH_FITNESS' }, /4,321 steps/],
  ['the Fitness tab', 'Fitness', undefined, /174\.8 lb/],
  ['the earlier Fitness page', 'Overview', undefined, /174\.8 lb/],
  ["the coach's view of a client", 'Coach', undefined, /174\.8 lb/],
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

describe.each([
  ['7:10', at(22, 7, 10)],
  ['7:59', at(22, 7, 59)],
  ['ten past midnight', at(22, 0, 10)],
])('at %s, five minutes after a weigh-in', (_time, now) => {
  beforeEach(() => { clock(now); fiveMinutesAgo(); });

  it.each(PAGES)('%s shows it', async (_name, route, params, shown) => {
    await open(route, params);
    expect(screen.queryAllByText(shown).length).toBeGreaterThan(0);
  });

  it('the Fitness tab and the page it opens name the same latest reading', async () => {
    await open('Fitness');
    expect(screen.getByText('174.8 lb')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Body'));
    await settled();
    expect(nav.getCurrentRoute()?.params).toEqual(WEIGHT);
    expect(screen.getByLabelText(`Latest reading, Dec ${new Date(now - 5 * 60_000).getUTCDate()}: 174.8 lb`)).toBeTruthy();
  });
});

// STEPS-WAIT-M: with a switch missing from the model above, the share sheet of Steps asked a real network for the coach's
// name, and settled() waited for it: red whenever the runner's look for that server took more than a second.
it.each(PAGES)('%s asks for the readings and nothing else', async (_name, route, params) => {
  const other = jest.spyOn(api, 'get').mockResolvedValue({ data: {} });
  await open(route, params);
  expect(asked()).toHaveLength(1);
  expect(other.mock.calls).toEqual([]);
});

it('the pages of one hour share one saved answer: the server is asked once', async () => {
  clock(at(22, 7, 10));
  await open('Fitness');
  await goTo('WearableMetricDetail', { metric: 'STEPS', bucket: 'HEALTH_FITNESS' });
  await goTo('Overview');
  await settled();
  expect(asked()).toEqual([`all to ${new Date(at(22, 8, 0)).toISOString()}`]);
});

describe('left open since 7:05, with a weigh-in at 8:05', () => {
  const at810 = () => { clock(at(22, 8, 10)); fiveMinutesAgo(); };

  it.each(PAGES)('%s has it when the client comes back to the tab at 8:10', async (_name, route, params, shown) => {
    await open(route, params);
    expect(screen.queryAllByText(shown)).toHaveLength(0);
    await awayAndBack(at810);
    await settled();
    expect(screen.queryAllByText(shown).length).toBeGreaterThan(0);
    expect(asked()).toHaveLength(2);
  });

  it.each(PAGES)('%s has it when the app comes to the front at 8:10', async (_name, route, params, shown) => {
    await open(route, params);
    at810();
    await foreground();
    await settled();
    expect(screen.queryAllByText(shown).length).toBeGreaterThan(0);
  });

  it.each(PAGES.slice(2))('%s has it after a pull to refresh at 8:10, with one question', async (_name, route, params, shown) => {
    await open(route, params);
    at810();
    await pull();
    await settled();
    expect(screen.queryAllByText(shown).length).toBeGreaterThan(0);
    expect(asked()).toHaveLength(2);
  });

  it('the tab under the page it opened has it too, and the two pages ask once more between them', async () => {
    await open('Fitness');
    await goTo('WearableMetricDetail', { metric: 'STEPS', bucket: 'HEALTH_FITNESS' });
    at810();
    await foreground();
    await settled();
    await act(async () => nav.goBack());
    await settled();
    expect(screen.getByText('174.8 lb')).toBeTruthy();
    expect(asked()).toHaveLength(2);
  });

  it('a page read a minute ago asks again too when the hour has turned: opened at 7:59, weighed in at 8:00', async () => {
    clock(at(22, 7, 59));
    await open('WearableMetricDetail', WEIGHT);
    await awayAndBack(() => { clock(at(22, 8, 0) + 20_000); readings.push({ metric: 'BODY_WEIGHT_KG', at: at(22, 8, 0) + 5_000, value: 79.3 }); });
    await settled();
    expect(screen.queryAllByText(/174\.8 lb/).length).toBeGreaterThan(0);
  });

  it('in the same minute a return asks nothing, and a pull asks again', async () => {
    await open('Fitness');
    await awayAndBack(() => clock(at(22, 7, 5) + 50_000));
    await foreground();
    await settled();
    expect(asked()).toHaveLength(1);
    fiveMinutesAgo();
    await pull();
    await settled();
    expect(screen.getByText('174.8 lb')).toBeTruthy();
    expect(new Set(asked()).size).toBe(1);
  });

  it.each(PAGES)('%s keeps what it showed until the new answer is there, and when none comes', async (_name, route, params, shown) => {
    const before = /178\.8 lb|1,009 steps/;
    let go = () => {};
    await open(route, params);
    expect(screen.queryAllByText(before).length).toBeGreaterThan(0);
    hold = new Promise((r) => { go = r; });
    await awayAndBack(at810);
    expect(client.isFetching()).toBeGreaterThan(0);
    expect(screen.queryAllByText(before).length).toBeGreaterThan(0);
    down = true;
    await act(async () => go());
    await settled();
    expect(screen.queryAllByText(before).length).toBeGreaterThan(0);
    expect(screen.queryAllByText(shown)).toHaveLength(0);
  });
});

// SMALL-TRUTHS-3-M, 5: a return inside the hour asks again for an answer that failed or is older than a minute.
describe('inside one hour', () => {
  it.each(PAGES)('%s, open since 7:05, has the weigh-in of 7:25 when the person is back at 7:30', async (_name, route, params, shown) => {
    await open(route, params);
    await awayAndBack(() => { clock(at(22, 7, 30)); fiveMinutesAgo(); });
    await settled();
    expect(screen.queryAllByText(shown).length).toBeGreaterThan(0);
    expect(asked()).toHaveLength(2);
  });

  it.each(PAGES)('%s asked at 8:10 without a signal: back at 8:20 it has the weigh-in of 8:05', async (_name, route, params, shown) => {
    await open(route, params);
    down = true;
    await awayAndBack(() => { clock(at(22, 8, 10)); fiveMinutesAgo(); });
    await settled();
    down = false;
    await awayAndBack(() => clock(at(22, 8, 20)));
    await settled();
    expect(screen.queryAllByText(shown).length).toBeGreaterThan(0);
  });

  it('the Fitness tab, back from Weight, names the weight that Weight showed', async () => {
    await open('Fitness');
    clock(at(22, 7, 11));
    fiveMinutesAgo();
    await goTo('WearableMetricDetail', WEIGHT);
    await settled();
    expect(screen.queryAllByText(/174\.8 lb/).length).toBeGreaterThan(0);
    await act(async () => nav.goBack());
    await settled();
    expect(screen.queryAllByText(/174\.8 lb/).length).toBeGreaterThan(0);
  });

  it('returns ask once a minute and no more, and not while the answer is on its way', async () => {
    let go = () => {};
    await open('Fitness');
    for (let second = 10; second <= 300; second += 10) {
      await awayAndBack(() => clock(at(22, 7, 5) + second * 1000));
      await foreground();
      await settled();
    }
    expect(asked().length).toBeGreaterThan(1);
    expect(asked().length).toBeLessThanOrEqual(6); // the first, and one for each of the five minutes since
    mockAsk.mockClear();
    hold = new Promise((r) => { go = r; });
    await awayAndBack(() => clock(at(22, 7, 40)));
    await foreground();
    await awayAndBack(() => {});
    await act(async () => go());
    await settled();
    expect(asked()).toHaveLength(1);
  });

  it.each(PAGES)('%s could not be read at 7:58: Try again at 8:07 asks for the hour that is now', async (_name, route, params, shown) => {
    down = true;
    clock(at(22, 7, 58));
    await open(route, params);
    down = false;
    clock(at(22, 8, 7));
    fiveMinutesAgo();
    await fireEvent.press(screen.getAllByText('Try again')[0]);
    await settled();
    expect(screen.queryAllByText(shown).length).toBeGreaterThan(0);
  });
});

describe('Weight, left open since ten to midnight', () => {
  /** The days the chart writes: "Dec 12" as a text of its own. The page's own days stand in a line ("Sat, Dec 12"). */
  const days = () => (JSON.stringify(screen.toJSON()).match(/"(Nov|Dec) \d+"/g) ?? []).map((d) => d.slice(1, -1));
  const line = () => screen.getByText(/^(Down|Up|Level).* from /);

  it('at ten past the chart, the line and the number are those of the new day; no day is called missed before it was read', async () => {
    readings = readings.filter((r) => r.at < at(20, 0, 0)); // the last weigh-in was on the 19th
    clock(at(21, 23, 50));
    let go = () => {};
    await open('WearableMetricDetail', WEIGHT);
    expect(days()).toContain('Dec 21');
    hold = new Promise((r) => { go = r; });
    await awayAndBack(() => clock(at(22, 0, 10)));
    // The answer on the page was read on the 21st: the 22nd may have a weigh-in that is not here yet.
    expect(days()).toContain('Dec 21');
    expect(screen.queryByText(/^No weigh-ins since/)).toBeNull();
    await act(async () => go());
    await settled();
    expect(days()).toContain('Dec 22');
    expect(days()).not.toContain('Dec 21');
    expect(screen.getByText('No weigh-ins since Dec 19. Your trend is kept where it was.')).toBeTruthy();
  });

  it('in Month and in Week the line starts on the first day the chart draws', async () => {
    readings = Array.from({ length: 34 }, (_, i): Reading => ({ metric: 'BODY_WEIGHT_KG', at: at(21 - i, 12, 0), value: 80 + i / 10 }));
    clock(at(21, 23, 50));
    await open('WearableMetricDetail', WEIGHT);
    await awayAndBack(() => { clock(at(22, 0, 10)); fiveMinutesAgo(); });
    await settled();
    const last = new Date(Date.now() - 5 * 60_000).getUTCDate(); // the server's day of the weigh-in at five past midnight
    const shown = () => days()[0];
    expect(line()).toHaveTextContent(new RegExp(`from ${shown()} to Dec ${last}$`));
    await fireEvent.press(screen.getByRole('tab', { name: 'Week' }));
    expect(line()).toHaveTextContent(new RegExp(`from ${shown()} to Dec ${last}$`));
  });
});
