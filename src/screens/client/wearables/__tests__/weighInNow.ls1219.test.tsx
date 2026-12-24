/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/Los_Angeles"}
 *
 * LS lens, round 1 of growth-project-mobile#1219: moments when a fresh weigh-in could still be missing, or a page could ask
 * too often. The harness is that of weighInNow.test.tsx: the real pages, navigation and read; only the server is a model.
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
type Reading = { metric: 'BODY_WEIGHT_KG' | 'STEPS'; at: number; value: number; of?: string };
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
    const rows = readings.filter((r) => (r.of ?? p.clientId) === p.clientId && r.metric === metric && r.at < to && r.at > from && r.at <= Date.now()).sort((a, b) => a.at - b.at);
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
const Coach = ({ route }: { route: { params?: { id?: string } } }) => <CoachView clientId={route.params?.id ?? 'c1'} styles={{ sectionTitle: {} } as never} />;
let client: QueryClient;
const open = async (route: string, params?: object) => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const You = () => (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Fitness" component={FitnessTab} />
      <Stack.Screen name="Overview" component={FitnessOverview} />
      <Stack.Screen name="Coach" component={Coach as never} />
      <Stack.Screen name="SecondClient" component={Coach as never} />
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

/** Every question, one word each: the resting heart rate is a question of its own. */
const questions = () => mockAsk.mock.calls.map(([p]) => `${p.metric ?? 'all'} to ${new Date(p.to).getHours()}:00`);
const back = () => act(async () => nav.goBack());
const STEPS_PAGE = { metric: 'STEPS', bucket: 'HEALTH_FITNESS' };
const weighIn = (when: number, value = 79.3) => { readings.push({ metric: 'BODY_WEIGHT_KG', at: when, value }, { metric: 'STEPS', at: when, value: 4321 }); };

describe('how many questions reach the server', () => {
  it('tab, Weight, back, Steps, back within one hour: four', async () => {
    await open('Fitness');
    clock(at(22, 7, 7)); await goTo('WearableMetricDetail', WEIGHT); await settled();
    clock(at(22, 7, 8)); await back(); await settled();
    clock(at(22, 7, 9)); await goTo('WearableMetricDetail', STEPS_PAGE); await settled();
    clock(at(22, 7, 11)); await back(); await settled();
    for (let i = 0; i < 5; i += 1) { clock(at(22, 7, 20 + i)); await foreground(); await awayAndBack(() => {}); await settled(); }
    expect(questions()).toEqual(['all to 8:00', 'RESTING_HEART_RATE_BPM to 8:00', 'BODY_WEIGHT_KG to 8:00', 'all to 8:00']);
  });

  it('the same walk over the turn of the hour: six', async () => {
    clock(at(22, 7, 57)); await open('Fitness');
    clock(at(22, 7, 59)); await goTo('WearableMetricDetail', WEIGHT); await settled();
    clock(at(22, 8, 1)); await back(); await settled();
    clock(at(22, 8, 3)); await goTo('WearableMetricDetail', STEPS_PAGE); await settled();
    clock(at(22, 8, 5)); await back(); await settled();
    expect(questions()).toEqual(['all to 8:00', 'RESTING_HEART_RATE_BPM to 8:00', 'BODY_WEIGHT_KG to 8:00',
      'all to 9:00', 'RESTING_HEART_RATE_BPM to 9:00', 'all to 9:00']);
  });

  it('the app to the front and the tab opened in one moment (a tap on a notice): each question once', async () => {
    await open('Fitness');
    await goTo('Chat');
    clock(at(22, 8, 10));
    await act(async () => { app.slice().forEach((f) => f('active')); nav.navigate('You'); app.slice().forEach((f) => f('active')); });
    await settled();
    expect(questions().slice(2)).toEqual(['all to 9:00', 'RESTING_HEART_RATE_BPM to 9:00']);
  });

  it('Steps opened after the turn and left while its answer is on the way: one question, and the tab gets the answer', async () => {
    let go = () => {};
    await open('Fitness');
    clock(at(22, 8, 10)); weighIn(at(22, 8, 5));
    hold = new Promise((r) => { go = r; });
    await goTo('WearableMetricDetail', STEPS_PAGE);
    await back();
    await act(async () => go());
    await settled();
    expect(screen.queryAllByText(/79\.3 kg/).length).toBeGreaterThan(0);
    expect(questions().slice(2)).toEqual(['all to 9:00', 'RESTING_HEART_RATE_BPM to 9:00']);
  });
});

describe('the clock of the phone', () => {
  const utc = (s: string) => Date.parse(s);
  const autumn = () => { readings = [{ metric: 'BODY_WEIGHT_KG', at: utc('2026-10-30T15:00:00Z'), value: 82 }, { metric: 'STEPS', at: utc('2026-10-30T15:00:00Z'), value: 1000 }]; };

  // 1 November 2026: 1:00 to 2:00 comes twice in Los Angeles, at 8:00Z and at 9:00Z.
  it.each(PAGES)('%s shows a weigh-in of five minutes ago in the hour that comes twice', async (_name, route, params, shown) => {
    autumn(); weighIn(utc('2026-11-01T09:20:00Z'));
    clock(utc('2026-11-01T09:25:00Z'));
    await open(route, params);
    expect(screen.queryAllByText(shown).length).toBeGreaterThan(0);
  });

  it('left open from the first 1:50 to the second 1:10, Weight has the weigh-in of 1:05', async () => {
    autumn(); clock(utc('2026-11-01T08:50:00Z'));
    await open('WearableMetricDetail', WEIGHT);
    await awayAndBack(() => { clock(utc('2026-11-01T09:10:00Z')); weighIn(utc('2026-11-01T09:05:00Z')); });
    await settled();
    expect(screen.queryAllByText(/79\.3 kg/).length).toBeGreaterThan(0);
  });

  it('left open over the hour that does not come (8 March), Weight has the weigh-in of 3:05', async () => {
    readings = [{ metric: 'BODY_WEIGHT_KG', at: utc('2026-03-06T15:00:00Z'), value: 82 }];
    clock(utc('2026-03-08T09:50:00Z'));
    await open('WearableMetricDetail', WEIGHT);
    await awayAndBack(() => { clock(utc('2026-03-08T10:10:00Z')); weighIn(utc('2026-03-08T10:05:00Z')); });
    await settled();
    expect(screen.queryAllByText(/79\.3 kg/).length).toBeGreaterThan(0);
  });

  it('set back from 8:10 to 7:50 while open, the page follows', async () => {
    clock(at(22, 8, 10));
    await open('WearableMetricDetail', WEIGHT);
    await awayAndBack(() => { clock(at(22, 7, 50)); weighIn(at(22, 7, 45)); });
    await settled();
    expect(screen.queryAllByText(/79\.3 kg/).length).toBeGreaterThan(0);
  });
});

describe('no signal at the turn of the hour', () => {
  const failAt810 = async (route: string, params?: object) => {
    await open(route, params);
    down = true;
    await awayAndBack(() => { clock(at(22, 8, 10)); weighIn(at(22, 8, 5)); });
    await settled();
    down = false;
    clock(at(22, 8, 20));
  };

  it.each(PAGES)('%s asked at 8:10 without an answer: back at 8:20 with signal it has the weigh-in of 8:05', async (_name, route, params, shown) => {
    await failAt810(route, params);
    await awayAndBack(() => {});
    await foreground();
    await settled();
    expect(screen.queryAllByText(shown).length).toBeGreaterThan(0);
  });

  it('Weight closed and opened again at 8:20 has it', async () => {
    await open('Fitness');
    await goTo('WearableMetricDetail', WEIGHT); await settled();
    down = true; await awayAndBack(() => { clock(at(22, 8, 10)); weighIn(at(22, 8, 5)); }); await settled();
    down = false; clock(at(22, 8, 20));
    await back(); await settled();
    await goTo('WearableMetricDetail', WEIGHT); await settled();
    expect(screen.queryAllByText(/79\.3 kg/).length).toBeGreaterThan(0);
  });

  it.each(PAGES)('%s could not be read at 7:58: Try again at 8:02 has the weigh-in of 8:01', async (_name, route, params, shown) => {
    down = true; clock(at(22, 7, 58));
    await open(route, params);
    down = false; clock(at(22, 8, 2)); weighIn(at(22, 8, 1));
    await fireEvent.press(screen.getAllByText('Try again')[0]);
    await settled();
    expect(screen.queryAllByText(shown).length).toBeGreaterThan(0);
  });
});

it('one hour: the tab opened at 7:05, weighed in at 7:06, Weight opened at 7:10: back on the tab both name the same weight', async () => {
  await open('Fitness');
  clock(at(22, 7, 10)); weighIn(at(22, 7, 6));
  await goTo('WearableMetricDetail', WEIGHT); await settled();
  const page = screen.getByLabelText(/^Latest reading/).props.accessibilityLabel.match(/[\d.]+ kg/)![0];
  await back(); await settled();
  expect(screen.queryAllByText(page).length).toBeGreaterThan(0);
});

describe('two people', () => {
  it('two clients of one coach, both open over the turn: each page keeps and gets its own numbers', async () => {
    let go = () => {};
    readings = [{ metric: 'BODY_WEIGHT_KG', at: at(21, 7, 0), value: 81.1, of: 'c1' }, { metric: 'BODY_WEIGHT_KG', at: at(21, 7, 0), value: 64.2, of: 'c2' }];
    await open('Coach', { id: 'c1' });
    await goTo('SecondClient', { id: 'c2' }); await settled();
    hold = new Promise((r) => { go = r; });
    clock(at(22, 8, 10)); readings.push({ metric: 'BODY_WEIGHT_KG', at: at(22, 8, 5), value: 63.9, of: 'c2' }, { metric: 'BODY_WEIGHT_KG', at: at(22, 8, 5), value: 80.8, of: 'c1' });
    await foreground();
    const kept = client.getQueriesData({ queryKey: ['wearables', 'samples'] }).map(([key, data]) => [(key[2] as { clientId: string }).clientId, JSON.stringify(data)] as const);
    for (const [of, data] of kept.filter(([, d]) => d?.includes('kg'))) expect(data.includes(of === 'c1' ? '64.2' : '81.1')).toBe(false);
    await act(async () => go()); await settled();
    expect(screen.queryAllByText('63.9 kg').length).toBeGreaterThan(0);
    await back(); await settled();
    expect(screen.queryAllByText('80.8 kg').length).toBeGreaterThan(0);
    expect(screen.queryAllByText('63.9 kg')).toHaveLength(0);
  });

  it('after a sign out the numbers of the person before are not carried into the new hour', async () => {
    let go = () => {};
    await open('Fitness');
    client.clear();
    readings = [];
    hold = new Promise((r) => { go = r; });
    clock(at(22, 8, 10));
    await foreground();
    expect(JSON.stringify(client.getQueriesData({ queryKey: ['wearables', 'samples'] }))).not.toContain('81.1');
    expect(screen.queryAllByText(/81\.1 kg/)).toHaveLength(0);
    await act(async () => go()); await settled();
  });
});
