/**
 * LS lens, round 2 of growth-project-mobile#1228: the line about payouts on Business profile in every answer of Stripe, seen,
 * spoken and tapped, and in every order of two answers. The real page and the real invite card in a real stack. The states
 * are the server's (growth-project-backend src/coach-connect/coach-connect.service.ts, deriveConnectState and getStatus).
 */
import React from 'react';
import { Text } from 'react-native';
import { act, fireEvent, render, within, type RenderResult } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach' }) }));
let mockStripe: () => Promise<object> = async () => ({ data: {} });
let mockTeam: () => Promise<object> = async () => ({ data: {} });
const mockAsked: string[] = [];
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: {
    get: (url: string) => {
      mockAsked.push(url);
      return url === '/coach/team' ? mockTeam() : url === '/coach/connect/status' ? mockStripe()
        : Promise.resolve({ data: { code: 'TGP-LNKK234', url: 'https://app.example.test/join/TGP-LNKK234', share_needs_get_paid: true } });
    },
  },
}));

import Here from '../CoachTeamProfileScreen';
import RoundOne from '../R1CoachTeamProfileScreen';

jest.setTimeout(30000);
const Stack = createNativeStackNavigator();
const ref = createNavigationContainerRef<ParamListBase>();
const Setup = () => <Text>Get paid page</Text>;
const team = (payouts_enabled: boolean) => async () => ({ data: { id: 't', business_name: 'Example Coaching', team_code: null, client_capacity: null, clients_assigned: 0, payouts_enabled } });
const failed = () => Promise.reject(new Error('Network Error'));
async function open(Page: React.ComponentType = Here) {
  const view = await render(
    <NavigationContainer ref={ref}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="CoachTeamProfile" component={Page} />
        <Stack.Screen name="CoachSetup" component={Setup} />
      </Stack.Navigator>
    </NavigationContainer>,
  );
  await act(async () => undefined);
  return view;
}
const away = () => act(async () => ref.navigate('CoachSetup'));
const back = async () => { await act(async () => ref.goBack()); await act(async () => undefined); };
/** What stands and what is spoken, or null without the line. */
const line = (view: RenderResult) => {
  const rows = view.queryAllByLabelText(/^(Payouts are not enabled|Stripe )/);
  expect(rows.length).toBeLessThanOrEqual(1);
  return rows.length ? [within(rows[0]).getByText(/./).props.children, rows[0].props.accessibilityLabel] : null;
};

const row = (state: string | undefined, charges_enabled: boolean, payouts_enabled: boolean, over: object = {}) => async () => ({
  data: { account_id: 'a1', state, charges_enabled, payouts_enabled, details_submitted: true, disabled_reason: null, action_required: false, requirements_due: [], requirements: { currently_due: [], past_due: [], eventually_due: [], pending_verification: [], current_deadline: null }, ...over },
});
const ASK = ['Payouts are not enabled. Connect Stripe to enable revenue.', 'Payouts are not enabled. Connect Stripe'];
const KNOWN = ['Payouts are not enabled.', 'Payouts are not enabled. Get paid'];
const says = (title: string) => [`${title}.`, `${title}. Get paid`];
const CHECKING = says('Stripe is checking your details');
type Case = [string, () => Promise<object>, string[] | null, 'holds' | 'asks' | 'nothing'];
const CASES: Case[] = [
  ['not known yet', () => new Promise(() => undefined), KNOWN, 'nothing'],
  ['a read that failed', failed, KNOWN, 'nothing'],
  ['not begun', row('not_started', false, false, { account_id: null, details_submitted: false }), ASK, 'asks'],
  ['begun, details to finish', row('details_needed', false, false, { details_submitted: false, action_required: true }), ASK, 'asks'],
  ['checking', row('pending_verification', false, false), CHECKING, 'holds'],
  ['checking, an older server without a state', row(undefined, false, false), CHECKING, 'holds'],
  ['payouts paused', row('restricted', true, false, { action_required: true }), says('Stripe has paused your payouts'), 'holds'],
  ['payments paused, the page has the older row', row('restricted', false, true, { action_required: true }), says('Stripe has paused new payments'), 'holds'],
  ['both paused', row('restricted', false, false, { action_required: true }), says('Stripe needs a little more from you'), 'holds'],
  ['active, the page has the older row', row('active', true, true), null, 'nothing'],
  ['active and Stripe asks for something later', row('active', true, true, { action_required: true }), null, 'nothing'],
  ['taken away at Stripe', row('deauthorized', false, false), ASK, 'asks'],
];

beforeEach(() => { mockTeam = team(false); mockAsked.length = 0; });

it.each(CASES)('%s: seen, spoken, and the tap opens Get paid', async (_name, answer, expected) => {
  mockStripe = answer;
  const view = await open();
  expect(line(view)).toEqual(expected);
  if (!expected) return expect(view.queryByText(/Payouts are not enabled|Connect Stripe|Stripe (is|has|needs)/)).toBeNull();
  await fireEvent.press(view.getByLabelText(expected[1]));
  expect(ref.getCurrentRoute()).toMatchObject({ name: 'CoachSetup', params: { section: 'get_paid' } });
});

it.each(CASES)('first %s, then each other answer after Get paid and Back', async (_name, first, stoodFirst, kind) => {
  const wrong: unknown[] = [];
  for (const [name, second, stands] of CASES) {
    mockStripe = first;
    const view = await open();
    await away();
    mockStripe = second;
    await back();
    const expected = name === 'not known yet' ? stoodFirst : name === 'a read that failed' ? (kind === 'holds' ? stoodFirst : KNOWN) : stands;
    const is = line(view);
    if (JSON.stringify(is) !== JSON.stringify(expected)) wrong.push([name, is, expected]);
    await view.unmount();
  }
  expect(wrong).toEqual([]);
});

it.each(CASES)('%s: payouts are on, or come on: no line, and Stripe is not asked when they are on from the start', async (_name, answer) => {
  mockTeam = team(true); mockStripe = answer;
  const ready = await open();
  expect([line(ready), mockAsked.includes('/coach/connect/status')]).toEqual([null, false]);
  await ready.unmount();
  mockTeam = team(false);
  const view = await open();
  await away(); mockTeam = team(true); await back();
  expect(line(view)).toBeNull();
});

it('the page asks what it asked in round 1, in the same order, for each answer, opened and come back to', async () => {
  const asked = async (Page: React.ComponentType) => {
    const all: string[][] = [];
    for (const [, answer] of CASES) {
      mockAsked.length = 0; mockStripe = answer;
      const view = await open(Page); await away(); await back(); all.push([...mockAsked]); await view.unmount();
    }
    return all;
  };
  const before = await asked(RoundOne);
  expect(await asked(Here)).toEqual(before);
});

it('NOSIGNAL: details sent on Get paid, then Back without a signal: nobody is asked to connect Stripe on the old answer', async () => {
  mockStripe = CASES[2][1];
  const view = await open();
  expect(line(view)).toEqual(ASK);
  await away();
  mockTeam = failed; mockStripe = failed; // the first of the two reads fails already
  await back();
  expect(line(view)).toEqual(KNOWN);
});
