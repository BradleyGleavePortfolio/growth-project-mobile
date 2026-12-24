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


describe('ATTACK time off in the page', () => {
  const day = (date: string, start: number | null = null, end: number | null = null, kind = 'block') => ({ id: date + start, coach_id: 'coach-1', date: `${date}T00:00:00.000Z`, start_minute: start, end_minute: end, kind, note: 'Dentist' });
  const fronted = async () => { await act(async () => front.forEach((heard) => heard('active'))); await settle(); };
  const offLine = (road: Road) => (road.page().queryByText(/^Off this week/)?.props.children as string | undefined) ?? null;
  it('taken off again, a later read that fails, and midnight in the coach\u2019s zone', async () => {
    read('off').mockResolvedValue([day('2026-12-23', 540, 600), day('2026-12-24', 780, 1020), day('2026-12-26'), day('2026-12-25', 540, 600, 'extra')]);
    const road = await open();
    expect(offLine(road)).toBe('Off this week: Wed 9 AM to 10 AM \u00b7 Thu 1 PM to 5 PM');
    console.log('ROW today partly over', JSON.stringify(road.second()[1]));
    read('off').mockRejectedValue(broken);
    await fronted();
    expect(offLine(road)).toBe('Off this week: Wed 9 AM to 10 AM \u00b7 Thu 1 PM to 5 PM');
    jest.setSystemTime(new Date('2026-12-24T05:10:00Z')); // ten past midnight in New York
    read('off').mockResolvedValue([day('2026-12-24', 780, 1020)]);
    await fronted(); await fronted();
    expect([offLine(road), road.second()[1][1]]).toEqual(['Off this week: Thu 1 PM to 5 PM', 'Today']);
    expect(api.listMyAvailabilityOverrides).toHaveBeenLastCalledWith({ from: '2026-12-24', to: '2027-06-22' });
    read('off').mockResolvedValue([]);
    await fronted();
    expect([offLine(road), road.days()[3]]).toEqual([null, 'Thursday: 9 AM to 5 PM.']);
  });
  it('Sunday evening, and a coach a day ahead of the phone', async () => {
    jest.setSystemTime(new Date('2026-12-27T23:30:00Z')); // Sunday 6.30 PM in New York, Monday 10.30 AM in Sydney
    read('hours').mockResolvedValue([win(0, 9, 24), win(1, 9, 17)]);
    read('off').mockResolvedValue([day('2026-12-27', 1200, null), day('2026-12-28')]);
    const ny = await open();
    expect([offLine(ny), ny.days()[6], ny.days()[0]]).toEqual(['Off this week: Sun 8 PM to 12 AM', 'Sunday: 9 AM to 12 AM. Off this week 8 PM to 12 AM.', 'Monday: 9 AM to 5 PM.']);
    await cleanup();
    read('zone').mockResolvedValue({ timezone: 'Australia/Sydney', slots: [] });
    const syd = await open();
    expect([offLine(syd), syd.days()[6], syd.days()[0], syd.second()[1][1]]).toEqual(['Off this week: Mon', 'Sunday: 9 AM to 12 AM.', 'Monday: 9 AM to 5 PM. Off this week all day.', 'Today']);
    expect(syd.page().getByText('Coach calendar time zone: Australia/Sydney.')).toBeTruthy();
  });
  it('hours changed under a kept time off: the outline follows the new hours, none left on a day that lost them', async () => {
    read('off').mockResolvedValue([day('2026-12-24'), day('2026-12-25', 780, 1020)]);
    const road = await open();
    await act(async () => { road.qc.setQueryData(KEYS.hours, [win(5, 9, 14)]); }); await settle();
    expect([offLine(road), road.days()[3], road.days()[4]]).toEqual(['Off this week: Fri 1 PM to 2 PM', 'Thursday: no hours.', 'Friday: 9 AM to 2 PM. Off this week 1 PM to 2 PM.']);
    await act(async () => { road.qc.setQueryData(KEYS.hours, []); }); await settle();
    expect([offLine(road), !!road.page().queryByText(CARD), road.page().queryByTestId('coach-hours-note')]).toEqual([null, true, null]);
  });
  it('the way in at the sixth rule: once, at the end of the page', async () => {
    read('options').mockResolvedValue({ ...OPTIONS, cancel_notice_hours: 24 });
    jest.spyOn(View.prototype, 'measureLayout').mockImplementation(((_page: unknown, tell: (x: number, y: number, w: number, h: number) => void) => tell(24, 1200, 342, 190)) as never);
    const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockClear();
    const road = await open();
    await road.press('Clients can move or cancel: 24 hours before. Edit');
    const options = road.view.getByTestId('coach-booking-options');
    for (const h of [300, 1600, 1600]) { await fireEvent(options, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 700 } } }); await fireEvent(options, 'contentSizeChange', 390, h); await settle(); }
    expect(scrollTo.mock.calls).toEqual([[{ y: 900, animated: true }]]);
  });
});

describe('ATTACK a save of the options', () => {
  it('refused, slow, while the way back is read: the page keeps what the server has', async () => {
    read('options').mockResolvedValue({ ...OPTIONS, cancel_notice_hours: 24 });
    const road = await open();
    await road.press('Clients can move or cancel: 24 hours before. Edit');
    await fireEvent.changeText(road.view.getByTestId('booking-options-cancel-notice'), '48');
    let no: (e: object) => void = () => undefined;
    api.updateMyBookingOptions.mockImplementation(() => new Promise((_d, f) => { no = f; }));
    await fireEvent.press(road.view.getByTestId('booking-options-save'));
    await road.back();
    await act(async () => no(broken)); await settle();
    expect(road.rules()![5]).toBe('Clients can move or cancel: 24 hours before. Edit');
    expect(road.page().getByText(/up to 24 hours before it starts/)).toBeTruthy();
  });
  it('a 404 while the options are kept: no rules and no note; back when they come again', async () => {
    const road = await open();
    expect(road.page().queryByTestId('coach-hours-note')).toBeTruthy();
    read('options').mockRejectedValue({ response: { status: 404, data: {} } });
    await act(async () => front.forEach((heard) => heard('active'))); await settle();
    expect([road.rules(), road.page().queryByTestId('coach-hours-note')]).toEqual([null, null]);
    read('options').mockResolvedValue(OPTIONS);
    await act(async () => front.forEach((heard) => heard('active'))); await settle();
    expect([road.rules()!.length, !!road.page().queryByTestId('coach-hours-note')]).toEqual([5, true]);
  });
});
