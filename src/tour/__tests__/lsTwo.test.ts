/** LS attack: two phones of one person, open at the same time, each with its own storage, against one account. */
const mockDisks: Array<Map<string, string>> = [];
jest.mock('@react-native-async-storage/async-storage', () => {
  const disk = new Map<string, string>(); mockDisks.push(disk);
  const s = { getItem: async (k: string) => disk.get(k) ?? null, setItem: async (k: string, v: string) => { disk.set(k, v); } };
  return { __esModule: true, default: s, ...s };
});

type Tour = { skipped: boolean; seen: string[] };
type Said = { seen?: string[]; skipped?: true; restart?: true };
const mockNet = {
  who: null as string | null,
  accounts: {} as Record<string, Tour>,
  mode: 'ok' as 'ok' | 'offline' | 'lost' | '500' | '403' | 'older' | 'html',
  hold: false,
  parked: [] as Array<() => void>,
  requests: 0,
  empty: 0,
};
const mockCall = async (body?: { tour: Said }) => {
  mockNet.requests += 1;
  const { who, mode } = mockNet;
  if (!who) throw new Error('nobody signed in');
  const acc = (mockNet.accounts[who] ??= { skipped: false, seen: [] });
  if (body && !Object.keys(body.tour).length) mockNet.empty += 1;
  const reaches = mode === 'ok' || mode === 'lost';
  if (body && reaches) {
    const t = body.tour;
    const before = t.restart ? { skipped: false, seen: [] } : acc;
    mockNet.accounts[who] = { skipped: before.skipped || t.skipped === true, seen: [...new Set([...before.seen, ...(t.seen ?? [])])] };
  }
  const now = mockNet.accounts[who];
  const data = mode === 'older' ? { units: 'imperial' } : mode === 'html' ? '<html>' : { tour: { skipped: now.skipped, seen: [...now.seen] } };
  if (mockNet.hold) await new Promise<void>((r) => mockNet.parked.push(r));
  if (mode === 'offline' || mode === 'lost') throw new Error('Network Error');
  if (mode === '500' || mode === '403') throw Object.assign(new Error('x'), { response: { status: Number(mode) } });
  return { data };
};
jest.mock('../../services/api', () => ({ __esModule: true, default: { get: () => mockCall(), patch: (_p: string, b: { tour: Said }) => mockCall(b) } }));


type Store = typeof import('../tourStore');
const flush = async (n = 3) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
const rng = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const IDS = ['story', 'home', 'train', 'food'];
const sorted = (t: Tour) => ({ skipped: t.skipped, seen: [...t.seen].sort() });
const makePhone = (): Store => {
  jest.resetModules();
  const store = require('../tourStore') as Store;
  void store.readTourCopy('nobody'); // imports are lazy here: the first use binds this phone's own storage
  return store;
};
const phones: Array<{ store: Store; disk: Map<string, string> }> = [];
const reset = (s: Store) => s.useTourStore.setState(s.useTourStore.getInitialState(), true);

beforeAll(async () => {
  Object.assign(mockNet, { who: 'a', accounts: {} });
  for (const name of ['probe0', 'probe1']) {
    const store = makePhone(); void store.hydrateTour(name); await flush(6);
    const at = mockDisks.filter((d) => d.has(`tgp.tour.v1:${name}`));
    process.stderr.write(`LSPROBE ${name}: storages made ${mockDisks.length}, holding it ${at.length}\n`);
    phones.push({ store, disk: at[0] }); reset(store);
  }
});
it('the two phones are two: own memory, own storage', () => {
  expect(phones[0].store).not.toBe(phones[1].store);
  expect(phones[0].disk).toBeDefined(); expect(phones[1].disk).toBeDefined();
  expect(phones[0].disk).not.toBe(phones[1].disk);
});

it.each([['nobody taps "Show the tips again"', false], ['with "Show the tips again" on both', true]])('%s', async (name, restarts) => {
  const wrong: unknown[] = []; let skips = 0;
  for (let seed = 1; seed <= 1500; seed++) {
    const r = rng(seed * 104729);
    for (const p of phones) { p.disk.clear(); reset(p.store); }
    Object.assign(mockNet, { who: 'a', accounts: {}, mode: 'ok', hold: false, parked: [], requests: 0, empty: 0 });
    const log: string[] = []; let skipped = false; const seen = new Set<string>(); const here = [false, false];
    for (const p of phones) void p.store.hydrateTour('a');
    await flush();
    for (let step = 0; step < 16; step++) {
      const i = r() < 0.5 ? 0 : 1; const { store } = phones[i]; const x = r();
      if (x < 0.12) { log.push(`${i} skip`); store.skipTour(); skipped = true; here[i] = true; }
      else if (restarts && x < 0.20) { log.push(`${i} restart`); store.restartTour(); }
      else if (x < 0.40 && store.useTourStore.getState().known) { const id = IDS[Math.floor(r() * 4)]; log.push(`${i} ${id}`); store.markSeen(id); seen.add(id); }
      else if (x < 0.55) { log.push(`${i} front`); void store.hydrateTour('a'); }
      else if (x < 0.70) { log.push(`${i} closed and opened`); await flush(); reset(store); void store.hydrateTour('a'); }
      else if (x < 0.88) { mockNet.mode = (['ok', 'ok', 'offline', 'lost', '500', 'older', 'html'] as const)[Math.floor(r() * 7)]; log.push(mockNet.mode); }
      else if (mockNet.hold) { mockNet.hold = false; log.push('answers come'); mockNet.parked.splice(0).forEach((g) => g()); }
      else { mockNet.hold = true; log.push('answers wait'); }
      if (r() < 0.6) await flush();
      if (!restarts) phones.forEach((p, k) => { const s = p.store.useTourStore.getState(); if (here[k] && s.known && !s.skipped) wrong.push({ seed, back: k, log: log.join(', ') }); if (s.skipped) here[k] = true; });
    }
    mockNet.hold = false; mockNet.mode = 'ok'; mockNet.parked.splice(0).forEach((g) => g());
    await flush();
    for (let round = 0; round < 2; round++) for (const { store } of phones) { reset(store); void store.hydrateTour('a'); await flush(); }
    const account = sorted(mockNet.accounts.a ?? { skipped: false, seen: [] }); if (account.skipped) skips += 1;
    const want = JSON.stringify(restarts ? account : { skipped, seen: [...seen].sort() });
    const got = [account, ...phones.map((p) => sorted(p.store.useTourStore.getState()))].map((t) => JSON.stringify(t));
    const open = phones.some((p) => { const u = p.store.useTourStore.getState().unsent; return u.skipped || u.restart || u.seen.length > 0; });
    if (got.some((g) => g !== want) || open) wrong.push({ seed, want, got, open, log: log.join(', ') });
  }
  process.stderr.write(`LSFUZZ two phones, ${name}: ${wrong.length} wrong of 1500, skipped at the end in ${skips}; ${JSON.stringify(wrong.slice(0, 3))}\n`);
  expect(wrong.length).toBe(0);
}, 240000);
