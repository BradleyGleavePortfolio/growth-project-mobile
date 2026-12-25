/**
 * INVITE-STRIPE-STOP-M, fix round 1 (LO C3 on growth-project-mobile#1199): Business profile after Get paid and Back. The invite
 * card is right at once, so the line about payouts under it must be too. The real page and the real card in a real stack; the
 * answers are the server's (GET /coach/team, GET /coaches/me/invite-link).
 */
import React from 'react';
import { AppState, Text } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach' }) }));
let mockPaid = false;
let mockStripe: () => Promise<object> = async () => ({ data: { account_id: null } });
const mockTeam = jest.fn();
const mockSave = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: {
    get: (url: string) => (url === '/coach/team' ? mockTeam() : url === '/coach/connect/status' ? mockStripe() : Promise.resolve({ data: { code: 'TGP-LNKK234', url: 'https://app.example.test/join/TGP-LNKK234', share_needs_get_paid: !mockPaid } })),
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

beforeEach(() => { mockPaid = false; mockStripe = async () => ({ data: { account_id: null } }); mockTeam.mockReset().mockImplementation(async () => profile()); mockSave.mockReset(); });

const STATE = { account_id: 'acct_1', charges_enabled: true, payouts_enabled: false, details_submitted: true, action_required: false, requirements: { currently_due: [], past_due: [], current_deadline: null } };

/** LS lens, SMALL-TRUTHS-5-M: late, failed and old answers on Business profile. */
const lost = () => Promise.reject(new Error('Network Error'));
it('T1: Stripe was asked at the opening and answers only after a way back without a signal: nobody is asked to connect', async () => {
  const answers: ((v: object) => void)[] = []; // the page asks, and the invite card on it may too
  mockStripe = () => new Promise((done) => { answers.push(done); });
  const view = await open();
  expect(answers.length).toBeGreaterThan(0);
  expect(view.getByText('Payouts are not enabled.')).toBeTruthy();
  await act(async () => ref.navigate('CoachSetup'));
  mockTeam.mockImplementation(lost);
  await back();
  await act(async () => { answers.forEach((answer) => answer({ data: { account_id: null } })); });
  await act(async () => undefined);
  expect(view.queryByText(/Connect Stripe/)).toBeNull();
});
it('T2: no signal on the way back, then the app comes to the front with one: the line follows Stripe', async () => {
  const front = new Set<(s: string) => void>();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, cb: (s: string) => void) => { front.add(cb); return { remove: () => front.delete(cb) }; }) as never);
  const view = await open();
  await act(async () => ref.navigate('CoachSetup'));
  mockTeam.mockImplementation(lost);
  mockStripe = lost;
  await back();
  expect(view.queryByText(/Connect Stripe/)).toBeNull();
  mockTeam.mockImplementation(async () => profile());
  mockStripe = async () => ({ data: { ...STATE, state: 'restricted' } });
  await act(async () => { front.forEach((cb) => cb('active')); });
  await act(async () => undefined);
  expect(view.getByText('Stripe has paused your payouts.')).toBeTruthy();
  mockPaid = true;
  await act(async () => { front.forEach((cb) => cb('active')); });
  await act(async () => undefined);
  expect(view.queryByText(/Payouts are not enabled|Stripe has paused|Connect Stripe/)).toBeNull();
  jest.restoreAllMocks();
});
it('T3: two reads on the way back, the first fails late while the second one works: the second one stands', async () => {
  const front = new Set<(s: string) => void>();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, cb: (s: string) => void) => { front.add(cb); return { remove: () => front.delete(cb) }; }) as never);
  const view = await open();
  await act(async () => ref.navigate('CoachSetup'));
  let fail: (e: Error) => void = () => undefined;
  mockTeam.mockImplementationOnce(() => new Promise((_d, no) => { fail = no; }));
  await back();
  mockStripe = async () => ({ data: { ...STATE, state: 'pending_verification' } });
  await act(async () => { front.forEach((cb) => cb('active')); });
  await act(async () => { fail(new Error('Network Error')); });
  expect(view.getByText('Stripe is checking your details.')).toBeTruthy();
  jest.restoreAllMocks();
});
