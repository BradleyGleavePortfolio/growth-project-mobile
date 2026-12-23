/**
 * @jest-environment ./src/__tests__/helpers/lsWorkoutPacific187.cjs
 *
 * LS-1142-r2 C1: weighed in the evening in Los Angeles, the server files the reading under the next day (as on main). The
 * chart then ends on that day and its Week starts seven days before it; the line under the number must name the same week.
 */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';

const mockSamples = jest.fn();
jest.mock('../../../../hooks/useWearableSamples', () => ({ useWearableSamples: (o: unknown) => mockSamples(o) }));
jest.mock('../../../../hooks/useWearablePreference', () => ({
  useWearablePreference: () => ({ mutate: jest.fn(), isPending: false }),
  useOptimisticPreferredProvider: () => null,
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true }),
  useRoute: () => ({ params: { metric: 'BODY_WEIGHT_KG', bucket: 'HEALTH_FITNESS' } }),
}));
jest.mock('../components/useReduceMotion', () => ({ useReduceMotion: () => true }));

import MetricDetailScreen from '../MetricDetailScreen';

const HOUR = 3600000;
const DAY = 24 * HOUR;
/** Weigh-ins at 7 in the morning in Los Angeles, on the days given as UTC midnights; the server's day buckets. */
const weighIns = (days: number[], value: (i: number) => number = () => 82) => ({
  data: {
    series: [{
      metric: 'BODY_WEIGHT_KG', unit: 'kg', provider_used: 'APPLE_HEALTHKIT', sample_count: days.length,
      samples: days.map((d, i) => ({ provider: 'APPLE_HEALTHKIT', value: value(i), start_at: new Date(d + 15 * HOUR).toISOString(), end_at: new Date(d + 15 * HOUR).toISOString() })),
      buckets: days.map((d, i) => ({ bucket_start: new Date(d).toISOString(), bucket_end: new Date(d + DAY).toISOString(), agg: value(i), count: 1 })),
    }],
  },
  isLoading: false, isError: false, error: null, refetch: jest.fn(),
});
/** Ten mornings, the last one `ago` days before Tuesday 22 December. */
const tenDays = (ago: number) => Array.from({ length: 10 }, (_, i) => Date.UTC(2026, 11, 22) - (9 - i + ago) * DAY);
/** The dates the chart writes ("Dec 22"); the page's own dates read day first. */
const dates = (month = 'Dec') => [...new Set(JSON.stringify(screen.toJSON()).match(new RegExp(`\\b${month} \\d+`, 'g')) ?? [])];
const clock = (at: number) => jest.useFakeTimers({
  now: at,
  doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'queueMicrotask', 'nextTick', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame'],
});
afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });


it('Week after an evening weigh-in: the change under the number and the chart start on the same day', async () => {
  clock(Date.UTC(2026, 11, 23, 3)); // seven in the evening on 22 December
  mockSamples.mockReturnValue(weighIns([...tenDays(1), Date.UTC(2026, 11, 23)], (i) => 83 - i * 0.3));
  await render(<MetricDetailScreen />);
  await fireEvent.press(screen.getByRole('tab', { name: 'Week' }));
  const [start] = dates();
  expect(screen.getByText(/^Down .+ from/)).toHaveTextContent(new RegExp(`from ${start.replace('Dec ', '')} Dec to 23 Dec$`));
});
