/**
 * SIGNIN-C-M: a first-day page that is green to the very top asks for the light clock while it is in front, and a light
 * page leaves the dark one. In the app's own navigator, under the app's own band.
 */
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { createNavigationContainerRef, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, render, waitFor } from '@testing-library/react-native';

const mockAccept = jest.fn();
const mockSession = jest.fn();
jest.mock('../../../api/invites', () => ({ invitesApi: { acceptInvite: () => mockAccept() } }));
jest.mock('../../../services/api', () => ({ authApi: { resendVerification: jest.fn() } }));
jest.mock('../../../services/secureStorage', () => ({
  secureStorage: { getItem: () => mockSession(), setItem: jest.fn(), removeItem: jest.fn() },
}));
jest.mock('../../../theme/ThemeProvider', () => ({
  useTheme: () => ({ semanticColors: jest.requireActual('../../../theme/tokens').lightTokens }),
}));
jest.mock('expo-status-bar', () => {
  const { Text: Clock } = jest.requireActual('react-native');
  return { StatusBar: ({ style }: { style: string }) => <Clock testID="clock">{style}</Clock> };
});

import { StatusBarBand, STATUS_BAR_BONE } from '../../../components/StatusBarBand';
import { lightTokens } from '../../../theme/tokens';
import AcceptInviteScreen from '../AcceptInviteScreen';
import AuthCallbackScreen from '../AuthCallbackScreen';
import EmailVerifiedScreen from '../EmailVerifiedScreen';

const Stack = createNativeStackNavigator();
const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } };
const Plain = () => <Text>Another page</Text>;

async function open(name: string, params?: object) {
  const ref = createNavigationContainerRef();
  const view = await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <NavigationContainer ref={ref}>
        <Stack.Navigator initialRouteName={name} screenOptions={{ headerShown: false }}>
          <Stack.Screen name="AcceptInvite" component={AcceptInviteScreen as never} initialParams={params} />
          <Stack.Screen name="AuthCallback" component={AuthCallbackScreen} />
          <Stack.Screen name="EmailVerified" component={EmailVerifiedScreen as never} initialParams={params} />
          <Stack.Screen name="Another" component={Plain} />
        </Stack.Navigator>
      </NavigationContainer>
      <StatusBarBand />
    </SafeAreaProvider>,
  );
  const top = () => ({
    green: StyleSheet.flatten(view.getByTestId('status-bar-band').props.style as never as object[]),
    clock: view.queryByTestId('clock')?.props.children ?? 'dark',
  });
  const wears = (backgroundColor: string, clock: string) =>
    waitFor(() => expect(top()).toEqual({ green: expect.objectContaining({ backgroundColor }), clock }));
  return { view, wears, away: () => act(async () => { (ref as unknown as { navigate: (n: string) => void }).navigate('Another'); }) };
}
const GREEN = lightTokens.surface.forestBand;

beforeEach(() => {
  mockAccept.mockReset();
  mockSession.mockReset().mockReturnValue(new Promise(() => undefined));
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

it.each([
  ['an invite being checked', 'AcceptInvite', { token: 'GP-TEST1' }],
  ['email confirmed', 'EmailVerified', { status: 'confirmed' }],
  ['signing you in', 'AuthCallback', undefined],
])('%s: green behind a light clock while in front, the dark clock again behind another page', async (_page, name, params) => {
  mockAccept.mockReturnValue(new Promise(() => undefined));
  const page = await open(name, params);
  await page.wears(GREEN, 'light');
  await page.away();
  await page.wears(STATUS_BAR_BONE, 'dark');
});

it('a good invite: green behind a light clock', async () => {
  mockSession.mockResolvedValue(null);
  mockAccept.mockResolvedValue({ accepted: true, coachName: 'Coach Avery' });
  const page = await open('AcceptInvite', { token: 'GP-TEST1' });
  await page.view.findByText('Invite ready');
  await page.wears(GREEN, 'light');
});

it.each([
  ['a refused invite', 'AcceptInvite', { token: 'GP-TEST1' }],
  ['a link that no longer works', 'EmailVerified', { status: 'link_problem' }],
])('%s is a light page with the dark clock', async (_page, name, params) => {
  mockAccept.mockResolvedValue({ accepted: false, reason: 'expired' });
  const page = await open(name, params);
  await page.view.findByText(/expired/);
  await page.wears(STATUS_BAR_BONE, 'dark');
});
