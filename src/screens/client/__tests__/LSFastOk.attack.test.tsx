/**
 * FAST-OK (#CABO-E86): a client who still waits for the physician's OK starts no fast: not on the Fasting page, not from Home's
 * tile, not from Shortcuts. The line is Train's. The real hook and its one shared answer, over stand-ins for the server.
 */
import React from 'react';
import { Alert } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { consultationApi } from '../../../api/consultationApi';
import { fastingApi } from '../../../services/api';
import { secureStorage } from '../../../services/secureStorage';
import { PHYSICIAN_LAST_KEY, PHYSICIAN_OK_KEY } from '../../../storage/physicianOk';
import FastingScreen from '../FastingScreen';
import WidgetsScreen from '../WidgetsScreen';

let mockUser = { id: 'client-1' };
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../services/api', () => ({ fastingApi: { getHistory: jest.fn(), start: jest.fn(), end: jest.fn(), deleteFast: jest.fn() } }));
jest.mock('../../../api/consultationApi', () => ({ consultationApi: { getState: jest.fn() } }));
jest.mock('../../../utils/fastingAlert', () => ({ scheduleFastEndAlert: jest.fn(async () => undefined), cancelFastEndAlert: jest.fn(async () => undefined) }));
jest.mock('../../../components/FadeInView', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => children }));

const LINE = 'Start once your physician gives you the OK.';
const HOUR = 3_600_000;
const fast = (id: string, ended: boolean) => ({
  id, protocol: '16:8', start_time: new Date(Date.now() - (ended ? 40 : 3) * HOUR).toISOString(), end_time: ended ? new Date(Date.now() - 24 * HOUR).toISOString() : null,
});
const fasts = (...rows: object[]) => (fastingApi.getHistory as jest.Mock).mockResolvedValue({ data: rows });
const health = (yes: boolean) => (consultationApi.getState as jest.Mock).mockResolvedValue({ answers: { P1: yes ? 'yes' : 'no' } });

const Stack = createNativeStackNavigator();
const open = (first: 'Fast' | 'Widgets' = 'Fast') => render(
  <NavigationContainer>
    <Stack.Navigator initialRouteName={first} screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Fast" component={FastingScreen} />
      <Stack.Screen name="Widgets" component={WidgetsScreen} />
    </Stack.Navigator>
  </NavigationContainer>,
);
const startButton = () => screen.findByLabelText('Start fast');

beforeEach(async () => {
  mockUser = { id: 'client-1' };
  jest.clearAllMocks();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await secureStorage.removeItem(PHYSICIAN_OK_KEY);
  await secureStorage.removeItem(PHYSICIAN_LAST_KEY);
  fasts(fast('old', true));
  (fastingApi.start as jest.Mock).mockResolvedValue({ data: {} });
  (fastingApi.end as jest.Mock).mockResolvedValue({ data: {} });
  health(true);
});


const later = () => { let go!: (yes: boolean) => void; (consultationApi.getState as jest.Mock).mockReturnValue(new Promise((r) => { go = (yes) => r({ answers: { P1: yes ? 'yes' : 'no' } }); })); return (yes: boolean) => act(async () => { go(yes); }); };
const offline = () => (consultationApi.getState as jest.Mock).mockRejectedValue(new Error('offline'));
const off = async () => (await startButton()).props.accessibilityState.disabled;

it('offline, the kept answer "waits" holds the button', async () => {
  await secureStorage.setItem(PHYSICIAN_LAST_KEY, 'waits:client-1'); offline();
  await open();
  expect(await screen.findByText(LINE)).toBeTruthy();
  expect(await off()).toBe(true);
});
it('the kept answers of another client say nothing', async () => {
  await secureStorage.setItem(PHYSICIAN_LAST_KEY, 'free:client-2'); await secureStorage.setItem(PHYSICIAN_OK_KEY, 'client-2');
  await open();
  expect(await screen.findByText(LINE)).toBeTruthy();
  expect(await off()).toBe(true);
});
it('a late answer turns the button off on the open page', async () => {
  const answer = later();
  await open();
  expect(await off()).toBe(false);
  await answer(true);
  expect(await off()).toBe(true);
  await fireEvent.press(await startButton());
  expect(fastingApi.start).not.toHaveBeenCalled();
});
it('two taps on "I have the OK", then two on Start: one fast', async () => {
  await open();
  const ok = await screen.findByLabelText('I have the OK');
  await fireEvent.press(ok);
  const b = await startButton();
  await act(async () => { fireEvent.press(b); fireEvent.press(b); });
  await waitFor(() => expect(fastingApi.start).toHaveBeenCalledTimes(1));
  expect(await secureStorage.getItem(PHYSICIAN_OK_KEY)).toBe('client-1');
});
it('the running fast is ended, then the line stands and no new one starts', async () => {
  fasts(fast('run', false));
  await open();
  await screen.findByTestId('fasting-ring');
  await fireEvent.press(screen.getByLabelText('End fast'));
  fasts(fast('run', true));
  const end = jest.mocked(Alert.alert).mock.calls.at(-1)?.[2]?.find((x) => x.text === 'End anyway');
  await act(async () => { await end?.onPress?.(); });
  expect(await screen.findByText(LINE)).toBeTruthy();
  expect(await off()).toBe(true);
});
it('OBSERVE Shortcuts: the question is open when the late answer comes', async () => {
  const answer = later();
  await open('Widgets');
  await fireEvent.press(await screen.findByText('Start fast'));
  const start = jest.mocked(Alert.alert).mock.calls.at(-1)?.[2]?.find((x) => x.text === 'Start');
  await answer(true);
  await act(async () => { await start?.onPress?.(); });
  console.log('LS-OBSERVE starts after late waits:', (fastingApi.start as jest.Mock).mock.calls.length);
});
