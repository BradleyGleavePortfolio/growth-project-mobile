/**
 * PAID-CODE-ONCE-M: a client who signed up with a coach's code that carries a paid package is not asked for it again.
 * The real page, the real saved join (lib/joinPackage) and the real user cache; only the network is a stand-in.
 */
import React from 'react';
import { Alert, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { lightTokens } from '../../../theme/tokens';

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
jest.mock('../../../lib/joinPackage', () => jest.requireActual('../../../lib/joinPackageBreakR_no_catch_on_read'));
const mockEmit = jest.fn();
jest.mock('../../../utils/authEvents', () => ({ authEvents: { emit: () => mockEmit() } }));
jest.mock('../../../services/queryClient', () => ({ purgePersistedQueryCacheForAllUsers: jest.fn(async () => undefined) }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn() }));
// Every drawing of the form draws its Paste code button: a form that stood for one frame counts too.
const mockFormDrawn = jest.fn();
jest.mock('../../../components/invite/PasteInviteCodeButton', () => {
  const { createElement } = jest.requireActual('react');
  const Real = jest.requireActual('../../../components/invite/PasteInviteCodeButton').default;
  return { __esModule: true, default: (props: object) => { mockFormDrawn(); return createElement(Real, props); } };
});

import { loadCoachSharingNotice } from '../../../lib/coachSharingNotice';
import { presentJoinFrom } from '../../../lib/joinPackage';
import { __resetSignupPolicyCacheForTests } from '../../../lib/signupPolicy';
import { SIGNUP_ROLE_NOTICE_KEY } from '../../../lib/signupRoleNotice';
import { clearUserCache, setUserCache } from '../../../lib/userCache';
import RoleSelectionScreen from '../RoleSelectionScreen';

const ADA = { id: 'client-A', email: 'ada.mail.test', role: 'student' as const, name: 'Ada' };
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
/** The three answers a sign-up with a code gets, for one account. */
const ANSWERS = {
  email: (id: string) => ({ requires_verification: true, user_id: id, invite_attached: false, invite_join: PAID }),
  Google: (id: string) => ({ is_new_user: true, invite_attached: false, invite_join: PAID, user: { ...ADA, id, coach_id: null } }),
  Apple: (id: string) => ({ access_token: 't', invite_attached: false, invite_join: PAID, user: { ...ADA, id, coach_id: null } }),
};
const rules = (required: boolean) => ({ data: { invite_code_required: required, providers: ['email'] } });
const tick = () => act(async () => { await new Promise((done) => setTimeout(done, 20)); });
const page = (params?: object) =>
  render(<RoleSelectionScreen navigation={{ navigate: jest.fn() } as never} route={{ key: 'k', name: 'RoleSelection', params } as never} />);
const throughOnce = async () => {
  await waitFor(() => expect(mockEmit).toHaveBeenCalledTimes(1));
  await tick();
  expect(mockEmit).toHaveBeenCalledTimes(1);
  expect(await AsyncStorage.getItem('needs_role_selection')).toBeNull();
};
/** What the page asked the server: nothing but the one read of the account that every way in makes. */
const askedNothing = () => [mockPolicy, mockSelectRole, mockAttach].forEach((asked) => expect(asked).not.toHaveBeenCalled());

beforeEach(async () => {
  jest.restoreAllMocks();
  [mockMe, mockPolicy, mockSelectRole, mockAttach, mockEmit, mockFormDrawn].forEach((m) => m.mockReset());
  __resetSignupPolicyCacheForTests();
  await clearUserCache();
  await AsyncStorage.clear();
  await AsyncStorage.setItem('needs_role_selection', 'true');
  await setUserCache(ADA);
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  mockMe.mockResolvedValue({ data: { ...ADA, profile: null } });
  mockPolicy.mockResolvedValue(rules(false));
  mockSelectRole.mockResolvedValue({ data: { role: 'student' } });
  // Create account has read the sharing sentence by now (one read per app run); what is counted here is this page's own.
  await loadCoachSharingNotice();
  mockPolicy.mockClear();
});

describe('a paid code waits for its payment', () => {
  it.each(['email', 'Google', 'Apple'] as const)('signed up with %s: on to the questions, the form is never drawn', async (way) => {
    expect(presentJoinFrom(ANSWERS[way](ADA.id))).toBe(true);
    await page();
    await throughOnce();
    expect(mockFormDrawn).not.toHaveBeenCalled();
    askedNothing();
    expect(await AsyncStorage.getItem(SAVED)).not.toBeNull(); // "Finish joining Sam" is still on Home
  });

  it('the rules ask for a code: the same', async () => {
    mockPolicy.mockResolvedValue(rules(true));
    presentJoinFrom(ANSWERS.email(ADA.id));
    await page();
    await throughOnce();
    expect(mockFormDrawn).not.toHaveBeenCalled();
  });

  it.each([['handed over', { signupNotice: 'existing_account' }], ['kept on the phone', undefined]] as const)(
    'an unread notice, %s, comes first; its Continue goes on, once for two quick taps',
    async (_from, params) => {
      await AsyncStorage.setItem(SIGNUP_ROLE_NOTICE_KEY, 'existing_account');
      let answer: (v: unknown) => void = () => undefined;
      mockMe.mockReturnValue(new Promise((done) => { answer = done; }));
      presentJoinFrom(ANSWERS.Google(ADA.id));
      const view = await page(params);
      const go = await view.findByTestId('signup-role-notice-acknowledge');
      expect(view.getByText('Before you continue')).toBeTruthy();
      await tick();
      expect(mockEmit).not.toHaveBeenCalled();
      await fireEvent.press(go);
      await fireEvent.press(go);
      expect(mockEmit).not.toHaveBeenCalled();
      answer({ data: { ...ADA, profile: null } });
      await throughOnce();
      expect(mockMe).toHaveBeenCalledTimes(1);
      expect(await AsyncStorage.getItem(SIGNUP_ROLE_NOTICE_KEY)).toBeNull();
      expect(mockFormDrawn).not.toHaveBeenCalled();
      askedNothing();
    },
  );

  it('the join is still being saved when the page opens: the page waits for it', async () => {
    const real = AsyncStorage.setItem;
    let land = () => undefined as void;
    jest.spyOn(AsyncStorage, 'setItem').mockImplementation((key: string, value: string) =>
      key === SAVED ? new Promise<void>((done) => { land = () => void real(key, value).then(done); }) : real(key, value));
    presentJoinFrom(ANSWERS.email(ADA.id));
    await page();
    await tick();
    expect(mockEmit).not.toHaveBeenCalled();
    expect(mockFormDrawn).not.toHaveBeenCalled();
    land();
    await throughOnce();
    expect(mockFormDrawn).not.toHaveBeenCalled();
  });

  it('no signal: the account is not read, and the client still goes on', async () => {
    mockMe.mockRejectedValue(new Error('Network Error'));
    mockPolicy.mockRejectedValue(new Error('Network Error'));
    presentJoinFrom(ANSWERS.email(ADA.id));
    await page();
    await throughOnce();
    expect(mockFormDrawn).not.toHaveBeenCalled();
  });
});

it('a client who has a coach goes on without a form, though the rules never answer', async () => {
  mockPolicy.mockReturnValue(new Promise(() => undefined));
  await setUserCache({ ...ADA, coach_id: 'coach-1' });
  await page();
  await throughOnce();
  expect(mockFormDrawn).not.toHaveBeenCalled();
});

describe('what stands there meanwhile', () => {
  type Drawn = { props: { style?: unknown }; children: (Drawn | string)[] | null };
  const ground = (view: Awaited<ReturnType<typeof page>>) => {
    const find = (node: Drawn | string | null): unknown => {
      if (!node || typeof node === 'string') return undefined;
      const { backgroundColor } = (StyleSheet.flatten(node.props.style as never) ?? {}) as { backgroundColor?: unknown };
      return backgroundColor ?? (node.children ?? []).map(find).find(Boolean);
    };
    return find(view.toJSON() as unknown as Drawn);
  };
  const wheels = (view: Awaited<ReturnType<typeof page>>) => view.container.queryAll((n) => n.type === 'ActivityIndicator').length;
  const pass = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
  const onFakeClock = async (walk: () => Promise<void>) => {
    jest.useFakeTimers();
    try { await walk(); } finally { jest.useRealTimers(); }
  };

  it('the plain page for 300 ms, then the wheel on the green, no words; then the app', async () => {
    let answer: (v: unknown) => void = () => undefined;
    mockMe.mockReturnValue(new Promise((done) => { answer = done; }));
    presentJoinFrom(ANSWERS.email(ADA.id));
    await tick();
    await onFakeClock(async () => {
      const view = await page();
      await pass(250);
      expect([ground(view), wheels(view)]).toEqual([lightTokens.bgPrimary, 0]);
      expect(view.queryAllByText(/./)).toHaveLength(0);
      await pass(100);
      expect([ground(view), wheels(view)]).toEqual([lightTokens.surface.forestBand, 1]);
      expect(view.queryAllByText(/./)).toHaveLength(0);
      expect(mockEmit).not.toHaveBeenCalled();
      answer({ data: { ...ADA, profile: null } });
      await pass(10);
    });
    expect(mockEmit).toHaveBeenCalledTimes(1);
    expect(mockFormDrawn).not.toHaveBeenCalled();
  });

  it('the app does not open (the session is gone): never a wheel without an end, the form is back', async () => {
    presentJoinFrom(ANSWERS.email(ADA.id));
    await tick();
    await onFakeClock(async () => {
      const view = await page();
      await pass(7000);
      expect(mockEmit).toHaveBeenCalledTimes(1);
      expect(mockFormDrawn).not.toHaveBeenCalled();
      await pass(2000);
      expect(view.getByTestId('role-continue')).toBeTruthy();
    });
    expect(mockEmit).toHaveBeenCalledTimes(1);
  });
});

describe('everybody else keeps the form', () => {
  const keep = (saved: unknown) => () => AsyncStorage.setItem(SAVED, typeof saved === 'string' ? saved : JSON.stringify(saved));
  const from = (answer: unknown) => async () => void presentJoinFrom(answer);
  it.each<[string, () => Promise<void>]>([
    ['no code', async () => undefined],
    ['a paid join of another sign-up on this phone', from(ANSWERS.email('client-B'))],
    ['a paid join saved without an account', from({ coach_id: null, join: PAID })],
    ['a granted join', keep({ ...PAID, status: 'granted', grant_mode: 'free', account_id: ADA.id })],
    ['a saved join that lost its package', keep({ ...PAID, package: undefined, account_id: ADA.id })],
    ['a saved join that cannot be read', keep('{"status":')],
    ['a phone that refuses to save the join', async () => {
      const real = AsyncStorage.setItem;
      jest.spyOn(AsyncStorage, 'setItem').mockImplementation((key: string, value: string) =>
        key === SAVED ? Promise.reject(new Error('disk full')) : real(key, value));
      presentJoinFrom(ANSWERS.email(ADA.id));
    }],
    ['a phone that refuses to read the join', async () => {
      presentJoinFrom(ANSWERS.email(ADA.id));
      const real = AsyncStorage.getItem;
      jest.spyOn(AsyncStorage, 'getItem').mockImplementation((key: string) =>
        key === SAVED ? Promise.reject(new Error('disk full')) : real(key));
    }],
    ['a paid join, but nobody signed in', async () => { presentJoinFrom(ANSWERS.email(ADA.id)); await clearUserCache(); }],
  ])('%s', async (_who, given) => {
    await given();
    const view = await page();
    expect(await view.findByText('Pair with your coach')).toBeTruthy();
    await tick();
    expect(mockEmit).not.toHaveBeenCalled();
    expect(await AsyncStorage.getItem('needs_role_selection')).toBe('true');
    expect(mockPolicy).toHaveBeenCalledTimes(1);
  });

  it('a refused code, with a paid join of this account saved: the form and its banner, at once', async () => {
    presentJoinFrom(ANSWERS.email(ADA.id));
    const view = await page({ inviteAttachError: 'expired', inviteCode: 'GP-OLD1' });
    expect(view.getByTestId('invite-attach-retry-banner')).toBeTruthy();
    await tick();
    expect(mockEmit).not.toHaveBeenCalled();
    expect(view.getByTestId('role-invite-code-input').props.value).toBe('GP-OLD1');
  });

  it('the step cannot be finished on this phone: the form, and its Continue works', async () => {
    const real = AsyncStorage.removeItem;
    let refused = false;
    jest.spyOn(AsyncStorage, 'removeItem').mockImplementation((key: string) => {
      if (key !== 'needs_role_selection' || refused) return real(key);
      refused = true;
      return Promise.reject(new Error('disk full'));
    });
    presentJoinFrom(ANSWERS.email(ADA.id));
    const view = await page();
    await fireEvent.press(await view.findByTestId('role-continue'));
    await throughOnce();
    expect(mockSelectRole).toHaveBeenCalledWith('student', undefined);
    expect(mockAttach).not.toHaveBeenCalled();
  });
});
