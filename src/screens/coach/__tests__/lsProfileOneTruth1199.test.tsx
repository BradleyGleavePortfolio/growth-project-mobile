/**
 * LS round 2 on growth-project-mobile#1199: Business profile after Get paid and Back says one true thing.
 * The server as it is at growth-project-backend#1383 d0f775e6: GET /coaches/me/invite-link finds the saved Stripe row not ready
 * and reads it again from Stripe before it answers (src/invite-codes/share-readiness.ts, connect-readiness.ts readinessRow);
 * GET /coach/team tells payouts_enabled of the saved row at once and asks Stripe nothing (src/team/team.service.ts
 * resolvePayoutsEnabled). On the way back the page sends both side by side.
 */
import React from 'react';
import { AppState, Text } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach' }) }));

const mockStripe = { done: false }; // what Stripe says of the account
const mockSaved = { done: false }; // the server's own row of it
const mockTeam = jest.fn();
const mockLink = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: (url: string) => (url === '/coach/team' ? mockTeam() : mockLink()), put: jest.fn() },
}));

import CoachTeamProfileScreen from '../CoachTeamProfileScreen';

const LINE = 'Payouts are not enabled. Connect Stripe to enable revenue.';
const team = (paid: boolean) => ({ data: { id: 't', business_name: 'Example Coaching', team_code: null, client_capacity: null, clients_assigned: 0, payouts_enabled: paid } });
const link = (needs: boolean) => ({ data: { code: 'TGP-LNKK234', url: 'https://app.example.test/join/TGP-LNKK234', share_needs_get_paid: needs } });
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
/** Everything that is on its way comes in, and what that sets off too. */
const settle = async () => { for (let i = 0; i < 4; i += 1) await act(async () => { await wait(60); }); };
const Stack = createNativeStackNavigator();
const ref = createNavigationContainerRef<ParamListBase>();
/** The Get paid page: it reads Stripe when the coach comes back from Stripe's own page, and says what Stripe says then. */
const Setup = () => <Text>Get paid page</Text>;
let onApp: (state: 'active') => void = () => undefined;
async function open() {
  const view = await render(
    <NavigationContainer ref={ref}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="CoachTeamProfile" component={CoachTeamProfileScreen} />
        <Stack.Screen name="CoachSetup" component={Setup} />
      </Stack.Navigator>
    </NavigationContainer>,
  );
  await settle(); // the card is drawn after the profile, and reads then
  return view;
}

beforeEach(() => {
  mockStripe.done = false; mockSaved.done = false;
  mockTeam.mockReset().mockImplementation(async () => { const now = mockSaved.done; await wait(5); return team(now); }); // one read of its own database
  mockLink.mockReset().mockImplementation(async () => { await wait(30); mockSaved.done = mockStripe.done; return link(!mockSaved.done); }); // Stripe is asked first
  const apps: Array<(s: 'active') => void> = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_e: string, run: (s: 'active') => void) => { apps.push(run); return { remove: () => undefined }; }) as never);
  onApp = (s) => apps.forEach((run) => run(s));
});
afterEach(() => jest.restoreAllMocks());

it('control: Stripe was done while Get paid was open, so both reads say so after Back', async () => {
  const view = await open();
  expect(view.getByText(LINE)).toBeTruthy();
  await fireEvent.press(view.getByTestId('share-get-paid'));
  mockStripe.done = true; mockSaved.done = true; // Get paid's own read of Stripe wrote it
  await act(async () => ref.goBack());
  await settle();
  expect(view.getByTestId('team-invite-share-share')).toBeTruthy();
  expect(view.queryByText(LINE)).toBeNull();
});

it('Get paid said that Stripe still checks; Stripe is done a moment later; Back: no open link beside "Payouts are not enabled"', async () => {
  const view = await open();
  await fireEvent.press(view.getByTestId('share-get-paid'));
  mockStripe.done = true; // after Get paid's last look: the saved row still says no
  await act(async () => ref.goBack());
  await settle();
  expect(view.getByTestId('team-invite-share-share')).toBeTruthy(); // the link is open
  expect(view.queryByText(LINE)).toBeNull();
});

it('the coach waits on Business profile, leaves the app and comes back when Stripe is done: the same', async () => {
  const view = await open();
  mockStripe.done = true;
  await act(async () => { onApp('active'); });
  await settle();
  expect(view.getByTestId('team-invite-share-share')).toBeTruthy();
  expect(view.queryByText(LINE)).toBeNull();
});

it('two ways back that cross: the newer answer about payouts stands', async () => {
  const view = await open();
  const waiting: Array<(v: object) => void> = [];
  mockTeam.mockImplementation(() => new Promise((done) => { waiting.push(done); }));
  await act(async () => { onApp('active'); });
  mockStripe.done = true;
  await act(async () => { onApp('active'); });
  expect(waiting.length).toBeGreaterThanOrEqual(2);
  await act(async () => { waiting[0](team(false)); await wait(5); });
  await act(async () => { waiting.slice(1).forEach((done) => done(team(true))); });
  await settle();
  expect(view.queryByText(LINE)).toBeNull();
});

it('the same, and the older answers land last: they change nothing', async () => {
  const view = await open();
  const waiting: Array<(v: object) => void> = [];
  mockTeam.mockImplementation(() => new Promise((done) => { waiting.push(done); }));
  await act(async () => { onApp('active'); });
  mockStripe.done = true;
  await act(async () => { onApp('active'); });
  await settle();
  const newest = waiting.pop()!;
  expect(waiting.length).toBeGreaterThanOrEqual(1);
  await act(async () => { newest(team(true)); await wait(5); });
  expect(view.queryByText(LINE)).toBeNull();
  await act(async () => { waiting.forEach((done) => done(team(false))); await wait(5); });
  expect(view.queryByText(LINE)).toBeNull();
});

it('a coach who is ready: Back reads the profile once and the link once, and the page does not blink', async () => {
  mockStripe.done = true; mockSaved.done = true;
  const view = await open();
  expect(view.queryByText(LINE)).toBeNull();
  await act(async () => ref.navigate('CoachSetup'));
  mockTeam.mockClear(); mockLink.mockClear();
  await act(async () => ref.goBack());
  expect(view.getByTestId('team-invite-share-share')).toBeTruthy();
  await settle();
  expect(mockTeam).toHaveBeenCalledTimes(1);
  expect(mockLink).toHaveBeenCalledTimes(1);
  expect(view.getByTestId('team-invite-share-share')).toBeTruthy();
});
