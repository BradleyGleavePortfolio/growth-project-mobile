/**
 * @jest-environment ./src/__tests__/helpers/lsWorkoutPacific187.cjs
 *
 * Attack tests of the LS seat, round 4 of growth-project-mobile#1142: the change line and the chart, seven time zones, every
 * hour of two days, weigh-ins at five hours of the day, with and without missed days; this head beside 73b05f3a.
 */
// @ts-nocheck
import React from 'react';
import { Dimensions } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';

const mockSamples = jest.fn();
let mockParams: Record<string, unknown> = { metric: 'BODY_WEIGHT_KG', bucket: 'HEALTH_FITNESS' };
jest.mock('../../../../hooks/useWearableSamples', () => ({ useWearableSamples: (o: unknown) => mockSamples(o) }));
jest.mock('../../../../hooks/useWearablePreference', () => ({
  useWearablePreference: () => ({ mutate: jest.fn(), isPending: false }),
  useOptimisticPreferredProvider: () => null,
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true }),
  useRoute: () => ({ params: mockParams }),
}));
jest.mock('../components/useReduceMotion', () => ({ useReduceMotion: () => true }));

import NewDetail from '../MetricDetailScreen';
import OldDetail from '../LS1142OldMetricDetailScreen';

jest.setTimeout(1500000);
const log = (s: string) => process.stdout.write(`LSR4 ${s}\n`);
const HOUR = 3600000; const DAY = 24 * HOUR;
const Native = Intl.DateTimeFormat;
const clock = (at: number) => jest.useFakeTimers({
  now: at,
  doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'queueMicrotask', 'nextTick', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame'],
});
const zone = (tz: string) => jest.spyOn(Intl, 'DateTimeFormat').mockImplementation(((l?: string, o?: Intl.DateTimeFormatOptions) => new Native(l, { ...o, timeZone: o?.timeZone ?? tz })) as never);
afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });
/** The server: what lies in the window, one bucket a UTC day (wearable-samples.service.ts, date_trunc). */
const server = (times: number[], value: (t: number) => number, unit = 'kg') => (o: { from: string; to: string; metric: string }) => {
  const read = times.filter((t) => t >= Date.parse(o.from) && t <= Date.parse(o.to));
  const days = [...new Set(read.map((t) => Math.floor(t / DAY) * DAY))];
  const samples = read.map((t) => ({ provider: 'APPLE_HEALTHKIT', value: value(t), start_at: new Date(t).toISOString(), end_at: new Date(t).toISOString() }));
  return { data: { series: read.length ? [{ metric: o.metric, unit, provider_used: 'APPLE_HEALTHKIT', sample_count: read.length, samples,
    buckets: days.map((d) => ({ bucket_start: new Date(d).toISOString(), bucket_end: new Date(d + DAY).toISOString(), agg: value(read.filter((t) => Math.floor(t / DAY) * DAY === d)[0]), count: 1 })) }] : [] },
  isLoading: false, isError: false, error: null, refetch: jest.fn() };
};
const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const read = () => {
  const all = [...JSON.stringify(screen.toJSON()).matchAll(/"((?:Jan|Feb|Mar|Oct|Nov|Dec) \d+)"/g)].map((m) => m[1]);
  const chart = [...new Set(all)].map((s) => Date.UTC(s.startsWith('Jan') ? 2027 : 2026, M.indexOf(s.slice(0, 3)), Number(s.slice(4))));
  const node = screen.queryByText(/^(Down|Up|Level).* from |^Last 30 days$/);
  const text = node ? String(node.props.children) : null;
  const m = text && /from (\d+) (\w+) to (\d+) (\w+)$/.exec(text);
  const at = (d: string, mo: string) => Date.UTC(mo === 'Jan' ? 2027 : 2026, M.indexOf(mo), Number(d));
  return { first: Math.min(...chart), last: Math.max(...chart), text, from: m ? at(m[1], m[2]) : null, to: m ? at(m[3], m[4]) : null, n: chart.length };
};

it('the line and the chart start on the same day, whatever the zone, the hour of the look and the hour of the weigh-in', async () => {
  const wrong: string[] = []; let [cases, old, extra, same] = [0, 0, 0, 0];
  const ZONES: Array<[string, number]> = [['Pacific/Honolulu', -10], ['America/Los_Angeles', -8], ['America/New_York', -5], ['Europe/London', 0], ['Asia/Kolkata', 5.5], ['Pacific/Auckland', 13], ['Pacific/Kiritimati', 14]];
  for (const [tz, off] of ZONES) for (const at0 of [5, 7, 12, 19, 23]) for (let look = 0; look < 48; look += 3) for (const skip of [0, 3]) {
    const now = Date.UTC(2026, 11, 21) + look * HOUR + 20 * 60000;
    const times = Array.from({ length: 40 }, (_, i) => Date.UTC(2026, 11, 23) - (39 - i) * DAY + (at0 - off) * HOUR + 5 * 60000).filter((t, i) => t < now && (!skip || i % skip));
    const value = (t: number) => 90 - (t - Date.UTC(2026, 10, 1)) / DAY * 0.1;
    const got: Array<ReturnType<typeof read>> = [];
    for (const Page of [NewDetail, OldDetail]) {
      zone(tz); clock(now); const answers = server(times, value); mockSamples.mockImplementation(answers as never);
      const page = await render(<Page />);
      got.push(read());
      if (Page === NewDetail) {
        const m = got[0]; const id = `${tz} look ${new Date(now).toISOString()} weighs ${at0} skip ${skip}`;
        const pts = answers({ ...(mockSamples.mock.calls.slice(-1)[0][0]), metric: 'BODY_WEIGHT_KG' }).data.series[0].buckets.map((b) => Date.parse(b.bucket_start));
        cases++; if (pts.length > 30 || pts[0] < m.first) extra++;
        const shown = pts.filter((x) => x >= m.first);
        // The chart starts 29 days before its last day, or on the first weigh-in when none is older.
        if (m.first !== Math.max(m.last - 29 * DAY, pts[0])) wrong.push(`${id}: the chart has ${(m.last - m.first) / DAY + 1} days ${m.n}`);
        if (pts.includes(m.first)) { same++; if (m.from !== m.first) wrong.push(`${id}: line ${m.text}, not the chart's first day`); }
        if (m.from !== shown[0]) wrong.push(`${id}: line ${m.text}, chart from ${new Date(m.first).toISOString()}, first shown ${new Date(shown[0]).toISOString()}`);
        if (m.to !== pts[pts.length - 1]) wrong.push(`${id}: line ends ${m.text}`);
        await fireEvent.press(screen.getByRole('tab', { name: 'Week' }));
        const w = read(); const wk = pts.filter((x) => x >= w.first);
        if (w.first !== Math.max(w.last - 6 * DAY, pts[0]) || w.from !== wk[0]) wrong.push(`${id}: week ${w.text} chart ${new Date(w.first).toISOString()}`);
        await fireEvent.press(screen.getByRole('tab', { name: 'Month' }));
        if (read().text !== m.text) wrong.push(`${id}: Month after Week says ${read().text}`);
      } else if (got[1].from != null && got[1].from < got[1].first) old++;
      await page.unmount(); jest.restoreAllMocks(); jest.useRealTimers();
    }
  }
  log(`month cases ${cases}; a weigh-in on the chart's first day in ${same}; with a day read that the chart does not show ${extra}; line before the chart at 73b05f3a ${old}; wrong now ${wrong.length}`);
  wrong.slice(0, 60).forEach((x) => log(`month WRONG ${x}`));
  expect(wrong).toEqual([]);
});

it.each([
  ['none in the 30 days, one on the 31st', [30]], ['one on the 31st and one today', [30, 0]], ['one on the 31st and one ten days ago', [30, 10]], ['two on the 31st and 30th back', [30, 29]], ['one today', [0]], ['nothing', []],
])('few weigh-ins: %s', async (name, back) => {
  for (const Page of [NewDetail, OldDetail]) {
    zone('America/Los_Angeles'); clock(Date.UTC(2026, 11, 22, 14, 30));
    mockSamples.mockImplementation(server((back as number[]).map((b) => (b ? Date.UTC(2026, 11, 22, 15) - b * DAY : Date.UTC(2026, 11, 22, 13))), (t) => 90 - (t - Date.UTC(2026, 10, 1)) / DAY * 0.1) as never);
    const page = await render(<Page />);
    const texts = (JSON.stringify(screen.toJSON()).match(/"children":\["[^"]+"/g) ?? []).map((t) => t.slice(13, -1));
    log(`few ${name} | ${Page === NewDetail ? 'now' : 'before'} | ${screen.queryByText(/^(Down|Up|Level).* from |^Last 30 days$/)?.props.children} | ${[...new Set(texts)].filter((t) => /Nov|Dec|weigh-in|trend/i.test(t)).join(' / ')}`);
    await page.unmount(); jest.restoreAllMocks(); jest.useRealTimers();
  }
});

it.each(['RESTING_HEART_RATE_BPM', 'HEART_RATE_BPM', 'BODY_FAT_PCT', 'STEPS', 'ACTIVE_ENERGY_KCAL', 'WORKOUT_DURATION_MIN'])('%s says and draws what it did', async (metric) => {
  const size = { width: 390, height: 844, scale: 3, fontScale: 1 }; Dimensions.set({ window: size, screen: size });
  for (const clientId of [undefined, 'c1']) {
    mockParams = { metric, bucket: 'HEALTH_FITNESS', clientId };
    const seen: string[] = [];
    for (const Page of [NewDetail, OldDetail]) {
      clock(Date.UTC(2026, 11, 22, 14, 30));
      mockSamples.mockImplementation(server(Array.from({ length: 31 }, (_, i) => Date.UTC(2026, 11, 22, 15) - (30 - i) * DAY), (t) => 40 + (t / DAY) % 13, metric === 'STEPS' ? 'count' : 'x') as never);
      const page = await render(<Page />);
      seen.push(JSON.stringify(screen.toJSON())); await page.unmount(); jest.useRealTimers();
    }
    expect(seen[0]).toBe(seen[1]);
  }
  mockParams = { metric: 'BODY_WEIGHT_KG', bucket: 'HEALTH_FITNESS' };
});
