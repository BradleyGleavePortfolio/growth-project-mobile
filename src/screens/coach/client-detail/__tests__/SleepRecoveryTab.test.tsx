/**
 * SleepRecoveryTab (coach) — the IDOR-safe 403 fallback is the headline test
 * (50-Failures #5). Also verifies: the coach-only anomaly band + client-only
 * average render with data, and a non-403 error surfaces a retry (#36).
 */

import React from 'react';
import { AccessibilityInfo, StyleSheet } from 'react-native';
import { render, fireEvent } from '@testing-library/react-native';
import type {
  WearableSamplesResponse,
  SampleDatum,
} from '../../../../api/wearablesSamplesApi';
import { WearableSamplesError } from '../../../../api/wearablesSamplesApi';
import { makeStyles } from '../styles';
import { lightTokens } from '../../../../theme/tokens';
import { testColors } from '../../../client/wearables/recoveryTestColors';

const mockUseWearableSamples = jest.fn();
jest.mock('../../../../hooks/useWearableSamples', () => ({
  useWearableSamples: (opts: unknown) => mockUseWearableSamples(opts),
}));

// PR-HK-5a: the tab now mounts <WearableInsightPanel>, which calls the AI
// insight hooks (React Query). These tests target the IDOR fallback / retry
// band, not the panel, so we hold the panel in its loading state — a harmless
// skeleton with no `coach-insight-*` text colliding with these assertions.
jest.mock('../../../../hooks/useWearableInsight', () => ({
  useCoachInsight: () => ({ data: undefined, isLoading: true, isError: false }),
  useApproveDraft: () => ({ mutate: jest.fn(), isPending: false, reset: jest.fn() }),
}));

import { SleepRecoveryTab } from '../SleepRecoveryTab';
import { makeAccessibilitySubscription } from '../../../client/wearables/testSupport/accessibilityMocks';

const styles = makeStyles(testColors);

function resp(series: WearableSamplesResponse['series']): WearableSamplesResponse {
  return {
    version: 1,
    user_id: 'client-1',
    bucket: 'SLEEP_RECOVERY',
    window: { from: 'a', to: 'b' },
    series,
    freshness: { providers: [] },
  };
}
function s(
  value: number,
  day = 1,
  provider: SampleDatum['provider'] = 'OURA',
): SampleDatum {
  const d = String(day).padStart(2, '0');
  return { start_at: `2026-05-${d}T22:00:00Z`, end_at: `2026-05-${d}T22:00:01Z`, value, provider };
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  jest
    .spyOn(AccessibilityInfo, 'addEventListener')
    .mockReturnValue(makeAccessibilitySubscription());
});
afterEach(() => jest.restoreAllMocks());

describe('SleepRecoveryTab — IDOR (#5)', () => {
  it('renders RecoveryUnavailable on a 403, never throwing', async () => {
    mockUseWearableSamples.mockReturnValue({
      data: undefined,
      isError: true,
      isLoading: false,
      isRefetching: false,
      refetch: jest.fn(),
      error: new WearableSamplesError('forbidden', 403, 'WEARABLE_SAMPLES_FORBIDDEN'),
    });
    const { getByTestId, getByText, queryByTestId } = await render(
      <SleepRecoveryTab clientId="other-coach-client" colors={testColors} styles={styles} />,
    );
    expect(getByTestId('recovery-unavailable')).toBeTruthy();
    expect(getByText(/don't have access/i)).toBeTruthy();
    expect(queryByTestId('sleep-stages-headline')).toBeNull();
    expect(queryByTestId('hrv-copy')).toBeNull();
    expect(queryByTestId('consistency-copy')).toBeNull();
  });

  it('also handles a plain { status: 403 } transport error gracefully', async () => {
    mockUseWearableSamples.mockReturnValue({
      data: undefined,
      isError: true,
      isLoading: false,
      isRefetching: false,
      refetch: jest.fn(),
      error: Object.assign(new Error('forbidden'), { status: 403 }),
    });
    const { getByTestId } = await render(
      <SleepRecoveryTab clientId="c1" colors={testColors} styles={styles} />,
    );
    expect(getByTestId('recovery-unavailable')).toBeTruthy();
  });
});

describe('SleepRecoveryTab — factual sleep headline', () => {
  it('uses the shared factual HRV and bedtime copy without a score', async () => {
    mockUseWearableSamples.mockReturnValue({
      data: resp([
        { metric: 'HRV_MS', unit: 'ms', provider_used: 'OURA', sample_count: 3, samples: [s(60, 1), s(62, 2), s(40, 3)] },
        { metric: 'SLEEP_ONSET_ISO', unit: 'min', provider_used: 'OURA', sample_count: 3, samples: [s(1320, 1), s(1350, 2), s(1335, 3)] },
      ]),
      isError: false,
      isLoading: false,
      isRefetching: false,
      refetch: jest.fn(),
      error: null,
    });
    const { getByTestId } = await render(
      <SleepRecoveryTab clientId="client-1" colors={testColors} styles={styles} />,
    );
    expect(getByTestId('hrv-copy').props.children).toBe('Latest HRV reading: 40 ms');
    expect(getByTestId('consistency-copy').props.children).toBe('Bedtimes span 30 min');
    expect(mockUseWearableSamples).toHaveBeenCalledWith(
      expect.objectContaining({ clientId: 'client-1' }),
    );
  });

  it.each([
    [180, '3h asleep'],
    [420, '7h asleep'],
    [0, 'No sleep stages in the last 7 days'],
  ])('shows %i minutes without judging the client night', async (minutes, expected) => {
    mockUseWearableSamples.mockReturnValue({
      data: resp([
        { metric: 'SLEEP_LIGHT_MIN', unit: 'min', provider_used: 'OURA', sample_count: 1, samples: [s(minutes)] },
        { metric: 'SLEEP_AWAKE_MIN', unit: 'min', provider_used: 'OURA', sample_count: 1, samples: [s(30)] },
      ]),
      isError: false,
      isLoading: false,
      isRefetching: false,
      refetch: jest.fn(),
      error: null,
    });
    const { getByTestId } = await render(
      <SleepRecoveryTab clientId="client-1" colors={testColors} styles={styles} />,
    );
    const headline = getByTestId('sleep-stages-headline').props.children as string;
    expect(headline).toBe(expected);
    expect(headline).not.toMatch(/\b(solid|restorative|good|great|poor|short)\b/i);
    expect(mockUseWearableSamples).toHaveBeenCalledWith(
      expect.objectContaining({ clientId: 'client-1' }),
    );
  });
});

it('empty cards speak about the client, not to the coach as if the coach wore the watch', async () => {
  mockUseWearableSamples.mockReturnValue({
    data: resp([]), isError: false, isLoading: false, isRefetching: false, refetch: jest.fn(), error: null,
  });
  const { getByTestId, queryByText } = await render(<SleepRecoveryTab clientId="client-1" colors={testColors} styles={styles} />);
  expect(['sleep-stages-headline', 'hrv-copy', 'consistency-copy'].map((id) => getByTestId(id).props.children)).toEqual([
    'No sleep stages in the last 7 days', 'No readings in the last 7 days', 'No sleep times in the last 7 days',
  ]);
  expect(queryByText(/\byour?\b/i)).toBeNull();
});

describe('SleepRecoveryTab — the ring without a score (SLEEP-RING)', () => {
  const answer = (data: unknown) => mockUseWearableSamples.mockReturnValue({
    data, isError: false, isLoading: !data, isRefetching: false, refetch: jest.fn(), error: null,
  });

  it('shows the coach the client\'s hours asleep last night', async () => {
    const wake = new Date();
    wake.setHours(6, 0, 0, 0);
    answer(resp([{ metric: 'SLEEP_TOTAL_MIN', unit: 'min', provider_used: 'HEALTH_CONNECT', sample_count: 1,
      samples: [{ start_at: new Date(wake.getTime() - 432 * 60_000).toISOString(), end_at: wake.toISOString(), value: 432, provider: 'HEALTH_CONNECT' }] }]));
    const { getByTestId } = await render(<SleepRecoveryTab clientId="c1" colors={testColors} styles={styles} />);
    expect(getByTestId('recovery-ring-hero')).toHaveTextContent('7 h 12 masleep last night');
  });

  it('a client\'s nap in the afternoon is not read as last night, in the ring nor in the stages (NAP-NIGHT)', async () => {
    const wake = new Date();
    wake.setHours(6, 0, 0, 0);
    const at = (minutes: number) => new Date(wake.getTime() + minutes * 60_000).toISOString();
    answer(resp((['SLEEP_TOTAL_MIN', 'SLEEP_LIGHT_MIN'] as const).map((metric) => ({ metric, unit: 'min', provider_used: 'HEALTH_CONNECT', sample_count: 2, samples: [
      { start_at: at(-432), end_at: at(0), value: 432, provider: 'HEALTH_CONNECT' }, { start_at: at(480), end_at: at(540), value: 60, provider: 'HEALTH_CONNECT' }] }))));
    const { getByTestId } = await render(<SleepRecoveryTab clientId="c1" colors={testColors} styles={styles} />);
    expect(getByTestId('recovery-ring-hero')).toHaveTextContent('7 h 12 masleep last night');
    expect(getByTestId('sleep-stages-headline')).toHaveTextContent('7h 12m asleep');
  });

  it('claims no missing night while the read is on its way', async () => {
    answer(undefined);
    const { getByTestId, queryByTestId } = await render(<SleepRecoveryTab clientId="c1" colors={testColors} styles={styles} />);
    expect(getByTestId('recovery-ring-hero')).toHaveTextContent('Loading');
    expect(queryByTestId('sleep-ring-missing')).toBeNull();
  });
});

describe('SleepRecoveryTab — the client\'s white cards in natural tones (SLEEP-TONES-A)', () => {
  const answer = (series: WearableSamplesResponse['series']) => mockUseWearableSamples.mockReturnValue({
    data: resp(series), isError: false, isLoading: false, isRefetching: false, refetch: jest.fn(), error: null,
  });
  const stage = (metric: 'SLEEP_LIGHT_MIN' | 'SLEEP_AWAKE_MIN') =>
    ({ metric, unit: 'min', provider_used: 'OURA' as const, sample_count: 1, samples: [s(60)] });
  const open = () => render(<SleepRecoveryTab clientId="c1" colors={testColors} styles={styles} />);

  it.each([
    ['a client with data', [stage('SLEEP_LIGHT_MIN'), stage('SLEEP_AWAKE_MIN')]],
    ['a client without data', []],
  ])('%s: every card is white', async (_name, series) => {
    answer(series);
    const { getByTestId } = await open();
    for (const id of ['sleep-stages-card', 'hrv-trend-card', 'sleep-consistency-card']) {
      expect(StyleSheet.flatten(getByTestId(id).props.style)).toMatchObject({ backgroundColor: lightTokens.bgSurface, borderColor: lightTokens.border });
    }
  });

  it('an empty week has a warm grey where the bar and the line will be', async () => {
    answer([]);
    const { getByTestId } = await open();
    for (const id of ['sleep-stages-empty-bar', 'hrv-empty-chart']) {
      expect(StyleSheet.flatten(getByTestId(id).props.style).backgroundColor).toBe(lightTokens.data.trackLight);
    }
  });
});

describe('SleepRecoveryTab — other errors (#36)', () => {
  it('surfaces a retry on a non-403 failure', async () => {
    // refetch returns a Promise (React Query contract) so the tab's
    // floated-with-logged-rejection retry path can chain `.catch`.
    const refetch = jest.fn().mockResolvedValue(undefined);
    mockUseWearableSamples.mockReturnValue({
      data: undefined,
      isError: true,
      isLoading: false,
      isRefetching: false,
      refetch,
      error: new WearableSamplesError('degraded', 503, 'WEARABLE_SAMPLES_DEGRADED'),
    });
    const { getByTestId } = await render(<SleepRecoveryTab clientId="c1" colors={testColors} styles={styles} />);
    await fireEvent.press(getByTestId('coach-recovery-retry'));
    expect(refetch).toHaveBeenCalled();
  });
});

describe('SleepRecoveryTab — coach-only overlays', () => {
  it('renders the anomaly band and the client-only average when there is HRV data', async () => {
    mockUseWearableSamples.mockReturnValue({
      data: resp([
        {
          metric: 'HRV_MS',
          unit: 'ms',
          provider_used: 'OURA',
          sample_count: 5,
          samples: [s(40, 1), s(45, 2), s(50, 3), s(55, 4), s(30, 5)],
          buckets: [
            { bucket_start: '2026-05-01T00:00:00Z', bucket_end: '2026-05-02T00:00:00Z', agg: 40, count: 1 },
            { bucket_start: '2026-05-02T00:00:00Z', bucket_end: '2026-05-03T00:00:00Z', agg: 45, count: 1 },
            { bucket_start: '2026-05-03T00:00:00Z', bucket_end: '2026-05-04T00:00:00Z', agg: 30, count: 1 },
          ],
        },
        { metric: 'RECOVERY_SCORE', unit: 'score', provider_used: 'OURA', sample_count: 1, samples: [s(64)] },
      ]),
      isError: false,
      isLoading: false,
      isRefetching: false,
      refetch: jest.fn(),
      error: null,
    });
    const { getByTestId, getByText } = await render(<SleepRecoveryTab clientId="c1" colors={testColors} styles={styles} />);
    expect(getByTestId('coach-anomaly-band')).toBeTruthy();
    // A card-surface ring keeps the marker apart from the band it sits on.
    expect(StyleSheet.flatten(getByTestId('coach-anomaly-marker').props.style))
      .toMatchObject({ borderWidth: 1, borderColor: testColors.surface });
    expect(getByTestId('coach-cohort-comparison')).toBeTruthy();
    expect(getByText('Client average 38 ms')).toBeTruthy();
    expect(getByTestId('coach-recovery-tab')).toBeTruthy();
  });
});

describe('SleepRecoveryTab — a client without health data (HEALTH-EMPTY)', () => {
  it.each([
    ['no card of Roman without a sample', [], 0],
    ['Roman\'s card with one', [{ metric: 'HRV_MS' as const, unit: 'ms', provider_used: 'OURA' as const, sample_count: 1, samples: [s(60)] }], 1],
  ])('%s', async (_name, series, cards) => {
    mockUseWearableSamples.mockReturnValue({
      data: resp(series), isError: false, isLoading: false, isRefetching: false, refetch: jest.fn(), error: null,
    });
    const { getByTestId, queryAllByTestId } = await render(<SleepRecoveryTab clientId="c1" colors={testColors} styles={styles} />);
    expect(getByTestId('coach-recovery-tab')).toBeTruthy();
    expect(queryAllByTestId('coach-insight-loading')).toHaveLength(cards);
  });
});

it('while the first read is on its way the cards do not say that the last 7 days are empty', async () => {
  mockUseWearableSamples.mockReturnValue({ data: undefined, isError: false, isLoading: true, isRefetching: false, refetch: jest.fn(), error: null });
  const { getByTestId, queryByText } = await render(<SleepRecoveryTab clientId="client-1" colors={testColors} styles={styles} />);
  expect(queryByText(/in the last 7 days/)).toBeNull();
  expect(queryByText(/0 nights/)).toBeNull(); // REFINE-REST
  expect(queryByText(/\byour?\b/i)).toBeNull();
  expect(['sleep-stages-headline', 'hrv-copy', 'consistency-copy'].map((id) => getByTestId(id).props.children)).toEqual(['—', '—', '—']);
});
