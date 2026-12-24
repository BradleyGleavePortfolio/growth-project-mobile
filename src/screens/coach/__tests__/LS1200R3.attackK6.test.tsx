jest.mock('../CoachBookingOptionsScreen', () => jest.requireActual('../CoachBookingOptionsScreen.k6'));
/** Review seat LS, round 3 of growth-project-mobile#1200. Throwaway: never merge. Real page, hook, library and saved cache. */
import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react-native';
import type { BookingOptions, BookingOptionsView } from '../../../api/schedulingApi';

jest.mock('../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../api/schedulingApi'),
  schedulingApi: { getMyBookingOptions: jest.fn(), updateMyBookingOptions: jest.fn() },
}));

import { schedulingApi } from '../../../api/schedulingApi';
import * as now from '../../../services/queryClient';
import * as before from '../../../services/queryClient.r2';
import { openCacheValue, resetQueryCacheKeyForTests } from '../../../services/queryCacheCrypto';
import CoachBookingOptionsScreen from '../CoachBookingOptionsScreen';

type Code = Pick<typeof now, 'createIdentityPersistence'>;
const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
const FIRST: BookingOptionsView = { coach_id: 'coach-1', min_notice_minutes: 720, booking_window_days: 60, buffer_after_minutes: 15, buffer_before_minutes: 0, daily_max_sessions: 8, cancel_notice_hours: 24, defaults: { min_notice_minutes: 5, booking_window_days: 120, buffer_before_minutes: 0, buffer_after_minutes: 0, daily_max_sessions: null, cancel_notice_hours: 24 } };
let server: BookingOptionsView;
let sent: Partial<BookingOptions>[];
let line: (() => void)[];
let wait = false;
const running: { qc: QueryClient; kept: now.IdentityPersistence }[] = [];
const settle = (ms = 60) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const words = (m: number) => (m % 1440 === 0 ? `${m / 1440} day${m === 1440 ? '' : 's'}` : m % 60 === 0 ? `${m / 60} hours` : `${m} minutes`);
const refusal = (message: string) => ({ response: { status: 400, data: { code: 'INVALID_BOOKING_OPTIONS', message } } });

/** Server main: a part is merged into the row, notice against days is held on the merged result. */
function take(input: Partial<BookingOptions>) {
  const next = { ...server, ...input };
  if (next.min_notice_minutes >= next.booking_window_days * 1440) {
    throw refusal(`Minimum notice (${words(next.min_notice_minutes)}) must be shorter than how far ahead clients may book (${next.booking_window_days} day${next.booking_window_days === 1 ? '' : 's'}).`);
  }
  server = next;
  return server;
}

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date('2026-12-23T15:00:00Z'), advanceTimers: true });
  jest.clearAllMocks();
  await AsyncStorage.clear();
  (SecureStore as unknown as { __store: Map<string, string> }).__store.clear();
  resetQueryCacheKeyForTests();
  server = { ...FIRST }; sent = []; line = []; wait = false;
  api.getMyBookingOptions.mockImplementation(async () => server);
  api.updateMyBookingOptions.mockImplementation((input) => {
    sent.push(input);
    if (!wait) return Promise.resolve().then(() => take(input));
    return new Promise((ok, no) => line.push(() => { try { ok(take(input)); } catch (e) { no(e); } }));
  });
});
afterEach(async () => {
  await cleanup();
  running.splice(0).forEach(({ qc, kept }) => { kept.retire(); qc.clear(); });
  onlineManager.setOnline(true);
  jest.useRealTimers();
});

async function start(code: Code = now, who = 'coach-1', client?: QueryClient) {
  const qc = client ?? new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const kept = code.createIdentityPersistence(who, { client: qc });
  running.push({ qc, kept });
  let outcome = '';
  await act(async () => { const read = kept.restore({ timeoutMs: 4000 }); await jest.advanceTimersByTimeAsync(50); outcome = await read; });
  return {
    qc, kept, outcome,
    open: async () => {
      const view = await render(<QueryClientProvider client={qc}><CoachBookingOptionsScreen /></QueryClientProvider>);
      await settle();
      const text = (id: string) => (view.queryByTestId(id)?.props.children as string | undefined) ?? null;
      return {
        type: (field: string, typed: string) => fireEvent.changeText(view.getByTestId(`booking-options-${field}`), typed),
        shows: (field: string) => view.getByTestId(`booking-options-${field}`).props.value as string,
        press: async (id = 'save') => { await fireEvent.press(view.getByTestId(`booking-options-${id}`)); await settle(); },
        limit: async (on: boolean) => { await fireEvent(view.getByTestId('booking-options-daily-max-on'), 'valueChange', on); },
        error: (rule: string) => text(`booking-options-error-${rule}`),
        form: () => text('booking-options-form-error'),
        saved: () => !!text('booking-options-saved'),
        button: () => (within(view.getByTestId('booking-options-save') as never).queryByText('Saving') ? 'Saving' : 'Save booking options'),
        leave: async () => { await view.unmount(); await settle(); },
      };
    },
    /** The phone ends the app: nothing more is written, nothing more is answered. */
    close: async () => { kept.retire(); await cleanup(); line = []; await jest.advanceTimersByTimeAsync(100); },
  };
}
const blob = async (who = 'coach-1') => {
  const raw = await AsyncStorage.getItem(now.persisterKeyForUser(who));
  return raw ? JSON.parse(await openCacheValue(raw)) : null;
};
const readsOf = (b: { clientState: { queries: { queryKey: unknown; state: { status: string; data?: unknown } }[] } } | null) =>
  (b?.clientState.queries ?? []).map((q) => [JSON.stringify(q.queryKey), q.state.status, q.state.data]).sort();

const STEPS = ['first Save', 'second Save', 'third Save', 'first answer', 'second answer', 'third answer'] as const;
const LATER = [0, 40, 400, 950, 1100, 2600];
/** Three rules on a slow line, one page each; the app is closed `ms` after `step`. */
async function until(code: Code, step: number, ms: number) {
  wait = true;
  const app = await start(code);
  const rules: [string, string][] = [['buffer-after', '20'], ['cancel-notice', '48'], ['buffer-before', '10']];
  for (let i = 0; i <= 2 && i <= step; i += 1) {
    const page = await app.open();
    await page.type(...rules[i]);
    await page.press();
    if (i < step) await page.leave();
  }
  for (let i = 3; i <= step; i += 1) { line.shift()!(); await settle(i < step ? 700 : 0); }
  await settle(ms);
  const paused = app.qc.getMutationCache().getAll().filter((m) => m.state.isPaused).length;
  await app.close();
  wait = false;
  return paused;
}

describe.skip('the app is closed at a moment between the first Save and the last answer', () => {
  const cases = STEPS.flatMap((name, step) => LATER.map((ms) => [ms, name, step] as const));
  for (const [who, code] of [['this head', now], ['the head of round 2', before]] as [string, Code][]) {
    it.each(cases)(`written by ${who}, closed %i ms after the %s: every read is back, the next Save goes, once and alone`, async (ms, _name, step) => {
      await until(code, step, ms);
      const old = await blob();
      if (code === now && old) expect(old.clientState.mutations).toEqual([]);
      sent = [];
      const held = { ...server };
      const app = await start();
      expect(app.outcome).toBe(old ? 'restored' : 'empty');
      expect(readsOf({ clientState: { queries: app.qc.getQueryCache().getAll().map((q) => ({ queryKey: q.queryKey, state: q.state })) } })).toEqual(readsOf(old));
      expect(app.qc.getMutationCache().getAll()).toEqual([]);
      const page = await app.open();
      await page.type('window', '45');
      await page.press();
      expect([sent, page.button(), page.saved(), server]).toEqual([[{ booking_window_days: 45 }], 'Save booking options', true, { ...held, booking_window_days: 45 }]);
      await settle(3000);
      expect((await blob()).clientState.mutations).toEqual([]);
      await page.leave();
      const again = await app.open();
      await again.type('daily-max', '5');
      await again.press();
      expect([sent.length, sent[1], again.saved()]).toEqual([2, { daily_max_sessions: 5 }, true]);
    });
  }

  it('control: the same harness on the code of round 2 alone does lock, with two saves waiting in what was written', async () => {
    expect(await until(before, 2, 1100)).toBe(2);
    expect((await blob()).clientState.mutations.map((m: { state: { isPaused: boolean } }) => m.state.isPaused)).toEqual([true, true]);
    sent = [];
    const page = await (await start(before)).open();
    await page.type('window', '45');
    await page.press();
    await settle(60_000);
    expect([sent, page.button()]).toEqual([[], 'Saving']);
  });
});

it('what is written of the reads is the same, before and now: names, order, state', async () => {
  const got: unknown[] = [];
  const back: unknown[] = [];
  for (const code of [before, now] as Code[]) {
    await AsyncStorage.clear();
    jest.setSystemTime(new Date('2026-12-23T15:00:00Z'));
    const app = await start(code);
    const { qc } = app;
    qc.setQueryData(['habits'], [{ id: 'h1' }]);
    qc.setQueryData(['messages', 'inbox', { unread: true }], { pages: [[1], [2]], pageParams: [0, 1] });
    await qc.prefetchQuery({ queryKey: ['refused'], queryFn: () => Promise.reject(Object.assign(new Error('no'), { status: 403 })) });
    await qc.prefetchQuery({ queryKey: ['private'], queryFn: () => 1, meta: { persist: false } });
    void qc.prefetchQuery({ queryKey: ['on its way'], queryFn: () => new Promise(() => undefined) });
    void qc.prefetchInfiniteQuery({ queryKey: ['endless'], queryFn: async () => ({ n: 1 }), initialPageParam: 0 });
    wait = true;
    const one = await app.open(); await one.type('buffer-after', '20'); await one.press(); await one.leave();
    const two = await app.open(); await two.type('cancel-notice', '48'); await two.press();
    await settle(3000);
    const { clientState, ...rest } = await blob();
    const bare = (qs: { dehydratedAt?: number; state: { dataUpdatedAt?: number; errorUpdatedAt?: number } }[]) => qs.map(({ dehydratedAt: _at, ...q }) => ({ ...q, state: { ...q.state, dataUpdatedAt: !!q.state.dataUpdatedAt, errorUpdatedAt: !!q.state.errorUpdatedAt } }));
    got.push([Object.keys(rest), rest.buster, bare(clientState.queries)]);
    qc.removeQueries({ queryKey: ['on its way'] });
    await settle(3000);
    await app.close();
    wait = false; line = [];
    const next = await start(code);
    expect(next.outcome).toBe('restored');
    back.push(next.qc.getQueryCache().getAll().map((q) => [q.queryHash, q.state.status, q.state.data, q.state.fetchStatus]));
    next.kept.retire();
  }
  expect((got[1] as [unknown, unknown, unknown[]])[2].length).toBe(6);
  expect(got[1]).toEqual(got[0]);
  expect((back[1] as unknown[]).length).toBe(5);
  expect(back[1]).toEqual(back[0]);
});

describe('sign-out with one save under way and one that waits', () => {
  it.each([['before', true], ['after', false]])('the first is refused %s the next coach is in: nothing is left on the phone, the waiting one never goes', async (_w, early) => {
    wait = true;
    const app = await start();
    const one = await app.open(); await one.type('buffer-after', '20'); await one.press(); await one.leave();
    const two = await app.open(); await two.type('cancel-notice', '48'); await two.press();
    await settle(1500);
    // The order of signOut() in authActions.ts.
    await act(async () => { const d = now.retireAndDrainIdentityPersistences(); await jest.advanceTimersByTimeAsync(20); await d; });
    await now.purgePersistedQueryCacheForAllUsers();
    await act(async () => { await now.settleAndClearQueryCache(app.qc); });
    await two.leave();
    await settle(3000);
    expect((await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(now.QUERY_CACHE_KEY_PREFIX))).toEqual([]);
    expect(sent).toEqual([{ buffer_after_minutes: 20 }]);
    const failFirst = async () => { server = { ...server, booking_window_days: 0 }; line.shift()!(); await settle(); server = { ...FIRST, coach_id: 'coach-2', booking_window_days: 90 }; };
    if (early) await failFirst(); else server = { ...FIRST, coach_id: 'coach-2', booking_window_days: 90 };
    const next = await start(now, 'coach-2', app.qc);
    expect([next.outcome, app.qc.getQueryCache().getAll().length, app.qc.getMutationCache().getAll().length]).toEqual(['empty', 0, 0]);
    const page = await next.open();
    if (!early) await failFirst();
    expect(page.shows('window')).toBe('90');
    wait = false; sent = [];
    await page.type('buffer-before', '5');
    await page.press();
    expect([sent, page.saved(), server.coach_id]).toEqual([[{ buffer_before_minutes: 5 }], true, 'coach-2']);
    await settle(3000);
    expect((await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(now.QUERY_CACHE_KEY_PREFIX))).toEqual([now.persisterKeyForUser('coach-2')]);
    expect(JSON.stringify(await blob('coach-2'))).not.toContain('coach-1');
  });
});

describe('the line goes and comes back, the app stays open', () => {
  it('the first gets no answer after 30 seconds: it is told, the second goes then, each once', async () => {
    wait = true;
    const app = await start();
    const one = await app.open(); await one.type('buffer-after', '20'); await one.press(); await one.leave();
    const two = await app.open(); await two.type('cancel-notice', '48'); await two.press();
    await settle(29_000);
    expect([sent, two.button()]).toEqual([[{ buffer_after_minutes: 20 }], 'Saving']);
    server = { ...server, booking_window_days: 0 }; line.shift()!(); server = { ...server, booking_window_days: 60 };
    await settle(200);
    expect(sent).toEqual([{ buffer_after_minutes: 20 }, { cancel_notice_hours: 48 }]);
    line.shift()!(); await settle();
    expect([two.button(), two.saved(), server.cancel_notice_hours, server.buffer_after_minutes]).toEqual(['Save booking options', true, 48, 15]);
  });
  it.each([['before the first Save', 0], ['while the first is under way', 1], ['while the second waits', 2]])('the library is told that the line is gone %s: three saves, in order, each once', async (_w, at) => {
    wait = at > 0;
    const app = await start();
    const one = await app.open(); if (at === 0) onlineManager.setOnline(false); await one.type('buffer-after', '20'); await one.press();
    if (at === 1) onlineManager.setOnline(false);
    await one.leave();
    const two = await app.open(); await two.type('cancel-notice', '48'); await two.press(); await two.leave();
    if (at === 2) onlineManager.setOnline(false);
    const three = await app.open(); await three.type('buffer-before', '10'); await three.press();
    await settle(2000);
    expect((await blob()).clientState.mutations).toEqual([]);
    if (line.length) { line.shift()!(); }
    wait = false;
    await settle(5000);
    expect(sent.length).toBe(at === 0 ? 0 : 1);
    await act(async () => { onlineManager.setOnline(true); await jest.advanceTimersByTimeAsync(500); });
    expect([sent, three.button(), three.saved()]).toEqual([[{ buffer_after_minutes: 20 }, { cancel_notice_hours: 48 }, { buffer_before_minutes: 10 }], 'Save booking options', true]);
    expect([server.buffer_after_minutes, server.cancel_notice_hours, server.buffer_before_minutes]).toEqual([20, 48, 10]);
  });
});

describe('refusals', () => {
  it('server rule, notice not touched: the number that stands there is saved at the next Save, no other rule goes', async () => {
    const page = await (await start()).open();
    server = { ...server, min_notice_minutes: 2880, buffer_after_minutes: 45 };
    await page.type('window', '1'); await page.press();
    expect([page.error('min_notice_minutes'), page.shows('notice')]).toEqual(['Minimum notice (2 days) must be shorter than how far ahead clients may book (1 day).', '12']);
    await page.press();
    expect([sent, page.saved(), server.min_notice_minutes, server.booking_window_days, server.buffer_after_minutes]).toEqual([[{ booking_window_days: 1 }, { min_notice_minutes: 720, booking_window_days: 1 }], true, 720, 1, 45]);
    expect(page.shows('buffer-after')).toBe('45');
    await page.type('buffer-before', '5'); await page.press();
    expect(sent[2]).toEqual({ buffer_before_minutes: 5 });
  });
  it('one rule is named, then another: both go, then only what changed', async () => {
    const page = await (await start()).open();
    api.updateMyBookingOptions
      .mockImplementationOnce(async (i) => { sent.push(i); throw refusal('Buffer after each session (minutes) must be a whole number from 0 to 10.'); })
      .mockImplementationOnce(async (i) => { sent.push(i); throw refusal('Daily maximum (sessions) must be a whole number from 1 to 50, or empty for no limit.'); });
    await page.limit(false);
    await page.limit(true);
    await page.type('window', '45');
    await page.press();
    expect([!!page.error('buffer_after_minutes'), !!page.error('daily_max_sessions')]).toEqual([true, false]);
    await page.press();
    expect([!!page.error('buffer_after_minutes'), !!page.error('daily_max_sessions')]).toEqual([false, true]);
    await page.press();
    expect(sent).toEqual([{ booking_window_days: 45 }, { booking_window_days: 45, buffer_after_minutes: 15 }, { booking_window_days: 45, buffer_after_minutes: 15, daily_max_sessions: 8 }]);
    await page.type('window', '50'); await page.press();
    expect(sent[3]).toEqual({ booking_window_days: 50 });
  });
  it('no limit stands there and the limit is named: no limit goes as null', async () => {
    server = { ...server, daily_max_sessions: null };
    const page = await (await start()).open();
    api.updateMyBookingOptions.mockImplementationOnce(async (i) => { sent.push(i); throw refusal('Daily maximum (sessions) must be a whole number from 1 to 50, or empty for no limit.'); });
    await page.type('window', '45'); await page.press(); await page.press();
    expect(sent).toEqual([{ booking_window_days: 45 }, { booking_window_days: 45, daily_max_sessions: null }]);
  });
  it('refused, then the standard options, refused, saved: whole both times; a page opened again starts clean', async () => {
    const app = await start();
    const page = await app.open();
    server = { ...server, min_notice_minutes: 2880 };
    await page.type('window', '1'); await page.press();
    await page.press('defaults');
    api.updateMyBookingOptions.mockImplementationOnce(async (i) => { sent.push(i); throw refusal('Buffer after each session (minutes) must be a whole number from 0 to 10.'); });
    await page.press(); await page.press();
    expect(sent.slice(1)).toEqual([FIRST.defaults, FIRST.defaults]);
    await page.type('window', '30');
    server = { ...server, min_notice_minutes: 43_200 };
    await page.press();
    expect(page.error('min_notice_minutes')).toContain('30 days');
    await page.leave();
    const again = await app.open();
    await again.type('buffer-after', '5'); await again.press();
    expect(sent[sent.length - 1]).toEqual({ buffer_after_minutes: 5 });
  });
  it('refused, the app closed, started again: nothing of the refusal is left', async () => {
    const app = await start();
    const page = await app.open();
    server = { ...server, min_notice_minutes: 2880 };
    await page.type('window', '1'); await page.press();
    await settle(3000); await app.close(); sent = [];
    const next = await (await start()).open();
    await next.type('buffer-after', '5'); await next.press();
    expect([sent, next.saved()]).toEqual([[{ buffer_after_minutes: 5 }], true]);
  });
  const MIRROR = [[{ min_notice_minutes: 2880 }, { min_notice_minutes: 2880, booking_window_days: 60 }, {}], true];
  it('mirror, with the cure: the days ahead are the old number on the page, the notice was changed', async () => {
    const app = await start();
    wait = true;
    const one = await app.open(); await one.type('window', '1'); await one.press(); await one.leave();
    const page = await app.open();
    await page.press('unit-days'); await page.type('notice', '2'); await page.press();
    wait = false; line.shift()!(); await settle(200);
    expect(page.error('min_notice_minutes')).toBe('Minimum notice (2 days) must be shorter than how far ahead clients may book (1 day).');
    await page.press(); await page.type('window', '60'); await page.press();
    expect([sent.slice(1), page.saved()]).toEqual(MIRROR);
  });
});
