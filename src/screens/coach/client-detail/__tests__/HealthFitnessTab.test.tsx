/**
 * HealthFitnessTab — coach anomaly band data-integrity (R1 visual P1 #2).
 *
 * The MOST DANGEROUS finding in the audit: a failed samples query previously
 * rendered the green "no notable shifts" reassurance, lying to a coach reading
 * a real client's data. These tests pin the explicit branch:
 *   • isError   → neutral "Couldn't load insights" copy, NEVER the all-clear,
 *   • isLoading → a skeleton, not the all-clear,
 *   • samples without a shift → the genuine "no notable shifts" copy,
 *   • no samples at all → neither that line nor Roman's card (HEALTH-EMPTY):
 *     the page's own "No health data from this client yet" says it.
 */

import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';

const mockUseWearableSamples = jest.fn();
jest.mock('../../../../hooks/useWearableSamples', () => ({
  useWearableSamples: (...args: unknown[]) => mockUseWearableSamples(...args),
}));

// PR-HK-5a: the tab now mounts <WearableInsightPanel>, which calls the AI
// insight hooks (React Query). These band tests are not about the panel, so we
// hold the panel in its loading state — it renders a harmless skeleton with no
// `coach-insight-*` text that could collide with the anomaly-band assertions.
jest.mock('../../../../hooks/useWearableInsight', () => ({
  useCoachInsight: () => ({ data: undefined, isLoading: true, isError: false }),
  useApproveDraft: () => ({ mutate: jest.fn(), isPending: false, reset: jest.fn() }),
}));

// Isolate the band: stub the embedded client screen (it pulls navigation +
// its own data) and render WearableCard's children inline.
jest.mock('../../../client/wearables/HealthFitnessScreen', () => ({
  __esModule: true,
  default: () => {
    const { Text } = require('react-native');
    return <Text>The client page</Text>;
  },
}));
jest.mock('../../../client/wearables/components/WearableCard', () => {
  const { Text, View } = require('react-native');
  return {
    __esModule: true,
    default: ({ title, children }: { title: string; children: React.ReactNode }) => (
      <View><Text>{title}</Text>{children}</View>
    ),
  };
});

import { HealthFitnessTab } from '../HealthFitnessTab';

// Minimal style + colour stubs — the band uses theme tokens internally now, so
// the coach `styles`/`colors` props only need the keys the tab reads.
const styles = { sectionTitle: {} } as never;
const colors = { surface: '#fff', border: '#eee' } as never;

/** STEPS on the first `values.length` days of May, one number a day, as the page asks for them (granularity day). */
const steps = (...values: number[]) => ({
  series: [{ metric: 'STEPS', unit: 'count', provider_used: 'APPLE_HEALTHKIT', sample_count: values.length,
    samples: values.map((value, i) => ({ start_at: `2026-05-0${i + 1}T12:00:00.000Z`, end_at: `2026-05-0${i + 1}T13:00:00.000Z`, value, provider: 'APPLE_HEALTHKIT' })),
    buckets: values.map((agg, i) => ({ bucket_start: `2026-05-0${i + 1}T00:00:00.000Z`, agg, count: 1 })) }],
});
const STEADY = steps(5000, 5000, 5000);

async function renderTab() {
  return await render(
    <HealthFitnessTab clientId="client_1" colors={colors} styles={styles} />,
  );
}

describe('HealthFitnessTab coach anomaly band', () => {
  beforeEach(() => mockUseWearableSamples.mockReset());

  it('renders NEUTRAL error copy on isError — never the green all-clear', async () => {
    mockUseWearableSamples.mockReturnValue({
      data: undefined,
      isError: true,
      isLoading: false,
    });
    const { getByText, queryByText } = await renderTab();
    expect(getByText(/Couldn't load insights/i)).toBeTruthy();
    // The reassurance copy must NOT appear on a failed fetch.
    expect(queryByText(/No notable shifts/i)).toBeNull();
  });

  it('renders a loading skeleton (not the all-clear) while loading', async () => {
    mockUseWearableSamples.mockReturnValue({
      data: undefined,
      isError: false,
      isLoading: true,
    });
    const { getByLabelText, queryByText } = await renderTab();
    expect(getByLabelText('Loading coach insights')).toBeTruthy();
    expect(queryByText(/No notable shifts/i)).toBeNull();
  });

  it('renders the genuine no-shifts copy, and Roman\'s card, for a client with samples', async () => {
    mockUseWearableSamples.mockReturnValue({ data: STEADY, isError: false, isLoading: false });
    const { getByText, getByTestId } = await renderTab();
    expect(getByText(/No notable shifts/i)).toBeTruthy();
    expect(getByTestId('coach-insight-loading')).toBeTruthy();
  });

  it.each([
    ['a usual day before it: no shift', 5000, /No notable shifts/],
    ['a real fall before it: said', 1000, /^Steps down 80% over 30 days$/],
  ])('the day that is not over is no fall, %s', async (_what, yesterday, words) => {
    jest.useFakeTimers({ now: new Date(2027, 0, 31, 9, 30), advanceTimers: true });
    const samples = [[29, 5000], [30, yesterday], [31, 300]].map(([day, value]) => ({
      start_at: new Date(2027, 0, day, 8).toISOString(), end_at: new Date(2027, 0, day, 9).toISOString(), value, provider: 'APPLE_HEALTHKIT',
    }));
    mockUseWearableSamples.mockReturnValue({ data: { series: [{ ...STEADY.series[0], samples, buckets: undefined }] }, isError: false, isLoading: false });
    const { getByText } = await renderTab();
    jest.useRealTimers();
    expect(getByText(words)).toBeTruthy();
  });

  // REFINE-2-6: under 3 days there is nothing to compare, and the card of Roman under it says so.
  it.each([
    ['0 days', steps(), false], ['1 day', steps(5000), false], ['2 days', steps(5000, 5000), false], ['3 days', STEADY, true],
    ['3 samples of one day', { series: [{ metric: 'STEPS', sample_count: 3, samples: [8, 9, 10].map((h) => ({ start_at: new Date(2026, 4, 1, h).toISOString(), value: 900 })) }] }, false],
    ['3 days of a signal that is not watched', { series: [{ ...STEADY.series[0], metric: 'ACTIVE_ENERGY_KCAL' }] }, false],
  ])('the signal scan stands from 3 days of a watched signal on: %s', async (_days, data, stands) => {
    mockUseWearableSamples.mockReturnValue({ data, isError: false, isLoading: false });
    const view = await renderTab();
    expect(!!view.queryByText(/No notable shifts/i)).toBe(stands);
    expect(!!view.queryByText('Signal scan')).toBe(stands);
  });

  it('a shift over enough days is said as before', async () => {
    mockUseWearableSamples.mockReturnValue({ data: steps(10000, 9000, 5000), isError: false, isLoading: false });
    expect((await renderTab()).getByText('Steps down 50% over 30 days')).toBeTruthy();
  });

  it('HEALTH-EMPTY: a client without any health data gets no all-clear and no card of Roman', async () => {
    mockUseWearableSamples.mockReturnValue({ data: undefined, isError: false, isLoading: true });
    const view = await renderTab();
    expect(view.queryByTestId('coach-insight-loading')).toBeNull(); // Roman is not asked before the samples are known
    mockUseWearableSamples.mockReturnValue({
      data: { series: [{ metric: 'STEPS', sample_count: 0, samples: [] }] }, isError: false, isLoading: false,
    });
    await view.rerender(<HealthFitnessTab clientId="client_1" colors={colors} styles={styles} />);
    expect(view.queryByText(/No notable shifts/i)).toBeNull();
    expect(view.queryByText('Coach insights')).toBeNull();
    expect(view.queryByTestId('coach-insight-loading')).toBeNull();
    expect(view.getByText('The client page')).toBeTruthy();
  });
});

// S14 round 3: the coach wearable-prompts screen was orphaned (no route
// pointed at it). The Health tab now opens it for this client, only when the
// parent passes the handler (build flag + server flag both on).
describe('HealthFitnessTab — wearable coaching prompts entry', () => {
  beforeEach(() =>
    mockUseWearableSamples.mockReturnValue({ data: { series: [] }, isError: false, isLoading: false }),
  );

  it('shows no entry when the feature is off (no handler)', async () => {
    const { queryByTestId } = await renderTab();
    expect(queryByTestId('open-wearable-prompts')).toBeNull();
  });

  it('opens the prompts for this client when tapped', async () => {
    const onOpen = jest.fn();
    const { getByLabelText } = await render(
      <HealthFitnessTab clientId="client_1" colors={colors} styles={styles} onOpenWearablePrompts={onOpen} />,
    );
    await fireEvent.press(getByLabelText('Open wearable coaching prompts for this client'));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});
