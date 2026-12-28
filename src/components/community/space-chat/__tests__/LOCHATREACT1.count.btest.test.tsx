/**
 * LO-CHAT-REACTIONS-M-1: the number under a message in a lively space. The real hook against a server that keeps one of each
 * sign for each person (community-reactions.service.ts) and answers taps and reads late, out of step, or not at all, while
 * other people tap too. Whatever the order: never below one, never the same sign twice, and once all is answered the page
 * says about this person what the server holds; one more read and every number is the server's.
 */
import React from 'react';
import { act, renderHook } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockApi = { get: jest.fn(), post: jest.fn(), delete: jest.fn() };
jest.mock('../../../../services/api', () => ({ __esModule: true, default: mockApi }));
jest.mock('../../../../storage/mmkv', () => ({ cacheStorage: { getString: () => undefined, getStringAsync: async () => undefined, set: async () => undefined, delete: async () => undefined, getAllKeys: async () => [] } }));
jest.mock('../../../../hooks/useCommunity', () => ({
  useCommunityMe: () => ({ dataUpdatedAt: 0 }),
  communityKeys: { cohorts: () => ['community', 'cohorts'], me: () => ['community', 'me'] },
}));
const { useSpaceChat } = require('../useSpaceChat') as typeof import('../useSpaceChat');

const LIKE = '\u{1F44D}', STRONG = '\u{1F4AA}', FIRE = '\u{1F525}';
const SIGNS = [LIKE, STRONG, FIRE];
type Row = { emoji: string; count: number; reacted_by_me: boolean };
const rng = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };

function world(seed: number, refusals: boolean) {
  const rand = rng(seed);
  let rows: { who: string; sign: string }[] = [{ who: 'a', sign: LIKE }, { who: 'b', sign: STRONG }];
  const state = (): Row[] => {
    const m = new Map<string, Row>();
    for (const r of rows) {
      const e = m.get(r.sign) ?? { emoji: r.sign, count: 0, reacted_by_me: false };
      e.count += 1; if (r.who === 'me') e.reacted_by_me = true; m.set(r.sign, e);
    }
    return [...m.values()];
  };
  const set = (who: string, sign: string, on: boolean) => {
    const has = rows.some((r) => r.who === who && r.sign === sign);
    if (on && !has) rows = [...rows, { who, sign }];
    if (!on) rows = rows.filter((r) => !(r.who === who && r.sign === sign));
  };
  // Each request has two steps: the server does it, then its answer travels.
  type Job = { step: () => void };
  const jobs: Job[] = [];
  const request = <T,>(work: () => T): Promise<T> => new Promise((ok, no) => {
    const lost = refusals && rand() < 0.25;
    const undone = lost && rand() < 0.5; // refused: the server did nothing; else done and the answer lost
    jobs.push({ step: () => {
      const got = undone ? undefined : work();
      jobs.push({ step: () => (lost ? no({ isAxiosError: true, response: undone ? { status: 429 } : undefined }) : ok(got as T)) });
    } });
  });
  let sent = 0; let running = 0; let most = 0;
  const tap = (sign: string, on: boolean) => {
    sent += 1; running += 1; most = Math.max(most, running);
    return request(() => { set('me', sign, on); return { data: { target_type: 'message', target_id: 'm', reactions: state() } }; }).finally(() => { running -= 1; });
  };
  mockApi.post.mockReset().mockImplementation((u: string, b: { emoji: string }) => (u.endsWith('/reactions') ? tap(b.emoji, true) : Promise.resolve({ data: {} })));
  mockApi.delete.mockReset().mockImplementation((u: string, c: { data: { emoji: string } }) => tap(c.data.emoji, false));
  let opened = false;
  const message = () => ({ id: 'm', cohort_id: 'c', sender_user_id: 'x', body: 'hi', kind: 'text', created_at: '2026-10-22T10:00:00.000Z', updated_at: '2026-10-22T10:00:00.000Z', edited: false, deleted: false, parent_message_id: null, voice_note: null, sender: { id: 'x', name: 'Ben', avatar_url: null, is_coach: false }, reactions: state() });
  mockApi.get.mockReset().mockImplementation((u: string) => {
    if (u.endsWith('/read')) return Promise.resolve({ data: { last_read_at: null, last_read_message_id: null } });
    if (!opened) { opened = true; return Promise.resolve({ data: { messages: [message()], next_before: null } }); }
    return new Promise((ok) => { jobs.push({ step: () => { const data = { messages: [message()], next_before: null }; jobs.push({ step: () => ok({ data }) }); } }); });
  });
  return { rand, jobs, state, set, stats: () => ({ sent, most }) };
}
const settle = () => act(async () => { for (let i = 0; i < 12; i += 1) await Promise.resolve(); await new Promise((r) => setTimeout(r, 0)); });

async function play(seed: number, refusals: boolean) {
  const w = world(seed, refusals);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  const h = await renderHook(() => useSpaceChat('c', 'me', true, false), { wrapper });
  await settle();
  const shown = () => (h.result.current.messages.find((m) => m.id === 'm')?.reactions ?? []) as Row[];
  const sane = (at: string) => {
    const now = shown();
    if (now.some((r) => r.count < 1) || new Set(now.map((r) => r.emoji)).size !== now.length) throw new Error(`seed ${seed} ${at}: ${JSON.stringify(now)}`);
  };
  sane('start');
  const wanted = new Map<string, boolean>();
  for (let i = 0; i < 24; i += 1) {
    const x = w.rand();
    if (x < 0.3) {
      const sign = SIGNS[Math.floor(w.rand() * 3)];
      const before = shown().some((r) => r.emoji === sign && r.reacted_by_me);
      await act(async () => { h.result.current.react('m', sign); });
      const after = shown().some((r) => r.emoji === sign && r.reacted_by_me);
      if (after === before) throw new Error(`seed ${seed} step ${i}: a tap changed nothing on the page`);
      wanted.set(sign, after);
    } else if (x < 0.45) await act(async () => { void qc.invalidateQueries({ queryKey: ['community', 'space-chat'] }); });
    else if (x < 0.55) w.set(w.rand() < 0.5 ? 'a' : 'b', SIGNS[Math.floor(w.rand() * 3)], w.rand() < 0.6);
    else if (w.jobs.length) { const j = w.jobs.splice(Math.floor(w.rand() * w.jobs.length), 1)[0]; j.step(); }
    await settle();
    sane(`step ${i}`);
  }
  for (let i = 0; i < 200 && w.jobs.length; i += 1) { w.jobs.splice(Math.floor(w.rand() * w.jobs.length), 1)[0].step(); await settle(); sane(`end ${i}`); }
  const mine = (rows: Row[]) => rows.filter((r) => r.reacted_by_me).map((r) => r.emoji).sort();
  const quiet = { page: mine(shown()), server: mine(w.state()), wanted: [...wanted].filter(([, on]) => on).map(([s]) => s).sort() };
  await act(async () => { void qc.invalidateQueries({ queryKey: ['community', 'space-chat'] }); });
  for (let i = 0; i < 50 && w.jobs.length; i += 1) { w.jobs.shift()!.step(); await settle(); }
  const last = { page: shown(), server: w.state() };
  await h.unmount(); qc.clear();
  return { quiet, last, ...w.stats() };
}

const SEEDS = Array.from({ length: Number(process.env.SEEDS ?? 60) }, (_, i) => i * 7919 + 11);
it('every answer comes, late and out of step: what this person tapped last is on the page and on the server', async () => {
  const wrong: unknown[] = [];
  for (const seed of SEEDS) {
    const r = await play(seed, false);
    if (JSON.stringify(r.quiet.page) !== JSON.stringify(r.quiet.server) || JSON.stringify(r.quiet.page) !== JSON.stringify(r.quiet.wanted) || r.most > 1) wrong.push({ seed, ...r });
    expect({ seed, rows: r.last.page }).toEqual({ seed, rows: r.last.server });
  }
  expect(wrong).toEqual([]);
}, 240000);

it('some are refused and some answers are lost: the page still ends as the server has it', async () => {
  const wrong: unknown[] = [];
  for (const seed of SEEDS) {
    const r = await play(seed, true);
    if (JSON.stringify(r.quiet.page) !== JSON.stringify(r.quiet.server) || r.most > 1) wrong.push({ seed, ...r });
    expect({ seed, rows: r.last.page }).toEqual({ seed, rows: r.last.server });
  }
  expect(wrong).toEqual([]);
}, 240000);
