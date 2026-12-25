/**
 * LO lens, round 2 of growth-project-mobile#1228: the line about payouts on Business profile in every answer Stripe can give
 * (growth-project-backend src/coach-connect/coach-connect.service.ts, deriveConnectState), read and heard.
 */
import React from 'react';
import { Text } from 'react-native';
import { act, render, type RenderResult } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach' }) }));
let mockTeam: () => Promise<object>;
let mockStripe: () => Promise<object>;
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: {
    get: (url: string) => (url === '/coach/team' ? mockTeam() : url === '/coach/connect/status' ? mockStripe()
      : Promise.resolve({ data: { code: 'TGP-LNKK234', url: 'https://app.example.test/join/TGP-LNKK234', share_needs_get_paid: true } })),
  },
}));
import CoachTeamProfileScreen from '../CoachTeamProfileScreen';

const ref = createNavigationContainerRef<ParamListBase>();
const Stack = createNativeStackNavigator();
const Setup = () => <Text>Get paid page</Text>;
const open = async () => {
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
};
/** What is read and what is heard on the line about payouts; null where there is none. */
const line = (view: RenderResult) => {
  const rows = view.queryAllByLabelText(/^(Payouts|Stripe)\b/);
  const texts = view.queryAllByText(/^(Payouts are|Stripe (is|has|needs))/);
  expect(rows.length).toBe(texts.length);
  return rows.length === 0 ? null : [texts[0].props.children, rows[0].props.accessibilityLabel];
};
const CONNECT = ['Payouts are not enabled. Connect Stripe to enable revenue.', 'Payouts are not enabled. Connect Stripe'];
const SHORT = ['Payouts are not enabled.', 'Payouts are not enabled. Get paid'];
const held = (title: string) => [`${title}.`, `${title}. Get paid`];
const status = (state: string, over: object = {}) => ({ configured: false, account_id: state === 'not_started' ? null : 'acct_1', charges_enabled: false, payouts_enabled: false, details_submitted: true, disabled_reason: null, action_required: false, last_onboarded_at: null, requirements_due: [], requirements: { currently_due: [], past_due: [], eventually_due: [], pending_verification: [], current_deadline: null }, state, ...over });
beforeEach(() => {
  mockTeam = async () => ({ data: { id: 't', business_name: 'Example Coaching', team_code: null, client_capacity: null, clients_assigned: 0, payouts_enabled: false } });
});

it.each([
  ['missing: not begun', status('not_started'), CONNECT],
  ['missing: details not finished', status('details_needed', { details_submitted: false, action_required: true }), CONNECT],
  ['missing: disconnected', status('deauthorized'), CONNECT],
  ['checking', status('pending_verification'), held('Stripe is checking your details')],
  ['paused: payouts', status('restricted', { charges_enabled: true, action_required: true }), held('Stripe has paused your payouts')],
  ['paused: both', status('restricted', { disabled_reason: 'rejected.other' }), held('Stripe needs a little more from you')],
  ['active', status('active', { charges_enabled: true, payouts_enabled: true }), null],
  ['active, and owes details', status('active', { charges_enabled: true, payouts_enabled: true, action_required: true }), null],
])('S1 %s', async (_what, data, wanted) => {
  mockStripe = async () => ({ data });
  expect(line(await open())).toEqual(wanted);
});
it.each([['no signal', new Error('Network Error')], ['a member of a team, refused', Object.assign(new Error('x'), { response: { status: 403 } })], ['the server failed', Object.assign(new Error('x'), { response: { status: 503 } })]])('S2 not known, %s: before and after', async (_what, error) => {
  let fail: (e: Error) => void = () => undefined;
  mockStripe = () => new Promise((_yes, no) => { fail = no; });
  const view = await open();
  expect(line(view)).toEqual(SHORT);
  await act(async () => { fail(error); });
  expect(line(view)).toEqual(SHORT);
});
it('S3 checking, then active, then paused: each time the coach comes back the line is the newest answer', async () => {
  const view = await (async () => { mockStripe = async () => ({ data: status('pending_verification') }); return open(); })();
  const again = async (data: object) => { await act(async () => ref.navigate('CoachSetup')); mockStripe = async () => ({ data }); await act(async () => ref.goBack()); await act(async () => undefined); return line(view); };
  expect(await again(status('active', { charges_enabled: true, payouts_enabled: true }))).toBeNull();
  expect(await again(status('restricted', { charges_enabled: true, action_required: true }))).toEqual(held('Stripe has paused your payouts'));
  expect(await again(status('deauthorized'))).toEqual(CONNECT);
});
it('S4 the details are sent on Get paid and there is no signal at all on the way back: nobody is asked to connect on an old answer', async () => {
  mockStripe = async () => ({ data: status('not_started') });
  const view = await open();
  expect(line(view)).toEqual(CONNECT);
  await act(async () => ref.navigate('CoachSetup'));
  mockTeam = () => Promise.reject(new Error('Network Error'));
  mockStripe = () => Promise.reject(new Error('Network Error'));
  await act(async () => ref.goBack()); await act(async () => undefined);
  expect(line(view)).toEqual(SHORT);
});
