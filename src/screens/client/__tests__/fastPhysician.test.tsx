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

const mockUser = { id: 'client-1' };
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
  jest.clearAllMocks();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await secureStorage.removeItem(PHYSICIAN_OK_KEY);
  await secureStorage.removeItem(PHYSICIAN_LAST_KEY);
  fasts(fast('old', true));
  (fastingApi.start as jest.Mock).mockResolvedValue({ data: {} });
  (fastingApi.end as jest.Mock).mockResolvedValue({ data: {} });
  health(true);
});

it('who waits reads the line, starts nothing, keeps the history, and starts after "I have the OK"', async () => {
  await open();
  expect(await screen.findByText(LINE)).toBeTruthy();
  const button = await startButton();
  expect(button.props.accessibilityState.disabled).toBe(true);
  await fireEvent.press(button);
  expect(fastingApi.start).not.toHaveBeenCalled();
  expect(screen.getByTestId('fasting-history-old')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('I have the OK'));
  expect(screen.queryByText(LINE)).toBeNull();
  await fireEvent.press(await startButton());
  await waitFor(() => expect(fastingApi.start).toHaveBeenCalledWith({ protocol: '16:8' }));
});

it('a fast that runs is shown and ended while the OK is missing', async () => {
  fasts(fast('run', false));
  await open();
  await waitFor(() => expect(consultationApi.getState).toHaveBeenCalled());
  expect(await screen.findByTestId('fasting-ring')).toBeTruthy();
  expect(screen.queryByText(LINE)).toBeNull();
  await fireEvent.press(screen.getByLabelText('End fast'));
  const end = jest.mocked(Alert.alert).mock.calls.at(-1)?.[2]?.find((b) => b.text === 'End anyway');
  await act(async () => { await end?.onPress?.(); });
  expect(fastingApi.end).toHaveBeenCalledTimes(1);
});

it.each([
  ['nobody waits for', () => health(false)],
  ['is not known yet (as Train, whose button works)', () => (consultationApi.getState as jest.Mock).mockRejectedValue(new Error('offline'))],
])('an OK that %s changes nothing: no line, up to 24 hours', async (_why, given) => {
  given();
  await open();
  const button = await startButton();
  await waitFor(() => expect(consultationApi.getState).toHaveBeenCalled());
  expect(screen.queryByText(LINE)).toBeNull();
  expect(button.props.accessibilityState.disabled).toBe(false);
  await fireEvent.press(screen.getByText('24h'));
  await fireEvent.press(await startButton());
  await waitFor(() => expect(fastingApi.start).toHaveBeenCalledWith({ protocol: '24:0' }));
});

it('Shortcuts says the line too and opens the Fasting page instead of starting one', async () => {
  await open('Widgets');
  expect(await screen.findByText(LINE)).toBeTruthy();
  await fireEvent.press(screen.getByText('Start fast'));
  expect(Alert.alert).not.toHaveBeenCalled();
  expect(await screen.findByTestId('fasting-title')).toBeTruthy();
  expect(fastingApi.start).not.toHaveBeenCalled();
});
