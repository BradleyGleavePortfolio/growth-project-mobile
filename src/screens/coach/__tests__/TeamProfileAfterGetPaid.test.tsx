/**
 * INVITE-STRIPE-STOP-M, fix round 1 (LO C3 on growth-project-mobile#1199): Business profile after Get paid and Back. The invite
 * card is right at once, so the line about payouts under it must be too. The real page and the real card in a real stack; the
 * answers are the server's (GET /coach/team, GET /coaches/me/invite-link).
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
const mockTeam = jest.fn();
const mockSave = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: {
    get: (url: string) => (url === '/coach/team' ? mockTeam() : Promise.resolve({ data: { code: 'TGP-LNKK234', url: 'https://app.example.test/join/TGP-LNKK234', share_needs_get_paid: !mockPaid } })),
    put: () => mockSave(),
  },
}));

import CoachTeamProfileScreen from '../CoachTeamProfileScreen';

const LINE = 'Payouts are not enabled. Connect Stripe to enable revenue.';
const Stack = createNativeStackNavigator();
const ref = createNavigationContainerRef<ParamListBase>();
const Setup = () => <Text>Get paid page</Text>;
const profile = (over: object = {}) => ({ data: { id: 't', business_name: 'Example Coaching', team_code: null, client_capacity: null, clients_assigned: 0, payouts_enabled: mockPaid, ...over } });
async function open() {
  const view = await render(
    <NavigationContainer ref={ref}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="CoachTeamProfile" component={CoachTeamProfileScreen} />
        <Stack.Screen name="CoachSetup" component={Setup} />
      </Stack.Navigator>
    </NavigationContainer>,
  );
  await act(async () => undefined);
  return view;
}
const back = async () => { await act(async () => ref.goBack()); await act(async () => undefined); };

beforeEach(() => { mockPaid = false; mockTeam.mockReset().mockImplementation(async () => profile()); mockSave.mockReset(); });

it('after Get paid and Back the link is there, and nothing says that payouts are not enabled', async () => {
  const view = await open();
  expect(view.getByText(LINE)).toBeTruthy();
  expect(mockTeam).toHaveBeenCalledTimes(1);
  await fireEvent.press(view.getByTestId('share-get-paid'));
  mockPaid = true;
  await back();
  expect(mockTeam).toHaveBeenCalledTimes(2);
  expect(view.getByTestId('team-invite-share-share')).toBeTruthy();
  expect(view.queryByText(LINE)).toBeNull();
});

it('the page stays as it is while it reads again, and when that read fails', async () => {
  const view = await open();
  await act(async () => ref.navigate('CoachSetup'));
  let fail: (e: Error) => void = () => undefined;
  mockTeam.mockImplementation(() => new Promise((_done, no) => { fail = no; }));
  await back();
  expect(view.getByText('Example Coaching')).toBeTruthy(); // no grey rows, no jump
  await act(async () => { fail(new Error('Network Error')); });
  expect(view.getByText('Example Coaching')).toBeTruthy();
  expect(view.getByText(LINE)).toBeTruthy();
});

it('a name saved while the page reads again stands', async () => {
  mockTeam.mockImplementation(async () => { throw Object.assign(new Error('x'), { response: { status: 404 } }); });
  const view = await open();
  await act(async () => ref.navigate('CoachSetup'));
  let answer: (v: object) => void = () => undefined;
  mockTeam.mockImplementation(() => new Promise((done) => { answer = done; }));
  await back();
  mockSave.mockResolvedValue(profile({ business_name: 'New name' }));
  await fireEvent.press(view.getByLabelText('Set up business profile'));
  await fireEvent.changeText(view.getByLabelText('Business name'), 'New name');
  await act(async () => { await fireEvent.press(view.getByLabelText('Save business profile')); });
  expect(view.getByText('New name')).toBeTruthy();
  await act(async () => { answer(profile({ business_name: 'Older name' })); });
  expect(view.getByText('New name')).toBeTruthy();
});
