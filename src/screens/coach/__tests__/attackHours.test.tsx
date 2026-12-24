/**
 * COACH-HOURS-CHART-M: "Your hours", the page behind the Calendar's gear, in a real stack with its real editors and hooks;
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
const RULES = ['Minimum notice: 12 hours. Edit', 'Book up to: 60 days ahead. Edit', 'Break after each session: 15 min. Edit', 'Break before: None. Edit', 'Most sessions in a day: 8. Edit'];
const CARD = 'Clients can\u2019t book you yet.';
const NAMES = RULES.map((rule) => rule.replace(/:.*(\. Edit)$/, '$1'));


const editor = (road: Road) => within(road.view.getByRole('header', { name: 'Weekly availability' }).parent!.parent as never);
type N = { props: Record<string, unknown>; children: (N | string)[]; type: string };
/** The stops of a screen reader, in order: hidden parts and what lies inside a stop are left out. */
function stops(node: N | string): string[] {
  if (typeof node === 'string') return [];
  const p = node.props;
  if (p.accessibilityElementsHidden || p.importantForAccessibility === 'no-hide-descendants') return [];
  const words = (n: N | string): string => (typeof n === 'string' ? n : n.children.map(words).join(''));
  if (p.accessibilityLabel) return [`${p.accessibilityLabel}${(p.accessibilityValue as { text?: string } | undefined)?.text ? ` = ${(p.accessibilityValue as { text: string }).text}` : ''}`];
  if (node.type === 'Text' && p.accessible !== false) return words(node).trim() ? [words(node)] : [];
  return node.children.flatMap(stops);
}
describe('attack', () => {
  it('a screen reader from top to bottom', async () => {
    read('off').mockResolvedValue([{ id: 'o', date: '2026-12-25T00:00:00.000Z', start_minute: 780, end_minute: 1020, kind: 'block', note: null }]);
    const road = await open();
    expect(stops(road.view.getByTestId('coach-hours') as never)).toEqual(['Your hours', 'In your time, Eastern (New York)',
      ...['Monday', 'Tuesday', 'Wednesday', 'Thursday'].map((d) => `${d}: 9 AM to 5 PM.`), 'Friday: 9 AM to 5 PM. Off this week 1 PM to 5 PM.', 'Saturday: no hours.', 'Sunday: no hours.',
      'Off this week: Fri 1 PM to 5 PM', 'Edit hours', 'Add time off', ...RULES, 'Open appointment types = 1', 'Open time off = Next: Fri, Dec 25']);
    for (const n of Object.keys(READS) as Read[]) read(n).mockImplementation(never);
    await cleanup();
    const wait = await open();
    expect(stops(wait.view.getByTestId('coach-hours') as never)).toEqual(['Your hours', 'Loading your hours', 'Edit hours', 'Add time off', ...NAMES, 'Open appointment types', 'Open time off']);
  });
  it('change the notice from a row, back, another row: its own rule, and both rows say what was saved', async () => {
    const road = await open();
    await road.press(RULES[0]);
    await fireEvent.changeText(road.view.getByTestId('booking-options-notice'), '2');
    const saved = { ...OPTIONS, min_notice_minutes: 120 };
    api.updateMyBookingOptions.mockResolvedValue(saved);
    read('options').mockResolvedValue(saved);
    await fireEvent.press(road.view.getByTestId('booking-options-save'));
    await settle();
    expect(api.updateMyBookingOptions).toHaveBeenCalledTimes(1);
    await road.back();
    expect(road.rules()![0]).toBe('Minimum notice: 2 hours. Edit');
    await road.press(RULES[4]);
    expect(road.at()).toMatchObject({ name: 'CoachBookingOptions', params: { rule: 'daily_max_sessions' } });
    await road.back();
    expect(road.at().name).toBe('CoachHours');
  });
  it('a save of the hours that the server refuses: back, the chart is as it was', async () => {
    const road = await open();
    await road.press('Edit hours');
    api.setAvailability.mockRejectedValue(broken);
    await fireEvent.press(editor(road).getAllByLabelText('Remove window')[0]);
    await fireEvent.press(editor(road).getByRole('button', { name: 'Save availability' }));
    await settle();
    await road.back();
    expect(road.days()[0]).toBe('Monday: 9 AM to 5 PM.');
  });
  it('Edit hours tapped twice opens one editor', async () => {
    const road = await open();
    const button = road.page().getByRole('button', { name: 'Edit hours' });
    await fireEvent.press(button); await fireEvent.press(button);
    await settle();
    await road.back();
    expect(road.at().name).toBe('CoachHours');
  });
  it('time off that begins later today, and one that is over', async () => {
    const part = (a: number, b: number) => ({ id: `${a}`, date: '2026-12-23T00:00:00.000Z', start_minute: a, end_minute: b, kind: 'block', note: null });
    read('off').mockResolvedValue([part(840, 900)]);
    const road = await open();
    expect([road.second()[1][1], road.days()[2]]).toEqual(['Today', 'Wednesday: 9 AM to 5 PM. Off this week 2 PM to 3 PM.']);
    await cleanup();
    read('off').mockResolvedValue([part(540, 570)]);
    expect((await open()).second()[1][1]).toBe('None');
  });
});
