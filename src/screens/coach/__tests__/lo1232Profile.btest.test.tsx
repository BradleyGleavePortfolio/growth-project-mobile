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
  // SMALL-TRUTHS-5-M: Stripe could not be asked again, so nobody is asked to connect on the answer of before.
  expect(view.getByText('Payouts are not enabled.')).toBeTruthy();
  expect(view.queryByText(/Connect Stripe/)).toBeNull();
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

// SMALL-TRUTHS-M (C1 of LO on growth-project-mobile#1220): the coach has connected Stripe already.
const STATE = { account_id: 'acct_1', charges_enabled: true, payouts_enabled: false, details_submitted: true, action_required: false, requirements: { currently_due: [], past_due: [], current_deadline: null } };
it.each([['pending_verification', 'Stripe is checking your details'], ['restricted', 'Stripe has paused your payouts']])('Stripe says %s: the line says so and opens Get paid', async (state, title) => {
  mockStripe = async () => ({ data: { ...STATE, state } });
  const view = await open();
  expect(view.getByText(`${title}.`)).toBeTruthy();
  expect(view.queryByText(/Connect Stripe/)).toBeNull();
  await fireEvent.press(view.getByLabelText(`${title}. Get paid`));
  expect(ref.getCurrentRoute()?.name).toBe('CoachSetup');
});
it('the details are sent on Get paid, then Back: the line follows Stripe, and never asks to connect while it is not known', async () => {
  const view = await open();
  expect(view.getByText(LINE)).toBeTruthy();
  await act(async () => ref.navigate('CoachSetup'));
  mockStripe = async () => ({ data: { ...STATE, state: 'pending_verification' } });
  await back();
  expect(view.getByText('Stripe is checking your details.')).toBeTruthy();
  await act(async () => ref.navigate('CoachSetup'));
  mockStripe = () => Promise.reject(new Error('Network Error'));
  await back();
  expect(view.getByText('Stripe is checking your details.')).toBeTruthy(); // a later read that fails keeps the last answer
});
it('before Stripe has answered, and when it cannot, the line says only what is known, and that is what is spoken', async () => {
  let answer: (e: Error) => void = () => undefined;
  mockStripe = () => new Promise((_done, no) => { answer = no; });
  const view = await open();
  const known = () => {
    expect(view.getByText('Payouts are not enabled.')).toBeTruthy();
    expect(view.getByLabelText('Payouts are not enabled. Get paid')).toBeTruthy();
    expect(view.queryByText(/Connect Stripe/)).toBeNull();
  };
  known();
  await act(async () => { answer(new Error('Network Error')); });
  known();
  await fireEvent.press(view.getByLabelText('Payouts are not enabled. Get paid'));
  expect(ref.getCurrentRoute()?.name).toBe('CoachSetup');
});
it('Stripe waited for the coach, and the read after Get paid fails: nobody is asked to connect on an old answer', async () => {
  const view = await open();
  expect(view.getByLabelText('Payouts are not enabled. Connect Stripe')).toBeTruthy();
  await act(async () => ref.navigate('CoachSetup'));
  mockStripe = () => Promise.reject(new Error('Network Error'));
  await back();
  expect(view.queryByText(/Connect Stripe/)).toBeNull();
  expect(view.getByText('Payouts are not enabled.')).toBeTruthy();
});
it('Stripe has finished and the page still has the older row: the line is gone', async () => {
  mockStripe = async () => ({ data: { ...STATE, state: 'active', payouts_enabled: true } });
  const view = await open();
  expect(view.getByText('Example Coaching')).toBeTruthy();
  expect(view.queryByText(/Payouts are not enabled|Connect Stripe/)).toBeNull();
});

// SMALL-TRUTHS-5-M: no signal at all on the way back from Get paid, so neither the page nor Stripe can be asked again.
it('the details are sent on Get paid and the way back has no signal: the line does not ask to connect, seen or spoken', async () => {
  const view = await open();
  expect(view.getByLabelText('Payouts are not enabled. Connect Stripe')).toBeTruthy();
  await act(async () => ref.navigate('CoachSetup'));
  mockTeam.mockRejectedValue(new Error('Network Error'));
  mockStripe = () => Promise.reject(new Error('Network Error'));
  await back();
  expect(view.getByText('Payouts are not enabled.')).toBeTruthy();
  expect(view.getByLabelText('Payouts are not enabled. Get paid')).toBeTruthy();
  expect(view.queryByText(/Connect Stripe/)).toBeNull();
});
it.each<[string, object, string | null]>([
  ['Stripe checks the details', { state: 'pending_verification' }, 'Stripe is checking your details.'],
  ['Stripe has finished', { state: 'active', payouts_enabled: true }, null],
])('%s, then a way back without a signal: what the page said stays', async (_case, over, line) => {
  mockStripe = async () => ({ data: { ...STATE, ...over } });
  const view = await open();
  const said = () => [/^Stripe is /, /^Payouts are not enabled/].map((words) => view.queryByText(words)?.props.children ?? null);
  expect(said()).toEqual([line, null]);
  await act(async () => ref.navigate('CoachSetup'));
  mockTeam.mockRejectedValue(new Error('Network Error'));
  mockStripe = () => Promise.reject(new Error('Network Error'));
  await back();
  expect(said()).toEqual([line, null]);
});

it.only('LO1232 B1: no signal on the way back, then the app comes to the front with one: the line follows Stripe', async () => {
  const { AppState } = require('react-native');
  const heard: ((s: string) => void)[] = [];
  const spy = jest.spyOn(AppState, 'addEventListener').mockImplementation(((_e: string, cb: (s: string) => void) => { heard.push(cb); return { remove: () => undefined }; }) as never);
  const view = await open();
  await act(async () => ref.navigate('CoachSetup'));
  mockTeam.mockRejectedValue(new Error('Network Error'));
  mockStripe = () => Promise.reject(new Error('Network Error'));
  await back();
  expect(view.getByText('Payouts are not enabled.')).toBeTruthy();
  await fireEvent.press(view.getByLabelText('Payouts are not enabled. Get paid'));
  expect(ref.getCurrentRoute()?.name).toBe('CoachSetup');
  await back();
  mockTeam.mockReset().mockImplementation(async () => profile());
  mockStripe = async () => ({ data: { ...STATE, state: 'pending_verification' } });
  await act(async () => { heard.forEach((cb) => cb('active')); });
  await act(async () => undefined);
  expect(view.getByText('Stripe is checking your details.')).toBeTruthy();
  spy.mockRestore();
});
it.only('LO1232 B2: the page answers with an error of the server and Stripe is not asked: nobody is asked to connect; a later 404 changes nothing on the page', async () => {
  const view = await open();
  for (const status of [500, 404]) {
    await act(async () => ref.navigate('CoachSetup'));
    mockTeam.mockRejectedValue(Object.assign(new Error('x'), { response: { status } }));
    await back();
    expect(view.getByText('Example Coaching')).toBeTruthy();
    expect(view.queryByText(/Connect Stripe/)).toBeNull();
  }
});
it.only('LO1232 B3 (rare race): the answer Stripe was asked for before Get paid comes after the failed way back', async () => {
  let answer: (v: object) => void = () => undefined;
  mockStripe = () => new Promise((done) => { answer = done; });
  const view = await open();
  await act(async () => ref.navigate('CoachSetup'));
  mockTeam.mockRejectedValue(new Error('Network Error'));
  await back();
  expect(view.queryByText(/Connect Stripe/)).toBeNull();
  await act(async () => { answer({ data: { account_id: null } }); });
  expect(view.queryByText(/Connect Stripe/)).toBeNull();
});
