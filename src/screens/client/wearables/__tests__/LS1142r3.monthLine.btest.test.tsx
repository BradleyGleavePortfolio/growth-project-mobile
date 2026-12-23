/**
 * @jest-environment ./src/__tests__/helpers/lsWorkoutPacific187.cjs
 *
 * B-TEST, LS round 3 of growth-project-mobile#1142 (C, v1.1). In Month the change under the weight starts on a day the
 * chart does not show. The page reads 30 times 24 hours, which touches 31 calendar days; the chart draws the last 30 of
 * them, and the line is written from all that was read. Week was mended in fix round 2; Month has the same gap.
 */
import React from 'react';
import { render, screen } from '@testing-library/react-native';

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
/** The dates the chart writes ("Dec 22"); the page's own dates read day first. */
const dates = (month = 'Dec') => [...new Set(JSON.stringify(screen.toJSON()).match(new RegExp(`\\b${month} \\d+`, 'g')) ?? [])];
const clock = (at: number) => jest.useFakeTimers({
  now: at,
  doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'queueMicrotask', 'nextTick', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame'],
});
afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });

/** The first day the chart writes and the first day of the line, both as "23 Nov". */
const firstDays = () => {
  const chart = dates('Nov')[0].replace(/^Nov (\d+)$/, '$1 Nov');
  const line = /from (\d+ \w+) to/.exec(String(screen.getByText(/^(Down|Up|Level).* from /).props.children))![1];
  return { chart, line };
};
const mornings = Array.from({ length: 31 }, (_, i) => Date.UTC(2026, 11, 22) - (30 - i) * DAY);

it('Month, opened at six in the morning by a person who weighs in at seven every day: the line and the chart start on the same day', async () => {
  clock(Date.UTC(2026, 11, 22, 14));
  // Today's weigh-in is not there yet; the one of 22 November at seven is, for the read starts at six of that day.
  mockSamples.mockReturnValue(weighIns(mornings.slice(0, -1), (i) => 85 - i * 0.1));
  await render(<MetricDetailScreen />);
  expect((mockSamples.mock.calls[0][0] as { from: string }).from).toBe('2026-11-22T14:00:00.000Z');
  const { chart, line } = firstDays();
  expect(line).toBe(chart);
});

it('Month, after an evening weigh-in that the server files under the next day: the line and the chart start on the same day', async () => {
  clock(Date.UTC(2026, 11, 23, 3));
  mockSamples.mockReturnValue(weighIns([...mornings.slice(1), Date.UTC(2026, 11, 23)], (i) => 85 - i * 0.1));
  await render(<MetricDetailScreen />);
  const { chart, line } = firstDays();
  expect(line).toBe(chart);
});
