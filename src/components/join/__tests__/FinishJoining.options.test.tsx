/**
 * CODE-PACKAGES-PICK-M (#ALM-E109): a client who picked another of the coach's
 * packages and closed with "Not now" sees that package on Home's "Finish
 * joining <coach>" row; the row reopens the join screen with the pick, the
 * re-read keeps it, and Continue to payment buys it with the same code.
 */
import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render } from '@testing-library/react-native';
import { presentJoinFrom, readPendingJoin, takePresentedJoin, type JoinOutcome } from '../../../lib/joinPackage';
import JoinPackageScreen from '../../../screens/join/JoinPackageScreen';
import FinishJoining from '../FinishJoining';
import JoinPackageHost, { JOIN_SHEET_HANDOFF_MS } from '../JoinPackageHost';

const mockStart = jest.fn();
const mockAttach = jest.fn();
let mockOptions: Record<string, unknown> = {};
let mockUser: { id: string; coach_id?: string } | null = { id: 'u-1' };
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../hooks/usePackagePurchase', () => ({
  usePackagePurchase: (opts: Record<string, unknown>) => {
    mockOptions = opts;
    return {
      state: {
        phase: 'idle', packageId: null, saleKind: 'subscription', notice: null, priceChange: null,
        alreadyActive: null, slowMessage: null, checking: false, success: null,
      },
      busy: false,
      start: mockStart,
      reset: jest.fn(),
      checkAgain: jest.fn(),
      confirmNewPrice: jest.fn(),
      clearNotice: jest.fn(),
    };
  },
}));
jest.mock('../../../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ refreshEntitlement: jest.fn(async () => true) }) }));
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { post: jest.fn() },
  authApi: {
    me: jest.fn(async () => ({ data: { id: 'u-1', coach_id: null } })),
    attachInviteCode: (...a: unknown[]) => mockAttach(...a),
    getSignupPolicy: async () => ({ data: { coach_sharing_notice: 'coach_sharing_join_v2' } }),
  },
}));
jest.mock('../../../api/coachSharingApi', () => ({ acceptFirstSignInSharing: jest.fn(async () => true) }));
jest.mock('../../../lib/userCache', () => ({ patchUserCache: jest.fn(async () => {}) }));

// Commit 1 compiles at a base whose JoinOutcome has no `options`: fixtures go through this local type.
type Pkg = JoinOutcome['package'];
type WithOptions = JoinOutcome & { options?: Pkg[] };

const NEXT = '2026-11-16T12:00:00.000Z';
const quote = (due: number) => ({ due_today_cents: due, currency: 'usd', first_charge_at: NEXT, trial_end: null });
const monthly = (id: string, name: string, cents: number): Pkg => ({
  id, name, amount_cents: cents, currency: 'usd', billing_type: 'recurring', interval: 'month', interval_count: 1,
  recurring_amount_cents: null, recurring_interval: null, recurring_interval_count: null, trial_days: 0, is_free: false,
  quote: quote(cents),
});
const A = monthly('pkg-a', 'Strength coaching', 4900);
const B = monthly('pkg-b', 'Nutrition coaching', 9900);
const C = monthly('pkg-c', 'Mobility plan', 2900);
const THREE = {
  status: 'checkout_required',
  grant_mode: 'none',
  package: A,
  options: [A, B, C],
  coach: { id: 'coach-1', first_name: 'Sam' },
  code: 'GP-SAM',
} as WithOptions as JoinOutcome;

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

beforeEach(async () => {
  jest.clearAllMocks();
  mockUser = { id: 'u-1' };
  takePresentedJoin();
  await AsyncStorage.clear();
});

it("t5 Finish joining names the picked package; it reopens with the pick, the re-read keeps it, and it is paid", async () => {
  // The code was accepted: the join is shown and kept.
  presentJoinFrom({ coach_id: null, already_attached: false, join: THREE });
  takePresentedJoin();
  await flush();
  // The client picks row 2, then "Not now".
  const first = await render(<JoinPackageScreen join={THREE} onClose={jest.fn()} />);
  await fireEvent.press(first.getByTestId('join-package-option-pkg-b'));
  await fireEvent.press(first.getByTestId('join-package-not-now'));
  await flush();
  await first.unmount();
  expect((await readPendingJoin())?.package.id).toBe('pkg-b');

  // Home: the row names the coach and the picked package.
  const ui = await render(<><FinishJoining /><JoinPackageHost /></>);
  expect(await ui.findByText('Finish joining Sam')).toBeTruthy();
  expect(ui.getByText('Nutrition coaching')).toBeTruthy();
  expect(ui.queryByText('Strength coaching')).toBeNull();

  // The server answers its default (row 1) on the re-read; the pick stays.
  mockAttach.mockResolvedValue({
    data: { role: 'student', coach_id: null, already_attached: false, join: { ...THREE } },
  });
  jest.useFakeTimers();
  try {
    await fireEvent.press(ui.getByTestId('finish-joining-row'));
    await ui.findByTestId('join-package', {}, { timeout: JOIN_SHEET_HANDOFF_MS * 4 });
  } finally {
    jest.useRealTimers();
  }
  await flush();
  expect(mockAttach).toHaveBeenCalledWith('GP-SAM');
  expect(ui.getByTestId('join-package-title').props.children).toBe('Nutrition coaching');
  expect(ui.getByTestId('join-package-option-pkg-b').props.accessibilityState).toMatchObject({ selected: true });
  await fireEvent.press(ui.getByTestId('join-package-pay'));
  expect(mockStart).toHaveBeenCalledTimes(1);
  expect(mockStart.mock.calls[0][0]).toMatchObject({ id: 'pkg-b', amountCents: 9900 });
  expect(mockOptions.joinCode).toBe('GP-SAM');
});
