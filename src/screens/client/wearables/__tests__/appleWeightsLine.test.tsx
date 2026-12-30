/**
 * HEALTH-WEIGHT-GONE-M, point 8 (sheet 45, panel 12): where to change a weight that comes from Apple Health.
 *
 * ONE-WEIGHT-M: the page of MetricDetailScreen itself, so clientProgressV2 is pinned off: with it on, a client's own weight is
 * BodyWeightPage, and what stands here stands for that page in bodyWeightPage.test.tsx and
 * oneWeight.test.tsx (3).
 */
import React from 'react';
import { Platform } from 'react-native';
import { render, screen } from '@testing-library/react-native';

const mockSamples = jest.fn();
jest.mock('../../../../hooks/useWearableSamples', () => ({ useWearableSamples: () => mockSamples() }));
jest.mock('../charts/RevolutGlowChart', () => ({ __esModule: true, default: () => null }));
jest.mock('../components/ProviderOverlapChips', () => ({ __esModule: true, default: () => null }));
jest.mock('../components/useReduceMotion', () => ({ useReduceMotion: () => true }));
let mockParams: Record<string, unknown> = {};
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), setParams: jest.fn(), goBack: jest.fn(), canGoBack: () => true }),
  useRoute: () => ({ params: mockParams }),
}));

import MetricDetailScreen from '../MetricDetailScreen';
import { featureFlags } from '../../../../config/featureFlags';

beforeEach(() => { jest.replaceProperty(featureFlags, 'clientProgressV2', false); });

const LINE = 'These weights come from Apple Health. To change or remove one, open the Health app.';
const WEIGHT = { metric: 'BODY_WEIGHT_KG', bucket: 'HEALTH_FITNESS' };
const PULSE = { metric: 'RESTING_HEART_RATE_BPM', bucket: 'SLEEP_RECOVERY' };
/** A reading a day for five days, from these sources in turn; `used` is the source the server chose. */
async function open(params: Record<string, unknown>, sources: string[], used: string | null, days = 5) {
  mockParams = params;
  const samples = Array.from({ length: days }, (_, i) => {
    const at = new Date(Date.now() - (days - i) * 86_400_000).toISOString();
    return { provider: sources[i % sources.length], value: 80 - i / 10, start_at: at, end_at: at };
  });
  mockSamples.mockReturnValue({
    data: { series: [{ metric: params.metric, unit: 'kg', provider_used: used, sample_count: days, samples }] },
    isLoading: false, isError: false, error: null, refetch: jest.fn(),
  });
  await render(<MetricDetailScreen />);
}

it('8. Weight from Apple Health, on the own page: the line, once, as plain text', async () => {
  await open(WEIGHT, ['APPLE_HEALTHKIT'], 'APPLE_HEALTHKIT');
  const line = screen.getByText(LINE);
  expect(line.props.accessibilityRole).toBeUndefined();
  expect(line.props.onPress).toBeUndefined();
});

it('8. two sources, and Apple Health is the one that is shown: the line', async () => {
  await open(WEIGHT, ['HEALTH_CONNECT', 'APPLE_HEALTHKIT'], 'APPLE_HEALTHKIT');
  expect(screen.getByText(LINE)).toBeTruthy();
});

it.each<[string, Record<string, unknown>, string[], string | null, number]>([
  ['another metric', PULSE, ['APPLE_HEALTHKIT'], 'APPLE_HEALTHKIT', 5],
  ['another source', WEIGHT, ['HEALTH_CONNECT'], null, 5],
  ['two sources, and the other one is shown', WEIGHT, ['HEALTH_CONNECT', 'APPLE_HEALTHKIT'], 'HEALTH_CONNECT', 5],
  ["a coach on a client's page", { ...WEIGHT, clientId: 'c1' }, ['APPLE_HEALTHKIT'], 'APPLE_HEALTHKIT', 5],
  ['no weight yet, though Apple Health is the chosen source', WEIGHT, ['APPLE_HEALTHKIT'], 'APPLE_HEALTHKIT', 0],
])('8. %s: no such line', async (_name, params, sources, used, days) => {
  await open(params, sources, used, days);
  expect(screen.getByTestId('metric-detail')).toBeTruthy();
  expect(screen.queryByText(/Apple Health\. To change/)).toBeNull();
});

it('8. fix 7. on an Android phone, with the weights of an iPhone from before: no such line', async () => {
  const os = Platform.OS;
  Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
  try {
    await open(WEIGHT, ['APPLE_HEALTHKIT'], 'APPLE_HEALTHKIT');
    expect(screen.getByTestId('metric-detail')).toBeTruthy();
    expect(screen.queryByText(LINE)).toBeNull();
  } finally {
    Object.defineProperty(Platform, 'OS', { value: os, configurable: true });
  }
});
