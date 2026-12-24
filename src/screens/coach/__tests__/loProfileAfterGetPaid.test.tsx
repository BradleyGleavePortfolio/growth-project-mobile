/**
 * LO lens, round 1 on growth-project-mobile#1199 @ c94cb6a0: Business profile after Get paid and Back. The real page and the
 * real invite card in a real stack; the answers are the server's (GET /coach/team, GET /coaches/me/invite-link).
 */
import React from 'react';
import { Text } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach' }) }));
let mockPaid = false;
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: {
    get: async (url: string) => ({ data: url === '/coach/team'
      ? { id: 't', business_name: 'Example Coaching', team_code: null, client_capacity: null, clients_assigned: 0, payouts_enabled: mockPaid }
      : { code: 'TGP-LNKK234', url: 'https://app.example.test/join/TGP-LNKK234', share_needs_get_paid: !mockPaid } }),
  },
}));

import CoachTeamProfileScreen from '../CoachTeamProfileScreen';

const Stack = createNativeStackNavigator();
const ref = createNavigationContainerRef<ParamListBase>();
const Setup = () => <Text>Get paid page</Text>;

it('Business profile, after Get paid and Back: the link is there, and nothing says that payouts are not enabled', async () => {
  const view = await render(
    <NavigationContainer ref={ref}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="CoachTeamProfile" component={CoachTeamProfileScreen} />
        <Stack.Screen name="CoachSetup" component={Setup} />
      </Stack.Navigator>
    </NavigationContainer>,
  );
  await act(async () => undefined);
  expect(view.getByText('Payouts are not enabled. Connect Stripe to enable revenue.')).toBeTruthy();
  await fireEvent.press(view.getByTestId('share-get-paid'));
  expect(ref.getCurrentRoute()?.name).toBe('CoachSetup');
  mockPaid = true;
  await act(async () => ref.goBack());
  await act(async () => undefined);
  expect(view.getByTestId('team-invite-share-share')).toBeTruthy();
  expect(view.queryByText('Payouts are not enabled. Connect Stripe to enable revenue.')).toBeNull();
});
