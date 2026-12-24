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
import CoachBookingOptionsScreen from '../CoachBookingOptionsScreen';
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
const CARD = 'Clients can\u2019t book you yet.';
const NAMES = RULES.map((rule) => rule.replace(/:.*(\. Edit)$/, '$1'));


import { cutThisWeek, drawDay, scaleOf, spokenDay, offLine, weekOf } from '../calendar/hoursWeek';
import type { AvailabilityOverride } from '../../../api/schedulingApi';
const offDay = (date: string, start: number | null = null, end: number | null = null, kind = 'block') => ({ id: date + start, coach_id: 'coach-1', date: `${date}T00:00:00.000Z`, start_minute: start, end_minute: end, kind, note: null }) as AvailabilityOverride;
const wake = async () => { await act(async () => front.forEach((heard) => heard('active'))); await settle(); };
describe('ATTACK', () => {
  it('2,000 random weeks with random time off: full and outline together are the block, minute by minute', () => {
    let seed = 7; const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
    for (let round = 0; round < 2000; round += 1) {
      const rows = Array.from({ length: rnd(14) }, () => { const a = rnd(47); const b = a + 1 + rnd(47 - a + 1); return { ...win(rnd(7), 0, 1), start_minute: a * 30, end_minute: Math.min(b, 48) * 30 }; });
      const list = Array.from({ length: rnd(6) }, () => { const d = `2026-12-${20 + rnd(10)}`; if (rnd(3) === 0) return offDay(d, null, null, ['holiday', 'block', 'extra'][rnd(3)]); const a = rnd(1430); return offDay(d, a, a + 1 + rnd(1440 - a), rnd(5) ? 'block' : 'extra'); });
      const today = `2026-12-${20 + rnd(8)}`; const week = weekOf(rows); const cut = cutThisWeek(week, list, today); const scale = scaleOf(week);
      const dow = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
      week.forEach((hours, i) => {
        const date = new Date(Date.parse(`${today}T00:00:00Z`) + (i - dow) * 86400000).toISOString().slice(0, 10);
        const gone = new Uint8Array(1440); const open = new Uint8Array(1440);
        if (i >= dow) for (const o of list) if (o.kind !== 'extra' && o.date.slice(0, 10) === date) gone.fill(1, o.start_minute ?? 0, o.end_minute ?? 1440);
        for (const r of rows) if (r.day_of_week === (i + 1) % 7) open.fill(1, r.start_minute, r.end_minute);
        const mine = new Uint8Array(1440); for (const c of cut[i]) mine.fill(1, c.start, c.end);
        for (let m = 0; m < 1440; m += 1) if (mine[m] !== (open[m] && gone[m] ? 1 : 0)) throw new Error(`round ${round} day ${i} minute ${m}`);
        if (!scale) return;
        const whole = drawDay(hours, [], scale); const parts = drawDay(hours, cut[i], scale);
        const sum = (b: { height: number }[]) => b.reduce((x, y) => x + y.height, 0);
        if (Math.abs(sum(whole) - sum(parts)) > 1e-6) throw new Error('height lost');
        parts.forEach((p, n) => { if (p.height <= 0 || p.top < -1e-9 || p.top + p.height > 96 + 1e-9 || (n && p.top < parts[n - 1].top + parts[n - 1].height - 1e-9)) throw new Error(`round ${round} part ${JSON.stringify(parts)}`); });
        if (parts.some((p) => p.off) !== cut[i].length > 0) throw new Error('an outline too much or too few');
        const all = open.every((v, m) => !v || gone[m]);
        const says = spokenDay(i, hours, cut[i]);
        if (cut[i].length && all !== /Off this week all day\.$/.test(says)) throw new Error(says);
      });
      if ((offLine(week, cut) === null) !== cut.every((c) => c.length === 0)) throw new Error('line');
    }
  });
  it('time off removed again, an offline read after it, and the day after: the chart says what the server last said', async () => {
    const row = offDay('2026-12-25');
    read('off').mockResolvedValue([row, offDay('2026-12-26')]);
    const road = await open();
    expect(road.page().getByText('Off this week: Fri')).toBeTruthy(); // Saturday has no hours
    read('off').mockRejectedValue(broken);
    await wake();
    expect(road.page().getByText('Off this week: Fri')).toBeTruthy();
    read('off').mockResolvedValue([]);
    await wake();
    expect(road.page().queryByText(/Off this week/)).toBeNull();
    expect(road.days()[4]).toBe('Friday: 9 AM to 5 PM.');
    read('off').mockResolvedValue([row]);
    await wake();
    expect(road.page().getByText('Off this week: Fri')).toBeTruthy();
    jest.setSystemTime(new Date('2026-12-26T06:00:00Z')); // Saturday, 1 AM in New York
    await wake();
    expect(road.page().queryByText(/Off this week/)).toBeNull();
  });
  it('the coach in Sydney, the phone in New York: Friday there', async () => {
    mockPhoneZone = 'America/New_York';
    read('zone').mockResolvedValue({ timezone: 'Australia/Sydney', slots: [] });
    jest.setSystemTime(new Date('2026-12-24T14:00:00Z')); // Friday 1 AM in Sydney, Thursday in New York
    read('off').mockResolvedValue([offDay('2026-12-24'), offDay('2026-12-25')]);
    const road = await open();
    expect(road.page().getByText('Off this week: Fri')).toBeTruthy();
    expect(road.second()[1]).toEqual(['Open time off', 'Today']);
    expect(api.listMyAvailabilityOverrides).toHaveBeenCalledWith({ from: '2026-12-25', to: '2027-06-23' });
  });
  const saveSlow = async (road: Road2) => {
    await road.press('Break after each session: 15 min. Edit');
    await fireEvent.changeText(road.view.getByTestId('booking-options-buffer-after'), '20');
    const hold: { ok: (o: BookingOptionsView) => void; no: (e: unknown) => void; old: (o: BookingOptionsView) => void; oldNo: (e: unknown) => void } = {} as never;
    api.updateMyBookingOptions.mockImplementation(() => new Promise((ok, no) => { Object.assign(hold, { ok, no }); }));
    await fireEvent.press(road.view.getByTestId('booking-options-save'));
    read('options').mockImplementation(() => new Promise((old, oldNo) => { Object.assign(hold, { old, oldNo }); }));
    await road.back();
    return hold;
  };
  type Road2 = Awaited<ReturnType<typeof open>>;
  it('a refused save leaves the running read alone; its answer lands', async () => {
    const road = await open(); const hold = await saveSlow(road);
    await act(async () => hold.no(broken)); await settle();
    await act(async () => hold.old({ ...OPTIONS, buffer_after_minutes: 30 })); await settle();
    expect(road.rules()![2]).toBe('Break after each session: 30 min. Edit');
  });
  it('the old read fails after the save: the saved rule stays, no error; opened again Booking options has the new number; the next return reads', async () => {
    const road = await open(); const hold = await saveSlow(road);
    await act(async () => hold.ok({ ...OPTIONS, buffer_after_minutes: 20 })); await settle();
    await act(async () => hold.oldNo(broken)); await settle();
    expect([road.rules()![2], road.page().queryByText(/load /)]).toEqual(['Break after each session: 20 min. Edit', null]);
    await road.press('Break after each session: 20 min. Edit');
    expect(road.view.getByTestId('booking-options-buffer-after').props.value).toBe('20');
    read('options').mockResolvedValue({ ...OPTIONS, buffer_after_minutes: 25 });
    await road.back();
    expect(road.rules()![2]).toBe('Break after each session: 25 min. Edit');
  });
});
