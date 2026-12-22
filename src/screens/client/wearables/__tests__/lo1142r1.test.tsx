/**
 * LO round 1 on #1142 (btest, never merge).
 *
 * B1. Health and sleep now paints its green to the very top of the phone, and so do Weight and Resting heart rate. The
 * Steps page, one tap away and opened by the same MetricDetailScreen, does not: the top strip turns from green to sand
 * (dark signs) on the way in and back to green on the way out.
 *
 * B2. The Recovery tab's Breathing card asks for Style C. On a night below 90 percent its number and its warning line stay
 * amber (#C99A52) on the new white card: 2.5 to 1. The job's rule is "gold never as text on light", safety alerts are the
 * deep gold #6B4F1A (#197-E3), and words need 4.5 to 1.
 */
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

const mockSamples = jest.fn();
jest.mock('../../../../hooks/useWearableSamples', () => ({ useWearableSamples: (o: unknown) => mockSamples(o) }));
jest.mock('../../../../hooks/useWearableConnections', () => ({
  useWearableConnections: () => ({ data: [] }),
  useInvalidateWearableConnections: () => jest.fn(),
}));
jest.mock('../components/useReduceMotion', () => ({ useReduceMotion: () => true }));

import MetricDetailScreen from '../MetricDetailScreen';
import SleepRecoveryScreen from '../SleepRecoveryScreen';
import WearablesShell from '../WearablesShell';
import { StatusBarBand } from '../../../../components/StatusBarBand';
import { featureFlags } from '../../../../config/featureFlags';
import { lightTokens } from '../../../../theme/tokens';

type Host = { props: Record<string, unknown>; parent?: Host | null };
const flat = (n: unknown) => (StyleSheet.flatten((n as Host).props.style as never) ?? {}) as Record<string, unknown>;
const ground = (n: unknown): string => {
  for (let at = n as Host | null | undefined; at; at = at.parent) if (flat(at).backgroundColor) return String(flat(at).backgroundColor);
  return '';
};
const light = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [x, y] = [light(a), light(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

const Stack = createNativeStackNavigator();
const night = { start_at: '2026-05-01T22:00:00Z', end_at: '2026-05-02T06:00:00Z', provider: 'APPLE_HEALTHKIT' };
const one = (metric: string, value: number) => ({ metric, unit: '', provider_used: 'APPLE_HEALTHKIT', sample_count: 1, samples: [{ ...night, value }] });
const read = (series: unknown[]) => ({
  data: { series }, isLoading: false, isError: false, error: null, isRefetching: false, dataUpdatedAt: 0, refetch: jest.fn(() => Promise.resolve({})),
});

describe('B1: the green reaches the very top on every page of Health', () => {
  const flags = featureFlags as { healthPages: boolean };
  const was = flags.healthPages;
  beforeEach(() => { flags.healthPages = true; });
  afterEach(() => { flags.healthPages = was; });

  it.each([['Weight', 'BODY_WEIGHT_KG'], ['Steps', 'STEPS'], ['Workout time', 'WORKOUT_DURATION_MIN']])('from Health and sleep to %s the top strip stays green', async (_name, metric) => {
    mockSamples.mockReturnValue(read([one(metric, 4000)]));
    const nav = createNavigationContainerRef<Record<string, object | undefined>>();
    await render(
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } }}>
        <QueryClientProvider client={new QueryClient()}>
          <NavigationContainer ref={nav}>
            <Stack.Navigator screenOptions={{ headerShown: false }}>
              <Stack.Screen name="Before">{() => <Text>Before</Text>}</Stack.Screen>
              <Stack.Screen name="Health" component={WearablesShell} />
              <Stack.Screen name="Metric" component={MetricDetailScreen} />
            </Stack.Navigator>
          </NavigationContainer>
        </QueryClientProvider>
        <StatusBarBand />
      </SafeAreaProvider>,
    );
    const strip = () => flat(screen.getByTestId('status-bar-band')).backgroundColor;
    await act(async () => { nav.navigate('Health', { bucket: 'recovery' }); });
    expect(strip()).toBe(lightTokens.surface.masthead);
    await act(async () => { nav.navigate('Metric', { metric, bucket: 'HEALTH_FITNESS' }); });
    expect(strip()).toBe(lightTokens.surface.masthead);
  });
});

describe('B2: a night below 90 percent on the white Breathing card', () => {
  it.each(['respiration-spo2', 'respiration-attention'])('%s reads at 4.5 to 1', async (id) => {
    mockSamples.mockReturnValue(read([one('RESPIRATORY_RATE_BRPM', 14.6), one('SPO2_PCT', 88)]));
    await render(
      <NavigationContainer><Stack.Navigator><Stack.Screen name="Health" component={SleepRecoveryScreen as React.ComponentType} /></Stack.Navigator></NavigationContainer>,
    );
    await fireEvent.press(screen.getByTestId('sleep-recovery-more-toggle'));
    const words = screen.getByTestId(id);
    expect(contrast(String(flat(words).color), ground(words))).toBeGreaterThanOrEqual(4.5);
  });
});
