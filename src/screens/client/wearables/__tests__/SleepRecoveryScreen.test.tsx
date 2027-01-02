/**
 * SleepRecoveryScreen — integration-ish tests with the samples hook + theme
 * mocked. Covers: empty state (anti-spinner), error state (typed + retry),
 * the factual sleep-duration banner, and #8 bucket-param validation.
 */

import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { render, fireEvent } from '@testing-library/react-native';
import type {
  WearableSamplesResponse,
  SampleDatum,
} from '../../../../api/wearablesSamplesApi';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
}));

const mockUseWearableSamples = jest.fn();
jest.mock('../../../../hooks/useWearableSamples', () => ({
  useWearableSamples: (opts: unknown) => mockUseWearableSamples(opts),
}));

// The screen reads the user's connections to drive the FreshnessChip. Mock the
// hook so the overview path renders without a QueryClientProvider (the chip's
// pure variant takes the injected list directly).
const mockUseWearableConnections = jest.fn();
jest.mock('../../../../hooks/useWearableConnections', () => ({
  useWearableConnections: () => mockUseWearableConnections(),
}));

jest.mock('../../../../theme/ThemeProvider', () => {
  const { testColors } = jest.requireActual('../recoveryTestColors');
  return { useTheme: () => ({ colors: testColors }) };
});

import SleepRecoveryScreen from '../SleepRecoveryScreen';
import { makeAccessibilitySubscription } from '../testSupport/accessibilityMocks';

function resp(series: WearableSamplesResponse['series']): WearableSamplesResponse {
  return {
    version: 1,
    user_id: 'u1',
    bucket: 'SLEEP_RECOVERY',
    window: { from: 'a', to: 'b' },
    series,
    freshness: { providers: [] },
  };
}

function s(
  value: number,
  provider: SampleDatum['provider'] = 'OURA',
): SampleDatum {
  return nightAgo(0, value, provider);
}

/** A night that ended at six in the morning, so many days ago. */
function nightAgo(days: number, value: number, provider: SampleDatum['provider'] = 'OURA'): SampleDatum {
  const wake = new Date();
  wake.setDate(wake.getDate() - days);
  wake.setHours(6, 0, 0, 0);
  return { start_at: new Date(wake.getTime() - value * 60_000).toISOString(), end_at: wake.toISOString(), value, provider };
}

const answered = (series: WearableSamplesResponse['series']) => ({
  data: resp(series), isLoading: false, isError: false, isRefetching: false, refetch: jest.fn(), error: null,
});

beforeEach(() => {
  jest.clearAllMocks();
  mockUseWearableConnections.mockReturnValue({ data: [] });
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  jest
    .spyOn(AccessibilityInfo, 'addEventListener')
    .mockReturnValue(makeAccessibilitySubscription());
});
afterEach(() => jest.restoreAllMocks());

describe('SleepRecoveryScreen', () => {
  it.each([
    [180, '3h asleep'],
    [420, '7h asleep'],
    [0, 'Sleep stages appear once your tracker syncs a night'],
  ])('shows a factual sleep headline for %i minutes', async (minutes, expected) => {
    mockUseWearableSamples.mockReturnValue({
      data: resp([
        { metric: 'SLEEP_LIGHT_MIN', unit: 'min', provider_used: 'OURA', sample_count: 1, samples: [s(minutes)] },
        { metric: 'SLEEP_AWAKE_MIN', unit: 'min', provider_used: 'OURA', sample_count: 1, samples: [s(30)] },
      ]),
      isLoading: false,
      isError: false,
      isRefetching: false,
      refetch: jest.fn(),
      error: null,
    });
    const { getByTestId } = await render(<SleepRecoveryScreen />);
    const headline = getByTestId('sleep-stages-headline').props.children as string;
    expect(headline).toBe(expected);
    expect(headline).not.toMatch(/\b(solid|restorative|good|great|poor|short)\b/i);
    expect(mockUseWearableSamples).toHaveBeenCalledWith(
      expect.not.objectContaining({ clientId: expect.anything() }),
    );
  });

  it('renders the empty state (NOT a spinner) when there is no data', async () => {
    mockUseWearableSamples.mockReturnValue({
      data: resp([]),
      isLoading: false,
      isError: false,
      isRefetching: false,
      refetch: jest.fn(),
      error: null,
    });
    const { getByTestId } = await render(<SleepRecoveryScreen />);
    expect(getByTestId('sleep-recovery-empty')).toBeTruthy();
  });

  it('CTA on the empty state navigates to Connections', async () => {
    mockUseWearableSamples.mockReturnValue({
      data: resp([]),
      isLoading: false,
      isError: false,
      isRefetching: false,
      refetch: jest.fn(),
      error: null,
    });
    const { getByTestId } = await render(<SleepRecoveryScreen />);
    await fireEvent.press(getByTestId('sleep-recovery-empty-cta'));
    expect(mockNavigate).toHaveBeenCalledWith('Connections');
  });

  it('renders a typed error state with retry when the query fails and no cache', async () => {
    // refetch returns a Promise (React Query contract) so the screen's
    // floated-with-logged-rejection retry path can chain `.catch`.
    const refetch = jest.fn().mockResolvedValue(undefined);
    mockUseWearableSamples.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      isRefetching: false,
      refetch,
      error: new Error('network'),
    });
    const { getByTestId } = await render(<SleepRecoveryScreen />);
    await fireEvent.press(getByTestId('sleep-recovery-error-retry'));
    expect(refetch).toHaveBeenCalled();
  });

  it.each([
    { minutes: 180, headline: '3h asleep', comparison: '5h below the 8h sleep reference' },
    { minutes: 420, headline: '7h asleep', comparison: '1h below the 8h sleep reference' },
    { minutes: 465, headline: '7h 45m asleep', comparison: '15 min below the 8h sleep reference' },
  ])('reports $minutes minutes without a closeness judgment or score', async ({ minutes, headline, comparison }) => {
    mockUseWearableSamples.mockReturnValue({
      data: resp([
        { metric: 'SLEEP_DURATION_MIN', unit: 'min', provider_used: 'OURA', sample_count: 1, samples: [s(minutes)] },
      ]),
      isLoading: false,
      isError: false,
      isRefetching: false,
      refetch: jest.fn(),
      error: null,
    });
    const { getByTestId, getByLabelText } = await render(<SleepRecoveryScreen />);
    const reassurance = getByTestId('phantom-calm-reassurance').props.children as string;
    const deficit = getByTestId('phantom-calm-deficit').props.children as string;
    expect(reassurance).toBe(headline);
    expect(deficit).toBe(comparison);
    expect(`${reassurance} ${deficit}`).not.toMatch(/\b(close|good|poor|ready|recovered|your sleep need)\b/i);
    expect(getByLabelText(`${headline} ${comparison}`)).toBeTruthy();
    expect(getByTestId('sleep-ring-label').props.children).toBe('asleep last night');
  });

  it.each([466, 480, 540])('keeps the duration banner hidden for %i minutes', async (minutes) => {
    mockUseWearableSamples.mockReturnValue({
      data: resp([
        { metric: 'SLEEP_DURATION_MIN', unit: 'min', provider_used: 'OURA', sample_count: 1, samples: [s(minutes)] },
      ]),
      isLoading: false,
      isError: false,
      isRefetching: false,
      refetch: jest.fn(),
      error: null,
    });
    const { queryByTestId } = await render(<SleepRecoveryScreen />);
    expect(queryByTestId('phantom-calm-banner')).toBeNull();
  });

  it('uses the shared factual HRV and bedtime copy without a score', async () => {
    mockUseWearableSamples.mockReturnValue({
      data: resp([
        { metric: 'HRV_MS', unit: 'ms', provider_used: 'OURA', sample_count: 3, samples: [s(60), s(62), s(40)] },
        { metric: 'SLEEP_ONSET_ISO', unit: 'min', provider_used: 'OURA', sample_count: 3, samples: [s(1320), s(1350), s(1335)] },
      ]),
      isLoading: false,
      isError: false,
      isRefetching: false,
      refetch: jest.fn(),
      error: null,
    });
    const { getByTestId } = await render(<SleepRecoveryScreen />);
    expect(getByTestId('hrv-copy').props.children).toBe('Latest HRV reading: 40 ms');
    expect(getByTestId('consistency-copy').props.children).toBe('Bedtimes span 30 min');
    expect(mockUseWearableSamples).toHaveBeenCalledWith(
      expect.not.objectContaining({ clientId: expect.anything() }),
    );
  });

  it('reads what Home reads, so the ring and Home\'s Sleep tile have one answer', async () => {
    mockUseWearableSamples.mockReturnValue(answered([
      { metric: 'SLEEP_TOTAL_MIN', unit: 'min', provider_used: 'HEALTH_CONNECT', sample_count: 1, samples: [nightAgo(0, 432, 'HEALTH_CONNECT')] },
    ]));
    const { getByTestId } = await render(<SleepRecoveryScreen />);
    expect(getByTestId('recovery-ring-hero')).toHaveTextContent('7 h 12 masleep last night');
    const now = new Date();
    expect(mockUseWearableSamples).toHaveBeenCalledWith({
      bucket: 'SLEEP_RECOVERY', granularity: 'day', preferredOnly: true,
      from: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7).toISOString(),
      to: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).toISOString(),
    });
  });

  it('with a night in the ring the card under it does not wait for a first night', async () => {
    mockUseWearableSamples.mockReturnValue(answered([
      { metric: 'SLEEP_TOTAL_MIN', unit: 'min', provider_used: 'HEALTH_CONNECT', sample_count: 2,
        samples: [nightAgo(1, 450, 'HEALTH_CONNECT'), nightAgo(0, 420, 'HEALTH_CONNECT')] },
    ]));
    const { getByTestId, queryByText } = await render(<SleepRecoveryScreen />);
    expect(getByTestId('sleep-ring-time')).toHaveTextContent('7 h');
    expect(queryByText('Sleep times appear once your tracker syncs a night')).toBeNull();
    expect(getByTestId('consistency-copy')).toHaveTextContent('Bedtimes span 30 min');
  });

  it('the line under the ring speaks of the night in the ring, not of an older one with stages', async () => {
    mockUseWearableSamples.mockReturnValue(answered([
      { metric: 'SLEEP_LIGHT_MIN', unit: 'min', provider_used: 'HEALTH_CONNECT', sample_count: 1, samples: [nightAgo(2, 300, 'HEALTH_CONNECT')] },
      { metric: 'SLEEP_TOTAL_MIN', unit: 'min', provider_used: 'HEALTH_CONNECT', sample_count: 2,
        samples: [nightAgo(2, 300, 'HEALTH_CONNECT'), nightAgo(0, 420, 'HEALTH_CONNECT')] },
    ]));
    const { getByTestId } = await render(<SleepRecoveryScreen />);
    expect(getByTestId('sleep-ring-time')).toHaveTextContent('7 h');
    expect(getByTestId('phantom-calm-reassurance').props.children).toBe('7h asleep');
  });

  it('after a nap the ring, the stages and the line of the sleep debt still speak of the night (NAP-NIGHT)', async () => {
    const wake = new Date(nightAgo(0, 440).end_at).getTime();
    const nap = (value: number): SampleDatum => ({ start_at: new Date(wake + 8 * 3_600_000).toISOString(), end_at: new Date(wake + 9 * 3_600_000).toISOString(), value, provider: 'HEALTH_CONNECT' });
    const part = (value: number) => ({ ...nightAgo(0, 440, 'HEALTH_CONNECT'), value });
    const series = (['SLEEP_TOTAL_MIN', 'SLEEP_LIGHT_MIN'] as const).map((metric) => (
      { metric, unit: 'min', provider_used: 'HEALTH_CONNECT' as const, sample_count: 2, samples: [part(440), nap(60)] }));
    mockUseWearableSamples.mockReturnValue(answered(series));
    const page = await render(<SleepRecoveryScreen />);
    expect(page.getByTestId('sleep-ring-time')).toHaveTextContent('7 h 20 m');
    expect(page.getByTestId('sleep-stages-headline')).toHaveTextContent('7h 20m asleep');
    expect(page.getByTestId('phantom-calm-reassurance')).toHaveTextContent('7h 20m asleep');
    await page.unmount();
    mockUseWearableSamples.mockReturnValue(answered([...series,
      { metric: 'RECOVERY_SCORE', unit: 'score', provider_used: 'HEALTH_CONNECT', sample_count: 1, samples: [part(81)] }]));
    const scored = await render(<SleepRecoveryScreen />);
    expect(scored.getByTestId('recovery-state-label').props.children).toBe('Recovered');
    expect(scored.getByTestId('phantom-calm-reassurance')).toHaveTextContent('7h 20m asleep');
  });

  it('without last night says so and names the last night there is', async () => {
    mockUseWearableSamples.mockReturnValue(answered([
      { metric: 'SLEEP_TOTAL_MIN', unit: 'min', provider_used: 'HEALTH_CONNECT', sample_count: 1, samples: [nightAgo(2, 410, 'HEALTH_CONNECT')] },
    ]));
    const { getByTestId } = await render(<SleepRecoveryScreen />);
    expect(getByTestId('sleep-ring-missing')).toHaveTextContent('No sleep for last night yet');
    expect(getByTestId('sleep-ring-before')).toHaveTextContent(/^6 h 50 m asleep on \w{3}, \w{3} \d+$/);
  });

  it('renders the recovery hero with the score', async () => {
    mockUseWearableSamples.mockReturnValue({
      data: resp([
        { metric: 'RECOVERY_SCORE', unit: 'score', provider_used: 'OURA', sample_count: 1, samples: [s(81)] },
      ]),
      isLoading: false,
      isError: false,
      isRefetching: false,
      refetch: jest.fn(),
      error: null,
    });
    const { getByTestId } = await render(<SleepRecoveryScreen />);
    expect(getByTestId('recovery-state-label').props.children).toBe('Recovered');
  });

  it('tolerates a malformed bucket param (#8 — falls back, no crash)', async () => {
    mockUseWearableSamples.mockReturnValue({
      data: resp([
        { metric: 'RECOVERY_SCORE', unit: 'score', provider_used: 'OURA', sample_count: 1, samples: [s(50)] },
      ]),
      isLoading: false,
      isError: false,
      isRefetching: false,
      refetch: jest.fn(),
      error: null,
    });
    const { getByTestId } = await render(<SleepRecoveryScreen bucketParam="__evil__" />);
    expect(getByTestId('recovery-ring-hero')).toBeTruthy();
    // The hook is always asked for the SLEEP_RECOVERY bucket regardless of param.
    expect(mockUseWearableSamples).toHaveBeenCalledWith(
      expect.objectContaining({ bucket: 'SLEEP_RECOVERY' }),
    );
  });
});
