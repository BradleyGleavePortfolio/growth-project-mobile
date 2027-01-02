/**
 * TWO-STEP-M: a coach with two-step sign-in signs in, on the drawn pages. The sign-in pages, their navigator, the page
 * for the six digits, the request code and the Apple and Google helpers are the real ones; the network, the phone's
 * sign-in windows and the keychain are stand-ins. EVERY TOKEN, CODE AND NAME HERE IS MADE UP.
 */
import React from 'react';
import { Alert, BackHandler } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { createNavigationContainerRef, NavigationContainer, type ParamListBase } from '@react-navigation/native';
import axios, { AxiosError, type AxiosAdapter } from 'axios';

const mockCrash = jest.fn();
jest.mock('../../../services/sentry', () => ({ captureError: (...a: unknown[]) => mockCrash(...a), setSentryUser: jest.fn() }));
jest.mock('../../../lib/analytics', () => ({ identify: jest.fn(), track: jest.fn(), reset: jest.fn() }));
jest.mock('../../../services/support/crisp.service', () => ({ openSupportChat: jest.fn(async () => 'shown'), resetCrispIdentity: jest.fn() }));
jest.mock('expo-auth-session', () => ({ makeRedirectUri: () => 'tgp://auth/callback' }));
jest.mock('expo-web-browser', () => ({
  maybeCompleteAuthSession: jest.fn(),
  openAuthSessionAsync: jest.fn(async () => ({ type: 'success', url: 'tgp://auth/callback#access_token=made-up-first&refresh_token=made-up-first-r' })),
}));
const mockNewPassword = jest.fn(async (_: unknown) => ({ error: null }));
const mockSession = jest.fn();
jest.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: {
      setSession: async (pair: unknown) => {
        mockSession(pair);
        return { data: { user: { id: 'coach-1', email: 'alex@example.com', factors: [{ id: 'f1', factor_type: 'totp', status: 'verified' }] }, session: null }, error: null };
      },
      updateUser: (change: unknown) => mockNewPassword(change),
      signOut: async () => undefined,
    },
  }),
}));
jest.mock('expo-apple-authentication', () => ({
  AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
  signInAsync: jest.fn(async () => ({ identityToken: 'made-up-apple', user: 'apple-person' })),
  isAvailableAsync: jest.fn(async () => true),
}));
jest.mock('../../../components/AppleSignInButton', () => {
  const { Text } = jest.requireActual('react-native');
  return { __esModule: true, default: ({ onPress }: { onPress: () => void }) => <Text testID="apple-button" onPress={() => { onPress(); }}>Apple</Text> };
});

import AuthNavigator from '../../../navigation/AuthNavigator';
import { __setSupabaseForTests } from '../ResetPasswordScreen';
import api, { __resetRefreshStateForTests } from '../../../services/api';
import { __resetSignupPolicyCacheForTests } from '../../../lib/signupPolicy';
import { authEvents } from '../../../utils/authEvents';
import { featureFlags } from '../../../config/featureFlags';

jest.replaceProperty(featureFlags, 'firstRunV2', true);
const keychain = (jest.requireMock('expo-secure-store') as { __store: Map<string, string> }).__store;
const FIRST = { second_step_required: true, access_token: 'made-up-first', refresh_token: 'made-up-first-r' };
const COACH = { id: 'coach-1', email: 'alex@example.com', name: 'Alex Morgan', role: 'coach', coach_id: null, profile: null };

type Sent = { path: string; auth?: unknown; step?: unknown; body: Record<string, unknown> };
let sent: Sent[];
let wire: { verify: ('ok' | 'wrong' | 'busy' | 'lost')[]; me: ('ok' | 'lost')[]; stored?: () => string | undefined };
const network: AxiosAdapter = async (config) => {
  const path = (config.url ?? '').replace(/^https?:\/\/[^/]+/, '');
  const body = typeof config.data === 'string' ? JSON.parse(config.data) : {};
  sent.push({ path, auth: config.headers.Authorization, step: config.headers['X-Second-Step'], body });
  // Nothing of a sign-in that is not through stands in the keychain, whatever is asked meanwhile.
  expect(keychain.get('supabase_token')).toBeUndefined();
  const say = (status: number, data: unknown) => {
    const response = { data, status, statusText: '', headers: {}, config };
    if (status >= 400) throw new AxiosError(`Request failed with status code ${status}`, 'ERR_BAD_REQUEST', config, {}, response);
    return response;
  };
  const lost = () => { throw new AxiosError('Network Error', 'ERR_NETWORK', config); };
  if (path === '/auth/login' || path === '/auth/apple') return say(200, FIRST);
  if (path === '/auth/google') return say(200, { second_step_required: true, access_token: 'made-up-first' });
  if (path === '/auth/signup-policy') return say(200, { invite_code_required: false, providers: ['email', 'google', 'apple'], role_choice: false });
  if (path === '/auth/me') return wire.me.shift() === 'lost' ? lost() : say(200, { ...COACH, subscription_tier: null });
  if (path.endsWith('/auth/v1/user')) return say(200, { id: 'coach-1', factors: [{ id: 'f1', factor_type: 'totp', status: 'verified' }] });
  if (path.endsWith('/challenge')) return say(200, { id: 'question-1' });
  if (path.endsWith('/verify')) {
    const how = wire.verify.shift() ?? 'ok';
    if (how === 'lost') return lost();
    if (how === 'wrong') return say(422, { code: 422, error_code: 'mfa_verification_failed', msg: 'Invalid TOTP code entered' });
    if (how === 'busy') return say(429, { code: 429, error_code: 'over_request_rate_limit', msg: 'raw' });
    return say(200, { access_token: 'made-up-passed', refresh_token: 'made-up-passed-r' });
  }
  return say(404, {});
};

const entered = jest.fn();
authEvents.onAuthChange(entered);
let alert: jest.SpyInstance;
beforeEach(async () => {
  jest.clearAllMocks();
  __resetRefreshStateForTests();
  __resetSignupPolicyCacheForTests();
  await AsyncStorage.clear();
  keychain.clear();
  sent = [];
  wire = { verify: [], me: [] };
  api.defaults.adapter = network;
  axios.defaults.adapter = network;
  __setSupabaseForTests(async () => jest.requireMock('@supabase/supabase-js'));
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});

async function signedOutAt(route: 'Login' | 'ResetPassword', params?: object) {
  const nav = createNavigationContainerRef<ParamListBase>();
  const ui = await render(
    <NavigationContainer ref={nav} initialState={{ index: 1, routes: [{ name: 'Welcome' }, { name: route, params }] }}><AuthNavigator /></NavigationContainer>,
  );
  await waitFor(() => expect(nav.getCurrentRoute()?.name).toBe(route));
  const at = (name: string) => waitFor(() => expect(nav.getCurrentRoute()?.name).toBe(name));
  const press = (id: string) => act(async () => { await fireEvent.press(ui.getByTestId(id)); });
  const digits = async (code: string) => {
    await act(async () => { await fireEvent.changeText(ui.getByTestId('six-digits'), code); });
    await press('second-step-submit');
  };
  return { ui, at, press, digits };
}
const byEmail = async () => {
  const page = await signedOutAt('Login');
  await act(async () => { await fireEvent.changeText(page.ui.getByLabelText('Email'), 'alex@example.com'); });
  await act(async () => { await fireEvent.changeText(page.ui.getByLabelText('Password'), 'Made-up-1'); });
  await page.press('login-submit');
  await page.at('SecondStep');
  return page;
};
const nobodyIn = async () => {
  expect(keychain.size).toBe(0);
  expect(await AsyncStorage.getItem('user_data')).toBeNull();
  expect(entered).not.toHaveBeenCalled();
};
const coachIn = async () => {
  await waitFor(() => expect(entered).toHaveBeenCalled());
  expect(keychain.get('supabase_token')).toBe('made-up-passed');
  expect(keychain.get('supabase_refresh_token')).toBe('made-up-passed-r');
};

describe('the three ways in', () => {
  const ways: [string, () => Promise<Awaited<ReturnType<typeof signedOutAt>>>][] = [
    ['email', byEmail],
    ['Apple', async () => { const p = await signedOutAt('Login'); await p.press('apple-button'); await p.at('SecondStep'); return p; }],
    ['Google', async () => {
      const p = await signedOutAt('Login');
      await waitFor(() => expect(p.ui.getByLabelText('Continue with Google')).toBeTruthy());
      // Not waited for: the tap's own promise ends when the digits are in.
      void fireEvent.press(p.ui.getByLabelText('Continue with Google'));
      await p.at('SecondStep');
      return p;
    }],
  ];
  it.each(ways)('%s: the session is stored only after the right code', async (_way, open) => {
    const page = await open();
    await nobodyIn();
    await page.digits('730 164');
    await coachIn();
    const way = sent.find((s) => s.step !== undefined);
    expect(way?.step).toBe('1');
    expect(sent.find((s) => s.path.endsWith('/verify'))).toMatchObject({ auth: 'Bearer made-up-first', body: { challenge_id: 'question-1', code: '730164' } });
    expect(sent.find((s) => s.path === '/auth/me')?.auth).toBe('Bearer made-up-passed');
    expect(mockCrash).not.toHaveBeenCalled();
  });
  it.each(ways)('%s: leaving the page signs nobody in and says nothing', async (_way, open) => {
    const page = await open();
    await page.press('second-step-back-back');
    await page.at('Login');
    await nobodyIn();
    expect(alert).not.toHaveBeenCalled();
    expect(page.ui.queryByTestId('login-error')).toBeNull();
    expect(mockCrash).not.toHaveBeenCalled();
  });
});

describe('what the page answers', () => {
  it('a wrong code, then too many tries, then the right one; the next digit begins a new code', async () => {
    wire.verify = ['wrong', 'busy'];
    const page = await byEmail();
    await page.digits('482915');
    await waitFor(() => expect(page.ui.getByText('That code did not work.')).toBeTruthy());
    expect(page.ui.getByText('A code lasts 30 seconds. Type the one you see now.')).toBeTruthy();
    await act(async () => { await fireEvent.changeText(page.ui.getByTestId('six-digits'), '482 9157'); });
    expect(page.ui.getByTestId('six-digits').props.value).toBe('7');
    await page.digits('730164');
    await waitFor(() => expect(page.ui.getByText('Too many tries. Wait a minute, then type a new code.')).toBeTruthy());
    await nobodyIn();
    await page.digits('730165');
    await coachIn();
  });

  it('the answer to a right code is lost once: the digits go again by themselves', async () => {
    wire.verify = ['lost'];
    const page = await byEmail();
    await page.digits('730164');
    await coachIn();
    expect(sent.filter((s) => s.path.endsWith('/verify')).map((s) => s.auth)).toEqual(['Bearer made-up-first', 'Bearer made-up-first']);
  });

  it('no signal: it says so, and the same tap goes on; digits that were right are not asked for again', async () => {
    wire.verify = ['lost', 'lost'];
    wire.me = ['lost'];
    const page = await byEmail();
    await page.digits('730164');
    const quiet = 'No answer yet. Check your connection, then tap again.';
    await waitFor(() => expect(page.ui.getByText(quiet)).toBeTruthy());
    await page.press('second-step-submit'); // the digits get through, who it is does not
    await waitFor(() => expect(sent.some((s) => s.path === '/auth/me')).toBe(true));
    await waitFor(() => expect(page.ui.getByText(quiet)).toBeTruthy());
    await nobodyIn();
    const checks = sent.filter((s) => s.path.endsWith('/verify')).length;
    await page.press('second-step-submit');
    await coachIn();
    expect(sent.filter((s) => s.path.endsWith('/verify'))).toHaveLength(checks);
  });

  it('a lost phone: three ways, and the Back of a phone leads to the digits', async () => {
    const held: (() => boolean | null | undefined)[] = [];
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_e, fn) => { held.push(fn as never); return { remove: () => undefined }; });
    const page = await byEmail();
    await page.press('second-step-help');
    expect(page.ui.getByText('Three ways back in')).toBeTruthy();
    await act(async () => { expect(held[held.length - 1]()).toBe(true); });
    expect(page.ui.getByText('Enter your code')).toBeTruthy();
    await page.press('second-step-help');
    await page.press('second-step-support');
    await page.at('SupportInbox');
    await nobodyIn();
  });
});

describe('a new password from the email link', () => {
  it('asks for the six digits first, and sets the password with the session that passed', async () => {
    const page = await signedOutAt('ResetPassword', { access_token: 'made-up-first', refresh_token: 'made-up-first-r' });
    for (const field of ['New password', 'Confirm new password']) await act(async () => { await fireEvent.changeText(page.ui.getByLabelText(field), 'Made-up-2!'); });
    await page.press('reset-submit');
    await page.at('SecondStep');
    expect(mockNewPassword).not.toHaveBeenCalled();
    await page.digits('730164');
    await waitFor(() => expect(mockNewPassword).toHaveBeenCalledWith({ password: 'Made-up-2!' }));
    expect(mockSession).toHaveBeenLastCalledWith({ access_token: 'made-up-passed', refresh_token: 'made-up-passed-r' });
    await waitFor(() => expect(page.ui.getByText('Password updated')).toBeTruthy());
    await nobodyIn();
  });
});
