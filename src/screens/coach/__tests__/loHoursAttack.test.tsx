/**
 * LO attack: "Your hours", the page behind the Calendar's gear, in a real stack with its real editors and hooks;
 * only the network is a stand-in. What a coach could lose: a true chart, a true sentence about what clients can book,
 * every way into an editor, and what was typed in one.
 */
import React from 'react';
import { Alert, Animated, AppState, ScrollView, StyleSheet, View, type AppStateStatus } from 'react-native';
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
const RULES: string[] = ['Minimum notice: 12 hours. Edit', 'Book up to: 60 days ahead. Edit', 'Break after each session: 15 min. Edit', 'Break before: None. Edit', 'Most sessions in a day: 8. Edit'];
const CARD = 'Clients can\u2019t book you yet.';
const NAMES = RULES.map((rule) => rule.replace(/:.*(\. Edit)$/, '$1'));


const goFront = async () => { await act(async () => front.forEach((heard) => heard('active'))); await settle(); };
const offDay = (date: string, start: number | null, end: number | null, kind = 'block') => ({ id: `${date}-${start}`, coach_id: 'coach-1', date: `${date}T00:00:00.000Z`, start_minute: start, end_minute: end, kind, note: 'Private words' });

describe('LO: time', () => {
  it.each([
    // [what, now, coach zone, phone zone, time off, value, asked from]
    ['Sydney is a day ahead of a phone in Los Angeles', '2026-12-23T15:00:00Z', 'Australia/Sydney', 'America/Los_Angeles', [offDay('2026-12-24', null, null)], 'Today', '2026-12-24'],
    ['Honolulu is a day behind a phone in New York', '2026-12-24T07:00:00Z', 'Pacific/Honolulu', 'America/New_York', [offDay('2026-12-24', null, null)], 'Next: Thu, Dec 24', '2026-12-23'],
    ['runs now', '2026-12-23T15:00:00Z', 'America/New_York', 'America/New_York', [offDay('2026-12-23', 540, 660)], 'Today', '2026-12-23'],
    ['begins later today', '2026-12-23T15:00:00Z', 'America/New_York', 'America/New_York', [offDay('2026-12-23', 1200, 1260)], 'Today', '2026-12-23'],
    ['ended this minute', '2026-12-23T15:00:00Z', 'America/New_York', 'America/New_York', [offDay('2026-12-23', 540, 600)], 'None', '2026-12-23'],
    ['over, another next year', '2026-12-23T15:00:00Z', 'America/New_York', 'America/New_York', [offDay('2026-12-23', 0, 30), offDay('2027-01-04', 540, 600)], 'Next: Mon, Jan 4', '2026-12-23'],
    ['the night the clocks go forward', '2027-03-14T07:30:00Z', 'America/New_York', 'America/New_York', [offDay('2027-03-14', 60, 200)], 'Today', '2027-03-14'],
    ['the night the clocks go back', '2026-11-01T06:30:00Z', 'America/New_York', 'America/New_York', [offDay('2026-11-01', 60, 91)], 'Today', '2026-11-01'],
  ] as const)('%s', async (_name, now, coach, phone, off, value, from) => {
    jest.setSystemTime(new Date(now));
    mockPhoneZone = phone;
    read('zone').mockResolvedValue({ timezone: coach, slots: [] });
    read('off').mockResolvedValue([...off]);
    const road = await open();
    expect(road.second()[1]).toEqual(['Open time off', value]);
    expect(api.listMyAvailabilityOverrides.mock.calls[0][0]?.from).toBe(from);
    expect(road.view.queryByText(/Private words/)).toBeNull();
    if (coach === phone) expect(road.page().getByText('In your time, Eastern (New York)')).toBeTruthy();
    else expect(road.page().getByText(`Coach calendar time zone: ${coach.replace(/_/g, ' ')}.`)).toBeTruthy();
  });

  it('midnight passes while the page stands open: the new day is asked for once the app is in front, and never "None" before it is read', async () => {
    jest.setSystemTime(new Date('2026-12-24T04:59:00Z')); // 11:59 PM on the 23rd in New York
    read('off').mockResolvedValue([offDay('2026-12-24', null, null)]);
    const road = await open();
    expect(road.second()[1][1]).toBe('Next: Thu, Dec 24');
    jest.setSystemTime(new Date('2026-12-24T12:00:00Z'));
    await goFront();
    expect(road.second()[1][1]).toBe('Today');
    expect(api.listMyAvailabilityOverrides.mock.calls.map(([q]) => q?.from)).toContain('2026-12-24');
  });

  it('ten minutes in front send nothing more', async () => {
    const road = await open();
    const before = sent();
    await act(async () => { await jest.advanceTimersByTimeAsync(600_000); });
    expect(sent()).toEqual(before);
    expect(road.days().length).toBe(7);
  });

  it.each([
    ['America/Phoenix', 'In your time, Mountain (Phoenix)'], ['America/Indiana/Indianapolis', 'In your time, Eastern (Indianapolis)'], ['Pacific/Honolulu', /^In your time, Hawaii-Aleutian \(Honolulu\)$/],
    ['US/Eastern', /Eastern/], ['UTC', 'In your time, UTC'], ['Europe/London', 'In your time, GMT (London)'],
  ])('the line of the zone %s', async (zone, line) => {
    mockPhoneZone = zone;
    read('zone').mockResolvedValue({ timezone: zone, slots: [] });
    const road = await open();
    const said = road.page().getByText(/^In your time/);
    console.log('LOZONE', zone, said.props.children);
    expect(road.page().getByText(line)).toBeTruthy();
  });
});

describe('LO: change and come back', () => {
  it('Add time off for Friday, typed on the real page, Back: the row says it', async () => {
    const road = await open();
    await road.press('Add time off');
    const made = offDay('2026-12-25', null, null, 'holiday');
    api.createAvailabilityOverride.mockImplementation(async () => { read('off').mockResolvedValue([made]); return made as never; });
    await fireEvent.changeText(road.view.getByTestId('time-off-date'), '2026-12-25');
    await fireEvent.press(road.view.getByTestId('time-off-add'));
    await settle();
    await road.back();
    expect(road.second()[1]).toEqual(['Open time off', 'Next: Fri, Dec 25']);
  });

  it('the notice, then the daily number, one after the other; each row says the new value; no other rule moved', async () => {
    let kept: BookingOptionsView = OPTIONS;
    read('options').mockImplementation(async () => kept);
    api.updateMyBookingOptions.mockImplementation(async (some) => { kept = { ...kept, ...some }; return kept; });
    const road = await open();
    await road.press(RULES[0]);
    await fireEvent.press(road.view.getByTestId('booking-options-unit-days'));
    await fireEvent.changeText(road.view.getByTestId('booking-options-notice'), '2');
    await fireEvent.press(road.view.getByTestId('booking-options-save')); await settle();
    await road.back();
    expect(road.rules()![0]).toBe('Minimum notice: 2 days. Edit');
    await road.press(road.rules()![4]);
    await fireEvent(road.view.getByTestId('booking-options-daily-max-on'), 'valueChange', false);
    await fireEvent.press(road.view.getByTestId('booking-options-save')); await settle();
    await road.back();
    expect(road.rules()).toEqual(['Minimum notice: 2 days. Edit', RULES[1], RULES[2], RULES[3], 'Most sessions in a day: No limit. Edit']);
    expect(api.updateMyBookingOptions.mock.calls.map(([some]) => some)).toEqual([
      { min_notice_minutes: 2880, booking_window_days: 60, buffer_before_minutes: 0, buffer_after_minutes: 15, daily_max_sessions: 8 },
      { min_notice_minutes: 2880, booking_window_days: 60, buffer_before_minutes: 0, buffer_after_minutes: 15, daily_max_sessions: null },
    ]);
  });

  it('RACE: the options are saved slowly, Back first; the read of the way back began before the save and is answered after it', async () => {
    const road = await open();
    await road.press(RULES[2]);
    await fireEvent.changeText(road.view.getByTestId('booking-options-buffer-after'), '20');
    let saved: (o: BookingOptionsView) => void = () => undefined;
    let old: (o: BookingOptionsView) => void = () => undefined;
    api.updateMyBookingOptions.mockImplementation(() => new Promise((done) => { saved = done; }));
    await fireEvent.press(road.view.getByTestId('booking-options-save'));
    read('options').mockImplementation(() => new Promise((done) => { old = done; }));
    await road.back();
    await act(async () => saved({ ...OPTIONS, buffer_after_minutes: 20 })); await settle();
    const between = road.rules()![2];
    await act(async () => old(OPTIONS)); await settle();
    console.log('LORACE options', between, '->', road.rules()![2]);
    expect(between).toBe('Break after each session: 20 min. Edit');
  });

  it('a refused save of the hours leaves the chart as it is', async () => {
    const road = await open();
    await road.press('Edit hours');
    api.setAvailability.mockRejectedValue({ response: { status: 400, data: {} } });
    const editor = within(road.view.getByRole('header', { name: 'Weekly availability' }).parent!.parent as never);
    await fireEvent.press(editor.getAllByLabelText('Remove window')[0]);
    await fireEvent.press(editor.getByRole('button', { name: 'Save availability' })); await settle();
    await road.back();
    expect(road.days()[0]).toBe('Monday: 9 AM to 5 PM.');
  });

  it('a read that failed with hours kept, then Edit hours with the line back: what the editor shows', async () => {
    const road = await open();
    read('hours').mockRejectedValue(broken);
    await goFront();
    expect(road.days()[0]).toBe('Monday: 9 AM to 5 PM.');
    read('hours').mockResolvedValue(FIVE);
    await road.press('Edit hours');
    const editor = within(road.view.getByRole('header', { name: 'Weekly availability' }).parent!.parent as never);
    console.log('LOEDITOR after a failed read', editor.queryAllByLabelText('Remove window').length, !!editor.queryByText(/could not load/));
    expect(editor.queryAllByLabelText('Remove window').length).toBe(5);
  });

  it('two quick taps on two rules leave one editor, and Back lands on Your hours', async () => {
    const road = await open();
    const rows = within(road.page().getByTestId('coach-hours-rules')).getAllByRole('button');
    await fireEvent.press(rows[1]); await fireEvent.press(rows[1]);
    await settle();
    expect(road.view.getAllByTestId('coach-booking-options', { includeHiddenElements: true })).toHaveLength(1);
    await road.back();
    expect(road.at().name).toBe('CoachHours');
  });

  it('the last bookable type is archived on its own page: the card stands on the way back', async () => {
    const road = await open();
    await road.press('Open appointment types');
    read('types').mockResolvedValue([OLD, { ...TYPE, archived_at: '2026-12-23T15:00:00.000Z' }]);
    await road.back();
    expect([!!road.page().queryByText(CARD), road.second()[0][1], !!road.page().queryByRole('button', { name: 'Add what clients can book' })]).toEqual([true, 'None', true]);
  });
});

describe('LO: the whole page by a screen reader', () => {
  it.each(['full', 'first read', 'no hours', 'all failed'])('%s', async (state) => {
    if (state === 'first read') for (const name of Object.keys(READS) as Read[]) read(name).mockImplementation(never);
    if (state === 'no hours') read('hours').mockResolvedValue([]);
    if (state === 'all failed') for (const name of Object.keys(READS) as Read[]) read(name).mockRejectedValue(broken);
    const road = await open();
    if (state === 'all failed') await act(async () => { await jest.advanceTimersByTimeAsync(500); });
    const out: string[] = [];
    const words = (n: any): string => (typeof n === 'string' ? n : (n?.children ?? []).map(words).join(''));
    const walk = (n: any): void => {
      if (!n || typeof n === 'string') return;
      const p = n.props ?? {};
      if (p.accessibilityElementsHidden || p.importantForAccessibility === 'no-hide-descendants') return;
      if (p.accessible === true || (n.type === 'Text' && p.accessible !== false)) { out.push(`${p.accessibilityRole ?? ''}|${p.accessibilityLabel ?? words(n)}|${p.accessibilityValue?.text ?? ''}`); return; }
      (n.children ?? []).forEach(walk);
    };
    const find = (n: any): any => (Array.isArray(n) ? n.map(find).find(Boolean) : !n || typeof n === 'string' ? null : n.props?.testID === 'coach-hours' ? n : (n.children ?? []).map(find).find(Boolean));
    walk(find(road.view.toJSON()));
    console.log('LOREADER', state, JSON.stringify(out));
    expect(out.length).toBeGreaterThan(5);
    for (const line of out) expect(line.split('|')[1].trim().length).toBeGreaterThan(1);
  });
});
