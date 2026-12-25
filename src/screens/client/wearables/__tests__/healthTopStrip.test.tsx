/**
 * HEALTH-C-M, fix round 1 (B1): the green reaches the very top of the phone on every page of Health. Steps and Workout
 * time are opened from Health and sleep on the same route as Weight, so the strip behind the clock keeps its colour on
 * the way in, in every state of the page, and on the way back. Real navigator and the app's own strip.
 *
 * The first two blocks come from the two reviews of round 1 (btest/LO-1142-r1 at 6e136c18, btest/LS-1142-r1 at 52591b96).
 */
import React, { Profiler } from 'react';
import { StyleSheet, Text } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

const mockSamples = jest.fn();
jest.mock('../../../../hooks/useWearableSamples', () => ({ ...jest.requireActual('../../../../hooks/useWearableSamples'), useWearableSamples: (o: unknown) => mockSamples(o) }));
jest.mock('../../../../hooks/useWearableConnections', () => ({
  useWearableConnections: () => ({ data: [] }),
  useInvalidateWearableConnections: () => jest.fn(),
}));
let mockOnline = true;
jest.mock('../../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => mockOnline }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u1' }) }));
jest.mock('../components/useReduceMotion', () => ({ useReduceMotion: () => true }));

import MetricDetailScreen from '../MetricDetailScreen';
import WearablesShell from '../WearablesShell';
import { featureFlags } from '../../../../config/featureFlags';
import { StatusBarBand } from '../../../../components/StatusBarBand';
import { lightTokens } from '../../../../theme/tokens';

const GREEN = lightTokens.surface.masthead;
const Stack = createNativeStackNavigator();
const nav = createNavigationContainerRef<Record<string, object | undefined>>();
const flat = (n: unknown) => (StyleSheet.flatten((n as { props: { style?: unknown } }).props.style as never) ?? {}) as Record<string, unknown>;
const strip = () => flat(screen.getByTestId('status-bar-band')).backgroundColor;
/** The strip's colour after every single drawing of it. */
let seen: unknown[] = [];
let watching = false;

const read = (over: object = {}) => ({
  data: undefined, isLoading: false, isError: false, error: null, isRefetching: false, dataUpdatedAt: Date.now(), refetch: jest.fn(() => Promise.resolve({})), ...over,
});
const day = (metric: string, value: number) => {
  const at = new Date(Date.now() - 3600000).toISOString();
  return { series: [{ metric, unit: '', provider_used: 'APPLE_HEALTHKIT', sample_count: 1, samples: [{ provider: 'APPLE_HEALTHKIT', value, start_at: at, end_at: at }] }] };
};

async function app() {
  await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } }}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <NavigationContainer ref={nav}>
          <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="Before">{() => <Text>Before</Text>}</Stack.Screen>
            <Stack.Screen name="Health" component={WearablesShell} />
            <Stack.Screen name="Metric" component={MetricDetailScreen} />
          </Stack.Navigator>
        </NavigationContainer>
      </QueryClientProvider>
      <Profiler id="strip" onRender={() => { if (watching) seen.push(strip()); }}><StatusBarBand /></Profiler>
    </SafeAreaProvider>,
  );
}
const go = (name: string, params?: object) => act(async () => { nav.navigate(name, params); });

const flags = featureFlags as { healthPages: boolean };
const was = flags.healthPages;
beforeEach(() => { flags.healthPages = true; mockOnline = true; seen = []; watching = false; });
afterEach(() => { flags.healthPages = was; });

it.each([['Weight', 'BODY_WEIGHT_KG'], ['Steps', 'STEPS'], ['Workout time', 'WORKOUT_DURATION_MIN']])('from Health and sleep to %s the top strip stays green', async (_name, metric) => {
  mockSamples.mockReturnValue(read({ data: day(metric, 4000) }));
  await app();
  await go('Health', { bucket: 'recovery' });
  expect(strip()).toBe(GREEN);
  await go('Metric', { metric, bucket: 'HEALTH_FITNESS' });
  expect(strip()).toBe(GREEN);
});

it.each(['BODY_WEIGHT_KG', 'STEPS', 'WORKOUT_DURATION_MIN'])('%s: the green top reaches the very top of the phone', async (metric) => {
  mockSamples.mockReturnValue(read({ data: day(metric, 80) }));
  await app();
  await go('Metric', { metric, bucket: 'HEALTH_FITNESS' });
  expect(screen.getByTestId(metric === 'BODY_WEIGHT_KG' ? 'metric-detail' : 'metric-detail-v2')).toBeTruthy();
  expect(strip()).toBe(GREEN);
});

describe.each(['STEPS', 'WORKOUT_DURATION_MIN'])('%s', (metric) => {
  it.each([
    ['with days', {}, true],
    ['with no sample yet', { data: { series: [] } }, true],
    ['while it loads', { data: undefined, isLoading: true }, true],
    ['when it did not load', { data: undefined, isError: true, error: new Error('x') }, true],
    ['with saved days and no signal', { isError: true }, false],
  ])('%s: green at rest, scrolled and pulled down; it goes back on leaving Health', async (_name, over, online) => {
    mockOnline = online;
    mockSamples.mockReturnValue(read({ data: day(metric, 4000), ...over }));
    await app();
    await go('Metric', { metric, bucket: 'HEALTH_FITNESS' });
    expect(strip()).toBe(GREEN);
    // The page under the strip: green from the top edge down, and more green above it when it is pulled.
    const title = screen.getByRole('header', { name: metric === 'STEPS' ? 'Steps' : 'Workout duration' });
    const masthead = title.parent;
    expect(flat(masthead)).toMatchObject({ backgroundColor: GREEN });
    expect(Number(flat(masthead).paddingTop)).toBeGreaterThanOrEqual(47);
    const above = (masthead?.children ?? []).map(flat).find((s) => s.top === -1000);
    expect(above).toMatchObject({ backgroundColor: GREEN, height: 1000, left: 0, right: 0 });
    let scroller = masthead;
    while (scroller && !('onScroll' in scroller.props) && !/ScrollView/.test(String(scroller.type))) scroller = scroller.parent;
    for (const y of [600, -80, 0]) {
      await fireEvent.scroll(scroller!, { nativeEvent: { contentOffset: { x: 0, y }, contentSize: { width: 390, height: 1400 }, layoutMeasurement: { width: 390, height: 844 } } });
      expect(strip()).toBe(GREEN);
    }
    await act(async () => { nav.goBack(); });
    expect(strip()).toBe(lightTokens.bgPrimary);
  });

  it('Health and sleep, the page, Back, three times: the strip is never drawn in another colour on the way', async () => {
    mockSamples.mockReturnValue(read({ data: day(metric, 4000) }));
    await app();
    await go('Health', { bucket: 'recovery' });
    watching = true;
    for (let i = 0; i < 3; i += 1) {
      await go('Metric', { metric, bucket: 'HEALTH_FITNESS' });
      await fireEvent.press(screen.getByTestId('metric-detail-back'));
      expect(screen.queryByTestId('metric-detail-v2')).toBeNull();
      expect(strip()).toBe(GREEN);
    }
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.filter((c) => c !== GREEN)).toEqual([]);
  });
});
