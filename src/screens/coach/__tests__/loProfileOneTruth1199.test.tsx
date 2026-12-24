/**
 * LO round 2 on growth-project-mobile#1199, point 3: Business profile after Get paid and Back says one true thing. The two
 * answers of this page come from two reads that leave the phone at the same moment. The server (growth-project-backend#1383 at
 * d0f775e6): GET /coach/team reads the saved row (src/team/team.service.ts, resolvePayoutsEnabled); GET /coaches/me/invite-link
 * asks Stripe again for a coach who is not ready and saves the row (src/connect/connect-readiness.ts, readinessRow).
 */
import React from 'react';
import { AppState, Text } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach' }) }));
/** The saved row, and what Stripe itself would say if it were asked. */
const mockServer = { row: false, stripe: false };
const mockTeam = jest.fn();
const mockPause = () => new Promise((done) => setTimeout(done, 5));
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: {
    get: async (url: string) => {
      if (url === '/coach/team') return mockTeam();
      if (!mockServer.row) { await mockPause(); mockServer.row = mockServer.stripe; } // readinessRow: Stripe is asked, the row is saved
      return { data: { code: 'TGP-LNKK234', url: 'https://app.example.test/join/TGP-LNKK234', share_needs_get_paid: !mockServer.row } };
    },
  },
}));

import CoachTeamProfileScreen from '../CoachTeamProfileScreen';

const LINE = 'Payouts are not enabled. Connect Stripe to enable revenue.';
const Stack = createNativeStackNavigator();
const ref = createNavigationContainerRef<ParamListBase>();
const profile = (paid: boolean) => ({ data: { id: 't', business_name: 'Example Coaching', team_code: 'x', client_capacity: 0, clients_assigned: 0, payouts_enabled: paid } });
const settle = () => act(async () => { await new Promise((done) => setTimeout(done, 40)); });
let wake: Array<(s: string) => void> = [];
async function open() {
  const view = await render(
    <NavigationContainer ref={ref}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="CoachTeamProfile" component={CoachTeamProfileScreen} />
        <Stack.Screen name="CoachSetup">{() => <Text>Get paid page</Text>}</Stack.Screen>
      </Stack.Navigator>
    </NavigationContainer>,
  );
  await settle();
  return view;
}
const said = (view: Awaited<ReturnType<typeof open>>) => ({ link: view.queryByTestId('team-invite-share-share') !== null, line: view.queryByText(LINE) !== null });

beforeEach(() => {
  Object.assign(mockServer, { row: false, stripe: false });
  mockTeam.mockReset().mockImplementation(async () => profile(mockServer.row));
  wake = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((name: string, run: (s: string) => void) => { if (name === 'change') wake.push(run); return { remove: () => { wake = wake.filter((r) => r !== run); } }; }) as never);
});
afterEach(() => jest.restoreAllMocks());

it('the row is saved before the coach goes Back: one true thing (as the builder holds it)', async () => {
  const view = await open();
  expect(said(view)).toEqual({ link: false, line: true });
  await fireEvent.press(view.getByTestId('share-get-paid'));
  Object.assign(mockServer, { row: true, stripe: true });
  await act(async () => ref.goBack());
  await settle();
  expect(said(view)).toEqual({ link: true, line: false });
});

it('Stripe finishes while the coach reads Get paid, and the coach goes Back: the link is open and nothing says that payouts are not enabled', async () => {
  const view = await open();
  await fireEvent.press(view.getByTestId('share-get-paid'));
  mockServer.stripe = true; // done at Stripe; the saved row is as old as the last question
  await act(async () => ref.goBack());
  await settle();
  expect(said(view)).toEqual({ link: true, line: false });
});

it('Stripe finishes while the app is away, and the app comes back on Business profile: the same', async () => {
  const view = await open();
  mockServer.stripe = true;
  await act(async () => { wake.forEach((run) => run('active')); });
  await settle();
  expect(said(view)).toEqual({ link: true, line: false });
});

it('the way out that stands today: the return after that is right', async () => {
  const view = await open();
  mockServer.stripe = true;
  await act(async () => { wake.forEach((run) => run('active')); });
  await settle();
  await act(async () => { wake.forEach((run) => run('active')); });
  await settle();
  expect(said(view)).toEqual({ link: true, line: false });
});

it('two returns whose answers are both under way: the newer answer stands', async () => {
  const view = await open();
  const waiting: Array<(v: object) => void> = [];
  mockTeam.mockImplementation(() => new Promise((done) => { waiting.push(done); }));
  Object.assign(mockServer, { row: true, stripe: true });
  for (let i = 0; i < 2; i += 1) await act(async () => { wake.forEach((run) => run('active')); });
  await settle();
  expect(waiting.length).toBeGreaterThanOrEqual(2);
  await act(async () => { waiting[0](profile(false)); }); // asked before the row was saved
  await act(async () => { waiting.slice(1).forEach((done) => done(profile(true))); });
  expect(said(view)).toEqual({ link: true, line: false });
});
