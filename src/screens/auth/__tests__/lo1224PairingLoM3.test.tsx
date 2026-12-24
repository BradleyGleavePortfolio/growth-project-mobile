/**
 * SIGNED-IN-STAYS-IN-M, point 7 (AUDIT LO and LS of growth-project-mobile#1213, C1 and N1): the wheel of the pairing step
 * ends, also when a read or a save on the phone never answers; and seven breaks of that page no suite had noticed.
 * The cases are the LS lens's own (btest/LS-1213-r1). The real page, saved join and user cache; the network is a stand-in.
 */
import React from 'react';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

const mockMe = jest.fn();
const mockPolicy = jest.fn();
const mockSelectRole = jest.fn();
jest.mock('../../../services/api', () => ({
  authApi: {
    me: () => mockMe(),
    getSignupPolicy: () => mockPolicy(),
    selectRole: (...a: unknown[]) => mockSelectRole(...a),
    attachInviteCode: jest.fn(),
    getInvitePreview: jest.fn(async () => ({ data: { valid: true } })),
  },
}));
const mockEmit = jest.fn();
jest.mock('../../../utils/authEvents', () => ({ authEvents: { emit: () => mockEmit() } }));
jest.mock('../../../services/queryClient', () => ({ purgePersistedQueryCacheForAllUsers: jest.fn(async () => undefined) }));
const mockCapture = jest.fn();
jest.mock('../../../services/sentry', () => ({ captureError: (...a: unknown[]) => mockCapture(...a) }));
// How long the wheel may stand: 8 s on a phone, 700 ms here.
jest.mock('../../../lib/startupTimebox', () => ({ ...jest.requireActual('../../../lib/startupTimebox'), STARTUP_STEP_TIMEOUT_MS: 700 }));

import { loadCoachSharingNotice } from '../../../lib/coachSharingNotice';
import { presentJoinFrom } from '../../../lib/joinPackage';
import { markRoleSelectionPending } from '../../../lib/roleSelectionGate';
import { __resetSignupPolicyCacheForTests } from '../../../lib/signupPolicy';
import { SIGNUP_ROLE_NOTICE_KEY } from '../../../lib/signupRoleNotice';
import * as userCache from '../../../lib/userCache';
import RoleSelectionScreen from '../RoleSelectionScreenLoM3';

const ADA = { id: 'client-A', email: 'ada.mail.test', role: 'student' as const, name: 'Ada Quill' };
const SAVED = 'pending_join_package.v1';
const PAID = {
  status: 'checkout_required',
  grant_mode: 'none',
  package: {
    id: 'pkg-1', name: 'Strength coaching', amount_cents: 4900, currency: 'usd', billing_type: 'recurring', interval: 'month',
    interval_count: 1, recurring_amount_cents: null, recurring_interval: null, recurring_interval_count: null, trial_days: 0, is_free: false,
  },
  coach: { id: 'coach-1', first_name: 'Sam' },
  code: 'GP-TEST1',
};
/** What a sign-up with a paid code answers: the join and whose it is. */
const paidJoin = () => presentJoinFrom({ requires_verification: true, user_id: ADA.id, invite_attached: false, invite_join: PAID });
const wait = (ms: number) => act(async () => { await new Promise((done) => setTimeout(done, ms)); });
const page = (params?: object) =>
  render(<RoleSelectionScreen navigation={{ navigate: jest.fn() } as never} route={{ key: 'k', name: 'RoleSelection', params } as never} />);
const gate = async () => [await AsyncStorage.getItem('needs_role_selection'), await AsyncStorage.getItem('needs_role_selection_owner')];
/** The storage call for this key never answers; all others do. */
function never(call: 'getItem' | 'setItem' | 'removeItem', key: string) {
  const real = AsyncStorage[call] as (...a: unknown[]) => Promise<unknown>;
  jest.spyOn(AsyncStorage, call).mockImplementation(((k: string, ...rest: unknown[]) =>
    k === key ? new Promise(() => undefined) : real(k, ...rest)) as never);
}

let logs: unknown[][];
beforeEach(async () => {
  jest.restoreAllMocks();
  [mockMe, mockPolicy, mockSelectRole, mockEmit, mockCapture].forEach((m) => m.mockReset());
  __resetSignupPolicyCacheForTests();
  await userCache.clearUserCache();
  await AsyncStorage.clear();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  mockMe.mockResolvedValue({ data: { ...ADA, profile: null } });
  mockPolicy.mockResolvedValue({ data: { invite_code_required: false, providers: ['email'] } });
  mockSelectRole.mockResolvedValue({ data: { role: 'student' } });
  await loadCoachSharingNotice();
  mockPolicy.mockClear();
  logs = [];
  for (const level of ['log', 'info', 'warn', 'error'] as const) jest.spyOn(console, level).mockImplementation((...a) => void logs.push(a));
  await userCache.setUserCache({ ...ADA });
  await markRoleSelectionPending(ADA.id);
});

/** The storage call for this key answers after a while; all others at once. */
function late(call: 'getItem' | 'setItem' | 'removeItem', key: string, ms: number) {
  const real = AsyncStorage[call] as (...a: unknown[]) => Promise<unknown>;
  jest.spyOn(AsyncStorage, call).mockImplementation(((k: string, ...rest: unknown[]) =>
    k === key ? new Promise((done) => setTimeout(done, ms)).then(() => real(k, ...rest)) : real(k, ...rest)) as never);
}

describe('LO: a slow phone, not a dead one', () => {
  it('R1 a step that takes most of the limit: the app gets the whole limit to open, the form does not come early', async () => {
    paidJoin();
    late('removeItem', 'needs_role_selection', 450);
    const view = await page();
    await waitFor(() => expect(mockEmit).toHaveBeenCalledTimes(1), { timeout: 1500 });
    await wait(450); // about 900 ms after the page opened, past its first limit
    expect(view.queryByTestId('role-continue')).toBeNull();
    await wait(500);
    expect(view.queryByTestId('role-continue')).toBeTruthy();
    expect(mockEmit).toHaveBeenCalledTimes(1);
  });

  it('R2 the step answers after the form came back: the app is told once, and the form does not go', async () => {
    paidJoin();
    late('removeItem', 'needs_role_selection', 1000);
    const view = await page();
    await wait(850);
    expect(view.queryByTestId('role-continue')).toBeTruthy();
    expect(mockEmit).not.toHaveBeenCalled();
    await wait(1200);
    expect(mockEmit).toHaveBeenCalledTimes(1);
    expect(view.queryByTestId('role-continue')).toBeTruthy();
    expect(await gate()).toEqual([null, null]);
  });

  it('R3 a slow read, inside the limit: straight on, the form is never drawn', async () => {
    paidJoin();
    late('getItem', SAVED, 400);
    const view = await page();
    const seen: boolean[] = [];
    for (let i = 0; i < 6; i++) { await wait(100); seen.push(!!view.queryByTestId('role-continue')); }
    expect(seen).not.toContain(true);
    expect(mockEmit).toHaveBeenCalledTimes(1);
  });
});
