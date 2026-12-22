/**
 * LO round 1 on #1142 (btest, never merge).
 *
 * B2. The weight chart on Health ends today, and today is the phone's day. It is told the clock (Date.now()) and cuts it
 * to a UTC day, so in the United States it ends tomorrow every evening: at 6:30 pm in Los Angeles on October 14 the
 * scale ends at "Oct 15", under the page's own "Latest reading, 14 Oct". The Progress page hands the same chart the
 * phone's day (ProgressV2: P.dayX(today)).
 */
import React from 'react';
import { render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

const mockSamples = jest.fn();
jest.mock('../../../../hooks/useWearableSamples', () => ({ useWearableSamples: (o: unknown) => mockSamples(o) }));
jest.mock('../components/useReduceMotion', () => ({ useReduceMotion: () => true }));

import MetricDetailScreen from '../MetricDetailScreen';

const Stack = createNativeStackNavigator();
const DAY = 86_400_000;
const PACIFIC = -7 * 3_600_000;
const bucket = (day: number, agg: number) => {
  const at = Date.UTC(2026, 9, day);
  return { bucket_start: new Date(at).toISOString(), bucket_end: new Date(at + DAY).toISOString(), agg, count: 1 };
};
const sample = (day: number, value: number) => {
  const at = new Date(Date.UTC(2026, 9, day, 14)).toISOString();
  return { provider: 'APPLE_HEALTHKIT', value, start_at: at, end_at: at };
};

/** The phone's clock and day in Los Angeles, whatever the machine's own zone is. */
function phoneAt(iso: string) {
  jest.useFakeTimers({
    now: Date.parse(iso),
    doNotFake: ['nextTick', 'setImmediate', 'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout',
      'queueMicrotask', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback', 'performance', 'hrtime'],
  });
  const local = (d: Date) => new Date(d.getTime() + PACIFIC);
  jest.spyOn(Date.prototype, 'getFullYear').mockImplementation(function (this: Date) { return local(this).getUTCFullYear(); });
  jest.spyOn(Date.prototype, 'getMonth').mockImplementation(function (this: Date) { return local(this).getUTCMonth(); });
  jest.spyOn(Date.prototype, 'getDate').mockImplementation(function (this: Date) { return local(this).getUTCDate(); });
  jest.spyOn(Date.prototype, 'getTimezoneOffset').mockImplementation(() => 420);
  const Native = Intl.DateTimeFormat;
  jest.spyOn(Intl, 'DateTimeFormat').mockImplementation(((l?: string, o?: Intl.DateTimeFormatOptions) =>
    new Native(l, { ...o, timeZone: o?.timeZone ?? 'America/Los_Angeles' })) as never);
}

afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });

it.each([
  ['noon', '2026-10-14T19:00:00Z'],
  ['half past six in the evening', '2026-10-15T01:30:00Z'],
])('Weight on Health, Los Angeles, October 14, %s: the scale ends on October 14', async (_name, iso) => {
  phoneAt(iso);
  const days: Array<[number, number]> = [[2, 81.2], [6, 80.9], [9, 80.6], [12, 80.2], [14, 79.5]];
  mockSamples.mockReturnValue({
    data: { series: [{ metric: 'BODY_WEIGHT_KG', unit: 'kg', provider_used: 'APPLE_HEALTHKIT', sample_count: days.length,
      samples: days.map(([d, v]) => sample(d, v)), buckets: days.map(([d, v]) => bucket(d, v)) }] },
    isLoading: false, isError: false, error: null, isRefetching: false, refetch: jest.fn(),
  });
  const view = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } }}>
      <NavigationContainer>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="Metric" component={MetricDetailScreen} initialParams={{ metric: 'BODY_WEIGHT_KG', bucket: 'HEALTH_FITNESS' }} />
        </Stack.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>,
  );
  expect(screen.getByText('Latest reading, 14 Oct')).toBeTruthy();
  // The scale's own words are drawn in the picture, so they are read from the tree.
  const drawn = [...new Set(JSON.stringify(view.toJSON()).match(/Oct \d+/g) ?? [])];
  expect(drawn).toEqual(['Oct 2', 'Oct 14']);
});
