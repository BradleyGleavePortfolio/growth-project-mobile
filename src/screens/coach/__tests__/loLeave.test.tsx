import React from 'react';
import { Alert, BackHandler, Text, type AlertButton } from 'react-native';
import { createNavigationContainerRef, NavigationContainer, StackActions, type ParamListBase } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { AvailabilityWindow } from '../../../api/schedulingApi';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach' }) }));
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn() } }));
jest.mock('../../../ui/pickers/PhonePicker', () => ({ bringInSight: jest.fn(), PhonePicker: (props: object) => require('react').createElement(require('react-native').View, props) }));
jest.mock('../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../api/schedulingApi'), schedulingApi: { getAvailability: jest.fn(), setAvailability: jest.fn(), getOpenSlots: jest.fn() },
}));

import { schedulingApi } from '../../../api/schedulingApi';
import CoachAvailabilityEditorScreen from '../CoachAvailabilityEditorScreen';

const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
const win = (day_of_week: number, start_minute: number, end_minute: number) =>
  ({ id: `${day_of_week}-${start_minute}`, coach_id: 'coach-1', day_of_week, start_minute, end_minute, session_type_id: null }) as AvailabilityWindow;
const Stack = createNativeStackNavigator<ParamListBase>();
let nav = createNavigationContainerRef<ParamListBase>();
let qc: QueryClient;
let backs: (() => boolean | null | undefined)[] = [];
beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-12-23T15:00:00Z'), advanceTimers: true });
  jest.clearAllMocks();
  backs = [];
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_type, take) => { backs.push(take); return { remove: () => { backs = backs.filter((b) => b !== take); } }; });
  api.getOpenSlots.mockResolvedValue({ coach_id: 'coach-1', timezone: 'America/New_York', generated_at: '', slots: [] });
  api.getAvailability.mockResolvedValue([win(1, 540, 1020), win(2, 540, 1020)]);
  api.setAvailability.mockImplementation(async (_id, { windows }) => {
    const kept = windows.map((w) => win(w.day_of_week, w.start_minute, w.end_minute));
    api.getAvailability.mockResolvedValue(kept);
    return kept;
  });
});
afterEach(async () => { await cleanup(); qc.clear(); jest.restoreAllMocks(); jest.useRealTimers(); });

const settle = () => act(async () => { await jest.advanceTimersByTimeAsync(60); });
async function open() {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  nav = createNavigationContainerRef<ParamListBase>();
  await render(<QueryClientProvider client={qc}><NavigationContainer ref={nav}><Stack.Navigator>
    <Stack.Screen name="Calendar" component={() => <Text>Calendar</Text>} /><Stack.Screen name="CoachAvailabilityEditor" component={CoachAvailabilityEditorScreen as never} />
  </Stack.Navigator></NavigationContainer></QueryClientProvider>);
  await act(async () => { nav.navigate('CoachAvailabilityEditor', { coachId: 'coach-1' }); });
  await settle();
}
const press = async (name: string, n = 0) => { await fireEvent.press(screen.getAllByRole('button', { name })[n]); await settle(); };
const pick = async (name: string, hour: number, minute = 0) => {
  await press(name);
  await act(async () => { screen.getByTestId('hours-wheels').props.onPicked(new Date(2000, 0, 1, hour, minute)); });
  await act(async () => { screen.getByTestId('hours-wheels').props.onClose(); });
  await settle();
};
const here = () => nav.getCurrentRoute()?.name;
const asked = () => jest.mocked(Alert.alert).mock.calls;
const answer = async (label: string) => { await act(async () => { (asked().at(-1)![2] as AlertButton[]).find((b) => b.text === label)!.onPress!(); }); await settle(); };
const [PAGE, START, SAVE] = ['CoachAvailabilityEditor', 'Monday, start time', 'Save availability'];
/** The swipe: the stack holds it while the page asks, and sends the pop it stands for. */
const pop = async () => { await act(async () => { nav.dispatch(StackActions.pop()); }); await settle(); };
const WAYS: [string, () => Promise<void>][] = [
  ['Back', async () => { await act(async () => nav.goBack()); await settle(); }], ['the swipe', pop],
  ['a tap on the tab', async () => { await act(async () => { nav.dispatch(StackActions.popToTop()); }); await settle(); }],
  ['the Back key of Android', async () => { await act(async () => { [...backs].reverse().some((take) => take()); }); await settle(); }],
];


/** Calendar, Your hours, Weekly availability in the stack of a tab, as the app has them. */
const Tab = createBottomTabNavigator<ParamListBase>();
async function openInTabs() {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  nav = createNavigationContainerRef<ParamListBase>();
  const Pages = () => (<Stack.Navigator>
    <Stack.Screen name="Calendar" component={() => <Text>Calendar</Text>} /><Stack.Screen name="CoachHours" component={() => <Text>Your hours</Text>} />
    <Stack.Screen name="CoachAvailabilityEditor" component={CoachAvailabilityEditorScreen as never} />
  </Stack.Navigator>);
  await render(<QueryClientProvider client={qc}><NavigationContainer ref={nav}><Tab.Navigator screenOptions={{ headerShown: false }}>
    <Tab.Screen name="CalendarStack" component={Pages} options={{ tabBarButtonTestID: 'tab-calendar' }} />
    <Tab.Screen name="Clients" component={() => <Text>Clients</Text>} options={{ tabBarButtonTestID: 'tab-clients' }} />
  </Tab.Navigator></NavigationContainer></QueryClientProvider>);
  await act(async () => { nav.navigate('CoachHours'); });
  await act(async () => { nav.navigate('CoachAvailabilityEditor', { coachId: 'coach-1' }); });
  await settle();
}
const tap = async (id: string) => { await fireEvent.press(screen.getByTestId(id)); await settle(); await settle(); };

it('LO-6 the real tab bar: another tab asks nothing and keeps the hour; the own tab asks once; Leave goes to Calendar and never asks again', async () => {
  await openInTabs();
  await pick(START, 8);
  await tap('tab-clients');
  expect([here(), asked().length]).toEqual(['Clients', 0]);
  await tap('tab-calendar');
  expect([here(), asked().length, screen.getByRole('button', { name: START }).props.accessibilityValue]).toEqual([PAGE, 0, { text: '8:00 AM' }]);
  await tap('tab-calendar');
  expect([here(), asked().length]).toEqual([PAGE, 1]);
  await answer('Leave');
  expect([here(), asked().length]).toEqual(['Calendar', 1]);
});

it('LO-7 Back in the app\'s own stack goes one page back, to Your hours, after one question', async () => {
  await openInTabs();
  await pick(START, 8);
  await WAYS[0][1]();
  await answer('Leave');
  expect([here(), asked().length]).toEqual(['CoachHours', 1]);
});

it('LO-8 a save on its way: Back asks nothing; it is answered after that: with a refusal nothing at all is said (what stands today)', async () => {
  let fail: (e: unknown) => void = () => undefined;
  api.setAvailability.mockImplementation(() => new Promise((_ok, no) => { fail = no; }));
  await open();
  await pick(START, 8);
  await press(SAVE);
  await WAYS[0][1]();
  expect([here(), asked().length]).toEqual(['Calendar', 0]);
  await act(async () => fail({ response: { status: 500, data: {} } }));
  await settle();
  expect([asked().length, api.setAvailability.mock.calls.length]).toEqual([0, 1]);
});

it('LO-9 a save on its way that is refused while the coach is still there: Back asks, once', async () => {
  let fail: (e: unknown) => void = () => undefined;
  api.setAvailability.mockImplementation(() => new Promise((_ok, no) => { fail = no; }));
  await open();
  await pick(START, 8);
  await press(SAVE);
  await act(async () => fail({ response: { status: 500, data: {} } }));
  await settle();
  await WAYS[0][1]();
  await WAYS[1][1]();
  expect([here(), asked().length]).toEqual([PAGE, 1]);
});

it('LO-10 saved, the read after it fails, then the old hour again: it differs from the server, so it asks; the saved hour again asks nothing', async () => {
  await open();
  await pick(START, 8);
  api.setAvailability.mockImplementation(async (_id, { windows }) => {
    api.getAvailability.mockRejectedValue(new Error('no signal'));
    return windows.map((w) => win(w.day_of_week, w.start_minute, w.end_minute));
  });
  await press(SAVE);
  expect(screen.getByText('Saved.')).toBeTruthy();
  await pick(START, 9);
  await WAYS[0][1]();
  expect([here(), asked().length]).toEqual([PAGE, 1]);
  await answer('Stay');
  await pick(START, 8);
  await WAYS[0][1]();
  expect([here(), asked().length]).toEqual(['Calendar', 1]);
});

it('LO-11 a wrong end that Save did not send asks', async () => {
  await open();
  await pick('Monday, end time', 8);
  await press(SAVE);
  await WAYS[0][1]();
  expect([here(), asked().length, api.setAvailability.mock.calls.length]).toEqual([PAGE, 1, 0]);
});
