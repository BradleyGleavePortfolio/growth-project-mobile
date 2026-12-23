/**
 * @jest-environment ./src/__tests__/helpers/lsWorkoutPacific187.cjs
 *
 * LS-1142 round 1, B1. Body weight on Health now wears the Progress page's chart, but gives it the UTC clock
 * (MetricDetailScreen: through = Date.now()) where the Progress page gives it the person's own day
 * (ProgressV2: through = P.dayX(today)). From 4 in the afternoon in Los Angeles (7 in the evening in New York) the
 * chart runs one day past today: its last date is tomorrow, and a weigh-in of two days ago already counts as missed.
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

const DAY = 86400000;
/** Tuesday 22 December 2026, 19:00 in Los Angeles; 03:00 on the 23rd in UTC. */
const EVENING = Date.UTC(2026, 11, 23, 3);
/** One weigh-in a morning (07:00 in Los Angeles), the last one `ago` days before Tuesday the 22nd; server day buckets. */
const weighIns = (ago: number) => {
  const days = Array.from({ length: 10 }, (_, i) => Date.UTC(2026, 11, 22) - (9 - i + ago) * DAY);
  return {
    data: {
      series: [{
        metric: 'BODY_WEIGHT_KG', unit: 'kg', provider_used: 'APPLE_HEALTHKIT', sample_count: days.length,
        samples: days.map((d) => ({ provider: 'APPLE_HEALTHKIT', value: 82, start_at: new Date(d + 15 * 3600000).toISOString(), end_at: new Date(d + 15 * 3600000).toISOString() })),
        buckets: days.map((d) => ({ bucket_start: new Date(d).toISOString(), bucket_end: new Date(d + DAY).toISOString(), agg: 82, count: 1 })),
      }],
    },
    isLoading: false, isError: false, error: null, refetch: jest.fn(),
  };
};
/** The dates the chart writes ("Dec 22"); the page's own dates read day first. */
const dates = () => JSON.stringify(screen.toJSON()).match(/\bDec \d+/g) ?? [];

beforeEach(() => {
  jest.useFakeTimers({ now: EVENING, doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'queueMicrotask', 'nextTick', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame'] });
});
afterEach(() => { jest.useRealTimers(); });

it('in the evening the weight chart ends today, never tomorrow', async () => {
  expect(new Date().getDate()).toBe(22);
  mockSamples.mockReturnValue(weighIns(0));
  await render(<MetricDetailScreen />);
  expect(screen.getByLabelText('Latest reading, 22 Dec: 82 kg')).toBeTruthy();
  expect(dates()).toContain('Dec 22');
  expect(dates()).not.toContain('Dec 23');
});

it('in the evening a weigh-in of two days ago is not yet a gap, as on the Progress page', async () => {
  mockSamples.mockReturnValue(weighIns(2));
  await render(<MetricDetailScreen />);
  expect(screen.getByLabelText('Latest reading, 20 Dec: 82 kg')).toBeTruthy();
  expect(screen.queryByText(/^No weigh-ins since/)).toBeNull();
});
