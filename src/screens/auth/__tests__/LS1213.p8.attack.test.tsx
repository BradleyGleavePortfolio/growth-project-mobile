jest.mock('../RoleSelectionScreen', () => jest.requireActual('../RoleSelectionScreenLSp8'));
/**
 * LS round 1 on growth-project-mobile#1213 (PAID-CODE-ONCE-M): attack cases on the real page, the real saved join and
 * the real user cache. Cases marked STUCK show a phone read or save that never answers.
 */
import React from 'react';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

const mockMe = jest.fn();
const mockPolicy = jest.fn();
const mockSelectRole = jest.fn();
const mockAttach = jest.fn();
jest.mock('../../../services/api', () => ({
  authApi: {
    me: () => mockMe(),
    getSignupPolicy: () => mockPolicy(),
    selectRole: (...a: unknown[]) => mockSelectRole(...a),
    attachInviteCode: (...a: unknown[]) => mockAttach(...a),
    getInvitePreview: jest.fn(async () => ({ data: { valid: true } })),
  },
}));
const mockEmit = jest.fn();
jest.mock('../../../utils/authEvents', () => ({ authEvents: { emit: () => mockEmit() } }));
jest.mock('../../../services/queryClient', () => ({ purgePersistedQueryCacheForAllUsers: jest.fn(async () => undefined) }));
const mockCapture = jest.fn();
jest.mock('../../../services/sentry', () => ({ captureError: (...a: unknown[]) => mockCapture(...a) }));
jest.mock('../../../lib/startupTimebox', () => ({ ...jest.requireActual('../../../lib/startupTimebox'), STARTUP_STEP_TIMEOUT_MS: 700 }));
const mockFormDrawn = jest.fn();
jest.mock('../../../components/invite/PasteInviteCodeButton', () => {
  const { createElement } = jest.requireActual('react');
  const Real = jest.requireActual('../../../components/invite/PasteInviteCodeButton').default;
  return { __esModule: true, default: (props: object) => { mockFormDrawn(); return createElement(Real, props); } };
});

import { loadCoachSharingNotice } from '../../../lib/coachSharingNotice';
import { keepJoinPick, presentJoinFrom, readPendingJoin } from '../../../lib/joinPackage';
import { markRoleSelectionPending } from '../../../lib/roleSelectionGate';
import { __resetSignupPolicyCacheForTests } from '../../../lib/signupPolicy';
import { SIGNUP_ROLE_NOTICE_KEY } from '../../../lib/signupRoleNotice';
import * as userCache from '../../../lib/userCache';
import RoleSelectionScreen from '../RoleSelectionScreen';

const { clearUserCache, setUserCache } = userCache;
const ADA = { id: 'client-A', email: 'ada.mail.test', role: 'student' as const, name: 'Ada Quill' };
const BEN = { id: 'client-B', email: 'ben.mail.test', role: 'student' as const, name: 'Ben Quill' };
const SAVED = 'pending_join_package.v1';
const PKG = {
  id: 'pkg-1', name: 'Strength coaching', amount_cents: 4900, currency: 'usd', billing_type: 'recurring', interval: 'month',
  interval_count: 1, recurring_amount_cents: null, recurring_interval: null, recurring_interval_count: null, trial_days: 0, is_free: false,
};
const PAID = { status: 'checkout_required', grant_mode: 'none', package: PKG, coach: { id: 'coach-1', first_name: 'Sam' }, code: 'GP-TEST1' };
const emailAnswer = (id: string) => ({ message: 'x', requires_verification: true, user_id: id, email: 'e', role: 'student', invite_attached: false, invite_join: PAID });
const googleAnswer = (u: { id: string }) => ({ access_token: 't', is_new_user: true, invite_attached: false, invite_join: PAID, user: { ...u, coach_id: null, profile: null } });
const wait = (ms: number) => act(async () => { await new Promise((done) => setTimeout(done, ms)); });
const page = (params?: object) =>
  render(<RoleSelectionScreen navigation={{ navigate: jest.fn() } as never} route={{ key: 'k', name: 'RoleSelection', params } as never} />);
/** What the real helpers leave on the phone after a sign-in. */
const emailIn = async (u: typeof ADA) => { await setUserCache({ ...u }); await markRoleSelectionPending(u.id); };
const providerIn = async (u: typeof ADA) => { await clearUserCache(); await AsyncStorage.setItem('user_data', JSON.stringify(u)); await markRoleSelectionPending(u.id); };
const gate = async () => [await AsyncStorage.getItem('needs_role_selection'), await AsyncStorage.getItem('needs_role_selection_owner')];

let logs: unknown[][];
beforeEach(async () => {
  jest.restoreAllMocks();
  [mockMe, mockPolicy, mockSelectRole, mockAttach, mockEmit, mockFormDrawn, mockCapture].forEach((m) => m.mockReset());
  __resetSignupPolicyCacheForTests();
  await clearUserCache();
  await AsyncStorage.clear();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  mockMe.mockResolvedValue({ data: { ...ADA, profile: null } });
  mockPolicy.mockResolvedValue({ data: { invite_code_required: false, providers: ['email'] } });
  mockSelectRole.mockResolvedValue({ data: { role: 'student' } });
  await loadCoachSharingNotice();
  mockPolicy.mockClear();
  logs = [];
  for (const level of ['log', 'info', 'warn', 'error'] as const) jest.spyOn(console, level).mockImplementation((...a) => void logs.push(a));
  await emailIn(ADA);
});

/** The storage call for this key never answers; all others do. */
function never(call: 'getItem' | 'setItem' | 'removeItem', key: string) {
  const real = AsyncStorage[call] as (...a: unknown[]) => Promise<unknown>;
  jest.spyOn(AsyncStorage, call).mockImplementation(((k: string, ...rest: unknown[]) =>
    k === key ? new Promise(() => undefined) : real(k, ...rest)) as never);
}

describe.skip('STUCK: a phone read or save that never answers leaves nobody on a wheel without an end', () => {
  it('the read of the stored notice', async () => {
    never('getItem', SIGNUP_ROLE_NOTICE_KEY);
    const view = await page();
    await wait(1100);
    expect(view.queryByTestId('role-continue')).toBeTruthy();
  });
  it('the save of the paid join', async () => {
    never('setItem', SAVED);
    presentJoinFrom(emailAnswer(ADA.id));
    const view = await page();
    await wait(1100);
    expect(view.queryByTestId('role-continue')).toBeTruthy();
  });
  it('the read of the saved join', async () => {
    presentJoinFrom(emailAnswer(ADA.id));
    never('getItem', SAVED);
    const view = await page();
    await wait(1100);
    expect(view.queryByTestId('role-continue')).toBeTruthy();
  });
});

describe('the page closed', () => {
  it('while its reads run: nobody is let through and the gate stays', async () => {
    presentJoinFrom(emailAnswer(ADA.id));
    await wait(5);
    const real = AsyncStorage.getItem;
    let land: () => void = () => undefined;
    jest.spyOn(AsyncStorage, 'getItem').mockImplementation((k: string) =>
      k === SAVED ? new Promise((done) => { land = () => void real(k).then(done); }) : real(k));
    const view = await page();
    await wait(20);
    await view.unmount();
    land();
    await wait(30);
    expect(mockEmit).not.toHaveBeenCalled();
    expect(await gate()).toEqual(['true', 'client-A']);
  });
  it('while the step is finished: once into the app, the gate and its owner gone, and nothing asked later', async () => {
    let answer: (v: unknown) => void = () => undefined;
    mockMe.mockReturnValue(new Promise((done) => { answer = done; }));
    presentJoinFrom(emailAnswer(ADA.id));
    const view = await page();
    await waitFor(() => expect(mockMe).toHaveBeenCalledTimes(1));
    await view.unmount();
    answer({ data: { ...ADA, profile: null } });
    await wait(900);
    expect(mockEmit).toHaveBeenCalledTimes(1);
    expect(await gate()).toEqual([null, null]);
    expect(mockPolicy).not.toHaveBeenCalled();
  });
  it('right after the app was told to open: the late timer asks nothing', async () => {
    presentJoinFrom(emailAnswer(ADA.id));
    const view = await page();
    await waitFor(() => expect(mockEmit).toHaveBeenCalledTimes(1));
    await view.unmount();
    await wait(900);
    expect(mockEmit).toHaveBeenCalledTimes(1);
    expect(mockPolicy).not.toHaveBeenCalled();
  });
});

describe('the notice and the keep button', () => {
  it('a notice whose Continue fails once: the next tap goes on', async () => {
    await AsyncStorage.setItem(SIGNUP_ROLE_NOTICE_KEY, 'existing_account');
    presentJoinFrom(googleAnswer(ADA));
    const real = AsyncStorage.removeItem;
    let refused = 0;
    jest.spyOn(AsyncStorage, 'removeItem').mockImplementation((k: string) =>
      k === 'needs_role_selection' && refused++ === 0 ? Promise.reject(new Error('disk full')) : real(k));
    const view = await page();
    await fireEvent.press(await view.findByTestId('signup-role-notice-acknowledge'));
    await wait(30);
    expect(mockEmit).not.toHaveBeenCalled();
    expect(await AsyncStorage.getItem(SIGNUP_ROLE_NOTICE_KEY)).toBe('existing_account');
    await fireEvent.press(view.getByTestId('signup-role-notice-acknowledge'));
    await waitFor(() => expect(mockEmit).toHaveBeenCalledTimes(1));
    expect(await gate()).toEqual([null, null]);
  });
  it('a refused code with a coach already there: the form at once, Keep my current coach once for two taps', async () => {
    await setUserCache({ ...ADA, coach_id: 'coach-9' });
    presentJoinFrom(emailAnswer(ADA.id));
    const view = await page({ inviteAttachError: 'already_attached_to_different_coach', inviteCode: 'GP-B' });
    expect(view.getByTestId('invite-attach-retry-banner')).toBeTruthy();
    const keep = await view.findByTestId('role-keep-current-coach');
    expect(mockEmit).not.toHaveBeenCalled();
    let answer: (v: unknown) => void = () => undefined;
    mockMe.mockReturnValue(new Promise((done) => { answer = done; }));
    await fireEvent.press(keep);
    await fireEvent.press(keep);
    answer({ data: { ...ADA, profile: null } });
    await wait(30);
    expect(mockEmit).toHaveBeenCalledTimes(1);
    expect(mockMe).toHaveBeenCalledTimes(1);
  });
  it('a refused code: the form stands though a read of the phone never answers', async () => {
    never('getItem', SIGNUP_ROLE_NOTICE_KEY);
    const view = await page({ inviteAttachError: 'expired', inviteCode: 'GP-OLD1' });
    expect(view.getByTestId('role-continue')).toBeTruthy();
  });
  it('a notice and no code: the form with the notice on it, never passed over', async () => {
    await AsyncStorage.setItem(SIGNUP_ROLE_NOTICE_KEY, 'new_account_from_sign_in');
    presentJoinFrom(emailAnswer(BEN.id));
    const view = await page();
    expect(await view.findByTestId('role-continue')).toBeTruthy();
    expect(view.getByTestId('signup-role-notice')).toBeTruthy();
    expect(mockEmit).not.toHaveBeenCalled();
  });
});

describe('two people on one phone, no sign-out between them', () => {
  const form = async () => {
    const view = await page();
    expect(await view.findByText('Pair with your coach')).toBeTruthy();
    await wait(30);
    expect(mockEmit).not.toHaveBeenCalled();
    await view.unmount();
  };
  it('email with a paid code, then another person with Google and no code: the form', async () => {
    presentJoinFrom(emailAnswer(ADA.id));
    await providerIn(BEN);
    await form();
  });
  it('Google with a paid code, then another person by email and no code: the form; the first one again: on', async () => {
    await providerIn(ADA);
    presentJoinFrom(googleAnswer(ADA));
    await emailIn(BEN);
    await form();
    await providerIn(ADA);
    mockFormDrawn.mockClear();
    await page();
    await waitFor(() => expect(mockEmit).toHaveBeenCalledTimes(1));
    expect(mockFormDrawn).not.toHaveBeenCalled();
  });
  it('both with a paid code: the last join is the last person\'s, the first one gets the form', async () => {
    presentJoinFrom(emailAnswer(ADA.id));
    presentJoinFrom(googleAnswer(BEN));
    await form(); // ADA is signed in
    await providerIn(BEN);
    await page();
    await waitFor(() => expect(mockEmit).toHaveBeenCalledTimes(1));
  });
  it('an id that only looks alike does not count', async () => {
    presentJoinFrom(emailAnswer('client-A2'));
    await form();
    presentJoinFrom(emailAnswer('Client-A'));
    await form();
    presentJoinFrom({ ...googleAnswer(ADA), user_id: '', user: { id: '' } });
    await form();
  });
});

it('the readers of the saved join get what they got: no account in it, and a pick stays a paid join', async () => {
  const other = { ...PKG, id: 'pkg-2', name: 'Nutrition' };
  const three = { ...PAID, options: [PKG, other] };
  presentJoinFrom({ ...emailAnswer(ADA.id), invite_join: three });
  await wait(5);
  expect(await readPendingJoin()).toEqual(three);
  keepJoinPick(three as never, 'pkg-2');
  await wait(5);
  expect(await readPendingJoin()).toEqual({ ...three, package: other });
});

it('requests, no code: one read of the rules; Continue one select-role and one account read (as main)', async () => {
  const view = await page();
  await fireEvent.press(await view.findByTestId('role-continue'));
  await waitFor(() => expect(mockEmit).toHaveBeenCalledTimes(1));
  expect([mockPolicy, mockSelectRole, mockMe, mockAttach].map((m) => m.mock.calls.length)).toEqual([1, 1, 1, 0]);
});

it('the rules ask for a code and there is none: Continue is refused on the form', async () => {
  mockPolicy.mockResolvedValue({ data: { invite_code_required: true, providers: ['email'] } });
  const view = await page();
  await view.findByText('Enter the invite code your coach shared. This connects you to their roster.');
  await fireEvent.press(view.getByTestId('role-continue'));
  expect(view.getByText('Enter the invite code your coach shared.')).toBeTruthy();
  expect(mockSelectRole).not.toHaveBeenCalled();
});

it('the user cache cannot be read: the form', async () => {
  const real = userCache.readUserCache;
  const spy = jest.spyOn(userCache, 'readUserCache').mockRejectedValueOnce(new Error('broken'));
  const view = await page();
  expect(await view.findByTestId('role-continue')).toBeTruthy();
  spy.mockImplementation(real);
});

it('no code, id, name or address in a log line or a report on any failing way', async () => {
  const realSet = AsyncStorage.setItem;
  const realGet = AsyncStorage.getItem;
  const realRemove = AsyncStorage.removeItem;
  const set = jest.spyOn(AsyncStorage, 'setItem').mockImplementation((k: string, v: string) => (k === SAVED ? Promise.reject(new Error('disk full')) : realSet(k, v)));
  presentJoinFrom(emailAnswer(ADA.id));
  await (await page()).findByTestId('role-continue');
  set.mockImplementation(realSet as never);
  presentJoinFrom(emailAnswer(ADA.id));
  await wait(5);
  const get = jest.spyOn(AsyncStorage, 'getItem').mockImplementation((k: string) => (k === SAVED ? Promise.reject(new Error('disk full')) : realGet(k)));
  await (await page()).findAllByTestId('role-continue');
  get.mockImplementation(realGet as never);
  jest.spyOn(AsyncStorage, 'removeItem').mockImplementation((k: string) => (k === 'needs_role_selection' ? Promise.reject(new Error('disk full')) : realRemove(k)));
  await (await page()).findAllByTestId('role-continue');
  const said = JSON.stringify([logs, mockCapture.mock.calls], (_k, v) => (v instanceof Error ? `${v.name}: ${v.message}` : v));
  expect(logs.length).toBeGreaterThan(0);
  for (const secret of ['client-A', 'GP-TEST1', 'Ada', 'Quill', 'ada.mail', 'Sam', 'coach-1']) expect(said).not.toContain(secret);
});
