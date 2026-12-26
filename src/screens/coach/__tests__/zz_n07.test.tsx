/**
 * COACH-HOURS-PICK-M, fix round 1: weekly hours that are not saved are not lost without a word. The real page in a real native
 * stack with its real hooks; the network and the phone's wheels are stand-ins. What is unsaved is what differs from the server.
 */
jest.mock('../CoachAvailabilityEditorScreen', () => jest.requireActual('../zz_n07_CoachAvailabilityEditorScreen'));
import React from 'react';
import { Alert, BackHandler, Text, type AlertButton } from 'react-native';
import { createNavigationContainerRef, NavigationContainer, StackActions, type ParamListBase } from '@react-navigation/native';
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

it.each(WAYS)('C1: %s with an hour that is not saved asks; Stay keeps it, Leave goes and sends nothing', async (_name, leave) => {
  await open();
  await pick(START, 8);
  await leave();
  expect([here(), asked().map(([title, line, buttons]) => [title, line, (buttons as AlertButton[]).map((b) => b.text)])]).toEqual([PAGE, [['Leave without saving?', undefined, ['Stay', 'Leave']]]]);
  await leave(); // a second tap while the question stands
  expect(asked()).toHaveLength(1);
  await answer('Stay');
  expect([here(), screen.getByRole('button', { name: START }).props.accessibilityValue]).toEqual([PAGE, { text: '8:00 AM' }]);
  await leave();
  await answer('Leave');
  expect([here(), asked().length, api.setAvailability.mock.calls]).toEqual(['Calendar', 2, []]);
});

it('C1: the phone is told to hold the swipe only while something is unsaved', async () => {
  await open();
  const held = () => JSON.stringify(screen.toJSON()).includes('"preventNativeDismiss":true');
  expect(held()).toBe(false);
  await pick(START, 8);
  expect(held()).toBe(true);
  await pick(START, 9);
  expect(held()).toBe(false);
});

it.each<[string, () => Promise<void>]>([
  ['nothing touched', async () => undefined], ['wheels opened and closed', async () => { await press(START); await press(START); }],
  ['an hour set back', async () => { await pick(START, 8); await pick(START, 9); }],
  ['a window added and removed', async () => { await press('Add window', 0); await press('Remove window', 0); }],
  ['a window removed and set again, so that it stands last', async () => { await press('Remove window', 0); await press('Add window', 1); }],
  ['saved', async () => { await pick(START, 8); await press(SAVE); expect(screen.getByText('Saved.')).toBeTruthy(); }],
  ['saved, and the list then read is another one', async () => {
    api.setAvailability.mockImplementation(async (_id, { windows }) => windows.map((w) => win(w.day_of_week, w.start_minute, w.end_minute)));
    await pick(START, 8); await press(SAVE);
  }],
])('C1: %s: nothing is asked', async (_name, act_) => {
  await open();
  await act_();
  await WAYS[0][1]();
  expect([here(), asked()]).toEqual(['Calendar', []]);
});

it('C1: a save that was refused asks, as does an hour changed after "Saved."; while a save runs nothing asks', async () => {
  api.setAvailability.mockRejectedValueOnce({ response: { status: 500, data: {} } });
  await open();
  await pick(START, 8);
  await press(SAVE);
  await WAYS[0][1]();
  await answer('Stay');
  await press(SAVE);
  await pick(START, 7);
  await WAYS[0][1]();
  await answer('Stay');
  expect([here(), asked().length]).toEqual([PAGE, 2]);
  api.setAvailability.mockImplementation(() => new Promise(() => undefined));
  await press(SAVE);
  await WAYS[0][1]();
  expect([here(), asked().length]).toEqual(['Calendar', 2]);
});
