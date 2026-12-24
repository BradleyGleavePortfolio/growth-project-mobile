/**
 * COACH-HOURS-CHART-M: "Your hours", the page behind the Calendar's gear, in a real stack with its real editors and hooks;
 * only the network is a stand-in. What a coach could lose: a true chart, a true sentence about what clients can book,
 * every way into an editor, and what was typed in one.
 */
import React from 'react';
import { AccessibilityInfo, Alert, Animated, AppState, ScrollView, StyleSheet, View, type AppStateStatus } from 'react-native';
import { createNavigationContainerRef, NavigationContainer, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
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
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 1, gcTime: Infinity, staleTime: 30_000, refetchOnWindowFocus: false }, mutations: { retry: false } } });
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


const wake = async () => { await act(async () => front.forEach((heard) => heard('active'))); await settle(); };
const editor = (road: Road) => within(road.view.getByRole('header', { name: 'Weekly availability' }).parent!.parent as never);
const later = <T,>() => { let done: (v: T) => void = () => undefined; let fail: (e: unknown) => void = () => undefined; const p = new Promise<T>((a, b) => { done = a; fail = b; }); return { p, done: (v: T) => done(v), fail: (e: unknown) => fail(e) }; };
const timeOff = (road: Road) => road.second()[1][1];
const day = (date: string, start: number | null, end: number | null, kind = 'block') => ({ id: `${date}-${start}`, coach_id: 'coach-1', date: `${date}T00:00:00.000Z`, start_minute: start, end_minute: end, kind, note: 'Dentist' });

describe('LS: the return', () => {
  it('a read that began before the save and ends after it never undoes the save', async () => {
    const road = await open();
    await road.press('Edit hours');
    const save = later<AvailabilityWindow[]>(); const stale = later<AvailabilityWindow[]>();
    api.setAvailability.mockImplementation(() => save.p);
    await fireEvent.press(editor(road).getAllByLabelText('Remove window')[0]);
    await fireEvent.press(editor(road).getByRole('button', { name: 'Save availability' }));
    read('hours').mockImplementationOnce(() => stale.p); // the return asks while the save still runs
    await road.back();
    const after = FIVE.slice(1);
    read('hours').mockResolvedValue(after);
    await act(async () => save.done(after));
    await settle();
    expect(road.days()[0]).toBe('Monday: no hours.');
    await act(async () => stale.done(FIVE)); // the old rows, late
    await settle();
    expect(road.days()[0]).toBe('Monday: no hours.');
  });

  it('two saves, the first new read slow: the second stands', async () => {
    const road = await open();
    await road.press('Edit hours');
    const slow = later<AvailabilityWindow[]>();
    const [one, two] = [FIVE.slice(1), FIVE.slice(2)];
    api.setAvailability.mockResolvedValueOnce(one).mockResolvedValueOnce(two);
    read('hours').mockImplementationOnce(() => slow.p);
    await fireEvent.press(editor(road).getAllByLabelText('Remove window')[0]);
    await fireEvent.press(editor(road).getByRole('button', { name: 'Save availability' }));
    await settle();
    await fireEvent.press(editor(road).getAllByLabelText('Remove window')[0]);
    read('hours').mockResolvedValue(two);
    await fireEvent.press(editor(road).getByRole('button', { name: 'Save availability' }));
    await settle();
    await act(async () => slow.done(one));
    await settle();
    await road.back();
    expect(road.days().slice(0, 3)).toEqual(['Monday: no hours.', 'Tuesday: no hours.', 'Wednesday: 9 AM to 5 PM.']);
    expect(api.setAvailability.mock.calls.map(([, b]) => b.windows.length)).toEqual([4, 3]);
  });

  it('what is typed right after "Saved." stands when the read after the save ends', async () => {
    const road = await open();
    await road.press('Edit hours');
    const slow = later<AvailabilityWindow[]>();
    api.setAvailability.mockResolvedValue(FIVE.slice(1));
    read('hours').mockImplementation(() => slow.p);
    await fireEvent.press(editor(road).getAllByLabelText('Remove window')[0]);
    await fireEvent.press(editor(road).getByRole('button', { name: 'Save availability' }));
    await settle();
    await fireEvent.press(editor(road).getAllByText('Add window')[2]);
    await act(async () => slow.done(FIVE.slice(1).map((w) => ({ ...w }))));
    await settle();
    expect(editor(road).getAllByLabelText('Remove window')).toHaveLength(5);
  });

  it('a refused save: the chart keeps the hours of the server', async () => {
    const road = await open();
    await road.press('Edit hours');
    api.setAvailability.mockRejectedValue(broken);
    await fireEvent.press(editor(road).getAllByLabelText('Remove window')[0]);
    await fireEvent.press(editor(road).getByRole('button', { name: 'Save availability' }));
    await settle();
    expect(editor(road).getAllByLabelText('Remove window')).toHaveLength(4);
    await road.back();
    expect(road.days()[0]).toBe('Monday: 9 AM to 5 PM.');
  });

  it('Back during a slow save, Edit hours again, the answer comes: the editor and the chart have it', async () => {
    const road = await open();
    await road.press('Edit hours');
    const save = later<AvailabilityWindow[]>();
    api.setAvailability.mockImplementation(() => save.p);
    await fireEvent.press(editor(road).getAllByLabelText('Remove window')[0]);
    await fireEvent.press(editor(road).getByRole('button', { name: 'Save availability' }));
    read('hours').mockImplementation(never);
    await road.back();
    await road.press('Edit hours');
    await act(async () => save.done(FIVE.slice(1)));
    await settle();
    expect(editor(road).getAllByLabelText('Remove window')).toHaveLength(4);
    await road.back();
    expect(road.days()[0]).toBe('Monday: no hours.');
  });

  it('the page stood open for seven minutes, then Edit hours: the same answer again takes nothing that was typed', async () => {
    const road = await open();
    await act(async () => { await jest.advanceTimersByTimeAsync(420_000); });
    const again = later<AvailabilityWindow[]>();
    read('hours').mockImplementation(() => again.p);
    const before = sent().hours;
    await road.press('Edit hours');
    await fireEvent.press(editor(road).getAllByText('Add window')[2]);
    await act(async () => again.done(FIVE.map((w) => ({ ...w }))));
    await settle();
    // eslint-disable-next-line no-console
    console.warn(`REPORT reads of the hours by the editor's own mount after seven minutes: ${sent().hours - before}`);
    expect(editor(road).getAllByLabelText('Remove window')).toHaveLength(6);
  });

  it('put away and taken out ten times with something typed: nothing asked, nothing lost', async () => {
    const road = await open();
    await road.press('Edit hours');
    const before = sent();
    await fireEvent.press(editor(road).getAllByText('Add window')[4]);
    for (let i = 0; i < 10; i += 1) { await wake(); await act(async () => { await jest.advanceTimersByTimeAsync(61_000); }); }
    expect(sent()).toEqual(before);
    expect(editor(road).getAllByLabelText('Remove window')).toHaveLength(6);
  });

  it('first hours, then the first type: each card goes when its thing is there', async () => {
    read('hours').mockResolvedValue([]); read('types').mockResolvedValue([]);
    const road = await open();
    await road.press('Set your hours');
    api.setAvailability.mockResolvedValue(FIVE); read('hours').mockResolvedValue(FIVE);
    await fireEvent.press(editor(road).getAllByText('Add window')[1]);
    await fireEvent.press(editor(road).getByRole('button', { name: 'Save availability' }));
    await settle(); await road.back();
    expect([!!road.page().queryByText(CARD), !!road.page().queryByText('Add what clients can book'), !!road.page().queryByRole('button', { name: 'Edit hours' })]).toEqual([true, true, true]);
    read('types').mockResolvedValue([TYPE]);
    await road.press('Add what clients can book'); await road.back();
    expect([road.page().queryByText(CARD), road.second()[0][1]]).toEqual([null, '1']);
  });
});

describe('LS: the clock', () => {
  it('midnight of the coach while the page stands open: the app comes back, the day is new', async () => {
    jest.setSystemTime(new Date('2026-12-24T04:58:00Z')); // 11:58 PM on the 23rd in New York
    read('off').mockResolvedValue([day('2026-12-24', null, null), day('2026-12-30', null, null)]);
    const road = await open();
    expect(timeOff(road)).toBe('Next: Thu, Dec 24');
    jest.setSystemTime(new Date('2026-12-24T05:03:00Z'));
    await wake(); await settle();
    expect(timeOff(road)).toBe('Today');
    expect(api.listMyAvailabilityOverrides).toHaveBeenLastCalledWith({ from: '2026-12-24', to: '2027-06-22' });
  });

  it.each([
    ['a coach a day ahead of the phone', 'Australia/Sydney', 'America/Los_Angeles', '2026-12-26T14:30:00Z', '2026-12-27', 'Coach calendar time zone: Australia/Sydney.'], // Sunday 1:30 AM there
    ['a coach a day behind the phone', 'Pacific/Honolulu', 'Pacific/Auckland', '2026-12-28T09:30:00Z', '2026-12-27', 'Coach calendar time zone: Pacific/Honolulu.'], // Sunday 11:30 PM there
  ])('%s: today is the coach\u2019s', async (_n, coach, phone, at, today, line) => {
    jest.setSystemTime(new Date(at)); mockPhoneZone = phone;
    read('zone').mockResolvedValue({ timezone: coach, slots: [] });
    read('off').mockResolvedValue([day(today, 0, 60), day('2026-12-29', null, null)]);
    const road = await open();
    expect(api.listMyAvailabilityOverrides.mock.calls[0][0]).toMatchObject({ from: today });
    expect(timeOff(road)).toBe('Next: Tue, Dec 29'); // an hour of today that is over does not count
    expect(road.page().getByText(line)).toBeTruthy();
  });

  it('a day off that is added stands in its row on the way back; a private note never', async () => {
    const road = await open();
    await road.press('Add time off');
    api.createAvailabilityOverride.mockResolvedValue(day('2026-12-23', null, null, 'holiday') as never);
    read('off').mockResolvedValue([day('2026-12-23', null, null, 'holiday')]);
    const form = road.view.getByTestId('coach-time-off');
    const buttons = within(form as never).getAllByRole('button').map((b) => b.props.accessibilityLabel);
    // eslint-disable-next-line no-console
    console.warn(`REPORT buttons of Time off: ${JSON.stringify(buttons)}`);
    await act(async () => { await road.qc.invalidateQueries({ queryKey: ['scheduling', 'overrides'] }); });
    await road.back();
    expect(timeOff(road)).toBe('Today');
    expect(road.page().queryByText(/Dentist/)).toBeNull();
  });
});

describe('LS: the rules', () => {
  it('404 at first, then an answer: the rules come; an answer, then 404: they go', async () => {
    read('options').mockRejectedValue({ response: { status: 404, data: {} } });
    const road = await open();
    expect(road.rules()).toBeNull();
    read('options').mockResolvedValue(OPTIONS); await wake();
    expect(road.rules()).toEqual(RULES);
    read('options').mockRejectedValue({ response: { status: 404, data: {} } }); await wake();
    expect(road.rules()).toBeNull();
  });
  it('two rules in turn and the same one twice: each opening is at its own rule', async () => {
    const road = await open();
    for (const [i, rule] of [[4, 'daily_max_sessions'], [1, 'booking_window_days'], [1, 'booking_window_days'], [0, 'min_notice_minutes']] as const) {
      await road.press(RULES[i]);
      expect(road.at()).toMatchObject({ name: 'CoachBookingOptions', params: { rule } });
      await road.back();
      expect(road.at().name).toBe('CoachHours');
    }
  });
  it('opened at a rule with Reduce Motion, from a cold start with a slow answer: at once, once, after the card is there', async () => {
    
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    jest.spyOn(View.prototype, 'measureLayout').mockImplementation(function measured(this: View, _page, tell) { tell(24, 900, 342, 190); });
    const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockClear();
    const slow = later<BookingOptionsView>();
    read('options').mockImplementation(() => slow.p);
    const road = await open();
    await road.press(NAMES[3]);
    const page = road.view.getByTestId('coach-booking-options');
    await fireEvent(page, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 700 } } });
    await fireEvent(page, 'contentSizeChange', 390, 400); await settle();
    expect(scrollTo).not.toHaveBeenCalled();
    await act(async () => slow.done(OPTIONS)); await settle();
    await fireEvent(page, 'contentSizeChange', 390, 1700); await settle();
    await fireEvent(page, 'contentSizeChange', 390, 1760); await settle();
    expect(scrollTo.mock.calls).toEqual([[{ y: 900, animated: false }]]);
  });
  it('a save of a rule sends the same five numbers under the same names as before', async () => {
    const road = await open();
    await road.press(RULES[2]);
    api.updateMyBookingOptions.mockResolvedValue({ ...OPTIONS, buffer_after_minutes: 20, buffer_before_minutes: 7 });
    await fireEvent.changeText(road.view.getByTestId('booking-options-buffer-after'), '20');
    await fireEvent.changeText(road.view.getByTestId('booking-options-buffer-before'), '7');
    await fireEvent.press(road.view.getByTestId('booking-options-save')); await settle();
    expect(api.updateMyBookingOptions.mock.calls).toEqual([[{ min_notice_minutes: 720, booking_window_days: 60, buffer_after_minutes: 20, buffer_before_minutes: 7, daily_max_sessions: 8 }]]);
  });
});

describe('LS: into Weekly availability from Settings while Your hours stands in the Calendar tab', () => {
  it.each([[false], [true]])('no read of the hours by the page under it (%s: the app was put away on the way)', async (away) => {
    const Tab = createBottomTabNavigator<ParamListBase>();
    const qc = newClient();
    const ref = createNavigationContainerRef<ParamListBase>();
    const Calendar = () => (
      <Stack.Navigator>
        <Stack.Screen name="Inbox" component={View as never} />
        <Stack.Screen name="CoachHours" component={CoachHoursScreen} />
        <Stack.Screen name="CoachAvailabilityEditor" component={CoachAvailabilityEditorScreen as never} />
      </Stack.Navigator>
    );
    const view = await render(<QueryClientProvider client={qc}><NavigationContainer ref={ref}><Tab.Navigator><Tab.Screen name="Settings" component={View as never} /><Tab.Screen name="Calendar" component={Calendar} /></Tab.Navigator></NavigationContainer></QueryClientProvider>);
    await act(async () => { (ref.navigate as (...a: unknown[]) => void)('Calendar', { screen: 'CoachHours', initial: false }); }); await settle();
    expect(sent().hours).toBe(1);
    await act(async () => { ref.navigate('Settings' as never); }); await settle();
    if (away) await wake();
    const before = sent();
    await act(async () => { (ref.navigate as (...a: unknown[]) => void)('Calendar', { screen: 'CoachAvailabilityEditor', params: { coachId: 'coach-1' }, initial: false }); }); await settle();
    expect(ref.getCurrentRoute()?.name).toBe('CoachAvailabilityEditor');
    // eslint-disable-next-line no-console
    console.warn(`REPORT stack ${JSON.stringify(ref.getRootState().routes.map((r) => r.state?.routes.map((q) => q.name)))} reads before ${JSON.stringify(before)} after ${JSON.stringify(sent())}`);
    expect(sent()).toEqual(before);
    await wake();
    expect(sent()).toEqual(before);
    await view.unmount();
  });
});
