/** LO round 4: Weight in Month and Week, read from a model of the server's own filter and UTC day buckets. */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import MetricDetailScreen from '../MetricDetailScreen';
import MetricDetailScreenOld from '../MetricDetailScreenOld';

const HOUR = 3600000;
const DAY = 24 * HOUR;
type Reading = { at: number; kg: number };
type Node = { type?: string; props?: Record<string, unknown>; children?: Array<Node | string> | null };

/** wearable-samples.service.ts: start_at < to, end_at > from, date_trunc('day') in UTC, the last reading of a bucket. */
export function serve(readings: Reading[], from: string, to: string) {
  const inside = readings.filter((r) => r.at < Date.parse(to) && r.at > Date.parse(from)).sort((a, b) => a.at - b.at);
  const by = new Map<number, Reading>();
  inside.forEach((r) => by.set(Math.floor(r.at / DAY) * DAY, r));
  return {
    data: { series: inside.length ? [{
      metric: 'BODY_WEIGHT_KG', unit: 'kg', provider_used: 'APPLE_HEALTHKIT', sample_count: inside.length,
      samples: inside.map((r) => ({ provider: 'APPLE_HEALTHKIT', value: r.kg, start_at: new Date(r.at).toISOString(), end_at: new Date(r.at).toISOString() })),
      buckets: [...by.entries()].map(([x, r]) => ({ bucket_start: new Date(x).toISOString(), bucket_end: new Date(x + DAY).toISOString(), agg: r.kg, count: 1 })),
    }] : [] },
    isLoading: false, isError: false, error: null, refetch: jest.fn(),
  };
}
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const short = (x: number) => `${new Date(x).getUTCDate()} ${MON[new Date(x).getUTCMonth()]}`;
const texts = (n: Node | string | Array<Node | string> | null | undefined): string[] => {
  if (n == null) return [];
  if (typeof n === 'string') return [n];
  if (Array.isArray(n)) return n.flatMap(texts);
  const own = n.type === 'Text' ? [(n.children ?? []).map((c) => texts(c).join('')).join('')] : [];
  return own.length ? own : (n.children ?? []).flatMap(texts);
};
const find = (n: Node | string | null | undefined, id: string): Node | null => {
  if (n == null || typeof n === 'string') return null;
  if (n.props?.testID === id) return n;
  for (const c of n.children ?? []) { const f = find(c, id); if (f) return f; }
  return null;
};
/** The days the chart writes on its scale, first and last, as "23 Nov". */
const scale = () => {
  const drawn = JSON.stringify(find(screen.toJSON() as unknown as Node, 'metric-weight-chart'));
  const all = [...new Set([...drawn.matchAll(/"((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d+)"/g)].map((m) => m[1]))];
  return all.map((d) => d.split(' ').reverse().join(' '));
};
const line = () => texts(screen.toJSON() as unknown as Node).find((t) => /^(Up|Down|Level|Last 30 days)/.test(t)) ?? null;
/** The whole page as words and styles, without the change line. */
const rest = () => JSON.stringify(screen.toJSON(), (_k, v) => (typeof v === 'string' && /^(Up|Down|Level).* from |^Last 30 days$/.test(v) ? '<line>' : v));

const dayOf = (now: number) => { const l = new Date(now); return Date.UTC(l.getFullYear(), l.getMonth(), l.getDate()); };
/** What the clock of this zone calls h:m on that day. */
const at = (y: number, mo: number, d: number, h: number, mi: number) => new Date(y, mo, d, h, mi).getTime();

export function months(zone: string, mockSamples: jest.Mock) {
  const clock = (now: number) => jest.useFakeTimers({ now, doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'queueMicrotask', 'nextTick', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame'] });
  afterEach(() => { jest.useRealTimers(); });
  const said: string[] = [];
  afterAll(() => { console.log(`LO1142 ${zone}\n${said.join("\n")}`); });
  /** Opens the page and reads Month, then Week. */
  async function read(Page: React.ComponentType, now: number, readings: Reading[]) {
    clock(now);
    mockSamples.mockImplementation((o: { from: string; to: string }) => serve(readings, o.from, o.to));
    const page = await render(<Page />);
    const month = { line: line(), scale: scale(), rest: rest() };
    await fireEvent.press(screen.getByRole('tab', { name: 'Week' }));
    const week = { line: line(), scale: scale(), rest: rest() };
    await fireEvent.press(screen.getByRole('tab', { name: 'Month' }));
    expect(line()).toBe(month.line); // there and back says the same
    await page.unmount();
    return { month, week };
  }
  const habit = (y: number, mo: number, d: number, h: number, mi: number, every = 1, n = 50): Reading[] =>
    Array.from({ length: n }, (_, i) => ({ at: at(y, mo, d - i * every, h, mi), kg: 80 + i * every * 0.1 }));

  it('the clock is the one of this zone', () => { expect(new Intl.DateTimeFormat().resolvedOptions().timeZone.replace('Calcutta', 'Kolkata')).toBe(zone); });

  it('a weigh-in every day: line and chart name the same first day, before and after it, at every hour, in Month and in Week', async () => {
    const wrong: string[] = [];
    let moved = 0; let cases = 0; let samePage = 0;
    for (const [y, mo, d] of [[2026, 11, 22], [2026, 10, 10], [2027, 2, 20]] as const) for (const [h, mi] of [[6, 30], [7, 5], [12, 10], [19, 30], [21, 15]] as const) {
      for (const [oh, om] of [[0, 5], [6, 0], [7, 0], [8, 1], [12, 0], [15, 59], [16, 5], [19, 10], [20, 31], [23, 55]] as const) {
        const now = at(y, mo, d, oh, om);
        const readings = habit(y, mo, d, h, mi).filter((r) => r.at <= now);
        const now4 = await read(MetricDetailScreen, now, readings);
        const old = await read(MetricDetailScreenOld, now, readings);
        for (const tab of ['month', 'week'] as const) {
          cases++;
          const t = now4[tab];
          const name = `${short(at(y, mo, d, 12, 0))}, weighs in ${h}:${mi}, opens ${oh}:${om}, ${tab}`;
          const m = /from (\d+ \w+) to (\d+ \w+)$/.exec(t.line ?? '');
          if (!m) { wrong.push(`${name}: says ${t.line}`); continue; }
          if (m[1] !== t.scale[0]) wrong.push(`${name}: the line starts ${m[1]}, the chart ${t.scale[0]}`);
          if (t.line !== old[tab].line) moved++;
          // Nothing but this one line may differ from the page both seats approved; in Week not even that.
          if (tab === 'week' && t.line !== old.week.line) wrong.push(`${name}: Week changed from ${old.week.line} to ${t.line}`);
          if (t.rest === old[tab].rest) samePage++; else wrong.push(`${name}: something besides the line changed`);
        }
      }
    }
    said.push(`daily: ${cases} readings of the page, the line differs from 73b05f3a in ${moved}, all else the same in ${samePage}`);
    expect(wrong).toEqual([]);
  });

  it('before and after the weigh-in of the day, in the words a person reads', async () => {
    for (const [when, h, mi] of [['morning', 7, 5], ['evening', 19, 30]] as const) {
      for (const [say, oh, om] of [['before', h, 0], ['after', h + 1, 10]] as const) {
        const now = at(2026, 11, 22, oh, om);
        const r = habit(2026, 11, 22, h, mi).filter((x) => x.at <= now);
        const a = await read(MetricDetailScreen, now, r); const b = await read(MetricDetailScreenOld, now, r);
        said.push(`${when}, ${say}: Month "${a.month.line}" over ${a.month.scale.join(' to ')}; was "${b.month.line}"; Week "${a.week.line}" over ${a.week.scale.join(' to ')}`);
      }
    }
  });

  it('not every day: the line starts on the first weigh-in the chart draws, and its percent is of the two days it names', async () => {
    const wrong: string[] = [];
    for (const every of [2, 3, 7, 10, 14, 29, 30]) for (const [h, mi] of [[7, 5], [19, 30]] as const) for (const back of [0, 1, 2, 5]) for (const [oh, om] of [[6, 0], [12, 0], [23, 55]] as const) {
      const now = at(2026, 11, 22, oh, om);
      const readings = habit(2026, 11, 22 - back, h, mi, every, 12).filter((r) => r.at <= now);
      clock(now);
      mockSamples.mockImplementation((o: { from: string; to: string }) => serve(readings, o.from, o.to));
      const page = await render(<MetricDetailScreen />);
      const asked = mockSamples.mock.calls[mockSamples.mock.calls.length - 1][0] as { from: string; to: string };
      const got = (serve(readings, asked.from, asked.to).data.series[0]?.buckets ?? []).map((b) => ({ x: Date.parse(b.bucket_start), kg: b.agg }));
      const name = `every ${every} days at ${h}:${mi}, last ${back} days ago, opens ${oh}:${om}`;
      if (got.length) {
        const local = new Date(now); const today = Date.UTC(local.getFullYear(), local.getMonth(), local.getDate());
        const start = Math.max(today, got[got.length - 1].x) - 29 * DAY;
        const shown = got.filter((g) => g.x >= start);
        const l = line();
        if (shown.length < 2) { if (l !== 'Last 30 days') wrong.push(`${name}: ${l}`); }
        else {
          const pct = ((shown[shown.length - 1].kg - shown[0].kg) / shown[0].kg) * 100;
          const want = `${Math.abs(pct).toFixed(0) === '0' ? 'Level' : `${pct > 0 ? 'Up' : 'Down'} ${Math.abs(pct).toFixed(0)}%`} from ${short(shown[0].x)} to ${short(shown[shown.length - 1].x)}`;
          if (l !== want) wrong.push(`${name}: "${l}", expected "${want}"`);
        }
      }
      await page.unmount();
    }
    expect(wrong).toEqual([]);
  });

  it('weigh-ins at uneven times, some days twice, some not at all, opened at any minute of three months', async () => {
    let seed = 1142; const dice = () => { seed = (seed + 0x6d2b79f5) | 0; let q = Math.imul(seed ^ (seed >>> 15), 1 | seed); q = (q + Math.imul(q ^ (q >>> 7), 61 | q)) ^ q; return ((q ^ (q >>> 14)) >>> 0) / 4294967296; };
    const people = new Set<string>();
    const wrong: string[] = []; let cut = 0; let same = 0;
    for (let n = 0; n < 400; n++) {
      const now = at(2026, 9, 20 + Math.floor(dice() * 90), Math.floor(dice() * 24), Math.floor(dice() * 60));
      const share = 0.2 + dice() * 1.2; const readings: Reading[] = [];
      for (let k = 0; k < 40; k++) { const day = new Date(now); day.setDate(day.getDate() - k); for (let c = 0; c < 2; c++) if (dice() < share / 2) { const r = at(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(dice() * 24), Math.floor(dice() * 60)); if (r <= now) readings.push({ at: r, kg: 78 + dice() * 6 }); } }
      const a = await read(MetricDetailScreen, now, readings);
      const asked = mockSamples.mock.calls[mockSamples.mock.calls.length - 1][0] as { from: string; to: string };
      const b = await read(MetricDetailScreenOld, now, readings);
      const got = (serve(readings, asked.from, asked.to).data.series[0]?.buckets ?? []).map((x) => Date.parse(x.bucket_start));
      if (a.month.rest !== b.month.rest || a.week.rest !== b.week.rest) wrong.push(`${n}: something besides the line changed`);
      if (a.week.line !== b.week.line) wrong.push(`${n}: Week changed`);
      if (got.length < 2) continue;
      const first = a.month.scale[0]; const start = got.find((x) => short(x) === first) ?? got.find((x) => x > Math.max(got[got.length - 1], dayOf(now)) - 30 * DAY)!;
      const m = /from (\d+ \w+) to (\d+ \w+)$/.exec((a.month.line ?? '').replace(/Sept/g, 'Sep'));
      people.add(`${now} ${a.month.line}`);
      if (a.month.line === b.month.line) same++; else cut++;
      if (!m) { if (got.filter((x) => x >= start).length > 1) wrong.push(`${n}: says ${a.month.line}`); } else if (m[1] !== short(start) || m[2] !== short(got[got.length - 1])) wrong.push(`${n}: ${a.month.line}, the chart from ${first}, first weigh-in it draws ${short(start)}`);
    }
    said.push(`uneven: ${people.size} different people with two weigh-ins or more, the Month line changed in ${cut}, the same in ${same}`);
    expect(wrong).toEqual([]);
  });

  it('few weigh-ins: none, one, one of the 31st day alone, the 31st day and today', async () => {
    const now = at(2026, 11, 22, 6, 10);
    const old31 = { at: at(2026, 10, 22, 7, 5), kg: 85 };
    for (const [name, r] of [
      ['one, two days ago', [{ at: at(2026, 11, 20, 7, 5), kg: 82 }]],
      ['one, on the 31st day', [old31]],
      ['the 31st day and yesterday', [old31, { at: at(2026, 11, 21, 7, 5), kg: 82 }]],
      ['the 31st day, the 30th and yesterday', [old31, { at: at(2026, 10, 23, 7, 5), kg: 84 }, { at: at(2026, 11, 21, 7, 5), kg: 82 }]],
    ] as Array<[string, Reading[]]>) {
      const a = await read(MetricDetailScreen, now, r); const b = await read(MetricDetailScreenOld, now, r);
      said.push(`${name}: Month "${a.month.line}" over ${a.month.scale.join(' to ')}, was "${b.month.line}"; Week "${a.week.line}", was "${b.week.line}"; the rest ${a.month.rest === b.month.rest && a.week.rest === b.week.rest ? 'the same' : 'CHANGED'}`);
      expect(a.month.rest).toBe(b.month.rest);
    }
  });
}
