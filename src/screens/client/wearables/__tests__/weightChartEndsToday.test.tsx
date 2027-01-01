/**
 * @jest-environment ./src/__tests__/helpers/lsWorkoutPacific187.cjs
 *
 * HEALTH-C-M, fix round 1 (B2): the weight chart on Health ends today, and today is the phone's own day, as on the
 * Progress page. It was told the clock and cut it to a UTC day, so from 4 in the afternoon in Los Angeles and 7 in the
 * evening in New York (winter time) it ended tomorrow, and a weigh-in of two days ago already counted as missed.
 *
 * From the two reviews of round 1: "October 14" (btest/LO-1142-r1 at 6e136c18) and the two evening cases of December 22
 * (btest/LS-1142-r1 at 52591b96). From round 2: the week after an evening weigh-in (btest/LS-1142-r2 at dd653c8c). From
 * round 3: the two cases of Month (btest/LS-1142-r3 at 6de43b06). The whole file runs with the clock of Los Angeles.
 *
 * ONE-WEIGHT-M: the page of MetricDetailScreen itself, so clientProgressV2 is pinned off: with it on, a client's own weight is
 * BodyWeightPage, and what stands here stands for that page in bodyWeightPage.test.tsx.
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
import { featureFlags } from '../../../../config/featureFlags';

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
/** The dates the chart writes: "Dec 22" as a text of its own. The page's own dates stand in a line ("Wed, Dec 22"). */
const dates = (month = 'Dec') => [...new Set((JSON.stringify(screen.toJSON()).match(new RegExp(`"${month} \\d+"`, 'g')) ?? []).map((d) => d.slice(1, -1)))];
const clock = (at: number) => jest.useFakeTimers({
  now: at,
  doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'queueMicrotask', 'nextTick', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame'],
});
beforeEach(() => { jest.replaceProperty(featureFlags, 'clientProgressV2', false); });
afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });

it.each([
  ['noon', '2026-10-14T19:00:00Z'],
  ['half past six in the evening', '2026-10-15T01:30:00Z'],
])('Weight on Health, Los Angeles, October 14, %s: the scale ends on October 14', async (_name, iso) => {
  clock(Date.parse(iso));
  mockSamples.mockReturnValue(weighIns([2, 6, 9, 12, 14].map((d) => Date.UTC(2026, 9, d)), (i) => 81.2 - i * 0.4));
  await render(<MetricDetailScreen />);
  expect(screen.getByText('Latest reading, Oct 14')).toBeTruthy();
  expect(dates('Oct')).toEqual(['Oct 2', 'Oct 14']);
});

it('in the evening the weight chart ends today, never tomorrow', async () => {
  clock(Date.UTC(2026, 11, 23, 3));
  expect(new Date().getDate()).toBe(22);
  mockSamples.mockReturnValue(weighIns(tenDays(0)));
  await render(<MetricDetailScreen />);
  expect(screen.getByLabelText('Latest reading, Dec 22: 180.8 lb')).toBeTruthy();
  expect(dates()).toContain('Dec 22');
  expect(dates()).not.toContain('Dec 23');
});

it('in the evening a weigh-in of two days ago is not yet a gap, as on the Progress page', async () => {
  clock(Date.UTC(2026, 11, 23, 3));
  mockSamples.mockReturnValue(weighIns(tenDays(2)));
  await render(<MetricDetailScreen />);
  expect(screen.getByLabelText('Latest reading, Dec 20: 180.8 lb')).toBeTruthy();
  expect(screen.queryByText(/^No weigh-ins since/)).toBeNull();
});

describe('around the turn of a day, Tuesday 22 December in Los Angeles', () => {
  it.each([
    ['noon', Date.UTC(2026, 11, 22, 20), 22],
    ['4:05 in the afternoon, when the day of the server has turned', Date.UTC(2026, 11, 23, 0, 5), 22],
    ['half past six in the evening', Date.UTC(2026, 11, 23, 2, 30), 22],
    ['one minute before midnight', Date.UTC(2026, 11, 23, 7, 59), 22],
    ['one minute after midnight', Date.UTC(2026, 11, 23, 8, 1), 23],
  ])('%s: Month and Week both end on that day', async (_name, at, today) => {
    clock(at);
    expect(new Date().getDate()).toBe(today);
    mockSamples.mockReturnValue(weighIns(tenDays(0), (i) => 83 - i * 0.1));
    await render(<MetricDetailScreen />);
    expect(dates()).toEqual(['Dec 13', `Dec ${today}`]);
    await fireEvent.press(screen.getByRole('tab', { name: 'Week' }));
    // Seven days with today: none is lost at the start and none is added at the end.
    expect(dates()).toEqual([`Dec ${today - 6}`, `Dec ${today}`]);
    // The change under the number names the same week.
    expect(screen.getByText(new RegExp(`from Dec ${today - 6} to Dec 22$`))).toBeTruthy();
  });

  it('after an evening weigh-in, which the server files under the next day, the change under the number and the chart start on the same day', async () => {
    clock(Date.UTC(2026, 11, 23, 3)); // seven in the evening on 22 December
    mockSamples.mockReturnValue(weighIns([...tenDays(1), Date.UTC(2026, 11, 23)], (i) => 83 - i * 0.3));
    await render(<MetricDetailScreen />);
    await fireEvent.press(screen.getByRole('tab', { name: 'Week' }));
    expect(dates()).toEqual(['Dec 17', 'Dec 23']);
    expect(screen.getByText(/^Down .+ from/)).toHaveTextContent(/from Dec 17 to Dec 23$/);
  });

  it('three days without a weigh-in are a gap at any hour of that day', async () => {
    for (const at of [Date.UTC(2026, 11, 22, 20), Date.UTC(2026, 11, 23, 3)]) {
      clock(at);
      mockSamples.mockReturnValue(weighIns(tenDays(3)));
      const page = await render(<MetricDetailScreen />);
      expect(screen.getByText('No weigh-ins since Dec 19. Your trend is kept where it was.')).toBeTruthy();
      await page.unmount();
    }
  });

  it('left open over midnight the chart stays on the day it was read, with no false gap; opened again it ends on the new day', async () => {
    clock(Date.UTC(2026, 11, 23, 7, 58));
    mockSamples.mockReturnValue(weighIns(tenDays(2)));
    const page = await render(<MetricDetailScreen />);
    expect(dates()).toEqual(['Dec 11', 'Dec 22']);
    jest.setSystemTime(Date.UTC(2026, 11, 23, 8, 10));
    await fireEvent.press(screen.getByRole('tab', { name: 'Week' }));
    await fireEvent.press(screen.getByRole('tab', { name: 'Month' }));
    expect(dates()).toEqual(['Dec 11', 'Dec 22']);
    expect(screen.queryByText(/^No weigh-ins since/)).toBeNull();
    await page.unmount();
    await render(<MetricDetailScreen />);
    expect(dates()).toEqual(expect.arrayContaining(['Dec 11', 'Dec 23']));
  });
});

describe('Month: the change under the number starts on the day the chart starts', () => {
  // The page reads 30 times 24 hours, which touches 31 days; the chart draws the last 30 of them.
  const mornings = Array.from({ length: 31 }, (_, i) => Date.UTC(2026, 11, 22) - (30 - i) * DAY);
  const line = () => screen.getByText(/^(Down|Up|Level).* from /);

  it('opened at six in the morning by a person who weighs in at seven every day', async () => {
    clock(Date.UTC(2026, 11, 22, 14));
    // Today's weigh-in is not there yet; the one of 22 November at seven is, for the read starts at six of that day.
    mockSamples.mockReturnValue(weighIns(mornings.slice(0, -1), (i) => 85 - i * 0.1));
    await render(<MetricDetailScreen />);
    expect((mockSamples.mock.calls[mockSamples.mock.calls.length - 1][0] as { from: string }).from).toBe('2026-11-22T14:00:00.000Z');
    expect(dates('Nov')[0]).toBe('Nov 23');
    expect(line()).toHaveTextContent(/from Nov 23 to Dec 21$/);
  });

  it('after an evening weigh-in, which the server files under the next day', async () => {
    clock(Date.UTC(2026, 11, 23, 3));
    mockSamples.mockReturnValue(weighIns([...mornings.slice(1), Date.UTC(2026, 11, 23)], (i) => 85 - i * 0.1));
    await render(<MetricDetailScreen />);
    expect(dates('Nov')[0]).toBe('Nov 24');
    expect(line()).toHaveTextContent(/from Nov 24 to Dec 23$/);
  });

  it('with one weigh-in the line says what it said', async () => {
    clock(Date.UTC(2026, 11, 22, 20));
    mockSamples.mockReturnValue(weighIns([Date.UTC(2026, 11, 20)]));
    await render(<MetricDetailScreen />);
    expect(screen.getByText('Last 30 days')).toBeTruthy();
  });
});

it('New York, five past seven in the evening: the chart ends today', async () => {
  const Native = Intl.DateTimeFormat;
  jest.spyOn(Intl, 'DateTimeFormat').mockImplementation(((l?: string, o?: Intl.DateTimeFormatOptions) =>
    new Native(l, { ...o, timeZone: o?.timeZone ?? 'America/New_York' })) as never);
  clock(Date.UTC(2026, 11, 23, 0, 5));
  mockSamples.mockReturnValue(weighIns(tenDays(0)));
  await render(<MetricDetailScreen />);
  expect(dates()).toEqual(['Dec 13', 'Dec 22']);
});
