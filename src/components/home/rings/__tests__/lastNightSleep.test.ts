import type { WearableSamplesResponse } from '../../../../api/wearablesSamplesApi';
import { nightStages } from '../../../../screens/client/wearables/recoveryData';
import { lastNightSleep, sleepNight, sleepWeek } from '../homeRings';

const zone = 'America/Los_Angeles';
const data: WearableSamplesResponse = {
  version: 1, user_id: 'u1', bucket: 'SLEEP_RECOVERY',
  window: { from: '2026-10-02T07:00:00Z', to: '2026-10-10T07:00:00Z' },
  freshness: { providers: [] },
  series: [
    { metric: 'READINESS_SCORE', unit: 'score', provider_used: 'OURA', sample_count: 1,
      samples: [{ start_at: '2026-10-09T00:00:00.000Z', end_at: '2026-10-09T23:59:59.999Z', value: 78, provider: 'OURA' }] },
    { metric: 'SLEEP_TOTAL_MIN', unit: 'min', provider_used: 'OURA', sample_count: 1,
      samples: [{ start_at: '2026-10-09T05:00:00Z', end_at: '2026-10-09T12:20:00Z', value: 440, provider: 'OURA' }] },
  ],
};

it('uses the provider calendar date and overnight wake day, not the bedtime day', () => {
  expect(lastNightSleep(data, new Date('2026-10-09T20:00:00Z'), zone)).toEqual({ recovery: 78, asleepMin: 440 });
  expect(data.series[0]?.samples).toHaveLength(1); // cached response is not changed
});

it.each([
  ['America/Los_Angeles', '2026-10-09T15:00:00Z'],
  ['America/New_York', '2026-10-09T12:00:00Z'],
])('keeps real whole-day Oura readiness at 08:00 in %s', (timeZone, now) => {
  expect(lastNightSleep(data, new Date(now), timeZone)).toEqual({ recovery: 78, asleepMin: 440 });
});

it.each(['OURA', 'POLAR', 'FITBIT'] as const)('keeps whole-day %s sleep in London summer', (provider) => {
  const daily: WearableSamplesResponse = { ...data, series: [
    { ...data.series[1]!, provider_used: provider,
      samples: [{ start_at: '2026-10-09T00:00:00.000Z', end_at: '2026-10-09T23:59:59.999Z', value: 440, provider }] },
  ] };
  expect(lastNightSleep(daily, new Date('2026-10-09T07:00:00Z'), 'Europe/London')).toEqual({ recovery: null, asleepMin: 440 });
  expect(lastNightSleep(daily, new Date('2026-10-10T07:00:00Z'), 'Europe/London')).toEqual({ recovery: null, asleepMin: null });
});

it('uses the local end day for non-day-keyed scores too', () => {
  const scored: WearableSamplesResponse = { ...data, series: [
    { ...data.series[0]!, metric: 'RECOVERY_SCORE',
      samples: [{ ...data.series[0]!.samples[0]!, start_at: '2026-10-09T00:00:00.000Z', end_at: '2026-10-09T12:20:00Z' }] },
  ] };
  expect(lastNightSleep(scored, new Date('2026-10-09T15:00:00Z'), zone)).toEqual({ recovery: 78, asleepMin: null });
});

it('drops yesterday at local midnight, not UTC midnight', () => {
  expect(lastNightSleep(data, new Date('2026-10-10T06:59:59Z'), zone)).toEqual({ recovery: 78, asleepMin: 440 });
  expect(lastNightSleep(data, new Date('2026-10-10T07:00:00Z'), zone)).toEqual({ recovery: null, asleepMin: null });
});

it('does not show a future day just before local midnight; shows it after midnight', () => {
  expect(lastNightSleep(data, new Date('2026-10-09T06:59:59Z'), zone)).toEqual({ recovery: null, asleepMin: null });
  expect(lastNightSleep(data, new Date('2026-10-09T07:00:00Z'), zone)).toEqual({ recovery: 78, asleepMin: 440 });
});

it('re-evaluates the same cached samples in the current device zone after travel', () => {
  const now = new Date('2026-10-10T00:30:00Z');
  expect(lastNightSleep(data, now, zone)).toEqual({ recovery: 78, asleepMin: 440 });
  expect(lastNightSleep(data, now, 'Asia/Tokyo')).toEqual({ recovery: null, asleepMin: null });
  expect(lastNightSleep(data, now, zone)).toEqual({ recovery: 78, asleepMin: 440 });
});

it('filters each metric before falling back, never pairing a fresh score with old sleep stages', () => {
  const mixed: WearableSamplesResponse = { ...data, series: [
    { ...data.series[0]!, metric: 'RECOVERY_SCORE',
      samples: [{ ...data.series[0]!.samples[0]!, start_at: '2026-10-08T00:00:00.000Z', end_at: '2026-10-08T23:59:59.999Z', value: 12 }] },
    { ...data.series[0]!, metric: 'READINESS_SCORE' },
    { ...data.series[1]!, metric: 'SLEEP_LIGHT_MIN' },
    { ...data.series[1]!, metric: 'SLEEP_DEEP_MIN',
      samples: [{ ...data.series[1]!.samples[0]!, end_at: '2026-10-08T12:20:00Z' }] },
  ] };
  expect(lastNightSleep(mixed, new Date('2026-10-09T20:00:00Z'), zone)).toEqual({ recovery: 78, asleepMin: 440 });
});

it('has no current night for an older-only or absent response', () => {
  expect(lastNightSleep(data, new Date('2026-10-11T20:00:00Z'), zone)).toEqual({ recovery: null, asleepMin: null });
  expect(lastNightSleep(undefined, new Date('2026-10-09T20:00:00Z'), zone)).toEqual({ recovery: null, asleepMin: null });
});

it('uses current total sleep when the preferred duration is from an older night', () => {
  const mixed: WearableSamplesResponse = { ...data, series: [
    { ...data.series[1]!, metric: 'SLEEP_DURATION_MIN',
      samples: [{ ...data.series[1]!.samples[0]!, end_at: '2026-10-08T12:20:00Z' }] },
    { ...data.series[1]!, metric: 'SLEEP_TOTAL_MIN' },
  ] };
  expect(lastNightSleep(mixed, new Date('2026-10-09T20:00:00Z'), zone)).toEqual({ recovery: null, asleepMin: 440 });
});

describe('the night a page shows when there is no score (SLEEP-RING)', () => {
  const night = (day: string, minutes: number, metric: 'SLEEP_TOTAL_MIN' | 'HRV_MS' = 'SLEEP_TOTAL_MIN') => ({ ...data.series[1]!, metric,
    samples: [{ ...data.series[1]!.samples[0]!, start_at: `${day}T05:00:00Z`, end_at: `${day}T13:00:00Z`, value: minutes }] });
  const now = new Date('2026-10-09T20:00:00Z');

  it('is the same last night as on Home', () => {
    expect(sleepNight(data, now, zone)).toEqual({ asleepMin: lastNightSleep(data, now, zone).asleepMin, before: null });
  });

  it('without last night names the newest night of the week before, with its day', () => {
    const older = { ...data, series: [{ ...night('2026-10-05', 300), samples: [...night('2026-10-05', 300).samples, ...night('2026-10-07', 410).samples] }] };
    expect(sleepNight(older, now, zone)).toEqual({ asleepMin: null, before: { asleepMin: 410, day: '2026-10-07' } });
  });

  it('finds the night before over the change of the clocks, and across a new year', () => {
    expect(sleepNight({ ...data, series: [night('2026-11-01', 400)] }, new Date('2026-11-02T08:30:00Z'), zone).before?.day).toBe('2026-11-01');
    expect(sleepNight({ ...data, series: [night('2026-12-30', 400)] }, new Date('2027-01-01T20:00:00Z'), zone).before?.day).toBe('2026-12-30');
  });

  it('has no night at all when the week has none', () => {
    expect(sleepNight({ ...data, series: [night('2026-10-09', 60, 'HRV_MS')] }, now, zone)).toEqual({ asleepMin: null, before: null });
    expect(sleepNight({ ...data, series: [night('2026-10-01', 400)] }, now, zone)).toEqual({ asleepMin: null, before: null });
  });

  it('reads from seven days ago to the end of today, one window for the whole day', () => {
    const week = sleepWeek(new Date(2026, 9, 9, 8), undefined);
    expect(week).toEqual({ from: new Date(2026, 9, 2).toISOString(), to: new Date(2026, 9, 10).toISOString() });
    expect(sleepWeek(new Date(2026, 9, 9, 23, 59), undefined)).toEqual(week);
  });
});

describe('a nap is never last night (NAP-NIGHT)', () => {
  type Minutes = 'SLEEP_TOTAL_MIN' | 'SLEEP_REM_MIN' | 'SLEEP_DEEP_MIN' | 'SLEEP_LIGHT_MIN' | 'SLEEP_AWAKE_MIN';
  const now = new Date('2026-10-09T17:00:00-07:00');
  /** A sleep in Los Angeles, "08 22:50" to "09 06:40", with the whole of it asleep unless its minutes are given. */
  const sleep = (from: string, to: string, minutes: Record<string, number> = {}) => {
    const [start_at, end_at] = [from, to].map((at) => new Date(`2026-10-${at.replace(' ', 'T')}:00-07:00`).toISOString()) as [string, string];
    const all: Record<string, number> = { SLEEP_TOTAL_MIN: (Date.parse(end_at) - Date.parse(start_at)) / 60_000, ...minutes };
    return Object.entries(all).map(([metric, value]) => ({ metric: metric as Minutes, sample: { start_at, end_at, value, provider: 'HEALTH_CONNECT' as const } }));
  };
  /** As the server sends them: one list for each number, by the time it began. */
  const week = (...sleeps: ReturnType<typeof sleep>[]): WearableSamplesResponse => {
    const parts = sleeps.flat();
    return { ...data, series: [...new Set(parts.map((p) => p.metric))].map((metric) => {
      const samples = parts.filter((p) => p.metric === metric).map((p) => p.sample).sort((a, b) => a.start_at.localeCompare(b.start_at));
      return { metric, unit: 'min', provider_used: 'HEALTH_CONNECT' as const, sample_count: samples.length, samples };
    }) };
  };
  const night = sleep('08 22:50', '09 06:40');
  const nap = sleep('09 14:00', '09 15:00');
  const asleep = (...sleeps: ReturnType<typeof sleep>[]) => lastNightSleep(week(...sleeps), now, zone).asleepMin;

  it('the night of 7 h 50 min stays last night after a nap of an hour', () => {
    expect(asleep(night, nap)).toBe(470);
    expect(sleepNight(week(night, nap), now, zone)).toEqual({ asleepMin: 470, before: null });
  });

  it('the score of a tracker keeps its place beside the night', () => {
    const scored = { ...data, series: [data.series[0]!, ...week(night, nap).series] };
    expect(lastNightSleep(scored, now, zone)).toEqual({ recovery: 78, asleepMin: 470 });
  });

  it('a night in two parts counts whole, also when the first part ends before midnight', () => {
    expect(asleep(sleep('08 23:00', '09 02:30'), sleep('09 03:30', '09 06:50'), nap)).toBe(410);
    expect(asleep(sleep('08 22:00', '08 23:30'), sleep('09 00:30', '09 06:30'), nap)).toBe(450);
  });

  it('a watch and a phone that both write the same night count it once, the longer one', () => {
    expect(asleep(night, sleep('08 23:15', '09 07:00'), nap)).toBe(470);
    const watch = sleep('08 22:50', '09 06:40', { SLEEP_REM_MIN: 90, SLEEP_DEEP_MIN: 70, SLEEP_LIGHT_MIN: 280, SLEEP_AWAKE_MIN: 30 });
    expect(asleep(watch, sleep('08 23:15', '09 06:50', { SLEEP_LIGHT_MIN: 455 }), nap)).toBe(440);
  });

  const light = (minutes: number) => ({ SLEEP_LIGHT_MIN: minutes, SLEEP_AWAKE_MIN: 10 });

  it('an hour with stages before the night does not hide a night without them (the watch charges, the phone writes on)', () => {
    const charger = [sleep('08 21:30', '08 22:40', light(60)), sleep('08 23:15', '09 06:45')];
    expect(asleep(...charger)).toBe(520);
    expect(nightStages(week(...charger), zone)).toBeNull();
  });

  it('an hour with stages does not stand for the whole night beside it (the battery of the watch is empty)', () => {
    expect(asleep(sleep('08 22:50', '08 23:50', light(45)), sleep('08 23:00', '09 06:45'))).toBe(465);
  });

  it.each([
    ['second', sleep('08 23:00', '09 02:00', light(170)), sleep('09 03:00', '09 07:00')],
    ['first', sleep('08 23:00', '09 02:00'), sleep('09 03:00', '09 07:00', light(230))],
  ])('a night in two parts counts whole when the %s has no stages', (_which, first, second) => {
    expect(asleep(first, second)).toBe(420);
  });

  it('a night of which only the time awake is known counts by its total, not as zero', () => {
    expect(asleep(sleep('08 23:00', '09 06:30', { SLEEP_TOTAL_MIN: 425, SLEEP_AWAKE_MIN: 25 }))).toBe(425);
  });

  it('the stages stay when they tell most of the night', () => {
    // The watch writes the night in two parts, the phone writes it as one.
    const both = [sleep('08 23:00', '09 02:00', light(170)), sleep('09 03:15', '09 06:30', light(185)), sleep('08 23:00', '09 06:45')];
    expect(asleep(...both)).toBe(355);
    expect(nightStages(week(...both), zone)?.slices.map((s) => s.minutes)).toEqual([355, 20]);
    // A short doze before it has none.
    expect(asleep(sleep('08 21:30', '08 22:40'), sleep('08 22:50', '09 06:40', light(460)))).toBe(460);
  });

  it('yesterday evening\'s nap is not the night before, while last night is not in yet', () => {
    const early = week(sleep('07 22:50', '08 06:40'), sleep('08 19:00', '08 20:00'));
    expect(sleepNight(early, now, zone)).toEqual({ asleepMin: null, before: { asleepMin: 470, day: '2026-10-08' } });
  });

  it('who works at night and sleeps by day sees that sleep, with a nap before the shift too', () => {
    expect(asleep(sleep('08 08:30', '08 15:40'), sleep('09 08:30', '09 15:40'))).toBe(430);
    expect(asleep(sleep('09 08:30', '09 15:40'), sleep('09 18:30', '09 20:00'))).toBe(430);
  });

  it('the shorter sleep of somebody who turns back to sleeping at night is no nap', () => {
    expect(asleep(sleep('08 08:00', '08 15:30'), sleep('08 22:00', '09 05:00'))).toBe(420);
  });

  it('a short night, or a nap with no night on that day, is still shown', () => {
    expect(asleep(sleep('09 03:30', '09 06:00'))).toBe(150);
    expect(asleep(nap)).toBe(60);
  });

  it('the total of a whole day stays what the day shows, also beside a nap with its own times', () => {
    const daily = week(sleep('09 14:00', '09 15:00'));
    daily.series[0]!.samples.unshift({ start_at: '2026-10-09T00:00:00.000Z', end_at: '2026-10-09T23:59:59.999Z', value: 430, provider: 'HEALTH_CONNECT' });
    expect(lastNightSleep(daily, now, zone).asleepMin).toBe(430);
  });

  it('the stages are those of the night, not of the nap nor a mix of the two', () => {
    const staged = week(sleep('08 22:50', '09 06:40', { SLEEP_REM_MIN: 90, SLEEP_DEEP_MIN: 70, SLEEP_LIGHT_MIN: 280, SLEEP_AWAKE_MIN: 30 }),
      sleep('09 14:00', '09 15:00', { SLEEP_LIGHT_MIN: 50, SLEEP_AWAKE_MIN: 10 }));
    expect(nightStages(staged, zone)?.slices.map((s) => s.minutes)).toEqual([90, 70, 280, 30]);
    expect(lastNightSleep(staged, now, zone).asleepMin).toBe(440);
  });

  it('the newest night with stages is shown, and none without any', () => {
    const older = week(sleep('07 22:50', '08 06:40', { SLEEP_REM_MIN: 90, SLEEP_LIGHT_MIN: 300 }), night);
    expect(nightStages(older, zone)?.slices.map((s) => s.minutes)).toEqual([90, 300]);
    expect(nightStages(week(night), zone)).toBeNull();
    expect(nightStages(undefined, zone)).toBeNull();
  });
});
