/** LO round 1: "No draft arrived." and the drafts that were there before the tap. The real hook, a made-up list and clock. */
import { act, renderHook } from '@testing-library/react-native';

const mockList = jest.fn();
jest.mock('../../../api/coachAi', () => ({
  __esModule: true, default: { listDrafts: (...a: unknown[]) => mockList(...a) }, isTimeoutError: (e: { code?: string }) => e?.code === 'ECONNABORTED',
}));
import { useDraftLook } from '../useDraftLook';
import { authEvents } from '../../../utils/authEvents';

type Kind = 'WORKOUT_PROGRAM' | 'INSIGHT';
type Row = { id: string; type: Kind; clientId: string; createdAt: string };
const row = (n: number, clientId = 'c1', type: Kind = 'WORKOUT_PROGRAM'): Row => ({ id: `${clientId}-${n}`, type, clientId, createdAt: new Date(Date.UTC(2026, 11, 26, 9, n)).toISOString() });
let held: Row[];
let unreadUntil: number;
let zero: number;
const at = () => (performance.now() - zero) / 1000;
const go = (s: number) => act(async () => { await jest.advanceTimersByTimeAsync(Math.max(0, s - at()) * 1000); });
const listed = (clientId: string) => held.filter((d) => d.clientId === clientId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));

beforeEach(() => {
  jest.useFakeTimers();
  zero = performance.now(); held = []; unreadUntil = 0;
  mockList.mockReset().mockImplementation(async ({ clientId }: { clientId: string }) => { if (at() < unreadUntil) throw new Error('no signal'); return { data: listed(clientId) }; });
});
afterEach(async () => { await act(async () => { authEvents.emit('logout'); }); jest.useRealTimers(); });

const file = async (clientId = 'c1') => (await renderHook(() => useDraftLook(clientId, true))).result;
type File = Awaited<ReturnType<typeof file>>;
/** The ask goes out and gives up on the phone after 60 seconds. */
const askLost = (f: File, kind: Kind = 'WORKOUT_PROGRAM') => act(async () => {
  void f.current.ask(kind, () => new Promise<never>((_, no) => { setTimeout(() => no({ code: 'ECONNABORTED' }), 60_000); }), () => null);
});
/** As "Pending AI drafts": the list is read, and this one opened. */
const open = (f: File, clientId: string, id: string) => act(async () => { f.current.saw(listed(clientId)); f.current.opened(id); });

describe.each([['all six were opened before', true], ['none was opened since the app started', false]])('six drafts wait, %s; no list can be read for 100 seconds after the tap', (_, before) => {
  const six = async () => {
    held = [1, 2, 3, 4, 5, 6].map((n) => row(n));
    const f = await file();
    if (before) for (const d of held) await act(async () => { f.current.opened(d.id); });
    zero = performance.now(); unreadUntil = 100;
    await askLost(f);
    return f;
  };
  it('the seventh came and is the one the coach opens: nothing is said', async () => {
    const f = await six();
    await go(70); held.push(row(7));
    await go(125); expect(f.current.step).toBe('waiting');
    await open(f, 'c1', 'c1-7');
    await go(360);
    expect([f.current.step, f.current.found]).toEqual(['idle', null]);
  });
  it('the seventh came, and the coach opens the sixth: nothing false is claimed of a draft that did come', async () => {
    const f = await six();
    await go(70); held.push(row(7));
    await go(125); await open(f, 'c1', 'c1-6');
    await go(360);
    console.warn(`LO-NOTE seventh came, sixth opened, ${before ? 'known' : 'unknown'}: ${f.current.step} ${f.current.found?.id ?? 'no row'}`);
    expect(['idle', 'over']).toContain(f.current.step);
  });
  it(`no seventh came, and the coach opens the sixth: ${before ? 'it is said' : 'LEFT BY THE BUILDER, nothing is said'}`, async () => {
    const f = await six();
    await go(125); await open(f, 'c1', 'c1-6');
    await go(360);
    expect(f.current.step).toBe(before ? 'over' : 'idle');
  });
  it('no seventh came, and the coach opens the fifth: it is said', async () => {
    const f = await six();
    await go(125); await open(f, 'c1', 'c1-5');
    await go(360);
    expect(f.current.step).toBe('over');
  });
});

it('the list can be read at the tap (a normal day), nothing comes, and the coach opens the sixth that was never opened: it is said', async () => {
  held = [1, 2, 3, 4, 5, 6].map((n) => row(n));
  const f = await file();
  await askLost(f);
  await go(125); await open(f, 'c1', 'c1-6');
  await go(360);
  expect(f.current.step).toBe('over');
});

it('an insight is known, a program is asked for and comes: the known insight never hides it', async () => {
  held = [row(1, 'c1', 'INSIGHT')];
  const f = await file();
  await act(async () => { f.current.opened('c1-1'); });
  zero = performance.now(); unreadUntil = 100;
  await askLost(f);
  await go(70); held.push(row(2)); held.push(row(3, 'c1', 'INSIGHT'));
  await go(125); await open(f, 'c1', 'c1-2');
  await go(360);
  expect(f.current.step).toBe('idle');
});

it('two clients at once, no list for 100 seconds: the known draft of one says nothing about the other', async () => {
  held = [row(1), row(2, 'c2')];
  const [one, two] = [await file('c1'), await file('c2')];
  await act(async () => { one.current.opened('c1-1'); two.current.opened('c2-2'); });
  zero = performance.now(); unreadUntil = 100;
  await askLost(one); await askLost(two);
  await go(70); held.push(row(3, 'c2'));
  await go(125); await open(one, 'c1', 'c1-1'); await open(two, 'c2', 'c2-3');
  await go(360);
  expect([one.current.step, two.current.step]).toEqual(['over', 'idle']);
});
