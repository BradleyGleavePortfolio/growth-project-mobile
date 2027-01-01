/**
 * US-UNITS-M, points 1 to 6: a person in the United States reads pounds, feet and inches, and miles. What the server
 * sends and what it is sent stays in kilograms, centimeters and meters.
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

const mockSamples = jest.fn();
jest.mock('../hooks/useWearableSamples', () => ({ useWearableSamples: (o: unknown) => mockSamples(o) }));
jest.mock('../hooks/useWearablePreference', () => ({
  useWearablePreference: () => ({ mutate: jest.fn(), isPending: false }),
  useOptimisticPreferredProvider: () => null,
}));
let mockParams: Record<string, unknown> = {};
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true }),
  useRoute: () => ({ params: mockParams }),
}));
jest.mock('../screens/client/wearables/components/useReduceMotion', () => ({ useReduceMotion: () => true }));
jest.mock('../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
let mockRegion: string | null = 'GB';
jest.mock('expo-localization', () => ({ getLocales: () => [{ regionCode: mockRegion }] }));

import MetricDetailScreen from '../screens/client/wearables/MetricDetailScreen';
import { featureFlags } from '../config/featureFlags';
import BodyCard from '../screens/client/wearables/cards/BodyCard';
import { metricMeta } from '../screens/client/wearables/wearablesTheme';
import { one, toUnit } from '../screens/client/progress/progressV2';
import { buildProfileRows } from '../screens/client/profileDisplay';
import QuestionScreen from '../screens/consultation/QuestionScreen';
import { screenById } from '../lib/consultation/definitions';
import type { Answers, ScreenDef } from '../lib/consultation/types';

const DAY = 86_400_000;
const TODAY = Date.UTC(2026, 9, 14);
/** Kilograms as the server sends them, one a day, the last one today. */
const series = (values: number[]) => ({
  metric: 'BODY_WEIGHT_KG', unit: 'kg', provider_used: 'APPLE_HEALTHKIT', sample_count: values.length,
  samples: values.map((value, i) => {
    const at = new Date(TODAY - (values.length - 1 - i) * DAY + 15 * 3_600_000).toISOString();
    return { provider: 'APPLE_HEALTHKIT', value, start_at: at, end_at: at };
  }),
  buckets: values.map((agg, i) => {
    const at = TODAY - (values.length - 1 - i) * DAY;
    return { bucket_start: new Date(at).toISOString(), bucket_end: new Date(at + DAY).toISOString(), agg, count: 1 };
  }),
});
const weights = (values: number[]) => mockSamples.mockReturnValue({
  data: { series: [series(values)] }, isLoading: false, isError: false, error: null, refetch: jest.fn(),
});
const CLIENT = { metric: 'BODY_WEIGHT_KG', bucket: 'HEALTH_FITNESS' };
const weight = metricMeta('BODY_WEIGHT_KG').format;

beforeEach(() => {
  mockParams = CLIENT;
  jest.useFakeTimers({ now: TODAY + 19 * 3_600_000, doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'queueMicrotask', 'nextTick', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame'] });
});
afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });

// ONE-WEIGHT-M: the page of MetricDetailScreen itself, so clientProgressV2 is pinned off: with it on, a client's own weight is
// BodyWeightPage, and what stands here stands for that page in bodyWeightPage.test.tsx.
describe.each([['the client', CLIENT], ['the coach', { ...CLIENT, clientId: 'c1' }]])('Body weight, read by %s', (_who, params) => {
  it('1: 80.19513 kg is 176.8 lb as the large number, on a picked day, in Recent days and in the spoken words', async () => {
    jest.replaceProperty(featureFlags, 'clientProgressV2', false);
    mockParams = params;
    weights([81.6466266, 81, 80.19513]);
    await render(<MetricDetailScreen />);
    expect(within(screen.getByTestId('metric-hero')).getByText('176.8 lb')).toBeTruthy();
    expect(screen.getByLabelText('Latest reading, Oct 14: 176.8 lb')).toBeTruthy();
    const recent = within(screen.getByTestId('metric-recent'));
    expect(recent.getByText('176.8 lb')).toBeTruthy();
    expect(recent.getByLabelText('Wed, Oct 14, 176.8 lb')).toBeTruthy();
    expect(recent.getByLabelText('Mon, Oct 12, 180.0 lb')).toBeTruthy();
    // The day before today, picked on the chart, then today.
    const chart = screen.getByRole('adjustable');
    const pick = (actionName: string) => act(async () => { fireEvent(chart, 'accessibilityAction', { nativeEvent: { actionName } }); });
    await pick('decrement');
    await pick('increment');
    expect(within(screen.getByTestId('weight-touch-chip')).getByText(/^Oct 14, Trend 1\d\d\.\d, Weigh-in 176\.8 lb\.$/)).toBeTruthy();
    expect(JSON.stringify(screen.toJSON())).not.toMatch(/\bkg\b|kilogram/i);
  });

  it('3: the chart says lb in Usual range today, in the change line and in its spoken words, over numbers in pounds', async () => {
    jest.replaceProperty(featureFlags, 'clientProgressV2', false);
    mockParams = params;
    weights(Array.from({ length: 14 }, (_, i) => 82 - i * 0.2));
    await render(<MetricDetailScreen />);
    const chart = within(screen.getByTestId('metric-weight-chart'));
    expect(chart.getByText(/^Usual range today: 1\d\d\.\d to 1\d\d\.\d lb$/)).toBeTruthy();
    const spoken = chart.getByLabelText(/^Weight trend for 30 days/);
    expect(spoken.props.accessibilityLabel).toMatch(/^Weight trend for 30 days, now 1\d\d\.\d lb, Down \d\.\d lb\. Usual range today: 1\d\d\.\d to 1\d\d\.\d lb\.$/);
    // The numbers at the side of the chart: 82 kg is 180.8 lb.
    const sides = (JSON.stringify(screen.toJSON()).match(/"(?:content|children)":\[?"\d{2,3}"/g) ?? []).map((s) => Number(s.replace(/\D/g, '')));
    expect(sides.length).toBeGreaterThan(1);
    expect(sides.every((n) => n > 165 && n < 190)).toBe(true);
  });
});

it('1: the card Body', async () => {
  const card = await render(<BodyCard weightSeries={series([81, 80.19513]) as never} bodyFatSeries={undefined} tone="warm" />);
  expect(card.getByText('176.8 lb')).toBeTruthy();
  expect([weight(81.6466266, 'kg'), weight(NaN, 'kg')]).toEqual(['180.0 lb', '— lb']);
});

it('2: 40.0 to 700.0 lb, stored as full kilograms, come back the same, and read as Progress reads them', () => {
  for (let n = 400; n <= 7000; n += 1) {
    const lbs = n / 10;
    const shown = weight(toUnit(lbs, 'kg'), 'kg');
    if (shown !== `${lbs.toFixed(1)} lb` || shown !== `${one(toUnit(lbs, 'lb'))} lb`) throw new Error(`${lbs} lb reads ${shown}`);
  }
  for (const file of ['MetricDetailScreen.tsx', 'wearablesTheme.ts', 'cards/BodyCard.tsx']) {
    expect(fs.readFileSync(path.join(__dirname, '../screens/client/wearables', file), 'utf8')).not.toMatch(/LB_PER_KG|0\.4535|2\.204/);
  }
});

it('4: a distance is in miles, one digit, and only no distance is 0.0', () => {
  const distance = (m: number) => metricMeta('WORKOUT_DISTANCE_M').format(m, 'm');
  expect([5000, 1609.344, 999, 30, 0].map(distance)).toEqual(['3.1 mi', '1.0 mi', '0.6 mi', '0.1 mi', '0.0 mi']);
  // The mile is 1,609.344 m: 11,024 m is 6.9 mi with one of 1,609.34, and 8,610 m is 5.3 mi with one of 1,609.35.
  expect([10_000, 42_195, 11_024, 8_610].map(distance)).toEqual(['6.2 mi', '26.2 mi', '6.8 mi', '5.4 mi']);
  expect(distance(NaN)).toBe('— mi');
});

it('5: Profile reads a height in feet and inches', () => {
  const height = (height_cm?: number) => buildProfileRows(null, { height_cm }).find((r) => r.label === 'Height');
  expect([178, 182.5, 167.6].map((cm) => height(cm)?.value)).toEqual(['5 ft 10 in', '6 ft 0 in', '5 ft 6 in']);
  expect(height()).toEqual({ label: 'Height', value: 'Not set', missing: true });
});

describe('6: the question about height and weight', () => {
  const open = (answers: Answers = {}) => {
    const now = new Date(2026, 9, 8, 14);
    return render(
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } }}>
        <QuestionScreen screen={screenById('B3') as ScreenDef} answers={answers} progress={null} ctx={{ firstName: 'Maya', now }} now={now}
          onAnswer={jest.fn()} onNext={jest.fn()} onBack={jest.fn()} onFinishLater={jest.fn()} />
      </SafeAreaProvider>,
    );
  };
  const words = () => JSON.stringify(screen.toJSON());

  it.each(['GB', 'DE', 'US', null])('6: opens in feet, inches and pounds on a phone from %s', async (region) => {
    mockRegion = region;
    await open();
    expect(screen.getByTestId('unit-imperial').props.accessibilityState).toEqual({ selected: true });
    expect(screen.getByTestId('unit-metric')).toBeTruthy(); // the choice stays
    expect(words()).toContain('5 ft 6 in');
    expect(words()).toContain('172 lb');
  });

  it('6: a saved answer in metric opens in metric', async () => {
    mockRegion = 'US';
    await open({ B3: { height_cm: 170, weight_lbs: 172, unit: 'metric' } });
    expect(screen.getByTestId('unit-metric').props.accessibilityState).toEqual({ selected: true });
    expect(words()).toContain('170 cm');
  });
});
