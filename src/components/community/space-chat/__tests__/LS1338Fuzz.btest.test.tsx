/** LS seat, #1338: random taps, reads, refusals, lost answers and other people's signs against the real hook. */
import React from 'react';
import { act, renderHook } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HapticService } from '../../../../ui/haptics/haptics.service';

const mockApi = { get: jest.fn(), post: jest.fn(), delete: jest.fn() };
jest.mock('../../../../services/api', () => ({ __esModule: true, default: mockApi }));
jest.mock('../../../../storage/mmkv', () => ({ cacheStorage: { getString: () => undefined, getStringAsync: async () => undefined, set: async () => undefined, delete: async () => undefined, getAllKeys: async () => [] } }));
jest.mock('../../../../hooks/useCommunity', () => ({
  useCommunityMe: () => ({ dataUpdatedAt: 0 }), communityKeys: { cohorts: () => ['community', 'cohorts'], me: () => ['community', 'me'] },
}));
const { useSpaceChat } = require('../useSpaceChat') as typeof import('../useSpaceChat');

const SIGNS = ['\u{1F44D}', '\u{1F4AA}', '\u2764\uFE0F'];
const IDS = ['m1', 'm2'];
type Srv = Record<string, { others: Record<string, number>; mine: string[]; order: string[] }>;
const rng = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const summary = (s: Srv[string]) => s.order.map((emoji) => ({ emoji, count: (s.others[emoji] ?? 0) + (s.mine.includes(emoji) ? 1 : 0), reacted_by_me: s.mine.includes(emoji) })).filter((r) => r.count > 0);
const tick = () => act(async () => { await new Promise((go) => setTimeout(go, 0)); await new Promise((go) => setTimeout(go, 0)); });

type Kind = 'ok' | 'refused' | 'lost';
type Flight = { label: string; steps: (() => void)[] };

async function run(seed: number, faults: boolean, steps = 40) {
  const r = rng(seed);
  const srv: Srv = Object.fromEntries(IDS.map((id) => [id, { others: { [SIGNS[0]]: 2, [SIGNS[1]]: 1 }, mine: r() < 0.5 ? [SIGNS[0]] : [], order: [SIGNS[0], SIGNS[1]] }]));
  const flights: Flight[] = [];
  const most: Record<string, number> = {}; const see = () => IDS.forEach((id) => SIGNS.forEach((e) => { const k = `${id} ${e}`; most[k] = Math.max(most[k] ?? 0, srv[id].others[e] ?? 0); })); see();
  let sends = 0; const log: string[] = [];
  const page = () => ({ messages: IDS.map((id) => ({ id, cohort_id: 'c', sender_user_id: 'u2', body: id, kind: 'text', created_at: '2026-10-22T10:05:00.000Z', updated_at: '', edited: false, deleted: false, parent_message_id: null, sender: { id: 'u2', name: 'Ben', is_coach: false }, reactions: summary(srv[id]) })), next_before: null });
  mockApi.get.mockReset().mockImplementation((url: string) => {
    if (url.endsWith('/read')) return Promise.resolve({ data: { last_read_at: null, last_read_message_id: null } });
    return new Promise((go, no) => {
      let snap: unknown;
      const bad = faults && !process.env.LSREADOK && r() < 0.1;
      flights.push({ label: 'read', steps: [() => { snap = page(); }, () => { if (bad) no({ isAxiosError: true, response: { status: 500 } }); else go({ data: snap }); }] });
    });
  });
  const write = (url: string, emoji: string, on: boolean) => new Promise((go, no) => {
    sends += 1;
    const id = /messages\/([^/]+)\//.exec(url)![1];
    const how: Kind = !faults || r() < 0.7 ? 'ok' : r() < 0.5 ? 'refused' : 'lost';
    let snap: unknown;
    flights.push({ label: `${on ? 'on' : 'off'} ${id} ${SIGNS.indexOf(emoji)} ${how}`, steps: [() => {
      if (how === 'refused') return;
      const s = srv[id];
      s.mine = s.mine.filter((x) => x !== emoji).concat(on ? [emoji] : []);
      if (!s.order.includes(emoji)) s.order.push(emoji);
      snap = { reactions: summary(s) };
    }, () => { if (how === 'ok') go({ data: snap }); else no({ isAxiosError: true, response: how === 'lost' ? undefined : { status: 429 } }); }] });
  });
  mockApi.post.mockReset().mockImplementation((url: string, b: { emoji: string }) => write(url, b.emoji, true));
  mockApi.delete.mockReset().mockImplementation((url: string, c: { data: { emoji: string } }) => write(url, c.data.emoji, false));
  const errs = jest.spyOn(HapticService, 'error').mockImplementation(async () => undefined);
  const qc = new QueryClient({ defaultOptions: { queries: { retryDelay: 0, gcTime: Infinity } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  const h = await renderHook(() => useSpaceChat('c', 'me', true, false), { wrapper });
  const step1 = async (f: Flight) => { log.push(`${f.label}:${f.steps.length === 2 ? 'arrives' : 'answers'}`); f.steps.shift()!(); if (!f.steps.length) flights.splice(flights.indexOf(f), 1); await tick(); };
  await tick();
  while (flights.length) await step1(flights[0]);
  const shown = (id: string) => (h.result.current.messages.find((m) => m.id === id)?.reactions ?? []).map((x) => ({ ...x }));
  const wish: Record<string, boolean> = {};
  const bad: string[] = [];
  const check = (when: string) => {
    for (const id of IDS) for (const x of shown(id)) {
      const others = most[`${id} ${x.emoji}`] ?? 0;
      if (x.count < 1 || !Number.isInteger(x.count)) bad.push(`${when}: ${id} count ${x.count}`);
      if (x.reacted_by_me && x.count > others + 1) bad.push(`${when}: ${id} ${SIGNS.indexOf(x.emoji)} shows ${x.count}, others ${others}`);
      if (!x.reacted_by_me && x.count > others) bad.push(`${when}: ${id} ${SIGNS.indexOf(x.emoji)} shows ${x.count} not mine, others ${others}`);
      if (new Set(shown(id).map((y) => y.emoji)).size !== shown(id).length) bad.push(`${when}: twice`);
    }
  };
  let taps = 0;
  for (let i = 0; i < steps; i += 1) {
    const x = r();
    if (x >= 0.95) { const id = IDS[Math.floor(r() * 2)]; const e = SIGNS[Math.floor(r() * 3)]; const s = srv[id]; s.others[e] = Math.max(0, (s.others[e] ?? 0) + (r() < 0.6 ? 1 : -1)); if (!s.order.includes(e)) s.order.push(e); see(); log.push(`others ${id} ${SIGNS.indexOf(e)} = ${s.others[e]}`); }
    else if (x < 0.4) {
      const id = IDS[Math.floor(r() * 2)]; const e = SIGNS[Math.floor(r() * 3)];
      const before = shown(id).some((y) => y.emoji === e && y.reacted_by_me);
      log.push(`tap ${id} ${SIGNS.indexOf(e)} -> ${!before}`);
      await act(async () => { h.result.current.react(id, e); });
      taps += 1; wish[`${id} ${e}`] = !before;
      if (shown(id).some((y) => y.emoji === e && y.reacted_by_me) === before) bad.push(`step ${i}: a tap drew nothing`);
    } else if (x < 0.5) { log.push('poll'); await act(async () => { void qc.invalidateQueries({ queryKey: ['community', 'space-chat', 'me', 'c'] }); }); await tick(); }
    else if (flights.length) await step1(flights[Math.floor(r() * flights.length)]);
    check(`step ${i}`);
    if (!faults) for (const [k, on] of Object.entries(wish)) { const [id, e] = k.split(' '); if (shown(id).some((y) => y.emoji === e && y.reacted_by_me) !== on) bad.push(`step ${i}: ${id} ${SIGNS.indexOf(e)} is not what was tapped`); }
  }
  let n = 0;
  while (flights.length && n < 400) { await step1(flights[Math.floor(r() * flights.length)]); check('drain'); n += 1; }
  await tick();
  const mineOf = (rows: { emoji: string; reacted_by_me: boolean }[]) => rows.filter((y) => y.reacted_by_me).map((y) => y.emoji).sort().join();
  const ownWrong = IDS.filter((id) => mineOf(shown(id)) !== mineOf(summary(srv[id])));
  await act(async () => { void qc.invalidateQueries({ queryKey: ['community', 'space-chat', 'me', 'c'] }); }); await tick();
  while (flights.length) await step1(flights[0]);
  const end = IDS.map((id) => ({ id, shown: shown(id), server: summary(srv[id]) }));
  const stale = end.filter((x) => JSON.stringify([...x.shown].sort((a, b) => (a.emoji < b.emoji ? -1 : 1))) !== JSON.stringify([...x.server].sort((a, b) => (a.emoji < b.emoji ? -1 : 1))));
  const unmet = Object.entries(wish).filter(([k, on]) => { const [id, e] = k.split(' '); return srv[id].mine.includes(e) !== on; }).length;
  const out = { seed, bad: [...new Set(bad)], stale, ownWrong, unmet, ticks: errs.mock.calls.length, taps, sends, log, n };
  await h.unmount(); qc.clear(); errs.mockRestore();
  return out;
}

const N = Number(process.env.LSN ?? 150);
it('no fault: at every step the page shows what was tapped, never counts twice, and ends as the server', async () => {
  const out = [];
  for (let s = 1; s <= N; s += 1) out.push(await run(s, false));
  const wrong = out.filter((o) => o.bad.length || o.stale.length || o.ownWrong.length || o.unmet || o.ticks);
  console.log(`no fault: runs ${out.length}, taps ${out.reduce((a, o) => a + o.taps, 0)}, sends ${out.reduce((a, o) => a + o.sends, 0)}, wrong ${wrong.length}`, JSON.stringify(wrong.slice(0, 2), null, 1));
  expect(wrong).toHaveLength(0);
}, 600000);
it('refusals and lost answers', async () => {
  const out = [];
  for (let s = 1001; s <= 1000 + N; s += 1) out.push(await run(s, true));
  const wrong = out.filter((o) => o.bad.length || o.stale.length || o.ownWrong.length);
  require('fs').writeFileSync(process.env.LSOUT ?? '/tmp/ls1338.json', JSON.stringify(wrong));
  const silent = out.filter((o) => o.unmet && o.ticks === 0);
  console.log(`faults: runs ${out.length}, taps ${out.reduce((a, o) => a + o.taps, 0)}, sends ${out.reduce((a, o) => a + o.sends, 0)}, ticks ${out.reduce((a, o) => a + o.ticks, 0)}, wrong ${wrong.length}, after the next read still wrong ${out.filter((o) => o.stale.length).length}, own sign wrong until then ${out.filter((o) => o.ownWrong.length).length}, bad count on the way ${out.filter((o) => o.bad.length).length}, unmet without a tick ${silent.length}`, JSON.stringify(wrong.slice(0, 3), null, 1));
  expect(wrong).toHaveLength(0);
}, 600000);
