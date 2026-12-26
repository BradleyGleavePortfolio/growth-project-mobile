/**
 * COACH-HOURS-PICK-M, fix round 1: weekly hours that are not saved are not lost without a word. The real page in a real native
 * stack with its real hooks; the network and the phone's wheels are stand-ins. What is unsaved is what differs from the server.
 */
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

const Tabs = createBottomTabNavigator<ParamListBase>();
/** The page in its stack, and the stack in a tab bar, as in the app. */
async function inTabs() {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  nav = createNavigationContainerRef<ParamListBase>();
  const Cal = () => <Stack.Navigator><Stack.Screen name="Calendar" component={() => <Text>Calendar</Text>} /><Stack.Screen name="Hours" component={() => <Text>Hours</Text>} /><Stack.Screen name="CoachAvailabilityEditor" component={CoachAvailabilityEditorScreen as never} /></Stack.Navigator>;
  await render(<QueryClientProvider client={qc}><NavigationContainer ref={nav}><Tabs.Navigator>
    <Tabs.Screen name="Home" component={() => <Text>Home</Text>} />
    <Tabs.Screen name="CalendarStack" component={Cal} options={{ tabBarButtonTestID: 'tab-calendar' }} />
  </Tabs.Navigator></NavigationContainer></QueryClientProvider>);
  await act(async () => { nav.navigate('CalendarStack'); });
  await settle();
  await act(async () => { nav.navigate('CalendarStack', { screen: 'Hours' }); });
  await act(async () => { nav.navigate('CalendarStack', { screen: 'CoachAvailabilityEditor', params: { coachId: 'coach-1' } }); });
  await settle();
}
const tapTab = async () => { await fireEvent.press(screen.getByTestId('tab-calendar')); await settle(); await settle(); };

it('L1: a tap on the tab itself asks once; Stay keeps the hour; Leave goes to the first page of the stack', async () => {
  await inTabs();
  expect(here()).toBe(PAGE);
  await pick(START, 8);
  await tapTab();
  expect([here(), asked().length]).toEqual([PAGE, 1]);
  await tapTab();
  expect(asked()).toHaveLength(1);
  await answer('Stay');
  await tapTab();
  await answer('Leave');
  expect([here(), asked().length, api.setAvailability.mock.calls.length]).toEqual(['Calendar', 2, 0]);
});

it('L2: Back in the tabs leaves this page only, for the one under it', async () => {
  await inTabs();
  await pick(START, 8);
  await WAYS[0][1]();
  await answer('Leave');
  expect([here(), asked().length]).toEqual(['Hours', 1]);
});

it('L3: another tab and back asks nothing and keeps the hour', async () => {
  await inTabs();
  await pick(START, 8);
  await act(async () => { nav.navigate('Home'); });
  await settle();
  await act(async () => { nav.navigate('CalendarStack'); });
  await settle();
  expect([here(), asked().length, screen.getByRole('button', { name: START }).props.accessibilityValue]).toEqual([PAGE, 0, { text: '8:00 AM' }]);
});

it('L4: Back while a save is on its way leaves; the save lands, and the page opened again shows it and asks nothing', async () => {
  let land: () => void = () => undefined;
  api.setAvailability.mockImplementation((_id, { windows }) => new Promise((ok) => { land = () => { const kept = windows.map((w) => win(w.day_of_week, w.start_minute, w.end_minute)); api.getAvailability.mockResolvedValue(kept); ok(kept); }; }));
  await open();
  await pick(START, 8);
  await press(SAVE);
  await WAYS[0][1]();
  expect([here(), asked().length]).toEqual(['Calendar', 0]);
  await act(async () => land());
  await settle();
  await act(async () => { nav.navigate('CoachAvailabilityEditor', { coachId: 'coach-1' }); });
  await settle();
  expect(screen.getByRole('button', { name: START }).props.accessibilityValue).toEqual({ text: '8:00 AM' });
  await WAYS[0][1]();
  expect([here(), asked().length]).toEqual(['Calendar', 0]);
});

it('L5: after a refused save: set back to what is saved asks nothing; a refused save asks once for each way off', async () => {
  api.setAvailability.mockRejectedValue({ response: { status: 500, data: {} } });
  await open();
  await pick(START, 8);
  await press(SAVE);
  await WAYS[1][1]();
  expect([here(), asked().length]).toEqual([PAGE, 1]);
  await answer('Stay');
  await pick(START, 9);
  await WAYS[0][1]();
  expect([here(), asked().length]).toEqual(['Calendar', 1]);
});

it('L6: hours that Save did not send (a wrong end) ask; hours of one appointment type set back ask nothing and keep the type', async () => {
  api.getAvailability.mockResolvedValue([{ ...win(1, 540, 1020), session_type_id: 'st-1' }]);
  await open();
  await pick(START, 8);
  await pick(START, 9);
  await WAYS[0][1]();
  expect([here(), asked().length]).toEqual(['Calendar', 0]);
  await act(async () => { nav.navigate('CoachAvailabilityEditor', { coachId: 'coach-1' }); });
  await settle();
  await pick('Monday, end time', 8);
  await press(SAVE);
  expect(api.setAvailability).not.toHaveBeenCalled();
  await WAYS[0][1]();
  expect([here(), asked().length]).toEqual([PAGE, 1]);
  await answer('Stay');
  await pick('Monday, end time', 18);
  await press(SAVE);
  expect(api.setAvailability.mock.calls).toEqual([['coach-1', { windows: [{ day_of_week: 1, start_minute: 540, end_minute: 1080, session_type_id: 'st-1' }] }]]);
});

it('L7: the list changes under the standing question so that nothing is unsaved: Leave still leaves, once', async () => {
  await open();
  await pick(START, 8);
  await WAYS[0][1]();
  await act(async () => { qc.setQueryData(['scheduling', 'availability', 'coach-1'], [win(1, 480, 1020), win(2, 540, 1020)]); });
  await settle();
  await answer('Leave');
  expect([here(), asked().length]).toEqual(['Calendar', 1]);
});
