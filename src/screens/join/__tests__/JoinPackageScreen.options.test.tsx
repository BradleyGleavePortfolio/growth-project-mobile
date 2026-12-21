/**
 * CODE-PACKAGES-PICK-M (#ALM-E109): after a coach's code, a paid join whose
 * `options` hold two or more of the coach's paid packages (CODE-PACKAGES-PICK-BE)
 * shows one row per package, the default picked; the pick drives the title,
 * the price line, the terms and the payment (same join code). No list, a list
 * of one, or a list without `package` draw today's screen. The pick is saved
 * with the pending join and survives the re-read on resume.
 * CODE-PACKAGES-FOLLOWUP-M (m#1083 audits): F1 the rows wait while "Check again"
 * shows (LO C1, LS C4); F3 a 404 re-reads the join (LS C2, LO N2); F4 the rows
 * wait for the resume re-read (LO C3, LS C5); F5 the terms sit inside the
 * picked row (LO C2, LS C1).
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render } from '@testing-library/react-native';
import type { JoinOutcome } from '../../../lib/joinPackage';
import { presentJoinFrom, readPendingJoin, takePresentedJoin } from '../../../lib/joinPackage';
import { PACKAGE_PAYMENT_COPY } from '../../../lib/packagePayment';
import { priceLabel, purchasableFromCoachPackage } from '../../../lib/planTerms';
import JoinPackageScreen from '../JoinPackageScreen';

const mockStart = jest.fn();
const mockClearNotice = jest.fn();
const mockRefresh = jest.fn(async () => true);
const mockAttach = jest.fn();
const mockCheckAgain = jest.fn();
let mockPhase = 'idle';
let mockBusy = false;
let mockNotice: Record<string, unknown> | null = null;
let mockOptions: Record<string, unknown> = {};
jest.mock('../../../hooks/usePackagePurchase', () => ({
  usePackagePurchase: (opts: Record<string, unknown>) => {
    mockOptions = opts;
    return {
      state: {
        phase: mockPhase, packageId: null, saleKind: 'subscription', notice: mockNotice, priceChange: null,
        alreadyActive: null, slowMessage: null, checking: false,
        success: mockPhase === 'success' ? { kind: 'subscription', title: 'Your plan is active', body: 'Paid.' } : null,
      },
      busy: mockBusy,
      start: mockStart,
      reset: jest.fn(),
      checkAgain: mockCheckAgain,
      confirmNewPrice: jest.fn(),
      clearNotice: mockClearNotice,
    };
  },
}));
jest.mock('../../../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ refreshEntitlement: mockRefresh }) }));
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
const optionsOf = (j: JoinOutcome | null): Pkg[] | undefined => (j as WithOptions | null)?.options;

const NEXT = '2026-11-16T12:00:00.000Z';
const quote = (due: number, first: string | null) => ({
  due_today_cents: due, currency: 'usd', first_charge_at: first, trial_end: null,
});
const monthly = (id: string, name: string, cents: number): Pkg => ({
  id, name, amount_cents: cents, currency: 'usd', billing_type: 'recurring', interval: 'month', interval_count: 1,
  recurring_amount_cents: null, recurring_interval: null, recurring_interval_count: null, trial_days: 0, is_free: false,
});
const A = { ...monthly('pkg-a', 'Strength coaching', 4900), quote: quote(4900, NEXT) };
const B = { ...monthly('pkg-b', 'Nutrition coaching', 9900), quote: quote(9900, NEXT) };
const C = {
  ...monthly('pkg-c', 'Twelve-week program', 29900), billing_type: 'one_time', interval: null, quote: quote(29900, null),
};
const BASE: JoinOutcome = {
  status: 'checkout_required',
  grant_mode: 'none',
  package: A,
  coach: { id: 'coach-1', first_name: 'Sam' },
  code: 'GP-SAM',
};
const withOptions = (j: JoinOutcome, options: Pkg[]): JoinOutcome => ({ ...j, options } as WithOptions as JoinOutcome);
const THREE = withOptions(BASE, [A, B, C]);
const price = (p: Pkg): string => {
  const sellable = purchasableFromCoachPackage(p);
  if (!sellable) throw new Error(`fixture ${p.id} is not sellable`);
  return priceLabel(sellable);
};

const onClose = jest.fn();
type UI = Awaited<ReturnType<typeof render>>;
const row = (ui: UI, id: string) => ui.getByTestId(`join-package-option-${id}`);
const rows = (ui: UI) => ui.queryAllByTestId(/^join-package-option-/);
const title = (ui: UI) => ui.getByTestId('join-package-title').props.children;
const shownPrice = (ui: UI) => ui.getByTestId('join-package-price').props.children;
const firstCharge = (ui: UI) => ui.queryByTestId('plan-terms-first-charge')?.props.children ?? null;
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

beforeEach(async () => {
  jest.clearAllMocks();
  mockPhase = 'idle';
  mockBusy = false;
  mockNotice = null;
  takePresentedJoin();
  await AsyncStorage.clear();
});

describe('t1 three options', () => {
  it('t1 one row per package in the server order, each with its own name and price; the default is picked', async () => {
    const ui = await render(<JoinPackageScreen join={THREE} onClose={onClose} />);
    expect(rows(ui).map((r) => r.props.testID)).toEqual([
      'join-package-option-pkg-a', 'join-package-option-pkg-b', 'join-package-option-pkg-c',
    ]);
    for (const p of [A, B, C]) {
      // Its own name, then its own price (the picked row also holds the terms, F5).
      expect(ui.getByTestId(`join-package-option-${p.id}`)).toHaveTextContent(`${p.name}${price(p)}`, { exact: false });
    }
    expect(row(ui, 'pkg-a').props.accessibilityState).toMatchObject({ selected: true });
    expect(row(ui, 'pkg-b').props.accessibilityState).toMatchObject({ selected: false });
    expect(title(ui)).toBe('Strength coaching');
    expect(shownPrice(ui)).toBe(price(A));
  });

  it('t1 an option the app cannot sell (monthly with no cadence) gets no row; two sellable rows remain', async () => {
    const noCadence = { ...B, interval: null };
    const ui = await render(<JoinPackageScreen join={withOptions(BASE, [A, noCadence, C])} onClose={onClose} />);
    expect(rows(ui).map((r) => r.props.testID)).toEqual(['join-package-option-pkg-a', 'join-package-option-pkg-c']);
  });
});

describe('t2 tap row 2: everything that reads the package follows the pick (class-first)', () => {
  const tapB = async (ui: UI) => {
    await fireEvent.press(row(ui, 'pkg-b'));
  };
  it.each([
    ['the title (JoinPackageScreen.tsx:86, :161)', (ui: UI) => title(ui), 'Nutrition coaching'],
    ['the price line (:88, :163)', (ui: UI) => shownPrice(ui), price(B)],
    ['the terms (:170)', (ui: UI) => firstCharge(ui),
      'You pay $99.00 today for your first month. Your next charge of $99.00 is on November 16, 2026.'],
    ['the picked row', (ui: UI) => [row(ui, 'pkg-a'), row(ui, 'pkg-b')].map((r) => r.props.accessibilityState.selected), [false, true]],
  ] as const)('t2 %s', async (_k, read, want) => {
    const ui = await render(<JoinPackageScreen join={THREE} onClose={onClose} />);
    await tapB(ui);
    expect(read(ui)).toEqual(want);
  });

  it('t2 Continue to payment buys row 2 (:141) with the same join code; the switch clears the notice', async () => {
    const ui = await render(<JoinPackageScreen join={THREE} onClose={onClose} />);
    await tapB(ui);
    expect(mockClearNotice).toHaveBeenCalled();
    await fireEvent.press(ui.getByTestId('join-package-pay'));
    expect(mockStart).toHaveBeenCalledTimes(1);
    expect(mockStart.mock.calls[0][0]).toMatchObject({ id: 'pkg-b', amountCents: 9900, quote: { dueTodayCents: 9900 } });
    expect(mockOptions.joinCode).toBe('GP-SAM');
  });

  it('t2 a tap mid-payment or after it changes nothing', async () => {
    for (const [phase, busy] of [['paying', true], ['success', false]] as const) {
      mockPhase = phase;
      mockBusy = busy;
      const ui = await render(<JoinPackageScreen join={THREE} onClose={onClose} />);
      expect(row(ui, 'pkg-b').props.accessibilityState).toMatchObject({ disabled: true });
      await tapB(ui);
      expect(row(ui, 'pkg-a').props.accessibilityState).toMatchObject({ selected: true });
      await ui.unmount();
    }
    expect(mockClearNotice).not.toHaveBeenCalled();
  });
});

describe("t3 no list, a list of one, or a list without the join's package: today's screen", () => {
  it.each([
    ['a list of one', withOptions(BASE, [A])],
    ['an empty list', withOptions(BASE, [])],
    ["a list without the join's package", withOptions(BASE, [B, C])],
  ] as const)('t3 %s: no row, and the same tree as a join with no list', async (_k, join) => {
    const today = await render(<JoinPackageScreen join={BASE} onClose={onClose} />);
    await settle();
    const tree = JSON.stringify(today.toJSON());
    await today.unmount();
    const ui = await render(<JoinPackageScreen join={join} onClose={onClose} />);
    await settle();
    expect(rows(ui)).toHaveLength(0);
    expect(JSON.stringify(ui.toJSON())).toBe(tree);
    await fireEvent.press(ui.getByTestId('join-package-pay'));
    expect(mockStart).toHaveBeenCalledWith(expect.objectContaining({ id: 'pkg-a' }));
  });

  it('t3 no list (an older server): no row; title, price and payment are the package', async () => {
    const ui = await render(<JoinPackageScreen join={BASE} onClose={onClose} />);
    expect(rows(ui)).toHaveLength(0);
    expect(title(ui)).toBe('Strength coaching');
    await fireEvent.press(ui.getByTestId('join-package-pay'));
    expect(mockStart).toHaveBeenCalledWith(expect.objectContaining({ id: 'pkg-a' }));
  });

  it('t3 a granted join with a list (free or prepaid): Start, no row', async () => {
    const granted = withOptions({ ...BASE, status: 'granted', grant_mode: 'prepaid' }, [A, B, C]);
    const ui = await render(<JoinPackageScreen join={granted} onClose={onClose} />);
    expect(rows(ui)).toHaveLength(0);
    expect(ui.getByTestId('join-package-start')).toBeTruthy();
  });
});

describe('t4 a join saved before this build', () => {
  it('t4 resumes and pays as today (re-read fails offline): no row, the saved package, no quote', async () => {
    await AsyncStorage.setItem('pending_join_package.v1', JSON.stringify(BASE));
    const saved = (await readPendingJoin()) as JoinOutcome;
    mockAttach.mockRejectedValue(new Error('offline'));
    const ui = await render(<JoinPackageScreen join={saved} resumed onClose={onClose} />);
    await settle();
    expect(rows(ui)).toHaveLength(0);
    expect(title(ui)).toBe('Strength coaching');
    expect(firstCharge(ui)).toBeNull();
    await fireEvent.press(ui.getByTestId('join-package-pay'));
    expect(mockStart).toHaveBeenCalledWith(expect.objectContaining({ id: 'pkg-a', quote: null }));
  });
});

describe('t5 the pick is kept: saved, re-read, paid', () => {
  // Picks row 2 on the fresh screen, then "Not now": returns the saved join.
  async function pickBThenNotNow(): Promise<JoinOutcome> {
    presentJoinFrom({ coach_id: null, already_attached: false, join: THREE });
    takePresentedJoin();
    await settle();
    const ui = await render(<JoinPackageScreen join={THREE} onClose={onClose} />);
    await fireEvent.press(row(ui, 'pkg-b'));
    await fireEvent.press(ui.getByTestId('join-package-not-now'));
    await settle();
    await ui.unmount();
    return (await readPendingJoin()) as JoinOutcome;
  }

  it('t5 the pick is saved with the pending join (no saved quote on any package)', async () => {
    const saved = await pickBThenNotNow();
    expect(saved.package.id).toBe('pkg-b');
    expect(saved.package.quote).toBeUndefined();
    expect(optionsOf(saved)?.map((o) => o.id)).toEqual(['pkg-a', 'pkg-b', 'pkg-c']);
  });

  it('t5 resume: the server answers its default; row 2 stays picked and is paid, with the same code', async () => {
    const saved = await pickBThenNotNow();
    const freshB = { ...B, quote: quote(9900, '2026-11-20T12:00:00.000Z') };
    mockAttach.mockResolvedValue({
      data: { role: 'student', coach_id: null, already_attached: false, join: withOptions(BASE, [A, freshB, C]) },
    });
    const ui = await render(<JoinPackageScreen join={saved} resumed onClose={onClose} />);
    await settle();
    expect(mockAttach).toHaveBeenCalledWith('GP-SAM');
    expect(title(ui)).toBe('Nutrition coaching');
    expect(row(ui, 'pkg-b').props.accessibilityState).toMatchObject({ selected: true });
    await fireEvent.press(ui.getByTestId('join-package-pay'));
    expect(mockStart.mock.calls[0][0]).toMatchObject({ id: 'pkg-b', quote: { firstChargeAt: '2026-11-20T12:00:00.000Z' } });
    expect(mockOptions.joinCode).toBe('GP-SAM');
  });

  it('t5 resume offline: the saved pick shows and is paid, with no stale quote', async () => {
    const saved = await pickBThenNotNow();
    mockAttach.mockRejectedValue(new Error('offline'));
    const ui = await render(<JoinPackageScreen join={saved} resumed onClose={onClose} />);
    await settle();
    expect(title(ui)).toBe('Nutrition coaching');
    expect(firstCharge(ui)).toBeNull();
    await fireEvent.press(ui.getByTestId('join-package-pay'));
    expect(mockStart).toHaveBeenCalledWith(expect.objectContaining({ id: 'pkg-b', quote: null }));
  });
});

describe('t7 each row is a radio a thumb can hit', () => {
  it('t7 role radio, label "name, price", its selected state, at least 44 pt tall', async () => {
    const ui = await render(<JoinPackageScreen join={THREE} onClose={onClose} />);
    for (const p of [A, B, C]) {
      const r = row(ui, p.id);
      expect(r.props.accessibilityRole).toBe('radio');
      expect(r.props.accessibilityLabel).toBe(`${p.name}, ${price(p)}`);
      expect(r.props.accessibilityState).toMatchObject({ selected: p.id === 'pkg-a', disabled: false });
      expect(StyleSheet.flatten(r.props.style).minHeight).toBeGreaterThanOrEqual(44);
    }
  });
});

// The hook's notices, as usePackagePurchase sets them (showOutcomeUnknown; PACKAGE_NOT_FOUND via describeBackendFailure).
const UNCLEAR = {
  cause: 'outcome_unknown', message: PACKAGE_PAYMENT_COPY.outcomeUnknown('ab12cd34'), support: true,
  reference: 'ab12cd34', checkAgain: true,
};
const NOT_CHARGED = { cause: 'sheet_canceled', message: 'Nothing was charged.', support: false, reference: null };
const GONE = {
  cause: 'package_unavailable', message: PACKAGE_PAYMENT_COPY.packageUnavailable('ab12cd34'), support: true,
  reference: 'ab12cd34', openPlan: true, reload: true,
};
const answer = (join: JoinOutcome) => ({ data: { role: 'student', coach_id: null, already_attached: false, join } });
const disabledOf = (ui: UI) => rows(ui).map((r) => r.props.accessibilityState.disabled);

describe('F1 an unclear card result: the rows wait until Check again settles (money; LO C1, LS C4)', () => {
  // Row 2 is picked and paid; the card step ends with no clear answer (phase idle, notice.checkAgain).
  async function unclearOnB(): Promise<UI> {
    const ui = await render(<JoinPackageScreen join={THREE} onClose={onClose} />);
    await fireEvent.press(row(ui, 'pkg-b'));
    await fireEvent.press(ui.getByTestId('join-package-pay'));
    expect(mockStart).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'pkg-b' }));
    mockNotice = UNCLEAR;
    await ui.rerender(<JoinPackageScreen join={THREE} onClose={onClose} />);
    mockStart.mockClear();
    mockClearNotice.mockClear();
    return ui;
  }

  it('F1 every row reads disabled; a tap on row 1 keeps the notice and the pick, and starts no payment', async () => {
    const ui = await unclearOnB();
    expect(ui.getByTestId('payment-check-again')).toBeTruthy();
    expect(disabledOf(ui)).toEqual([true, true, true]);
    await fireEvent.press(row(ui, 'pkg-a'));
    expect(mockClearNotice).not.toHaveBeenCalled();
    expect(mockStart).not.toHaveBeenCalled();
    expect(title(ui)).toBe('Nutrition coaching');
    expect(row(ui, 'pkg-b').props.accessibilityState).toMatchObject({ selected: true });
    expect(row(ui, 'pkg-a').props.accessibilityState).toMatchObject({ selected: false });
    // The pay button can only replay row 2's own attempt, never buy a second package.
    await fireEvent.press(ui.getByTestId('join-package-pay'));
    expect(mockStart).toHaveBeenCalledTimes(1);
    expect(mockStart.mock.calls[0][0]).toMatchObject({ id: 'pkg-b' });
  });

  it('F1 Check again and "Not now" stay usable (no dead end)', async () => {
    const ui = await unclearOnB();
    await fireEvent.press(ui.getByTestId('payment-check-again'));
    expect(mockCheckAgain).toHaveBeenCalledTimes(1);
    expect(ui.getByTestId('join-package-not-now').props.accessibilityState).not.toMatchObject({ disabled: true });
    await fireEvent.press(ui.getByTestId('join-package-not-now'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('F1 settled not paid (the notice no longer offers Check again): the rows unlock and a tap picks', async () => {
    const ui = await unclearOnB();
    mockNotice = NOT_CHARGED;
    await ui.rerender(<JoinPackageScreen join={THREE} onClose={onClose} />);
    expect(disabledOf(ui)).toEqual([false, false, false]);
    await fireEvent.press(row(ui, 'pkg-a'));
    expect(mockClearNotice).toHaveBeenCalled();
    expect(title(ui)).toBe('Strength coaching');
  });

  it('F1 settled paid: the rows stay locked, as after any payment', async () => {
    const ui = await unclearOnB();
    mockNotice = null;
    mockPhase = 'success';
    await ui.rerender(<JoinPackageScreen join={THREE} onClose={onClose} />);
    expect(disabledOf(ui)).toEqual([true, true, true]);
  });
});

describe('F3 a package the coach removed (404): the join is re-read and its row goes (LS C2, LO N2)', () => {
  it('F3 PACKAGE_NOT_FOUND for row 2 re-reads the same join; row 2 goes, the pick falls back to the default, and pay buys it', async () => {
    const ui = await render(<JoinPackageScreen join={THREE} onClose={onClose} />);
    await fireEvent.press(row(ui, 'pkg-b'));
    await fireEvent.press(ui.getByTestId('join-package-pay'));
    expect(mockStart).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'pkg-b' }));
    // The hook shows the notice, then asks the surface to reload (usePackagePurchase.ts:359-361).
    mockAttach.mockResolvedValue(answer(withOptions(BASE, [A, C])));
    mockNotice = GONE;
    expect(typeof mockOptions.onReloadNeeded).toBe('function');
    await act(async () => {
      (mockOptions.onReloadNeeded as () => void)();
    });
    await settle();
    expect(mockAttach).toHaveBeenCalledTimes(1);
    expect(mockAttach).toHaveBeenCalledWith('GP-SAM');
    expect(rows(ui).map((r) => r.props.testID)).toEqual(['join-package-option-pkg-a', 'join-package-option-pkg-c']);
    expect(title(ui)).toBe('Strength coaching');
    expect(row(ui, 'pkg-a').props.accessibilityState).toMatchObject({ selected: true });
    mockStart.mockClear();
    await fireEvent.press(ui.getByTestId('join-package-pay'));
    expect(mockStart).toHaveBeenCalledTimes(1);
    expect(mockStart.mock.calls[0][0]).toMatchObject({ id: 'pkg-a' });
    expect((await readPendingJoin())?.package.id).toBe('pkg-a');
  });

  it('F3 a reload while the pick is still listed (terms moved) keeps the pick, with its fresh quote', async () => {
    const ui = await render(<JoinPackageScreen join={THREE} onClose={onClose} />);
    await fireEvent.press(row(ui, 'pkg-b'));
    const freshB = { ...B, quote: quote(9900, '2026-11-20T12:00:00.000Z') };
    mockAttach.mockResolvedValue(answer(withOptions(BASE, [A, freshB, C])));
    expect(typeof mockOptions.onReloadNeeded).toBe('function');
    await act(async () => {
      (mockOptions.onReloadNeeded as () => void)();
    });
    await settle();
    expect(title(ui)).toBe('Nutrition coaching');
    await fireEvent.press(ui.getByTestId('join-package-pay'));
    expect(mockStart.mock.calls[0][0]).toMatchObject({ id: 'pkg-b', quote: { firstChargeAt: '2026-11-20T12:00:00.000Z' } });
  });

  it("F3 one package (today's tree): a reload request changes nothing and re-reads nothing", async () => {
    const ui = await render(<JoinPackageScreen join={BASE} onClose={onClose} />);
    mockNotice = GONE;
    await act(async () => {
      (mockOptions.onReloadNeeded as (() => void) | undefined)?.();
    });
    await settle();
    expect(mockAttach).not.toHaveBeenCalled();
    expect(title(ui)).toBe('Strength coaching');
    expect(rows(ui)).toHaveLength(0);
  });
});

describe('F4 the rows wait for the resume re-read (LO C3, LS C5)', () => {
  it('F4 while the re-read is pending every row reads disabled and a tap is ignored; once it lands the rows work', async () => {
    let land: (v: unknown) => void = () => undefined;
    mockAttach.mockImplementation(() => new Promise((res) => { land = res; }));
    const ui = await render(<JoinPackageScreen join={THREE} resumed onClose={onClose} />);
    expect(disabledOf(ui)).toEqual([true, true, true]);
    await fireEvent.press(row(ui, 'pkg-b'));
    expect(title(ui)).toBe('Strength coaching');
    expect(mockClearNotice).not.toHaveBeenCalled();
    await act(async () => {
      land(answer(THREE));
    });
    await settle();
    expect(disabledOf(ui)).toEqual([false, false, false]);
    await fireEvent.press(row(ui, 'pkg-b'));
    expect(title(ui)).toBe('Nutrition coaching');
  });
});

describe("F5 the picked package's terms sit inside its row (LO C2, LS C1)", () => {
  // Every testID on the path from the root to the node with this testID.
  type Node = { props?: Record<string, unknown>; children?: unknown[] | null };
  const pathTo = (node: unknown, id: string): string[] | null => {
    if (!node || typeof node !== 'object') return null;
    const n = node as Node;
    const here = typeof n.props?.testID === 'string' ? [n.props.testID as string] : [];
    if (n.props?.testID === id) return here;
    for (const c of n.children ?? []) {
      const p = pathTo(c, id);
      if (p) return [...here, ...p];
    }
    return null;
  };

  const inRow = (id: string) => ['join-package', 'join-package-scroll', `join-package-option-${id}`, 'plan-terms'];

  it('F5 with rows: the terms render once, inside the picked row; a new pick moves them', async () => {
    const ui = await render(<JoinPackageScreen join={THREE} onClose={onClose} />);
    expect(ui.getAllByTestId('plan-terms')).toHaveLength(1);
    expect(pathTo(ui.toJSON(), 'plan-terms')).toEqual(inRow('pkg-a'));
    await fireEvent.press(row(ui, 'pkg-b'));
    expect(ui.getAllByTestId('plan-terms')).toHaveLength(1);
    expect(pathTo(ui.toJSON(), 'plan-terms')).toEqual(inRow('pkg-b'));
    expect(firstCharge(ui)).toBe(
      'You pay $99.00 today for your first month. Your next charge of $99.00 is on November 16, 2026.',
    );
  });

  it.each([
    ['no list', BASE],
    ['a list of one', withOptions(BASE, [A])],
  ] as const)("F5 %s: the terms stay in today's place, outside any row", async (_k, join) => {
    const ui = await render(<JoinPackageScreen join={join} onClose={onClose} />);
    expect(ui.getAllByTestId('plan-terms')).toHaveLength(1);
    expect(pathTo(ui.toJSON(), 'plan-terms')).toEqual(['join-package', 'join-package-scroll', 'plan-terms']);
  });
});
