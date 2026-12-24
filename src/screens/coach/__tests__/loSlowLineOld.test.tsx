/**
 * COACH-HOURS-CHART-M: "Your hours", the page behind the Calendar's gear, in a real stack with its real editors and hooks;
 * only the network is a stand-in. What a coach could lose: a true chart, a true sentence about what clients can book,
 * every way into an editor, and what was typed in one.
 */
import React from 'react';
import { AccessibilityInfo, Alert, Animated, AppState, ScrollView, StyleSheet, View, type AppStateStatus, type ViewStyle } from 'react-native';
import { createNavigationContainerRef, NavigationContainer, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import type { AvailabilityWindow, BookingOptionsView } from '../../../api/schedulingApi';

let mockCoach: string | undefined;
let mockPhoneZone = 'America/New_York';
let mockReduced = false;
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../hooks/useCalendar', () => jest.requireActual('../../../hooks/useCalendarOld'));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../utils/haptics', () => ({ mediumTap: jest.fn() }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => mockReduced }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => (mockCoach ? { id: mockCoach, role: 'coach' } : null) }));
jest.mock('../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../api/schedulingApi'),
  resolveClientTimezone: () => mockPhoneZone,
  schedulingApi: {
    getAvailability: jest.fn(), setAvailability: jest.fn(), getOpenSlots: jest.fn(), listMyAvailabilityOverrides: jest.fn(),
    createAvailabilityOverride: jest.fn(), getMyBookingOptions: jest.fn(), updateMyBookingOptions: jest.fn(), listSessionTypes: jest.fn(),
  },
}));

import { schedulingApi } from '../../../api/schedulingApi';
import CoachAppointmentTypesScreen from '../CoachAppointmentTypesScreen';
import CoachAvailabilityEditorScreen from '../CoachAvailabilityEditorScreen';
import CoachBookingOptionsScreen from '../CoachBookingOptionsScreenOld';
import CoachHoursScreen from '../CoachHoursScreen';
import CoachTimeOffScreen from '../CoachTimeOffScreen';

const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
const win = (day_of_week: number, from: number, to: number) =>
  ({ id: `${day_of_week}-${from}`, coach_id: 'coach-1', day_of_week, start_minute: from * 60, end_minute: to * 60, session_type_id: null }) as AvailabilityWindow;
const FIVE = [1, 2, 3, 4, 5].map((day) => win(day, 9, 17));
const OPTIONS: BookingOptionsView = { coach_id: 'coach-1', min_notice_minutes: 720, booking_window_days: 60, buffer_after_minutes: 15, buffer_before_minutes: 0, daily_max_sessions: 8 };
const TYPE = { id: 'st-1', coach_id: 'coach-1', name: 'Check-in call', description: null, duration_minutes: 30, auto_approve: true, archived_at: null };
const OLD = { ...TYPE, id: 'st-2', name: 'Old call', archived_at: '2026-01-01T00:00:00.000Z' };
const broken = { response: { status: 500, data: {} } };
const never = () => new Promise<never>(() => undefined);
const READS = { hours: 'getAvailability', zone: 'getOpenSlots', off: 'listMyAvailabilityOverrides', options: 'getMyBookingOptions', types: 'listSessionTypes' } as const;
type Read = keyof typeof READS;
const read = (name: Read) => api[READS[name]] as unknown as jest.Mock;
const sent = () => Object.fromEntries((Object.keys(READS) as Read[]).map((name) => [name, read(name).mock.calls.length]));
const KEYS = { hours: ['scheduling', 'availability', 'coach-1'], types: ['scheduling', 'sessionTypes', 'coach-1', 'all'], options: ['scheduling', 'bookingOptions'] };

const front = new Set<(state: AppStateStatus) => void>();
beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-12-23T15:00:00Z'), advanceTimers: true }); // Wednesday, 10 AM in New York
  jest.clearAllMocks();
  [mockCoach, mockPhoneZone, mockReduced] = ['coach-1', 'America/New_York', false];
  read('hours').mockResolvedValue(FIVE);
  read('zone').mockResolvedValue({ timezone: 'America/New_York', slots: [] });
  read('off').mockResolvedValue([]);
  read('options').mockResolvedValue(OPTIONS);
  read('types').mockResolvedValue([TYPE, OLD]);
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, heard) => { front.add(heard as never); return { remove: () => front.delete(heard as never) } as never; });
});
const clients: QueryClient[] = [];
afterEach(async () => { await cleanup(); clients.splice(0).forEach((qc) => qc.clear()); jest.restoreAllMocks(); jest.useRealTimers(); });

const newClient = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 1, gcTime: Infinity }, mutations: { retry: false } } });
  clients.push(qc);
  return qc;
};
const settle = () => act(async () => { await jest.advanceTimersByTimeAsync(60); });
const Stack = createNativeStackNavigator<ParamListBase>();
async function open(qc = newClient()) {
  const ref = createNavigationContainerRef<ParamListBase>();
  const view = await render(
    <QueryClientProvider client={qc}><NavigationContainer ref={ref}><Stack.Navigator>
      <Stack.Screen name="CoachHours" component={CoachHoursScreen} />
      <Stack.Screen name="CoachAvailabilityEditor" component={CoachAvailabilityEditorScreen as never} />
      <Stack.Screen name="CoachBookingOptions" component={CoachBookingOptionsScreen} />
      <Stack.Screen name="CoachAppointmentTypes" component={CoachAppointmentTypesScreen as never} />
      <Stack.Screen name="CoachTimeOff" component={CoachTimeOffScreen} />
    </Stack.Navigator></NavigationContainer></QueryClientProvider>,
  );
  await settle();
  const page = () => within(view.getByTestId('coach-hours', { includeHiddenElements: true }));
  const labels = (id: string) => page().queryByTestId(id) ? within(page().getByTestId(id)).getAllByRole('button').map((b) => b.props.accessibilityLabel as string) : null;
  return {
    view, qc, page, rules: () => labels('coach-hours-rules'),
    /** What the second card says: its spoken name and its value. */
    second: () => within(page().getByTestId('coach-hours-rows')).getAllByRole('button').map((b) => [b.props.accessibilityLabel, (b.props.accessibilityValue as { text?: string } | undefined)?.text ?? null]),
    days: () => page().queryAllByLabelText(/^(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day: /).map((day) => day.props.accessibilityLabel as string),
    press: async (name: string) => { await fireEvent.press(page().getByRole('button', { name })); await settle(); },
    at: () => ref.getCurrentRoute() as { name: string; params?: unknown }, back: async () => { await act(async () => ref.goBack()); await settle(); },
  };
}
type Road = Awaited<ReturnType<typeof open>>;
const RULES = ['Minimum notice: 12 hours. Edit', 'Book up to: 60 days ahead. Edit', 'Break after each session: 15 min. Edit', 'Break before: None. Edit', 'Most sessions in a day: 8. Edit'];
const SIXTH = 'Clients can move or cancel: 24 hours before. Edit';
const CARD = 'Clients can\u2019t book you yet.';
const NAMES = RULES.map((rule) => rule.replace(/:.*(\. Edit)$/, '$1'));


const SIX: BookingOptionsView = { ...OPTIONS, cancel_notice_hours: 24, defaults: { min_notice_minutes: 5, booking_window_days: 120, buffer_before_minutes: 0, buffer_after_minutes: 0, daily_max_sessions: null, cancel_notice_hours: 24 } };
type Held = Record<string, number | null>;
/** A server that takes a part as mergeBookingOptions of server main does, and answers when the test says so. */
function slowServer(start: BookingOptionsView, fails: (nth: number) => unknown = () => null) {
  const s = { held: { ...start } as BookingOptionsView, waiting: [] as { what: 'save' | 'read'; go: () => void }[], got: [] as Held[], open: 0, most: 0 };
  api.updateMyBookingOptions.mockImplementation((input) => new Promise((done, fail) => {
    const nth = s.got.push({ ...(input as Held) });
    s.most = Math.max(s.most, (s.open += 1));
    s.waiting.push({ what: 'save', go: () => {
      s.open -= 1;
      const next = { ...s.held, ...input };
      const refused = fails(nth) ?? (next.min_notice_minutes >= next.booking_window_days * 1440
        ? { response: { status: 400, data: { code: 'INVALID_BOOKING_OPTIONS', message: `Minimum notice (${next.min_notice_minutes / 1440} days) must be shorter than how far ahead clients may book (${next.booking_window_days} day${next.booking_window_days === 1 ? '' : 's'}).` } } } : null);
      if (refused) { fail(refused); return; }
      s.held = next;
      done({ ...next });
    } });
  }));
  return s;
}
const slowReads = (s: ReturnType<typeof slowServer>) => read('options').mockImplementation(() => { const then = { ...s.held }; return new Promise((done) => { s.waiting.push({ what: 'read', go: () => done(then) }); }); });
const type = async (road: Road, field: string, typed: string) => { await fireEvent.changeText(road.view.getByTestId(`booking-options-${field}`), typed); };
const pressSave = async (road: Road) => { await fireEvent.press(road.view.getByTestId('booking-options-save')); await settle(); };
const value = (road: Road, field: string) => road.view.getByTestId(`booking-options-${field}`).props.value as string;
const say = (road: Road, id: string) => (road.view.queryByTestId(id)?.props.children as string | undefined) ?? null;
const go = async (s: ReturnType<typeof slowServer>, at = 0) => { const [one] = s.waiting.splice(at, 1); await act(async () => one.go()); await settle(); };
const row = (road: Road, name: string) => road.rules()!.find((label) => label.startsWith(name))!;
const everyWord = (road: Road) => { const out: string[] = []; const walk = (n: unknown): void => { if (typeof n === 'string') out.push(n); else if (Array.isArray(n)) n.forEach(walk); else if (n && typeof n === 'object') walk((n as { children?: unknown }).children); }; walk(road.view.toJSON()); return out.join(' '); };

describe('LO attack: a coach on a slow line', () => {
  it.each(['old reads last', 'reads first', 'in the order they were sent'])('break 20, Back, cancel time 48, Back: both stand on Your hours, in Booking options and at the server; %s', async (order) => {
    read('options').mockResolvedValue(SIX);
    const road = await open();
    const s = slowServer(SIX); slowReads(s);
    await road.press(row(road, 'Break after')); await type(road, 'buffer-after', '20'); await pressSave(road); await road.back();
    await road.press(row(road, 'Clients can move')); await type(road, 'cancel-notice', '48'); await pressSave(road); await road.back();
    while (s.waiting.length) {
      const pick = order === 'in the order they were sent' ? 0 : s.waiting.findIndex((w) => w.what === (order === 'reads first' ? 'read' : 'save'));
      await go(s, Math.max(pick, 0));
    }
    expect([s.held.buffer_after_minutes, s.held.cancel_notice_hours, s.got, s.most]).toEqual([20, 48, [{ buffer_after_minutes: 20 }, { cancel_notice_hours: 48 }], 1]);
    expect([row(road, 'Break after'), row(road, 'Clients can move')]).toEqual(['Break after each session: 20 min. Edit', 'Clients can move or cancel: 48 hours before. Edit']);
    expect(everyWord(road)).toContain('You can move or cancel up to 48 hours before it starts.');
    await road.press(row(road, 'Break after'));
    expect([value(road, 'buffer-after'), value(road, 'cancel-notice'), value(road, 'window')]).toEqual(['20', '48', '60']);
  });

  it('three rules in a row, the second fails: the first and the third stand', async () => {
    read('options').mockResolvedValue(SIX);
    const road = await open();
    const s = slowServer(SIX, (nth) => (nth === 2 ? broken : null)); slowReads(s);
    for (const [name, field, typed] of [['Break after', 'buffer-after', '20'], ['Book up', 'window', '30'], ['Clients can move', 'cancel-notice', '48']]) {
      await road.press(row(road, name)); await type(road, field, typed); await pressSave(road); await road.back();
    }
    while (s.waiting.length) await go(s);
    expect(s.got).toEqual([{ buffer_after_minutes: 20 }, { booking_window_days: 30 }, { cancel_notice_hours: 48 }]);
    expect([row(road, 'Break after'), row(road, 'Book up'), row(road, 'Clients can move')]).toEqual(['Break after each session: 20 min. Edit', 'Book up to: 60 days ahead. Edit', 'Clients can move or cancel: 48 hours before. Edit']);
  });

  const FIELD = { min_notice_minutes: ['Minimum notice', 'notice'], booking_window_days: ['Book up', 'window'], buffer_after_minutes: ['Break after', 'buffer-after'], buffer_before_minutes: ['Break before', 'buffer-before'], daily_max_sessions: ['Most sessions', 'daily-max'], cancel_notice_hours: ['Clients can move', 'cancel-notice'] } as const;
  it.each(Array.from({ length: 6 }, (_x, i) => i + 1))('any order of saves, answers, reads and failures ends with the page at the server\u2019s numbers, seed %i', async (seed) => {
    let state = seed * 7919;
    const dice = (n: number) => { state = (state * 1103515245 + 12345) % 2147483648; return Math.floor((state / 2147483648) * n); };
    const six = dice(4) > 0; // every fourth server has no sixth rule
    const { cancel_notice_hours: _no, ...five } = SIX;
    const start = (six ? SIX : five) as BookingOptionsView;
    read('options').mockResolvedValue(start);
    const road = await open();
    const failed = new Set<number>();
    const s = slowServer(start, (nth) => { if (dice(4) > 0) return null; failed.add(nth); return broken; }); slowReads(s);
    const meant: Held[] = [];
    const some = async () => { for (let n = dice(3); n > 0 && s.waiting.length; n -= 1) await go(s, dice(s.waiting.length)); };
    for (let round = 0; round < 4; round += 1) {
      const keys = (Object.keys(FIELD) as (keyof typeof FIELD)[]).filter((key) => six || key !== 'cancel_notice_hours');
      const key = keys[dice(keys.length)];
      await road.press(row(road, FIELD[key][0]));
      await some();
      const typed = String((key === 'daily_max_sessions' ? 20 : key === 'min_notice_minutes' ? 13 : 61) + round); // never what is shown
      await type(road, FIELD[key][1], typed);
      await some();
      if (road.view.getByTestId('booking-options-save').props.accessibilityState?.disabled) throw new Error('Save was not free');
      await pressSave(road);
      meant.push({ [key]: Number(typed) * (key === 'min_notice_minutes' ? 60 : 1) });
      await some();
      await road.back();
      await some();
    }
    while (s.waiting.length) await go(s, dice(s.waiting.length));
    expect(s.got).toEqual(meant); // each in its turn, each with its own rule and no other
    expect(s.most).toBe(1);
    const end = meant.reduce<Held>((held, one, i) => (failed.has(i + 1) ? held : { ...held, ...one }), {});
    expect(s.held).toEqual({ ...start, ...end });
    const o = s.held;
    expect(road.rules()).toEqual([`Minimum notice: ${o.min_notice_minutes / 60} hours. Edit`, `Book up to: ${o.booking_window_days} days ahead. Edit`, `Break after each session: ${o.buffer_after_minutes} min. Edit`,
      `Break before: ${o.buffer_before_minutes ? `${o.buffer_before_minutes} min` : 'None'}. Edit`, `Most sessions in a day: ${o.daily_max_sessions}. Edit`, ...(six ? [`Clients can move or cancel: ${o.cancel_notice_hours} hours before. Edit`] : [])]);
    if (!six) expect(s.got.some((one) => 'cancel_notice_hours' in one)).toBe(false);
  });

  it('signed out while the second save waits: it never goes out', async () => {
    read('options').mockResolvedValue(SIX);
    const road = await open();
    const s = slowServer(SIX); slowReads(s);
    await road.press(row(road, 'Break after')); await type(road, 'buffer-after', '20'); await pressSave(road); await road.back();
    await road.press(row(road, 'Clients can move')); await type(road, 'cancel-notice', '48'); await pressSave(road);
    await act(async () => { await road.qc.cancelQueries(); road.qc.clear(); });
    while (s.waiting.length) await go(s);
    expect(s.got).toEqual([{ buffer_after_minutes: 20 }]);
  });
});

describe('LO attack: a save that is refused or fails', () => {
  /** Your hours read 12 hours; meanwhile the server has 2 days. */
  const behind = async () => {
    read('options').mockResolvedValue(SIX);
    const road = await open();
    const s = slowServer({ ...SIX, min_notice_minutes: 2880 }); read('options').mockImplementation(never);
    await road.press(row(road, 'Book up')); await type(road, 'window', '1'); await pressSave(road); await go(s);
    return { road, s };
  };
  const REFUSED = 'Minimum notice (2 days) must be shorter than how far ahead clients may book (1 day).';
  it('a rule that was not touched: the page names it, under its own field, and another number there or more days are saved', async () => {
    for (const [field, typed, sent] of [['notice', '6', { min_notice_minutes: 360, booking_window_days: 1 }], ['window', '3', { booking_window_days: 3 }]] as const) {
      const { road, s } = await behind();
      expect([value(road, 'notice'), say(road, 'booking-options-error-min_notice_minutes'), say(road, 'booking-options-form-error')]).toEqual(['12', REFUSED, 'Booking options were not saved. Fix the option marked below, then save again.']);
      await type(road, field, typed); await pressSave(road); await go(s);
      expect([s.got[1], (say(road, 'booking-options-saved') ?? '').slice(0, 22)]).toEqual([sent, 'Booking options saved.']);
      await cleanup();
    }
  });
  it('PROBE A: the coach wants the 12 hours the field shows, types them again and saves', async () => {
    const { road, s } = await behind();
    await type(road, 'notice', ''); await type(road, 'notice', '12'); await pressSave(road); await go(s);
    expect([s.got[1], say(road, 'booking-options-error-min_notice_minutes')]).toEqual([{ min_notice_minutes: 720, booking_window_days: 1 }, null]);
  });
  it('PROBE B: the first save fails after Back: a word says so somewhere', async () => {
    read('options').mockResolvedValue(SIX);
    const road = await open();
    const s = slowServer(SIX, (nth) => (nth === 1 ? broken : null)); read('options').mockImplementation(never);
    await road.press(row(road, 'Break after')); await type(road, 'buffer-after', '20'); await pressSave(road); await road.back();
    await go(s);
    expect(row(road, 'Break after')).toBe('Break after each session: 15 min. Edit');
    expect(everyWord(road)).toMatch(/not saved|could not/i);
  });
  it('PROBE C: another rule typed on the same page while the button says Saving still stands after the answer', async () => {
    read('options').mockResolvedValue(SIX);
    const road = await open();
    const s = slowServer(SIX); read('options').mockImplementation(never);
    await road.press(row(road, 'Break after')); await type(road, 'buffer-after', '20'); await pressSave(road);
    await type(road, 'cancel-notice', '48');
    await go(s);
    expect(value(road, 'cancel-notice')).toBe('48');
  });
  it('PROBE D: 15, then 20 still on its way, then the coach wants 15 again on the next page', async () => {
    read('options').mockResolvedValue(SIX);
    const road = await open();
    const s = slowServer(SIX); read('options').mockImplementation(never);
    await road.press(row(road, 'Break after')); await type(road, 'buffer-after', '20'); await pressSave(road); await road.back();
    await road.press(row(road, 'Break after')); await type(road, 'buffer-after', '15'); await pressSave(road);
    while (s.waiting.length) await go(s);
    expect([s.held.buffer_after_minutes, value(road, 'buffer-after')]).toEqual([15, '15']);
  });
  it('WAY OUT: notice to 2 days still on its way, then 1 day ahead is refused; Back shows 2 days, and the page opened again shows them and saves another number', async () => {
    read('options').mockResolvedValue(SIX);
    const road = await open();
    const s = slowServer(SIX); slowReads(s);
    await road.press(row(road, 'Minimum notice')); await type(road, 'notice', '48'); await pressSave(road); await road.back();
    await road.press(row(road, 'Book up')); await type(road, 'window', '1'); await pressSave(road);
    while (s.waiting.length) await go(s);
    expect([value(road, 'notice'), say(road, 'booking-options-error-min_notice_minutes')]).toEqual(['12', 'Minimum notice (2 days) must be shorter than how far ahead clients may book (1 day).']);
    await road.back();
    while (s.waiting.length) await go(s);
    expect([row(road, 'Minimum notice'), row(road, 'Book up')]).toEqual(['Minimum notice: 2 days. Edit', 'Book up to: 60 days ahead. Edit']);
    await road.press(row(road, 'Book up'));
    expect([value(road, 'notice'), value(road, 'window')]).toEqual(['2', '60']);
    await fireEvent.press(road.view.getByTestId('booking-options-unit-hours')); await type(road, 'notice', '12'); await type(road, 'window', '1'); await pressSave(road);
    while (s.waiting.length) await go(s);
    expect([s.got[2], s.held.min_notice_minutes, s.held.booking_window_days]).toEqual([{ min_notice_minutes: 720, booking_window_days: 1 }, 720, 1]);
  });
  it('the standard options, one of them changed, refused, saved again: all six go both times', async () => {
    read('options').mockResolvedValue(SIX);
    const road = await open();
    const s = slowServer(SIX, (nth) => (nth === 1 ? broken : null)); read('options').mockImplementation(never);
    await road.press(row(road, 'Break after'));
    await fireEvent.press(road.view.getByTestId('booking-options-defaults')); await type(road, 'buffer-after', '10');
    await pressSave(road); await go(s); await pressSave(road); await go(s);
    const all = { min_notice_minutes: 5, booking_window_days: 120, buffer_before_minutes: 0, buffer_after_minutes: 10, daily_max_sessions: null, cancel_notice_hours: 24 };
    expect(s.got).toEqual([all, all]);
  });
});
