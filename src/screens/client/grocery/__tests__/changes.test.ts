/**
 * GROCERY-PAGE-M, point 4: a tick is never lost and never comes back: without a signal, over a restart, with a slow answer, and with
 * two phones on one list. The server here is a small one in memory that keeps rows as lists.service.ts does.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { readUserCacheSync } from '../../../../lib/userCache';
import { listsApi } from '../../../../services/api';
import { bringBackChanges, fetchOneList, GROCERY_CHANGES_KEY_PREFIX, GROCERY_KEY, remove, sendAll, tick, untick } from '../changes';
import type { ListItem } from '../lines';

jest.mock('../../../../lib/userCache', () => ({ readUserCacheSync: jest.fn() }));
jest.mock('../../../../services/api', () => ({ listsApi: { getList: jest.fn(), updateItem: jest.fn(), deleteItem: jest.fn() } }));

let server: ListItem[];
let signal: boolean;
const noSignal = () => Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });
const answer = (status: number) => Object.assign(new Error(`status ${status}`), { response: { status } });
const clients: QueryClient[] = [];
/** A phone with the page open: its reads run as the page's do. */
function phone() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  const page = new QueryObserver<ListItem[]>(client, { queryKey: GROCERY_KEY, queryFn: fetchOneList });
  page.subscribe(() => undefined);
  return client;
}
const settle = async () => { for (let i = 0; i < 30; i += 1) await new Promise((done) => setImmediate(done)); };
const shown = (client: QueryClient) => (client.getQueryData<ListItem[]>(GROCERY_KEY) ?? []).map((r) => `${r.is_checked ? 'x' : '-'} ${r.id}`);
const kept = async (user = 'ann') => JSON.parse((await AsyncStorage.getItem(GROCERY_CHANGES_KEY_PREFIX + user)) ?? 'null');
function held<T>() { let open!: (value: T) => void; const gate = new Promise<T>((ok) => { open = ok; }); return { gate, open }; }

beforeEach(async () => {
  await AsyncStorage.clear();
  signal = true;
  server = ['milk', 'eggs', 'rice'].map((id) => ({ id, name: id, quantity: 1, is_checked: false, added_at: '2026-12-28T10:00:00Z' }));
  jest.mocked(readUserCacheSync).mockReturnValue({ id: 'ann' } as never);
  jest.mocked(listsApi.getList).mockReset().mockImplementation(async (type) => { if (!signal) throw noSignal(); return { data: type === 'grocery' ? server.map((r) => ({ ...r })) : [] } as never; });
  jest.mocked(listsApi.updateItem).mockReset().mockImplementation(async (id, data) => {
    if (!signal) throw noSignal();
    if (!server.some((r) => r.id === id)) throw answer(404);
    server = server.map((r) => (r.id === id ? { ...r, ...data } : r));
    return {} as never;
  });
  jest.mocked(listsApi.deleteItem).mockReset().mockImplementation(async (id) => {
    if (!signal) throw noSignal();
    if (!server.some((r) => r.id === id)) throw answer(404);
    server = server.filter((r) => r.id !== id);
    return {} as never;
  });
});
afterEach(() => { clients.splice(0).forEach((client) => client.clear()); });

it('a tick taken back frees what its last tap had ticked, then the tap before it, then what was ticked in an earlier start', async () => {
  server[0].is_checked = true;
  const ann = phone(); await settle();
  tick(ann, ['eggs'], true); await settle(); tick(ann, ['rice'], true); await settle();
  for (const left of [['x milk', 'x eggs', '- rice'], ['x milk', '- eggs', '- rice'], ['- milk', '- eggs', '- rice']]) {
    untick(ann, shown(ann).filter((r) => r[0] === 'x').map((r) => r.slice(2))); await settle();
    expect(shown(ann)).toEqual(left);
    expect(server.map((r) => `${r.is_checked ? 'x' : '-'} ${r.id}`)).toEqual(left);
  }
});

describe('no signal', () => {
  it('a tick stays, waits on the phone, stands over a failed read, and goes out once when the signal is back', async () => {
    const ann = phone(); await settle();
    signal = false;
    tick(ann, ['milk'], true); await settle();
    expect(shown(ann)).toEqual(['x milk', '- eggs', '- rice']);
    expect(await kept()).toEqual([['milk', true, false]]);
    expect(await sendAll(ann)).toBe(false);
    signal = true;
    jest.mocked(listsApi.updateItem).mockClear();
    expect(await sendAll(ann)).toBe(true); await settle();
    expect(listsApi.updateItem).toHaveBeenCalledTimes(1);
    expect(server.find((r) => r.id === 'milk')?.is_checked).toBe(true);
    expect(shown(ann)).toEqual(['x milk', '- eggs', '- rice']);
    expect(await kept()).toBeNull();
  });

  it('ticked and unticked again without a signal: only the last wish is sent', async () => {
    const ann = phone(); await settle();
    signal = false;
    tick(ann, ['milk'], true); await settle(); tick(ann, ['milk'], false); await settle();
    signal = true;
    jest.mocked(listsApi.updateItem).mockClear();
    await sendAll(ann); await settle();
    expect(jest.mocked(listsApi.updateItem).mock.calls).toEqual([['milk', { is_checked: false }]]);
    expect(shown(ann)[0]).toBe('- milk');
  });

  it('the app is closed in the shop: the next start brings the tick back over the saved list, and sends it', async () => {
    const before = phone(); await settle();
    const saved = before.getQueryData<ListItem[]>(GROCERY_KEY);
    signal = false;
    tick(before, ['eggs'], true); remove(before, ['rice']); await settle();
    // A new start: another client, the list as it was last saved, still no signal.
    const after = new QueryClient(); clients.push(after);
    after.setQueryData(GROCERY_KEY, saved);
    await bringBackChanges(after);
    expect(shown(after)).toEqual(['- milk', 'x eggs']);
    signal = true;
    expect(await sendAll(after)).toBe(true);
    expect(server.map((r) => [r.id, r.is_checked])).toEqual([['milk', false], ['eggs', true]]);
  });

  it('56 ticks without a signal do not knock 56 times: the first six say it', async () => {
    server = Array.from({ length: 56 }, (_, i) => ({ id: `f${i}`, name: `f${i}`, quantity: 1, is_checked: false, added_at: '' }));
    const ann = phone(); await settle();
    signal = false;
    tick(ann, server.map((r) => r.id), true); await settle();
    jest.mocked(listsApi.updateItem).mockClear();
    await sendAll(ann);
    expect(listsApi.updateItem).toHaveBeenCalledTimes(6);
    signal = true;
    expect(await sendAll(ann)).toBe(true);
    expect(server.every((r) => r.is_checked)).toBe(true);
  });
});

describe('a slow answer', () => {
  it('a read that began before the tick was saved does not bring it back; the next read says what the server has', async () => {
    const ann = phone(); await settle();
    const saves: Record<string, ReturnType<typeof held<object>>> = { milk: held(), eggs: held() };
    const put = jest.mocked(listsApi.updateItem).getMockImplementation()!;
    jest.mocked(listsApi.updateItem).mockImplementation(async (id, data) => { await saves[id].gate; return put(id, data); });
    tick(ann, ['milk', 'eggs'], true); await settle();
    const slow = held<{ data: ListItem[] }>();
    const old = server.map((r) => ({ ...r }));
    jest.mocked(listsApi.getList).mockImplementationOnce(() => slow.gate as never);
    void ann.refetchQueries({ queryKey: GROCERY_KEY });
    saves.milk.open({}); await settle();
    expect(server[0].is_checked).toBe(true);
    slow.open({ data: old }); await settle();
    expect(shown(ann)).toEqual(['x milk', 'x eggs', '- rice']);
    saves.eggs.open({}); await settle();
    expect(shown(ann)).toEqual(['x milk', 'x eggs', '- rice']);
    server = server.map((r) => ({ ...r, is_checked: false })); // unticked on another phone since
    await ann.refetchQueries({ queryKey: GROCERY_KEY });
    expect(shown(ann)).toEqual(['- milk', '- eggs', '- rice']);
  });

  it('a second tap while the first is on its way goes out after it, never beside it, and the last one stands', async () => {
    const ann = phone(); await settle();
    const first = held<object>();
    const order: string[] = [];
    jest.mocked(listsApi.updateItem).mockImplementationOnce(async (id, data) => { await first.gate; order.push(`first ${data.is_checked}`); server = server.map((r) => (r.id === id ? { ...r, ...data } : r)); return {} as never; });
    tick(ann, ['milk'], true); await settle();
    tick(ann, ['milk'], false); await settle();
    expect(listsApi.updateItem).toHaveBeenCalledTimes(1);
    expect(shown(ann)[0]).toBe('- milk');
    first.open({}); await settle();
    expect(order).toEqual(['first true']);
    expect(jest.mocked(listsApi.updateItem).mock.calls.map(([, data]) => data.is_checked)).toEqual([true, false]);
    expect(server[0].is_checked).toBe(false);
    expect(shown(ann)[0]).toBe('- milk');
  });
});

describe('two phones, one list', () => {
  it('each sees the other\'s tick with its next read, and an untick of the other phone is not held off by an old tick', async () => {
    const ann = phone(); const ben = phone(); await settle();
    tick(ann, ['milk'], true); await settle();
    await ben.refetchQueries({ queryKey: GROCERY_KEY });
    expect(shown(ben)[0]).toBe('x milk');
    tick(ben, ['milk'], false); await settle();
    await ann.refetchQueries({ queryKey: GROCERY_KEY });
    expect(shown(ann)[0]).toBe('- milk');
  });

  it('one took the row off while the other ticked it without a signal: the row goes, nothing waits for ever', async () => {
    const ann = phone(); const ben = phone(); await settle();
    signal = false; tick(ann, ['milk'], true); await settle(); signal = true;
    remove(ben, ['milk']); await settle();
    expect(await sendAll(ann)).toBe(true); await settle();
    expect(shown(ann)).toEqual(['- eggs', '- rice']);
    expect(await kept()).toBeNull();
  });
});

it('a tick the server refuses comes off again: the page never says ticked where the list does not', async () => {
  const ann = phone(); await settle();
  jest.mocked(listsApi.updateItem).mockRejectedValueOnce(answer(400));
  tick(ann, ['milk'], true); await settle();
  expect(shown(ann)[0]).toBe('- milk');
});

describe('two accounts on one phone', () => {
  it('nothing kept for one is shown, sent or written for the other', async () => {
    const app = phone(); await settle();
    signal = false;
    tick(app, ['milk'], true); await settle();
    expect(await kept('ann')).toEqual([['milk', true, false]]);
    // Ann signs out (authActions sweeps the key, the lists in memory are emptied), Bo signs in.
    jest.mocked(readUserCacheSync).mockReturnValue(null);
    await AsyncStorage.clear(); app.clear();
    jest.mocked(readUserCacheSync).mockReturnValue({ id: 'bo' } as never);
    signal = true;
    jest.mocked(listsApi.updateItem).mockClear();
    expect(await sendAll(app)).toBe(true);
    expect(listsApi.updateItem).not.toHaveBeenCalled();
    expect((await fetchOneList({ client: app })).every((r) => !r.is_checked)).toBe(true);
    expect(await AsyncStorage.getAllKeys()).toEqual([]);
  });

  it('a save that is on its way at the sign-out writes nothing afterwards', async () => {
    const app = phone(); await settle();
    const slow = held<object>();
    jest.mocked(listsApi.updateItem).mockImplementationOnce(() => slow.gate.then(() => { throw noSignal(); }) as never);
    tick(app, ['milk'], true); await settle();
    jest.mocked(readUserCacheSync).mockReturnValue(null);
    await AsyncStorage.clear();
    slow.open({}); await settle();
    expect(await AsyncStorage.getAllKeys()).toEqual([]);
  });
});
