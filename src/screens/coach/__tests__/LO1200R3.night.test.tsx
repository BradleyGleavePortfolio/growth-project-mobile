/** AUDIT LO round 3 on growth-project-mobile#1200: probes of the seat, never merged. Real pages, hooks, library and saved cache. */
import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createNavigationContainerRef, NavigationContainer, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react-native';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../utils/haptics', () => ({ mediumTap: jest.fn() }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
let mockCoach = 'coach-1';
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: mockCoach, role: 'coach' }) }));
jest.mock('../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../api/schedulingApi'),
  resolveClientTimezone: () => 'America/New_York',
  schedulingApi: {
    getAvailability: jest.fn(), setAvailability: jest.fn(), getOpenSlots: jest.fn(), listMyAvailabilityOverrides: jest.fn(),
    createAvailabilityOverride: jest.fn(), getMyBookingOptions: jest.fn(), updateMyBookingOptions: jest.fn(), listSessionTypes: jest.fn(),
  },
}));

import { schedulingApi } from '../../../api/schedulingApi';
import * as NOW from '../../../services/queryClient';
import * as R2 from '../../../services/queryClient.r2';
import * as FIX2 from '../../../services/queryClient.fix2';
import { openCacheValue } from '../../../services/queryCacheCrypto';
import { PersistedQueryCacheGate } from '../../../services/PersistedQueryCacheGate';
import PageNow from '../CoachBookingOptionsScreen';
import PageR2 from '../CoachBookingOptionsScreen.r2';
import PageMain from '../CoachBookingOptionsScreen.main';
import CoachHoursScreen from '../CoachHoursScreen';

const FIX1 = false;
const api = schedulingApi as any;
const LIMITS: any = { min_notice_minutes: [5, 43200], booking_window_days: [1, 365], buffer_before_minutes: [0, 240], buffer_after_minutes: [0, 240], daily_max_sessions: [1, 50], cancel_notice_hours: [0, 168] };
const LABELS: any = { min_notice_minutes: 'Minimum notice (minutes)', booking_window_days: 'How far ahead clients may book (days)', buffer_before_minutes: 'Buffer before each session (minutes)', buffer_after_minutes: 'Buffer after each session (minutes)', daily_max_sessions: 'Daily maximum (sessions)', cancel_notice_hours: 'Notice to move or cancel (hours)' };
const START = { coach_id: 'coach-1', min_notice_minutes: 720, booking_window_days: 60, buffer_after_minutes: 15, buffer_before_minutes: 0, daily_max_sessions: 8, cancel_notice_hours: 24 };
const many = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;
const noticeWords = (m: number) => (m >= 1440 && m % 1440 === 0 ? many(m / 1440, 'day') : m >= 60 && m % 60 === 0 ? many(m / 60, 'hour') : many(m, 'minute'));
/** The rules of the server's mergeBookingOptions (backend main d9a998bb), its sentences word for word. */
function merge(current: any, patch: any) {
  const no = (message: string) => { throw { response: { status: 400, data: { code: 'INVALID_BOOKING_OPTIONS', message } } }; };
  const next = { ...current };
  for (const key of Object.keys(LIMITS)) {
    const value = patch[key];
    if (value === undefined) continue;
    const [min, max] = LIMITS[key];
    if (!(key === 'daily_max_sessions' && value === null) && (!Number.isInteger(value) || value < min || value > max)) no(`${LABELS[key]} must be a whole number from ${min} to ${max}${key === 'daily_max_sessions' ? ', or empty for no limit' : ''}.`);
    next[key] = value;
  }
  if (next.min_notice_minutes >= next.booking_window_days * 1440) no(`Minimum notice (${noticeWords(next.min_notice_minutes)}) must be shorter than how far ahead clients may book (${many(next.booking_window_days, 'day')}).`);
  return next;
}
let server: any;
let calls: any[]; // what left the phone
const settle = (ms = 60) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const running: { qc: QueryClient; kept: any }[] = [];

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date('2026-12-23T19:00:00Z'), advanceTimers: true });
  jest.clearAllMocks();
  await AsyncStorage.clear();
  mockCoach = 'coach-1';
  [server, calls] = [{ ...START }, []];
  api.getAvailability.mockResolvedValue([1, 2, 3, 4, 5].map((d) => ({ id: `${d}`, coach_id: 'coach-1', day_of_week: d, start_minute: 540, end_minute: 1020, session_type_id: null })));
  api.getOpenSlots.mockResolvedValue({ timezone: 'America/New_York', slots: [] });
  api.listMyAvailabilityOverrides.mockResolvedValue([]);
  api.listSessionTypes.mockResolvedValue([{ id: 'st-1', coach_id: 'coach-1', name: 'Call', description: null, duration_minutes: 30, auto_approve: true, archived_at: null }]);
  api.getMyBookingOptions.mockImplementation(async () => ({ ...server }));
  api.updateMyBookingOptions.mockImplementation(async (input: any) => { calls.push(input); server = merge(server, input); return { ...server }; });
});
afterEach(async () => {
  await cleanup();
  running.splice(0).forEach(({ qc, kept }) => { kept?.retire(); qc.clear(); });
  onlineManager.setOnline(true);
  jest.useRealTimers();
});
/** The server takes the save, its answer never reaches the phone. */
const reachesOnly = () => api.updateMyBookingOptions.mockImplementationOnce((input: any) => { calls.push(input); server = merge(server, input); return new Promise(() => undefined); });
const noLine = () => Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK', name: 'AxiosError' });

const pageTools = (view: any) => {
  const at = (id: string) => view.getByTestId(`booking-options-${id}`);
  const button = () => (within(at('save')).queryByText('Saving') ? 'Saving' : 'Save booking options');
  return {
    view, button,
    type: async (field: string, typed: string) => { await fireEvent.changeText(at(field), typed); },
    press: async (id = 'save') => { await fireEvent.press(at(id)); await settle(); },
    value: (field: string) => at(field).props.value,
    text: (id: string) => view.queryByTestId(`booking-options-${id}`)?.props.children ?? null,
  };
};
const Stack = createNativeStackNavigator<ParamListBase>();
async function start(lib: any = NOW) {
  const qc = new QueryClient({ defaultOptions: NOW.queryClient.getDefaultOptions() });
  const kept = lib.createIdentityPersistence('coach-1', { client: qc });
  running.push({ qc, kept });
  let outcome = '';
  await act(async () => { const read = kept.restore({ timeoutMs: 4000 }); await jest.advanceTimersByTimeAsync(50); outcome = await read; });
  return {
    qc, outcome,
    hours: async () => {
      const ref = createNavigationContainerRef<ParamListBase>();
      const view = await render(<QueryClientProvider client={qc}><NavigationContainer ref={ref}><Stack.Navigator>
        <Stack.Screen name="CoachHours" component={CoachHoursScreen} /><Stack.Screen name="CoachBookingOptions" component={PageNow} />
      </Stack.Navigator></NavigationContainer></QueryClientProvider>);
      await settle();
      const rows = () => within(within(view.getByTestId('coach-hours', { includeHiddenElements: true })).getByTestId('coach-hours-rules')).getAllByRole('button').map((b: any) => b.props.accessibilityLabel.replace(/\. Edit$/, ''));
      return {
        ...pageTools(view), rows,
        open: async (n: number) => { await fireEvent.press(within(view.getByTestId('coach-hours-rules')).getAllByRole('button')[n]); await settle(); },
        back: async () => { await act(async () => ref.goBack()); await settle(); },
      };
    },
    page: async (Page: any = PageNow) => { const view = await render(<QueryClientProvider client={qc}><Page /></QueryClientProvider>); await settle(); return { ...pageTools(view), leave: async () => { await view.unmount(); await settle(); } }; },
    close: async () => { kept.retire(); await cleanup(); await jest.advanceTimersByTimeAsync(100); },
  };
}
/** A new phone: nothing kept, nothing still writing. */
const wipe = async () => { running.splice(0).forEach(({ qc, kept }) => { kept.retire(); qc.clear(); }); await jest.advanceTimersByTimeAsync(1500); await AsyncStorage.clear(); };
const onDisk = async () => JSON.parse(await openCacheValue((await AsyncStorage.getItem(NOW.persisterKeyForUser('coach-1')))!)).clientState;
const later = (hours: number) => jest.setSystemTime(Date.now() + hours * 3600_000);

describe('A the night: two rules, "Saving", the phone away', () => {
  it.each([['this build', NOW, NOW, 0], ['the build of round 2, updated overnight', R2, NOW, 1], ['CONTROL round 2 both', R2, R2, 1]] as const)('%s', async (name, writer, reader, waits) => {
    const evening = await (await start(writer)).hours();
    reachesOnly();
    await evening.open(2);
    await evening.type('buffer-after', '20'); await evening.press();
    await evening.back();
    await evening.open(5);
    await evening.type('cancel-notice', '48'); await evening.press();
    expect([evening.button(), calls]).toEqual(['Saving', [{ buffer_after_minutes: 20 }]]);
    await settle(3000);
    expect((await onDisk()).mutations.length).toBe(waits);
    running.at(-1)!.kept.retire(); await cleanup(); await jest.advanceTimersByTimeAsync(100);
    later(14); calls = [];
    const app = await start(reader);
    expect(app.outcome).toBe('restored');
    const morning = await app.hours();
    expect([morning.rows()[2], morning.rows()[5]]).toEqual(['Break after each session: 20 min', 'Clients can move or cancel: 24 hours before']);
    await morning.open(5);
    expect([morning.value('buffer-after'), morning.value('cancel-notice'), morning.button()]).toEqual(['20', '24', 'Save booking options']);
    await morning.type('cancel-notice', '48'); await morning.press();
    if (name.startsWith('CONTROL')) { expect([calls, morning.button()]).toEqual([[], 'Saving']); return; }
    expect([calls, morning.button(), morning.text('saved')]).toEqual([[{ cancel_notice_hours: 48 }], 'Save booking options', expect.stringMatching(/^Booking options saved/)]);
    await morning.back();
    expect(morning.rows()[5]).toBe('Clients can move or cancel: 48 hours before');
    await settle(3000);
    expect((await onDisk()).mutations).toEqual([]);
  });

  it.each([['this build', NOW], ['round 2', R2]] as const)('closed at any moment after the second Save, written by %s: the next save goes at once', async (_name, writer) => {
    for (const ms of [0, 400, 990, 1010, 1500, 2500]) for (const answered of [false, true]) {
      await wipe(); [server, calls] = [{ ...START }, []];
      const app = await start(writer);
      let answer: () => void = () => undefined;
      api.updateMyBookingOptions.mockImplementationOnce((input: any) => { calls.push(input); server = merge(server, input); const said = { ...server }; return new Promise((done) => { answer = () => done(said); }); });
      const one = await app.page(); await one.type('buffer-after', '20'); await one.press(); await one.leave();
      const two = await app.page(); await two.type('cancel-notice', '48'); await two.press();
      await settle(ms);
      if (answered) { api.updateMyBookingOptions.mockImplementationOnce(() => new Promise(() => undefined)); await act(async () => answer()); await settle(5); }
      await app.close(); later(0.02); calls = [];
      const again = await (await start()).page();
      await again.type('window', '30'); await again.press();
      expect([ms, answered, calls, again.button(), server.booking_window_days]).toEqual([ms, answered, [{ booking_window_days: 30 }], 'Save booking options', 30]);
      await again.leave();
    }
  });

  it.each([['now', PageNow], ['round 2', PageR2], ['main', PageMain]])('PROBE straight into Booking options the next morning, before the read is back (%s): what stands there', async (_name, Page) => {
    const app = await start(); const one = await app.page(); await one.leave(); await settle(3000); await app.close();
    server = { ...server, buffer_after_minutes: 20 };
    later(14); calls = [];
    const page = await (await start()).page(Page);
    const stood = page.value('buffer-after');
    await settle(5000);
    const after = page.value('buffer-after');
    await page.type('buffer-before', '10'); await page.press();
    console.log('PROBE-MORNING', _name, JSON.stringify({ stood, after, calls, server: server.buffer_after_minutes, page: page.value('buffer-after') }));
  });
});

describe('E a read that has not been answered when the app is closed', () => {
  it.each([['this build', NOW], ['round 2, which is main here', R2], ['the cure tried', FIX2]] as const)('%s: the next start', async (name, lib) => {
    const app = await start(lib);
    api.getOpenSlots.mockImplementation(() => new Promise(() => undefined)); // the train: one read of Your hours hangs
    await app.hours(); await settle(3000);
    const kept = (await onDisk()).queries.map((q: any) => [q.queryKey[1], q.state.status, q.promise]);
    await app.close(); later(14);
    let next = ''; try { next = (await start(lib)).outcome; } catch (e) { next = `THROWS ${(e as Error).message}`; }
    console.log('PENDING-READ', name, JSON.stringify({ kept, next }));
    expect(next).toBe(name === 'the cure tried' ? 'restored' : 'THROWS promise.then is not a function');
  });
});

describe('B a refusal over a rule that was not touched', () => {
  const opened = async (Page: any = PageNow) => { await wipe(); return (await start()).page(Page); };
  it.each(['left as it stands', 'typed again'])('the notice the page shows can be saved, %s', async (how) => {
    const page = await opened();
    server = { ...server, min_notice_minutes: 2880 }; // the coach's other phone
    await page.type('window', '1'); await page.press();
    expect(page.text('error-min_notice_minutes')).toBe('Minimum notice (2 days) must be shorter than how far ahead clients may book (1 day).');
    if (how === 'typed again') await page.type('notice', '12');
    await page.press();
    expect([calls, server.min_notice_minutes, server.booking_window_days, page.text('form-error'), page.text('error-min_notice_minutes')]).toEqual([[{ booking_window_days: 1 }, { min_notice_minutes: 720, booking_window_days: 1 }], 720, 1, null, null]);
    await page.type('buffer-after', '30'); await page.press();
    expect(calls[2]).toEqual({ buffer_after_minutes: 30 });
  });

  it.each(['left as it stands', 'typed again'])('MIRROR the days ahead the page shows can be saved, %s', async (how) => {
    const page = await opened();
    server = { ...server, booking_window_days: 1 }; // the coach's other phone, or the first save that was still on its way
    await page.type('notice', '48'); await page.press();
    const said = page.text('error-min_notice_minutes');
    if (how === 'typed again') await page.type('window', '60');
    await page.press();
    if (how === 'typed again') await page.type('window', '60');
    await page.press();
    console.log('MIRROR', how, JSON.stringify({ said, calls, window: page.value('window'), notice: page.value('notice'), server: [server.min_notice_minutes, server.booking_window_days], error: page.text('form-error') }));
    expect([server.min_notice_minutes, server.booking_window_days]).toEqual([2880, 60]);
  });

  it('MIRROR on one phone alone: Book up to 1 day, Back at once, then a notice of 2 days, and the coach wants the 60 back', async () => {
    const app = await start();
    let answer: () => void = () => undefined;
    const one = await app.page();
    api.updateMyBookingOptions.mockImplementationOnce((input: any) => { calls.push(input); server = merge(server, input); const said = { ...server }; return new Promise((done) => { answer = () => done(said); }); });
    await one.type('window', '1'); await one.press(); await one.leave();
    const two = await app.page();
    await two.type('notice', '48'); await two.press();
    await act(async () => answer()); await settle();
    const said = two.text('error-min_notice_minutes');
    await two.type('window', '60'); await two.press();
    console.log('MIRROR-ONE', JSON.stringify({ said, calls, window: two.value('window'), error: two.text('form-error') }));
    await two.type('window', '59'); await two.press(); // the way out
    expect([server.min_notice_minutes, server.booking_window_days]).toEqual([2880, 59]);
    expect(calls.length).toBe(3); // the save of 60 should have been the last refusal at most
  });

  it.each([['now', PageNow], ['round 2', PageR2], ['main', PageMain]])('PROBE the coach mends the other rule instead (%s): what becomes of the newer notice', async (name, Page) => {
    const page = await opened(Page);
    server = { ...server, min_notice_minutes: 2880 };
    await page.type('window', '1'); await page.press();
    await page.type('window', '3'); await page.press();
    console.log('PROBE-OTHER', name, JSON.stringify({ calls, server: [server.min_notice_minutes, server.booking_window_days], notice: page.value('notice'), unitDays: page.view.getByTestId('booking-options-unit-days').props.accessibilityState, saved: page.text('saved') }));
  });

  it('a limit turned off, a lost line after the refusal, the standard options after it', async () => {
    server = { ...server, daily_max_sessions: null };
    let page = await opened();
    api.updateMyBookingOptions.mockImplementationOnce(async (input: any) => { calls.push(input); throw { response: { status: 400, data: { message: ['Daily maximum must be a whole number of sessions, or empty for no limit.'] } } }; });
    await page.type('buffer-after', '30'); await page.press();
    api.updateMyBookingOptions.mockImplementationOnce(async (input: any) => { calls.push(input); throw noLine(); });
    await page.press();
    expect(page.text('form-error')).toMatch(/^Booking options were not saved\./);
    await page.press();
    expect(calls).toEqual([{ buffer_after_minutes: 30 }, { buffer_after_minutes: 30, daily_max_sessions: null }, { buffer_after_minutes: 30, daily_max_sessions: null }]);
    await page.leave(); calls = [];
    page = await opened();
    server = { ...server, min_notice_minutes: 2880 };
    await page.type('window', '1'); await page.press();
    await page.press('defaults'); await page.press();
    expect(Object.keys(calls[1]).sort()).toEqual(Object.keys(LIMITS).sort());
    await page.type('window', '90'); await page.press();
    expect(calls[2]).toEqual({ booking_window_days: 90 });
  });

  it('60 random coaches: a request holds the rules typed since the last answer and the rules a refusal named, no other; a saved page shows the server', async () => {
    let seed = 7; const rnd = (n: number) => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) % n; };
    const FIELDS: any = { 'buffer-after': ['buffer_after_minutes', [0, 15, 30, 45]], 'buffer-before': ['buffer_before_minutes', [0, 5, 10]], window: ['booking_window_days', [1, 2, 3, 60]], notice: ['min_notice_minutes', [12, 24, 36, 48]], 'cancel-notice': ['cancel_notice_hours', [0, 24, 48]] };
    const PREFIX: any[] = [[/^Minimum notice/, 'min_notice_minutes'], [/^How far/, 'booking_window_days']];
    let refused = 0, asked = 0, withNamed = 0;
    for (let coach = 0; coach < 150; coach += 1) {
      [server, calls] = [{ ...START }, []];
      const page = await opened();
      let shown: any = { ...START }; let named = new Set<string>();
      for (let step = 0; step < 6; step += 1) {
        if (rnd(2) === 0) server = { ...server, ...(rnd(2) ? { min_notice_minutes: 2880, booking_window_days: 60 } : { min_notice_minutes: 720, booking_window_days: 1 }) };
        const now: any = {};
        for (const [field, [key, values]] of Object.entries(FIELDS) as any) if (rnd(3) === 0) { const v = values[rnd(values.length)]; await page.type(field, String(v)); if (field === 'notice') await page.press('unit-hours'); now[key] = field === 'notice' ? v * 60 : v; }
        const stands: any = { min_notice_minutes: Number(page.value('notice')) * (page.view.getByTestId('booking-options-unit-days').props.accessibilityState.selected ? 1440 : 60), booking_window_days: Number(page.value('window')), buffer_after_minutes: Number(page.value('buffer-after')), buffer_before_minutes: Number(page.value('buffer-before')), cancel_notice_hours: Number(page.value('cancel-notice')) };
        const before = calls.length;
        await page.press();
        if (calls.length === before) continue; // the page itself refused
        asked += 1;
        const want: any = {};
        for (const key of Object.keys(stands)) if (stands[key] !== shown[key] || named.has(key)) want[key] = stands[key];
        if (Object.keys(want).some((key) => stands[key] === shown[key])) withNamed += 1;
        expect([coach, step, calls[before]]).toEqual([coach, step, want]);
        if (page.text('saved')) {
          shown = { ...server }; named = new Set();
          expect([Number(page.value('window')), Number(page.value('buffer-after')), Number(page.value('cancel-notice'))]).toEqual([server.booking_window_days, server.buffer_after_minutes, server.cancel_notice_hours]);
        } else {
          refused += 1;
          const error = page.text('error-min_notice_minutes') ?? page.text('error-booking_window_days');
          const rule = PREFIX.find(([re]) => re.test(error))![1];
          named.add(FIX1 && 'min_notice_minutes' in calls[before] ? 'booking_window_days' : rule);
        }
      }
      await page.leave();
    }
    console.log('RANDOM', JSON.stringify({ asked, refused, withNamed }));
    expect(refused).toBeGreaterThan(10); expect(withNamed).toBeGreaterThan(3);
  });
});

describe('C the line goes and comes back with the app open: as in round 2', () => {
  const run = async (lib: any, way: 'waits' | 'fails') => {
    await wipe(); [server, calls] = [{ ...START }, []];
    const app = await start(lib); app.qc.mount();
    const road = await app.hours();
    const seen: any[] = [];
    let fail: () => void = () => undefined;
    if (way === 'fails') api.updateMyBookingOptions.mockImplementationOnce((input: any) => { calls.push(input); return new Promise((_ok, no) => { fail = () => no(noLine()); }); });
    await road.open(2); await road.type('buffer-after', '20');
    if (way === 'waits') onlineManager.setOnline(false);
    await road.press(); await road.back();
    await road.open(5); await road.type('cancel-notice', '48'); await road.press();
    seen.push(road.button(), [...calls]);
    await settle(4000);
    if (way === 'waits') await act(async () => onlineManager.setOnline(true)); else await act(async () => fail());
    await settle(200);
    seen.push([...calls], road.button(), road.text('saved'), road.text('form-error'));
    await road.back();
    seen.push(road.rows()[2], road.rows()[5], server);
    await road.open(3); await road.type('buffer-before', '10'); await road.press();
    seen.push(calls.at(-1), calls.length, road.button());
    await cleanup(); app.qc.unmount();
    return seen;
  };
  it.each(['waits', 'fails'] as const)('the line %s', async (way) => {
    const [before, now] = [await run(R2, way), await run(NOW, way)];
    expect(now).toEqual(before);
    expect(now[1]).toEqual(way === 'waits' ? [] : [{ buffer_after_minutes: 20 }]);
    expect(now[2]).toEqual([{ buffer_after_minutes: 20 }, { cancel_notice_hours: 48 }]);
    expect([now[3], now[6], now[7]]).toEqual(['Save booking options', `Break after each session: ${way === 'waits' ? 20 : 15} min`, 'Clients can move or cancel: 48 hours before']);
    expect(now.slice(-3)).toEqual([{ buffer_before_minutes: 10 }, 3, 'Save booking options']);
  });
});

describe('D sign-out while a save waits, through the real gate and the shared cache', () => {
  it('nothing is left for the next coach: no file, no read, no save, and the next save goes at once', async () => {
    const shared = NOW.queryClient;
    const home = (id: string | null) => <QueryClientProvider client={shared}><PersistedQueryCacheGate userId={id}>{id ? <PageNow key={id} /> : null}</PersistedQueryCacheGate></QueryClientProvider>;
    let answer: () => void = () => undefined;
    const view = await render(home('coach-1')); await settle(200);
    const one = pageTools(view);
    api.updateMyBookingOptions.mockImplementationOnce((input: any) => { calls.push(input); const said = { ...START, ...input }; return new Promise((done) => { answer = () => done(said); }); });
    await one.type('buffer-after', '20'); await one.press();
    await view.rerender(<QueryClientProvider client={shared}><PersistedQueryCacheGate userId="coach-1">{null}</PersistedQueryCacheGate></QueryClientProvider>); await settle();
    await view.rerender(home('coach-1')); await settle();
    await one.type('cancel-notice', '48'); await one.press();
    expect(one.button()).toBe('Saving');
    await settle(3000);
    expect((await AsyncStorage.getAllKeys()).filter((k) => k.startsWith('TGP_RQ_CACHE'))).toEqual(['TGP_RQ_CACHE_V1:coach-1']);
    await NOW.retireAndDrainIdentityPersistences(); await NOW.purgePersistedQueryCacheForAllUsers(); await NOW.settleAndClearQueryCache();
    await view.rerender(home(null)); await settle(3000);
    expect([(await AsyncStorage.getAllKeys()).filter((k) => k.startsWith('TGP_RQ_CACHE')), shared.getMutationCache().getAll().length, shared.getQueryCache().getAll().length]).toEqual([[], 0, 0]);
    server = { ...START, coach_id: 'coach-2', buffer_after_minutes: 5 }; calls = []; mockCoach = 'coach-2';
    await view.rerender(home('coach-2')); await settle(300);
    expect(one.value('buffer-after')).toBe('5');
    await one.type('window', '30'); await one.press();
    expect([calls, one.button()]).toEqual([[{ booking_window_days: 30 }], 'Save booking options']);
    await act(async () => answer()); await settle(3000);
    expect(calls).toEqual([{ booking_window_days: 30 }]); // the first coach's second save never goes
    console.log('LATE-ANSWER', JSON.stringify(shared.getQueryData(['scheduling', 'bookingOptions'])));
    await NOW.retireAndDrainIdentityPersistences();
    shared.clear();
  });
});
