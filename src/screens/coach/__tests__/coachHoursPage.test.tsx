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
jest.mock('../../../ui/pickers/PhonePicker', () => ({ bringInSight: () => undefined, PhonePicker: (props: object) => require('react').createElement(require('react-native').View, props) }));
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
const SIXTH = 'Clients can move or cancel: 24 hours before. Edit';
const CARD = 'Clients can\u2019t book you yet.';
const NAMES = RULES.map((rule) => rule.replace(/:.*(\. Edit)$/, '$1'));

describe('what the page says', () => {
  it('the top, the week, the rules and the second card, from five reads, each sent once', async () => {
    const road = await open();
    expect(road.page().getByRole('header', { name: 'Your hours' })).toBeTruthy();
    expect(road.page().getByText('In your time, Eastern (New York)')).toBeTruthy();
    for (const time of ['8 AM', '1 PM', '6 PM']) expect(road.page().getByText(time, { includeHiddenElements: true })).toBeTruthy();
    expect(road.days()).toEqual([...['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'].map((day) => `${day}: 9 AM to 5 PM.`), 'Saturday: no hours.', 'Sunday: no hours.']);
    expect(road.rules()).toEqual(RULES);
    expect(road.second()).toEqual([['Open appointment types', '1'], ['Open time off', 'None']]);
    expect(road.page().queryByText(CARD)).toBeNull();
    expect(sent()).toEqual({ hours: 1, zone: 1, off: 1, options: 1, types: 1 });
    expect(api.listMyAvailabilityOverrides).toHaveBeenCalledWith({ from: '2026-12-23', to: '2027-06-21' }); // the two dates of the page Time off
  });

  it.each([
    [{ min_notice_minutes: 5, booking_window_days: 120, buffer_after_minutes: 0, daily_max_sessions: null }, ['5 minutes', '120 days ahead', 'None', 'None', 'No limit']],
    [{ min_notice_minutes: 60, booking_window_days: 1, buffer_after_minutes: 240, buffer_before_minutes: 1, daily_max_sessions: 1 }, ['1 hour', '1 day ahead', '240 min', '1 min', '1']],
    [{ min_notice_minutes: 2880, booking_window_days: 365, daily_max_sessions: 50 }, ['2 days', '365 days ahead', '15 min', 'None', '50']],
  ])('the values of the rules, set %#', async (some, values) => {
    read('options').mockResolvedValue({ ...OPTIONS, ...some });
    expect((await open()).rules()!.map((label) => label.replace(/^.*: |\. Edit$/g, ''))).toEqual(values);
  });

  it.each([
    ['a phone in another zone', 'America/New_York', 'Europe/Paris', 'Coach calendar time zone: Eastern (New York).'], ['a zone without a place', 'Etc/UTC', 'Etc/UTC', 'In your time, UTC'],
    ['another name for the same clock', 'America/Vancouver', 'America/Los_Angeles', 'In your time, Pacific (Vancouver)'],
  ])('%s', async (_name, coach, phone, line) => {
    mockPhoneZone = phone;
    read('zone').mockResolvedValue({ timezone: coach, slots: [] });
    expect((await open()).page().getByText(line)).toBeTruthy();
  });

  it('time off: outlined in the chart, one line under it, in the words of its day, and next in its row; the private note never', async () => {
    const day = (date: string, start: number | null, end: number | null) => ({ id: date, coach_id: 'coach-1', date: `${date}T00:00:00.000Z`, start_minute: start, end_minute: end, kind: 'block', note: 'Dentist' });
    read('off').mockResolvedValue([day('2026-12-25', 780, 1020), day('2026-12-24', null, null), day('2027-01-20', null, null)]);
    const road = await open();
    expect(road.page().getByText('Off this week: Thu \u00b7 Fri 1 PM to 5 PM')).toBeTruthy();
    expect(road.days().slice(3, 5)).toEqual(['Thursday: 9 AM to 5 PM. Off this week all day.', 'Friday: 9 AM to 5 PM. Off this week 1 PM to 5 PM.']);
    expect(road.second()[1]).toEqual(['Open time off', 'Next: Thu, Dec 24']);
    expect(road.view.queryByText(/Dentist/)).toBeNull();
  });
});

describe('a coach whose clients cannot book', () => {
  it('no hours: seven empty tracks without a time, the card, "Set your hours", and the rules under it', async () => {
    read('hours').mockResolvedValue([]);
    read('types').mockResolvedValue([OLD]);
    const road = await open();
    expect([road.days().length, new Set(road.days().map((d) => d.split(': ')[1]))]).toEqual([7, new Set(['no hours.'])]);
    expect(road.page().queryByText(/ [AP]M$/, { includeHiddenElements: true })).toBeNull();
    expect(road.page().getByText('Set the hours you take sessions. Your clients see open times inside them, in their own time.')).toBeTruthy();
    expect([road.page().getAllByText(CARD).length, road.page().queryByText('Add what clients can book'), road.rules()]).toEqual([1, null, RULES]);
    await road.press('Set your hours');
    expect(road.at()).toMatchObject({ name: 'CoachAvailabilityEditor', params: { coachId: 'coach-1' } });
  });

  it('hours but no active type: the same title and the way to add one', async () => {
    read('types').mockResolvedValue([OLD]);
    const road = await open();
    expect([!!road.page().getByText(CARD), road.second()[0]]).toEqual([true, ['Open appointment types', 'None']]);
    await road.press('Add what clients can book');
    expect(road.at()).toMatchObject({ name: 'CoachAppointmentTypes', params: { coachId: 'coach-1' } });
  });

  it('no active type, and hours that could not be read: the page does not know, so no card', async () => {
    read('hours').mockRejectedValue(broken);
    read('types').mockResolvedValue([OLD]);
    const road = await open();
    expect([road.second()[0], road.page().queryByText(CARD)]).toEqual([['Open appointment types', 'None'], null]);
  });

  it.each([['hours', KEYS.hours, []], ['types', KEYS.types, [OLD]]] as const)('is said after a finished read of the %s, never from what the phone kept nor after a failed read, and stays when a later one fails', async (name, key, kept) => {
    const qc = newClient();
    if (name === 'types') qc.setQueryData(KEYS.hours, FIVE);
    qc.setQueryData([...key], kept);
    jest.setSystemTime(Date.now() + 20_000);
    read(name).mockRejectedValue(broken);
    const road = await open(qc);
    const said = () => [!!road.page().queryByText(CARD), !!road.page().queryByRole('button', { name: 'Edit hours' }), road.days().length, road.second()[0][1]];
    expect(said()).toEqual([false, true, name === 'hours' ? 0 : 7, name === 'hours' ? '1' : null]);
    read(name).mockImplementation(never);
    await act(async () => front.forEach((heard) => heard('active')));
    expect(said()[0]).toBe(false);
    await act(async () => { await qc.cancelQueries(); });
    read(name).mockResolvedValue([...kept]);
    await act(async () => front.forEach((heard) => heard('active')));
    await settle();
    expect(said()).toEqual([true, name === 'types', 7, name === 'hours' ? '1' : 'None']);
    read(name).mockRejectedValue(broken);
    await act(async () => front.forEach((heard) => heard('active')));
    await settle();
    expect(said()[0]).toBe(true);
  });
});

describe('reads that wait or fail', () => {
  it('while all five wait: one spoken "Loading your hours", names without a value, and every way in is open', async () => {
    for (const name of Object.keys(READS) as Read[]) read(name).mockImplementation(never);
    const road = await open();
    expect([road.page().getAllByLabelText('Loading your hours').length, road.days(), road.rules()]).toEqual([1, [], [...NAMES, 'Clients can move or cancel. Edit']]);
    expect(road.second()).toEqual([['Open appointment types', null], ['Open time off', null]]);
    expect(road.page().queryByText(/load/)).toBeNull();
    await road.press(NAMES[2]);
    expect(road.at()).toMatchObject({ name: 'CoachBookingOptions', params: { rule: 'buffer_after_minutes' } });
  });

  it.each([
    ['hours', /load weekly availability/, 'Try again'], ['zone', /load the calendar time zone/, 'Refresh calendar time zone'], ['options', /load booking options/, 'Refresh booking options'],
    ['types', null, null], ['off', null, null],
  ] as const)('only the %s failed: the rest stands, and it can be read again', async (name, sentence, again) => {
    read(name).mockRejectedValue(broken);
    const road = await open();
    expect(road.page().queryAllByText(/^Calendar could not|load /).length).toBe(sentence ? 1 : 0);
    expect(road.rules()).toEqual(name === 'options' ? null : RULES);
    expect(road.days().length).toBe(name === 'hours' ? 0 : 7);
    expect(road.second()).toEqual([['Open appointment types', name === 'types' ? null : '1'], ['Open time off', ['off', 'zone'].includes(name) ? null : 'None']]);
    for (const button of ['Edit hours', 'Add time off']) expect(road.page().getByRole('button', { name: button })).toBeTruthy();
    if (name === 'zone') expect(api.listMyAvailabilityOverrides).not.toHaveBeenCalled(); // never with an empty date
    if (!again) return;
    expect(road.page().getByText(sentence)).toBeTruthy();
    read(name).mockResolvedValue({ hours: FIVE, zone: { timezone: 'America/New_York', slots: [] }, options: OPTIONS }[name]);
    await road.press(again);
    expect([road.page().queryByText(sentence), road.days().length, road.rules(), road.second()[1][1]]).toEqual([null, 7, RULES, 'None']);
  });

  it.each([404, 403])('an account without booking options (%i) has no rules, also while it is asked again; the rest stays', async (status) => {
    read('options').mockRejectedValue({ response: { status, data: {} } });
    const road = await open();
    const shown = () => [road.rules(), road.page().queryByText(/booking options/i), road.days().length, road.second().length];
    expect(shown()).toEqual([null, null, 7, 2]);
    read('options').mockImplementation(never);
    await act(async () => front.forEach((heard) => heard('active')));
    await settle();
    expect(sent().options).toBe(2);
    expect(shown()).toEqual([null, null, 7, 2]);
  });

  it('what was read stays when every later read fails, and "None" for time off is said after a finished read only', async () => {
    const qc = newClient();
    qc.setQueryData(['scheduling', 'timezone', 'coach-1'], 'America/New_York');
    qc.setQueryData(['scheduling', 'overrides', '2026-12-23', '2027-06-21'], []);
    jest.setSystemTime(Date.now() + 20_000);
    read('off').mockRejectedValue(broken);
    const road = await open(qc);
    const all = () => [road.days().length, road.rules(), road.second(), road.page().queryByText(/load /)];
    expect(all()).toEqual([7, RULES, [['Open appointment types', '1'], ['Open time off', null]], null]);
    read('off').mockResolvedValue([]);
    await act(async () => front.forEach((heard) => heard('active')));
    await settle();
    const whole = [7, RULES, [['Open appointment types', '1'], ['Open time off', 'None']], null];
    expect(all()).toEqual(whole);
    for (const name of Object.keys(READS) as Read[]) read(name).mockRejectedValue(broken);
    await act(async () => front.forEach((heard) => heard('active')));
    await settle();
    expect(sent()).toEqual({ hours: 3, zone: 0, off: 3, options: 5, types: 3 }); // the options try twice more by themselves
    expect(all()).toEqual(whole);
  });

  it('without a coach id nothing is asked with an empty one, and Edit hours says why it cannot open', async () => {
    mockCoach = undefined;
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const road = await open();
    expect(sent()).toEqual({ hours: 0, zone: 0, off: 0, options: 1, types: 0 });
    await road.press('Edit hours');
    expect([alert.mock.calls, road.at().name]).toEqual([[['Not signed in', 'Could not resolve your coach profile.']], 'CoachHours']);
    await road.press('Open appointment types');
    expect(road.at()).toMatchObject({ name: 'CoachAppointmentTypes', params: undefined });
  });

  it('another coach signs in: no hours of the one before', async () => {
    const qc = newClient();
    await open(qc);
    await cleanup();
    mockCoach = 'coach-2';
    read('hours').mockImplementation(never);
    expect((await open(qc)).days()).toEqual([]);
  });
});

describe('to an editor and back', () => {
  const again = (more: Partial<Record<Read, number>>) => ({ hours: 1, zone: 1, off: 1, options: 1, types: 1, ...more });
  const editor = (road: Road) => within(road.view.getByRole('header', { name: 'Weekly availability' }).parent!.parent as never);

  it('Edit hours, a second window on Tuesday, Save, Back: the chart has it; while the editor is open only the save reads the hours', async () => {
    const road = await open();
    await road.press('Edit hours');
    await fireEvent.press(editor(road).getAllByText('Add window')[2]); // Sunday stands first there
    await act(async () => front.forEach((heard) => heard('active'))); // the app was put away and is back
    await act(async () => { await jest.advanceTimersByTimeAsync(400_000); });
    expect(sent()).toEqual(again({}));
    expect(editor(road).getAllByLabelText('Remove window')).toHaveLength(6); // what was typed stands
    const saved = [...FIVE.filter((w) => w.day_of_week !== 2), win(2, 9, 10), win(2, 13, 17)];
    api.setAvailability.mockResolvedValue(saved);
    read('hours').mockImplementation(never); // right from the save's own answer, before a new read
    await fireEvent.press(editor(road).getByRole('button', { name: 'Save availability' }));
    await settle();
    await road.back();
    expect(road.days()[1]).toBe('Tuesday: 9 AM to 10 AM and 1 PM to 5 PM.');
    expect(sent()).toEqual(again({ hours: 2, off: 2, options: 2, types: 2 })); // each but the zone once more
  });

  it('the last window removed: the card stands when the coach is back; back before a slow save is answered: it comes too', async () => {
    read('hours').mockResolvedValue([win(1, 9, 17)]);
    const road = await open();
    await road.press('Edit hours');
    let answer: (rows: AvailabilityWindow[]) => void = () => undefined;
    api.setAvailability.mockImplementation(() => new Promise((done) => { answer = done; }));
    await fireEvent.press(editor(road).getByLabelText('Remove window'));
    await fireEvent.press(editor(road).getByRole('button', { name: 'Save availability' }));
    await road.back();
    expect([road.page().queryByText(CARD), road.days()[0]]).toEqual([null, 'Monday: 9 AM to 5 PM.']);
    read('hours').mockResolvedValue([]);
    await act(async () => answer([]));
    await settle();
    expect([!!road.page().queryByText(CARD), road.days()[0]]).toEqual([true, 'Monday: no hours.']);
  });

  it('a read of this page that still runs when the editor opens never lands under the coach\u2019s hands', async () => {
    const road = await open();
    let answer: (rows: AvailabilityWindow[]) => void = () => undefined;
    read('hours').mockImplementation(() => new Promise((done) => { answer = done; }));
    await act(async () => front.forEach((heard) => heard('active')));
    await road.press('Edit hours');
    await fireEvent.press(editor(road).getAllByText('Add window')[2]);
    await act(async () => answer([win(6, 9, 10)]));
    await settle();
    expect(editor(road).getAllByLabelText('Remove window')).toHaveLength(6);
  });

  it('on return and when the app comes to the front all is read again but the zone; a zone that failed too', async () => {
    read('zone').mockRejectedValue(broken);
    const road = await open();
    expect(sent()).toEqual(again({ off: 0 }));
    read('zone').mockResolvedValue({ timezone: 'America/New_York', slots: [] });
    await act(async () => front.forEach((heard) => heard('active')));
    await settle();
    expect(sent()).toEqual({ hours: 2, zone: 2, off: 1, options: 2, types: 2 });
    await road.press('Add time off');
    expect(road.at().name).toBe('CoachTimeOff');
    await road.back();
    expect(sent()).toEqual({ hours: 3, zone: 2, off: 2, options: 3, types: 3 });
  });

  it.each([
    [0, 'min_notice_minutes', 'Minimum notice', false], [1, 'booking_window_days', 'Book up to (days ahead)', false], [2, 'buffer_after_minutes', 'Break after each session (minutes)', false],
    [3, 'buffer_before_minutes', 'Break before (minutes)', false], [4, 'daily_max_sessions', 'Most sessions in a day', false], [2, 'buffer_after_minutes', 'Break after each session (minutes)', true],
    [5, 'cancel_notice_hours', 'Clients can move or cancel (hours before)', false],
  ] as const)('rule %i opens Booking options at %s (%s), once, and no field is in use; one jump and no slide with Reduce Motion: %s', async (index, rule, name, reduced) => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(reduced);
    // The phone answers where a part stands: here each rule 200 under the one before, on a page of 1600.
    const said = (part: unknown): string[] => (typeof part === 'string' ? [part] : Array.isArray(part) ? part.flatMap(said) : React.isValidElement<{ children?: unknown }>(part) ? said(part.props.children) : []);
    const NAME = ['Minimum notice', 'Book up to (days ahead)', 'Break after each session (minutes)', 'Break before (minutes)', 'Most sessions in a day', 'Clients can move or cancel (hours before)'];
    jest.spyOn(View.prototype, 'measureLayout').mockImplementation(function measured(this: View, _page, tell) { tell(24, 200 + 200 * NAME.indexOf(said(this.props.children)[0]), 342, 190); });
    const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockClear();
    read('options').mockResolvedValue({ ...OPTIONS, cancel_notice_hours: 24 });
    const road = await open();
    await road.press([...RULES, SIXTH][index]);
    expect(road.at()).toMatchObject({ name: 'CoachBookingOptions', params: { rule } });
    const options = road.view.getByTestId('coach-booking-options');
    const laidOut = async (height: number) => {
      await fireEvent(options, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 700 } } });
      await fireEvent(options, 'contentSizeChange', 390, height);
      await settle();
    };
    await laidOut(300); // the page before its card, told late
    expect(scrollTo).not.toHaveBeenCalled();
    await laidOut(1600);
    // Under the bar, and never past the end of the page: a phone would leave the rest empty.
    expect(scrollTo.mock.calls).toEqual([[{ y: Math.min(200 + 200 * index, 900), animated: !reduced }]]);
    await laidOut(1600);
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(within(options as never).getByText(name)).toBeTruthy();
  });

  it('a rule saved there stands in its row on the way back', async () => {
    const road = await open();
    await road.press(RULES[2]);
    await fireEvent.changeText(road.view.getByTestId('booking-options-buffer-after'), '20');
    const saved = { ...OPTIONS, buffer_after_minutes: 20 };
    api.updateMyBookingOptions.mockResolvedValue(saved);
    read('options').mockResolvedValue(saved);
    await fireEvent.press(road.view.getByTestId('booking-options-save'));
    await settle();
    await road.back();
    expect(road.rules()![2]).toBe('Break after each session: 20 min. Edit');
  });

  it('a rule saved slowly: a read of the way back that the server took before the save never puts the old value over the saved one', async () => {
    const road = await open();
    await road.press(RULES[2]);
    await fireEvent.changeText(road.view.getByTestId('booking-options-buffer-after'), '20');
    let [saved, old]: ((options: BookingOptionsView) => void)[] = [];
    api.updateMyBookingOptions.mockImplementation(() => new Promise((done) => { saved = done; }));
    await fireEvent.press(road.view.getByTestId('booking-options-save'));
    read('options').mockImplementation(() => new Promise((done) => { old = done; }));
    await road.back();
    expect([road.rules()![2], sent().options]).toEqual([RULES[2], 2]);
    await act(async () => saved({ ...OPTIONS, buffer_after_minutes: 20 }));
    await settle();
    expect(road.rules()![2]).toBe('Break after each session: 20 min. Edit');
    await act(async () => old(OPTIONS)); // the read was answered after the save, from before it
    await settle();
    expect([road.rules()![2], sent().options]).toEqual(['Break after each session: 20 min. Edit', 2]);
  });

  describe('a second rule is saved while the save of the first is still on its way', () => {
    let server: BookingOptionsView; // what the server holds
    let waiting: (() => void)[]; // the answers still to come, the oldest first
    beforeEach(() => {
      [server, waiting] = [{ ...OPTIONS, cancel_notice_hours: 24 }, []];
      read('options').mockResolvedValue(server);
      api.updateMyBookingOptions.mockImplementation((input) => new Promise((done) => {
        const after = { ...server, ...input };
        waiting.push(() => done(after));
        server = after;
      }));
    });
    /** From here on a read of the options is slower than every save. */
    const openSlow = async () => { const road = await open(); read('options').mockImplementation(never); return road; };
    const type = async (road: Road, row: string, field: string, typed: string) => { await road.press(row); await fireEvent.changeText(road.view.getByTestId(`booking-options-${field}`), typed); };
    const press = async (road: Road) => { await fireEvent.press(road.view.getByTestId('booking-options-save')); await settle(); };
    const save = async (...what: Parameters<typeof type>) => { await type(...what); await press(what[0]); };
    const answerNext = async () => { await act(async () => waiting.shift()!()); await settle(); };
    const BREAK_20 = 'Break after each session: 20 min. Edit';

    it.each(['after the second Save', 'while the coach types on the second page'])('another rule, the first answered %s: it is not put back to the number that page was filled with, and what is typed stands', async (when) => {
      const road = await openSlow();
      await save(road, RULES[2], 'buffer-after', '20');
      await road.back();
      await type(road, SIXTH, 'cancel-notice', '48');
      if (when.startsWith('while')) await answerNext();
      expect(road.view.getByTestId('booking-options-cancel-notice').props.value).toBe('48');
      await press(road);
      while (waiting.length) await answerNext();
      expect([server.buffer_after_minutes, server.cancel_notice_hours]).toEqual([20, 48]);
      expect(road.view.getByTestId('booking-options-buffer-after').props.value).toBe('20');
      await road.back();
      expect([road.rules()![2], road.rules()![5]]).toEqual([BREAK_20, 'Clients can move or cancel: 48 hours before. Edit']);
    });

    it('the same rule: it waits for the first, says so on its button, and the row ends at the number the server holds', async () => {
      const road = await openSlow();
      await save(road, SIXTH, 'cancel-notice', '12');
      await road.back();
      await save(road, SIXTH, 'cancel-notice', '48');
      const button = () => road.view.getByTestId('booking-options-save');
      expect([!!within(button() as never).queryByText('Saving'), button().props.accessibilityState?.disabled]).toEqual([true, true]);
      // The network may bring the newer answer first.
      while (waiting.length) { await act(async () => waiting.pop()!()); await settle(); }
      expect(within(button() as never).getByText('Save booking options')).toBeTruthy();
      expect(server.cancel_notice_hours).toBe(48);
      await road.back();
      expect(road.rules()![5]).toBe('Clients can move or cancel: 48 hours before. Edit');
      expect(api.updateMyBookingOptions.mock.calls).toEqual([[{ cancel_notice_hours: 12 }], [{ cancel_notice_hours: 48 }]]);
    });

    it('the first fails, and the coach has already left the second page: the second is saved all the same', async () => {
      api.updateMyBookingOptions.mockImplementationOnce(() => new Promise((_done, fail) => { waiting.push(() => fail(broken)); }));
      const road = await openSlow();
      await save(road, RULES[2], 'buffer-after', '20');
      await road.back();
      await save(road, SIXTH, 'cancel-notice', '48');
      await road.back();
      expect(api.updateMyBookingOptions).toHaveBeenCalledTimes(1);
      await answerNext();
      expect(api.updateMyBookingOptions.mock.calls.slice(1)).toEqual([[{ cancel_notice_hours: 48 }]]);
      await answerNext();
      expect([road.rules()![2], road.rules()![5]]).toEqual([RULES[2], 'Clients can move or cancel: 48 hours before. Edit']);
    });
  });

  it('Add time off for this Friday, a full day, Back: Friday stands as an outline, its line under the chart, and the note under both', async () => {
    read('options').mockResolvedValue({ ...OPTIONS, cancel_notice_hours: 24 });
    const road = await open();
    /** What stands in each track: a full block, or the outline of one. */
    interface Drawn { props: { style: ViewStyle }; children: Drawn[] }
    const marks = () => (road.page().getAllByTestId('hours-track', { includeHiddenElements: true }) as unknown as Drawn[]).map((track) => track.children[0].children.map((block) => {
      const look = StyleSheet.flatten(block.props.style);
      return look.backgroundColor ? 'full' : look.borderWidth === 1 && look.borderColor ? 'outline' : 'nothing';
    }));
    expect(marks()).toEqual([['full'], ['full'], ['full'], ['full'], ['full'], [], []]);
    await road.press('Add time off');
    const friday = { id: 'o', coach_id: 'coach-1', date: '2026-12-25T00:00:00.000Z', start_minute: null, end_minute: null, kind: 'holiday', note: null };
    api.createAvailabilityOverride.mockImplementation(async () => { read('off').mockResolvedValue([friday]); return friday as never; });
    await fireEvent.press(road.view.getByTestId('time-off-date'));
    await act(async () => { road.view.getByTestId('time-off-picker').props.onPicked(new Date(2026, 11, 25, 12)); });
    await fireEvent.press(road.view.getByTestId('time-off-add'));
    await settle();
    await road.back();
    expect(marks()).toEqual([['full'], ['full'], ['full'], ['full'], ['outline'], [], []]);
    expect(road.days()[4]).toBe('Friday: 9 AM to 5 PM. Off this week all day.');
    expect(road.second()[1]).toEqual(['Open time off', 'Next: Fri, Dec 25']);
    // From the top down: the line, the note with both sentences, the rules.
    expect(road.page().getAllByText(/^(Off this week|What your clients|\u201C|Minimum notice)/).map((said) => said.props.children)).toEqual(['Off this week: Fri', 'What your clients read when they book',
      '\u201CBook at least 12 hours ahead, up to 60 days out. You can move or cancel up to 24 hours before it starts.\u201D', 'Minimum notice']);
  });

  it.each([[false, [150]], [true, []]])('the blocks change with a fade of 150 ms after a save, none when the page opens (Reduce Motion: %s)', async (reduced, times) => {
    mockReduced = reduced;
    read('off').mockResolvedValue([{ id: 'o', date: '2026-12-24T00:00:00.000Z', start_minute: null, end_minute: null, kind: 'block', note: null }]); // comes after the hours
    const fade = jest.spyOn(Animated, 'timing');
    const mine = () => fade.mock.calls.map(([, how]) => how.duration).filter((ms) => ms === 150);
    const road = await open();
    expect(mine()).toEqual([]);
    await act(async () => { road.qc.setQueryData(KEYS.hours, [win(2, 9, 12)]); });
    await settle();
    expect(mine()).toEqual(times);
  });
});

it('the cards: white, 24 under the green, corners 16; the pale one is the cream card with the forest edge', async () => {
  read('hours').mockResolvedValue([]);
  const road = await open();
  const style = (node: unknown) => StyleSheet.flatten((node as { props: { style?: object } }).props.style);
  for (const id of ['coach-hours-rules', 'coach-hours-rows']) expect(style(road.page().getByTestId(id))).toMatchObject({ backgroundColor: '#FFFDF8', borderRadius: 16, marginTop: 24, marginHorizontal: 0 });
  expect(style(road.page().getByText(CARD).parent)).toMatchObject({ backgroundColor: '#F1E8D5', borderLeftWidth: 3, borderLeftColor: '#2C4A36', borderRadius: 16 });
});
