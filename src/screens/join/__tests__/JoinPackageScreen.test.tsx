/**
 * B-PACKAGE-135: the package a coach code carries. Free and prepaid say so
 * and Start; paid shows package, coach and price and pays through the shared
 * purchase flow with join_code; after the payment the user is re-read.
 */
import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform, StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import type { JoinOutcome } from '../../../lib/joinPackage';
import { joinOutcomeOf, readPendingJoin, presentJoinFrom, takePresentedJoin } from '../../../lib/joinPackage';
import { reached, type Drawn } from '../../../testSupport/voiceOver';
import { spacing } from '../../../theme/tokens';
import JoinPackageScreen from '../JoinPackageScreen';

const mockStart = jest.fn();
const mockReset = jest.fn();
const mockRefresh = jest.fn(async () => true);
const mockMe = jest.fn();
const mockPatch = jest.fn(async (_p: unknown) => {});
let mockPhase = 'idle';
let mockOptions: Record<string, unknown> = {};
jest.mock('../../../hooks/usePackagePurchase', () => ({
  usePackagePurchase: (opts: Record<string, unknown>) => {
    mockOptions = opts;
    return {
      state: {
        phase: mockPhase, packageId: null, saleKind: 'subscription', notice: null, priceChange: null,
        alreadyActive: null, slowMessage: null, checking: false,
        success: mockPhase === 'success' ? { kind: 'subscription', title: 'Your plan is active', body: 'Paid.' } : null,
      },
      busy: false,
      start: mockStart,
      reset: mockReset,
      checkAgain: jest.fn(),
      confirmNewPrice: jest.fn(),
      clearNotice: jest.fn(),
    };
  },
}));
jest.mock('../../../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ refreshEntitlement: mockRefresh }) }));
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: {},
  authApi: { me: () => mockMe(), getSignupPolicy: async () => ({ data: { coach_sharing_notice: 'coach_sharing_join_v2' } }) },
}));
const mockAccept = jest.fn(async (_v: string) => true);
jest.mock('../../../api/coachSharingApi', () => ({ acceptFirstSignInSharing: (v: string) => mockAccept(v) }));
jest.mock('../../../lib/userCache', () => ({ readUserCacheSync: () => null, patchUserCache: (p: unknown) => mockPatch(p) }));

const PAID: JoinOutcome = {
  status: 'checkout_required',
  grant_mode: 'none',
  package: {
    id: 'pkg-1', name: 'Strength coaching', amount_cents: 4900, currency: 'usd', billing_type: 'recurring',
    interval: 'month', interval_count: 1, recurring_amount_cents: null, recurring_interval: null,
    recurring_interval_count: null, trial_days: 0, is_free: false,
  },
  coach: { id: 'coach-1', first_name: 'Bradley' },
  code: 'GP-BRADLEY',
};
const granted = (grant_mode: 'free' | 'prepaid'): JoinOutcome => ({
  ...PAID,
  status: 'granted',
  grant_mode,
  package: { ...PAID.package, name: 'Getting started', amount_cents: 0, billing_type: 'one_time', interval: null, is_free: true },
});

const onClose = jest.fn();
const texts = (ui: Awaited<ReturnType<typeof render>>): string[] => {
  const out: string[] = [];
  const walk = (n: unknown): void => {
    if (typeof n === 'string') out.push(n);
    else if (Array.isArray(n)) n.forEach(walk);
    else if (n && typeof n === 'object') walk((n as { children?: unknown }).children);
  };
  walk(ui.toJSON());
  return out;
};

beforeEach(async () => {
  jest.clearAllMocks();
  mockPhase = 'idle';
  takePresentedJoin();
  await AsyncStorage.clear();
});

it.each([
  ['free', 'This package is free', 'Getting started with Bradley. There is nothing to pay.'],
  ['prepaid', 'This package is paid for', 'Getting started with Bradley. There is nothing to pay in the app.'],
] as const)('%s: says so, names the coach, one Start that closes; never a payment', async (mode, title, body) => {
  const ui = await render(<JoinPackageScreen join={granted(mode)} onClose={onClose} />);
  expect(ui.getByTestId('join-package-title').props.children).toBe(title);
  expect(ui.getByTestId('join-package-body').props.children).toBe(body);
  expect(ui.getByText('1:1 coaching with Bradley')).toBeTruthy();
  expect(ui.queryByText('Continue to payment')).toBeNull();
  await act(async () => {
    fireEvent.press(ui.getByTestId('join-package-start'));
  });
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(mockRefresh).toHaveBeenCalled();
  expect(mockStart).not.toHaveBeenCalled();
  for (const t of texts(ui)) expect(t).not.toMatch(/!|\bI\b|\bwe\b|\bmy\b/);
});

// PHONE-FINDS-M: on an iPhone the page is a sheet, and its round corner cut the first line, which began at the very edge.
// On Android it has the whole window and stands under the phone's own top line, as before.
it.each([['ios', spacing.lg], ['android', undefined]] as const)('on %s the first line starts under the edge of its page', async (os, paddingTop) => {
  const realOS = Platform.OS;
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
  const ui = await render(<JoinPackageScreen join={granted('free')} onClose={onClose} />);
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS });
  expect(StyleSheet.flatten(ui.getByTestId('join-package-scroll').props.contentContainerStyle).paddingTop).toBe(paddingTop);
});

// CLIENT-NAME-2-M: an address saved as the coach's name is no name; the page has its own words for none.
it.each(['coach.sam@example.org', ''])('a coach saved as "%s": "1:1 coaching with your coach" and "Joining the coach ..."', async (first_name) => {
  const join = joinOutcomeOf({ join: { ...PAID, coach: { ...PAID.coach, first_name } } })!;
  const ui = await render(<JoinPackageScreen join={join} onClose={onClose} />);
  expect(ui.getByText('1:1 coaching with your coach')).toBeTruthy();
  expect(ui.getByText('Joining the coach finishes when the payment goes through.')).toBeTruthy();
  for (const t of texts(ui)) expect(t).not.toMatch(/@| {2}|with \./);
});

it('paid: package, coach and price; Continue to payment buys THAT package with join_code', async () => {
  const ui = await render(<JoinPackageScreen join={PAID} onClose={onClose} />);
  expect(ui.getByTestId('join-package-title').props.children).toBe('Strength coaching');
  expect(ui.getByText('1:1 coaching with Bradley')).toBeTruthy();
  expect(ui.getByTestId('join-package-price').props.children).toMatch(/^\$49(\.00)? a month$/);
  expect(ui.getByText('Joining Bradley finishes when the payment goes through.')).toBeTruthy();
  expect(mockOptions.joinCode).toBe('GP-BRADLEY');
  await act(async () => {
    fireEvent.press(ui.getByTestId('join-package-pay'));
  });
  expect(mockStart).toHaveBeenCalledWith(expect.objectContaining({ id: 'pkg-1', amountCents: 4900, renewing: true }));
  for (const t of texts(ui)) expect(t).not.toMatch(/!|\bI\b|\bwe\b|\bmy\b/);
});

// REFUND-WORDS-M: what the coach wrote about the plan, a refund rule with it, stands on the page where the client pays.
describe("the plan's own words", () => {
  const WORDS = 'Workouts, meals and check-ins in one plan.\n\nThe coach says here what happens when it does not fit.';
  const read = (description?: unknown) => joinOutcomeOf({ join: { ...PAID, package: { ...PAID.package, description } } })!;
  it('stand whole over the terms and the button, and are heard once', async () => {
    const ui = await render(<JoinPackageScreen join={read(WORDS)} onClose={onClose} />);
    const words = ui.getByTestId('join-package-words');
    expect([words.props.children, words.props.numberOfLines]).toEqual([WORDS, undefined]);
    const says = reached(ui.container as unknown as Drawn).map((stop) => stop.says);
    expect(says.filter((s) => s.includes('what happens when it does not fit'))).toHaveLength(1);
    expect(says.findIndex((s) => s.includes('does not fit'))).toBeLessThan(says.findIndex((s) => /^Renews automatically/.test(s)));
  });
  it.each([['an older server sends none', undefined], ['the coach wrote none', null], ['blanks', '  \n '], ['no text', 7]])('%s: no empty line, and the plan can still be paid', async (_why, description) => {
    const ui = await render(<JoinPackageScreen join={read(description)} onClose={onClose} />);
    expect(ui.queryByTestId('join-package-words')).toBeNull();
    expect(ui.getByTestId('join-package-pay')).toBeTruthy();
  });
  it('go with the terms once the plan is paid', async () => {
    mockPhase = 'success';
    const ui = await render(<JoinPackageScreen join={read(WORDS)} onClose={onClose} />);
    expect(ui.queryByTestId('join-package-words')).toBeNull();
  });
});

it('paid: Not now closes without a payment and keeps the pending join', async () => {
  presentJoinFrom({ coach_id: null, already_attached: false, join: PAID });
  const ui = await render(<JoinPackageScreen join={PAID} onClose={onClose} />);
  await act(async () => {
    fireEvent.press(ui.getByTestId('join-package-not-now'));
  });
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(mockStart).not.toHaveBeenCalled();
  expect((await readPendingJoin())?.code).toBe('GP-BRADLEY');
});

it('paid: after the payment the user is re-read; the pending join clears once the coach shows', async () => {
  presentJoinFrom({ coach_id: null, already_attached: false, join: PAID });
  mockPhase = 'success';
  mockMe.mockResolvedValue({ data: { id: 'u-1', coach_id: 'coach-1' } });
  const ui = await render(<JoinPackageScreen join={PAID} onClose={onClose} />);
  expect(ui.queryByTestId('join-package-pay')).toBeNull();
  expect(ui.queryByTestId('join-package-not-now')).toBeNull();
  await act(async () => {
    fireEvent.press(ui.getByTestId('payment-continue'));
  });
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(mockMe).toHaveBeenCalledTimes(1);
  expect(mockPatch).toHaveBeenCalledWith({ coach_id: 'coach-1' });
  expect(await readPendingJoin()).toBeNull();
  expect(mockAccept).not.toHaveBeenCalled(); // no tap under the sharing sentence, nothing recorded
});

it('paid: the sharing sentence sits above Continue to payment; once me() shows the coach it is recorded once', async () => {
  presentJoinFrom({ coach_id: null, already_attached: false, join: PAID });
  mockMe.mockResolvedValue({ data: { id: 'u-1', coach_id: 'coach-1' } });
  const ui = await render(<JoinPackageScreen join={PAID} onClose={onClose} />);
  const notice = await ui.findByTestId('coach-sharing-notice');
  expect(notice.props.children).toMatch(/^Joining shares your workouts, food logs, weigh-ins, check-ins and any Apple Health data you connect with Bradley\./);
  await act(async () => {
    fireEvent.press(ui.getByTestId('join-package-pay'));
  });
  mockPhase = 'success';
  await ui.rerender(<JoinPackageScreen join={PAID} onClose={onClose} />);
  await act(async () => {
    fireEvent.press(ui.getByTestId('payment-continue'));
  });
  await waitFor(() => expect(mockAccept).toHaveBeenCalledTimes(1));
  expect(mockAccept).toHaveBeenCalledWith('coach_sharing_join_v2');
  expect(mockPatch).toHaveBeenCalledWith({ coach_id: 'coach-1' });
});
