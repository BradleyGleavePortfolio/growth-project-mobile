/**
 * CODE-PACKAGES-PICK-M (#ALM-E109): a paid join may carry `options`, the
 * coach's paid packages, the default first and equal to `package`
 * (CODE-PACKAGES-PICK-BE). The join keeps the list; the saved copy drops every
 * saved quote; a bad list is dropped whole and `package` stays; a join saved
 * before this build reads back as it always did; a re-read keeps the client's
 * pick while the fresh list still holds it.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  joinOutcomeOf,
  presentJoinFrom,
  readPendingJoin,
  rereadJoin,
  takePresentedJoin,
  type JoinOutcome,
} from '../joinPackage';

const mockAttach = jest.fn();
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: { post: jest.fn() },
  authApi: { attachInviteCode: (...a: unknown[]) => mockAttach(...a) },
}));
jest.mock('../userCache', () => ({ readUserCacheSync: () => null, patchUserCache: jest.fn(async () => {}) }));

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
const withOptions = (j: JoinOutcome, options: unknown[]): JoinOutcome => ({ ...j, options } as WithOptions as JoinOutcome);
const THREE = withOptions(BASE, [A, B, C]);
const KEY = 'pending_join_package.v1';
const settle = () => new Promise((r) => setTimeout(r, 0));

beforeEach(async () => {
  jest.clearAllMocks();
  takePresentedJoin();
  await AsyncStorage.clear();
});

describe('t6 the join schema and the saved copy', () => {
  it('t6 accepts `options`: the join keeps the three packages, in the server order, each with its quote', () => {
    const join = joinOutcomeOf({ coach_id: null, already_attached: false, join: THREE });
    expect(join?.package.id).toBe('pkg-a');
    expect(optionsOf(join)?.map((o) => o.id)).toEqual(['pkg-a', 'pkg-b', 'pkg-c']);
    expect(optionsOf(join)?.[1].quote).toEqual(quote(9900, NEXT));
    expect(optionsOf(joinOutcomeOf({ invite_join: THREE }))?.length).toBe(3);
  });

  it("t6 accepts `options` in the saved copy and drops each option's saved quote, as it drops the package's", async () => {
    presentJoinFrom({ coach_id: null, already_attached: false, join: THREE });
    await settle();
    const saved = await readPendingJoin();
    expect(saved?.package.quote).toBeUndefined();
    expect(optionsOf(saved)?.map((o) => o.id)).toEqual(['pkg-a', 'pkg-b', 'pkg-c']);
    for (const o of optionsOf(saved) ?? []) expect(o.quote).toBeUndefined();
    expect(optionsOf(saved)?.[1].name).toBe('Nutrition coaching');
  });

  it.each([
    ['an option with no id', [A, { ...B, id: '' }, C]],
    ['an option with no price', [A, { ...B, amount_cents: 'free' }, C]],
    ['not a list', { 0: A, 1: B }],
  ] as const)('t6 a malformed list (%s) is dropped whole; `package` stays and the join still reads', (_k, options) => {
    const join = joinOutcomeOf({ join: withOptions(BASE, options as unknown as unknown[]) });
    expect(join?.package.id).toBe('pkg-a');
    expect(join?.code).toBe('GP-SAM');
    expect(optionsOf(join)).toBeUndefined();
  });
});

describe('t4 a join saved before this build', () => {
  it('reads back exactly as before: no `options` key, no quote', async () => {
    await AsyncStorage.setItem(KEY, JSON.stringify(BASE));
    const saved = await readPendingJoin();
    const { quote: _q, ...pkg } = A;
    expect(saved).toStrictEqual({ ...BASE, package: pkg });
    expect(saved && 'options' in saved).toBe(false);
  });
});

describe('t5 a re-read keeps the pick', () => {
  // The client picked B, then "Not now": the saved join's package is B.
  const picked = (): JoinOutcome => withOptions({ ...BASE, package: B }, [A, B, C]);
  const fresh = (options: unknown[], pkg: Pkg = A): unknown => ({
    data: { role: 'student', coach_id: null, already_attached: false, join: withOptions({ ...BASE, package: pkg }, options) },
  });

  it('the server answers its default first; the pick stays the package, with its fresh quote, and is saved', async () => {
    const B2 = { ...B, quote: quote(9900, '2026-11-20T12:00:00.000Z') };
    mockAttach.mockResolvedValue(fresh([A, B2, C]));
    const join = await rereadJoin(picked());
    expect(mockAttach).toHaveBeenCalledWith('GP-SAM');
    expect(join?.package.id).toBe('pkg-b');
    expect(join?.package.quote).toEqual(B2.quote);
    expect(optionsOf(join)?.map((o) => o.id)).toEqual(['pkg-a', 'pkg-b', 'pkg-c']);
    await settle();
    expect((await readPendingJoin())?.package.id).toBe('pkg-b');
  });

  it('the pick is gone from the fresh list: the server default stands', async () => {
    mockAttach.mockResolvedValue(fresh([A, C]));
    const join = await rereadJoin(picked());
    expect(join?.package.id).toBe('pkg-a');
    await settle();
    expect((await readPendingJoin())?.package.id).toBe('pkg-a');
  });

  it('the fresh answer has no list (an older server): its package stands', async () => {
    mockAttach.mockResolvedValue({ data: { coach_id: null, already_attached: false, join: BASE } });
    expect((await rereadJoin(picked()))?.package.id).toBe('pkg-a');
  });
});
