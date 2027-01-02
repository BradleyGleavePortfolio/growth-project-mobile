/**
 * TWO-STEP-M: a coach turns two-step sign-in on and off. The pages, the row, the request code and the session store are
 * the real ones; the network is a stand-in. EVERY KEY, CODE, TOKEN AND ADDRESS HERE IS MADE UP.
 */
import React from 'react';
import { Linking, Platform, Text } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { createNavigationContainerRef, NavigationContainer, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import axios, { AxiosError, type AxiosAdapter } from 'axios';

jest.mock('../../../../services/realtime', () => ({ refreshRealtimeAuth: jest.fn() }));
const mockCopied = jest.fn(async (_: string) => true);
jest.mock('expo-clipboard', () => ({ setStringAsync: (s: string) => mockCopied(s) }));

import api, { __resetRefreshStateForTests, __setRefreshSessionForTests, __setSignOutForTests } from '../../../../services/api';
import { useTwoStep } from '../../../../services/secondStep/useTwoStep';
import { ProfileSection } from '../ProfileSection';
import { TwoStepRow } from '../TwoStepRow';
import TwoStepSetupScreen from '../../TwoStepSetupScreen';

const keychain = (jest.requireMock('expo-secure-store') as { __store: Map<string, string> }).__store;
const KEY = 'EXAMPLEKEYEXAMPLEKEYEXAMPLEKEYEX';
const LINK = `otpauth://totp/TGP%20Fitness:alex@example.com?secret=${KEY}&issuer=TGP%20Fitness`;
type Factor = { id: string; factor_type: string; status: string };
type Fate = 'ok' | 'lost' | 'wrong' | 'late';
/** The provider and the server, as they stand. `late`: done there, and the answer lost on the way. */
let there: { factors: Factor[]; on: boolean; route: boolean; passed: boolean; switchedOn: boolean };
let fate: { user: Fate[]; verify: Fate[]; settle: Fate[]; remove: Fate[] };
let sent: string[];
const network: AxiosAdapter = async (config) => {
  const path = `${(config.method ?? 'get').toUpperCase()} ${(config.url ?? '').replace(/^https?:\/\/[^/]+/, '')}`;
  sent.push(path);
  const auth = String(config.headers.Authorization);
  const say = (status: number, data: unknown) => {
    const response = { data, status, statusText: '', headers: {}, config };
    if (status >= 400) throw new AxiosError('refused', 'ERR_BAD_REQUEST', config, {}, response);
    return response;
  };
  const lost = () => { throw new AxiosError('Network Error', 'ERR_NETWORK', config); };
  if (path === 'GET /auth/second-step') return there.route ? say(200, { available: there.switchedOn, on: there.on }) : say(404, { message: 'Cannot GET /auth/second-step' });
  if (path === 'POST /auth/second-step') {
    if (fate.settle.shift() === 'lost') return lost();
    const verified = there.factors.some((f) => f.status === 'verified');
    if (verified && auth !== 'Bearer made-up-passed') return say(409, { statusCode: 409, code: 'SECOND_STEP_CODE_NEEDED' });
    there.on = verified;
    return say(200, { available: true, on: verified });
  }
  if (path.endsWith('/v1/user')) return fate.user.shift() === 'lost' ? lost() : say(200, { id: 'coach-1', factors: there.factors });
  if (path.startsWith('DELETE')) {
    const how = fate.remove.shift();
    if (how === 'lost') return lost();
    there.factors = there.factors.filter((f) => !path.endsWith(f.id));
    return how === 'late' ? lost() : say(200, {});
  }
  if (path.endsWith('/v1/factors')) {
    there.factors = [...there.factors, { id: 'new-one', factor_type: 'totp', status: 'unverified' }];
    return say(200, { id: 'new-one', totp: { secret: KEY, uri: LINK } });
  }
  if (path.endsWith('/challenge')) return say(200, { id: 'question-1' });
  if (path.endsWith('/verify')) {
    const how = fate.verify.shift() ?? 'ok';
    if (how === 'lost') return lost();
    if (how === 'wrong') return say(422, { error_code: 'mfa_verification_failed' });
    there.factors = there.factors.map((f) => ({ ...f, status: 'verified' }));
    return how === 'late' ? lost() : say(200, { access_token: 'made-up-passed', refresh_token: 'made-up-passed-r' });
  }
  return say(404, {});
};
const renewal = jest.fn();
const signOut = jest.fn(async () => undefined);
let openURL: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  __resetRefreshStateForTests();
  __setRefreshSessionForTests(renewal);
  __setSignOutForTests(signOut);
  api.defaults.adapter = network;
  axios.defaults.adapter = network;
  keychain.clear();
  keychain.set('supabase_token', 'made-up-first');
  keychain.set('supabase_refresh_token', 'made-up-first-r');
  sent = [];
  there = { factors: [], on: false, route: true, passed: false, switchedOn: true };
  fate = { user: [], verify: [], settle: [], remove: [] };
  openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never);
});

const Stack = createNativeStackNavigator<ParamListBase>();
function Settings({ navigation }: { navigation: NavigationProp<ParamListBase> }) {
  const state = useTwoStep(navigation);
  return (
    <ProfileSection name="Alex Morgan" email="alex@example.com" onOpenBio={() => undefined} onOpenPassword={() => undefined}>
      {state ? <TwoStepRow state={state} onTurnOn={() => navigation.navigate('TwoStepSetup')} /> : <Text>no row</Text>}
    </ProfileSection>
  );
}
async function settings() {
  const nav = createNavigationContainerRef<ParamListBase>();
  const ui = await render(
    <NavigationContainer ref={nav}>
      <Stack.Navigator><Stack.Screen name="SettingsHome" component={Settings as never} /><Stack.Screen name="TwoStepSetup" component={TwoStepSetupScreen} /></Stack.Navigator>
    </NavigationContainer>,
  );
  const press = (id: string) => act(async () => { await fireEvent.press(ui.getByTestId(id)); });
  const row = (word: string) => waitFor(() => expect(ui.getByTestId('settings-two-step').props.accessibilityLabel).toBe(`Two\u2011step sign\u2011in, ${word}`));
  const digits = (code: string) => act(async () => { await fireEvent.changeText(ui.getByTestId('six-digits'), code); });
  const open = async () => { await row('Off'); await press('settings-two-step'); };
  return { ui, nav, press, row, digits, open };
}
const toDigits = async () => {
  const page = await settings();
  await page.open();
  await waitFor(() => expect(page.ui.getByTestId('two-step-key-words')).toBeTruthy());
  await page.press('two-step-written');
  await page.press('two-step-open');
  await waitFor(() => expect(page.ui.getByText('Enter the code')).toBeTruthy());
  return page;
};
const QUIET = 'No answer yet. Check your connection, then tap again.';

it('the live server of today has no such route: no row', async () => {
  there.route = false;
  const { ui } = await settings();
  await waitFor(() => expect(sent).toEqual(['GET /auth/second-step']));
  expect(ui.queryByTestId('settings-two-step')).toBeNull();
});

it.each([false, true])('a server that has it switched off (on: %s): no row, and nothing else is asked', async (on) => {
  Object.assign(there, { switchedOn: false, on });
  const { ui } = await settings();
  await waitFor(() => expect(sent).toEqual(['GET /auth/second-step']));
  await act(async () => undefined);
  expect(ui.queryByTestId('settings-two-step')).toBeNull();
  expect(ui.getByText('no row')).toBeTruthy();
  expect(sent).toHaveLength(1);
});

it('on: the button waits for the tick, the key goes to the app, the right code turns it on and this phone stays signed in', async () => {
  const page = await settings();
  await page.open();
  await waitFor(() => expect(page.ui.getByTestId('two-step-key-words')).toBeTruthy());
  await page.press('two-step-open');
  expect(openURL).not.toHaveBeenCalled();
  await page.press('two-step-copy');
  expect(mockCopied).toHaveBeenCalledWith(KEY);
  await waitFor(() => expect(page.ui.getByText('Copied')).toBeTruthy());
  await page.press('two-step-written');
  await page.press('two-step-open');
  expect(openURL).toHaveBeenCalledWith(Platform.OS === 'ios' ? LINK.replace('otpauth:', 'apple-otpauth:') : LINK);
  expect(JSON.stringify(page.nav.getRootState())).not.toContain(KEY);
  await page.digits('482915');
  await page.press('two-step-turn-on');
  await page.row('On');
  expect([keychain.get('supabase_token'), keychain.get('supabase_refresh_token')]).toEqual(['made-up-passed', 'made-up-passed-r']);
  expect(signOut).not.toHaveBeenCalled();
});

it('the answer to the right code is lost twice: the same tap goes on, without a renewal that would end the session', async () => {
  fate.verify = ['late', 'lost'];
  const page = await toDigits();
  await page.digits('482915');
  await page.press('two-step-turn-on');
  await waitFor(() => expect(page.ui.getByText(QUIET)).toBeTruthy());
  await page.press('two-step-turn-on');
  await page.row('On');
  expect(renewal).not.toHaveBeenCalled();
  expect(keychain.get('supabase_token')).toBe('made-up-passed');
});

it('the server did not hear of it: the tap asks the server alone; a page left there finishes when it opens again', async () => {
  fate.settle = ['lost', 'lost'];
  const page = await toDigits();
  await page.digits('482915');
  await page.press('two-step-turn-on');
  await waitFor(() => expect(page.ui.getByText(QUIET)).toBeTruthy());
  await page.press('two-step-turn-on');
  await waitFor(() => expect(page.ui.getByText(QUIET)).toBeTruthy());
  expect(sent.filter((p) => p.endsWith('/verify'))).toHaveLength(1);
  await act(async () => { page.nav.goBack(); });
  await page.open();
  await page.row('On');
  expect(sent.filter((p) => p.endsWith('/v1/factors'))).toHaveLength(1);
});

it('begun and left: it starts again with a new key, and the old one is taken away', async () => {
  there.factors = [{ id: 'old-one', factor_type: 'totp', status: 'unverified' }];
  fate.user = ['lost'];
  const page = await settings();
  await page.open();
  await waitFor(() => expect(page.ui.getByText('Your key did not load. Check your connection, then try again.')).toBeTruthy());
  await page.press('two-step-retry');
  await waitFor(() => expect(page.ui.getByTestId('two-step-key-words')).toBeTruthy());
  expect(there.factors.map((f) => f.id)).toEqual(['new-one']);
});

it('no app for codes on the phone: it says so and stays; a wrong code leaves it off', async () => {
  openURL.mockRejectedValue(new Error('no app'));
  fate.verify = ['wrong'];
  const page = await settings();
  await page.open();
  await waitFor(() => expect(page.ui.getByTestId('two-step-key-words')).toBeTruthy());
  await page.press('two-step-written');
  await page.press('two-step-open');
  await waitFor(() => expect(page.ui.getByTestId('two-step-no-app')).toBeTruthy());
  await page.press('two-step-added');
  await page.digits('111111');
  await page.press('two-step-turn-on');
  await waitFor(() => expect(page.ui.getByText('That code did not work.')).toBeTruthy());
  expect(there.on).toBe(false);
  expect(keychain.get('supabase_token')).toBe('made-up-first');
});

it('off: the key goes at the provider and then the server looks; a lost answer is made good by a second tap', async () => {
  keychain.set('supabase_token', 'made-up-passed');
  there.factors = [{ id: 'f1', factor_type: 'totp', status: 'verified' }];
  there.on = true;
  fate.remove = ['late'];
  const page = await settings();
  await page.row('On');
  await page.press('settings-two-step');
  const off = () => act(async () => { await fireEvent.press(page.ui.getByLabelText('Turn off two-step sign-in')); });
  await off();
  await waitFor(() => expect(page.ui.getByText(QUIET)).toBeTruthy());
  await off();
  await page.row('Off');
  expect(renewal).not.toHaveBeenCalled();
});
