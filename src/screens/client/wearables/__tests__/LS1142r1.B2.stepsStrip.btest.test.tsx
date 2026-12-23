/**
 * LS-1142 round 1, B2. Health and sleep is now green to the very top of the phone; Steps and Workout duration, one tap
 * away on the same route as Body weight, still leave the app's cream strip (and dark clock) over their green top. So the
 * strip goes green, cream, green on every visit. On main it stayed the same on both pages. Real navigator and the app's own band.
 */
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { act, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

const mockSamples = jest.fn();
jest.mock('../../../../hooks/useWearableSamples', () => ({ ...jest.requireActual('../../../../hooks/useWearableSamples'), useWearableSamples: (o: unknown) => mockSamples(o) }));
jest.mock('../../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => true }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u1' }) }));
jest.mock('../components/useReduceMotion', () => ({ useReduceMotion: () => true }));

import MetricDetailScreen from '../MetricDetailScreen';
import { featureFlags } from '../../../../config/featureFlags';
import { StatusBarBand } from '../../../../components/StatusBarBand';
import { lightTokens } from '../../../../theme/tokens';

const GREEN = lightTokens.surface.masthead;
const Before = () => <Text>Before</Text>;
const Stack = createNativeStackNavigator();
const nav = createNavigationContainerRef<Record<string, object | undefined>>();
const band = () => (StyleSheet.flatten(screen.getByTestId('status-bar-band').props.style as never) as { backgroundColor?: string }).backgroundColor;
const flags = featureFlags as { healthPages: boolean };
const was = flags.healthPages;
beforeEach(() => { flags.healthPages = true; });
afterEach(() => { flags.healthPages = was; });

it.each(['BODY_WEIGHT_KG', 'STEPS', 'WORKOUT_DURATION_MIN'])('%s: the green top reaches the very top of the phone', async (metric) => {
  const at = new Date(Date.now() - 3600000).toISOString();
  mockSamples.mockReturnValue({
    data: { series: [{ metric, unit: '', provider_used: 'APPLE_HEALTHKIT', sample_count: 1, samples: [{ provider: 'APPLE_HEALTHKIT', value: 80, start_at: at, end_at: at }] }] },
    isLoading: false, isError: false, error: null, isRefetching: false, dataUpdatedAt: Date.now(), refetch: jest.fn(),
  });
  await render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } }}>
        <NavigationContainer ref={nav}>
          <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="Before" component={Before} />
            <Stack.Screen name="Metric" component={MetricDetailScreen} />
          </Stack.Navigator>
        </NavigationContainer>
        <StatusBarBand />
      </SafeAreaProvider>
    </QueryClientProvider>,
  );
  await act(async () => { nav.navigate('Metric', { metric, bucket: 'HEALTH_FITNESS' }); });
  expect(screen.getByTestId(metric === 'BODY_WEIGHT_KG' ? 'metric-detail' : 'metric-detail-v2')).toBeTruthy();
  expect(band()).toBe(GREEN);
});
