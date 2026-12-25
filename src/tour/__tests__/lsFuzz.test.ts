/** LS attack: random taps, closes, sign-outs, late, lost and failing answers, against a plain model of what the person said. */
import AsyncStorage from '@react-native-async-storage/async-storage';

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

import { hydrateTour, markSeen, restartTour, skipTour, useTourStore } from '../tourStore';

const flush = async (n = 3) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
const rng = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const IDS = ['story', 'home', 'train', 'food'];
const sorted = (t: Tour) => ({ skipped: t.skipped, seen: [...t.seen].sort() });

it.each(['one person', 'two people'])('%s: what the person said last is what the account and the phone hold at the end', async (people) => {
  const wrong: unknown[] = [];
  for (let seed = 1; seed <= 1500; seed++) {
    const r = rng(seed * 7919);
    await AsyncStorage.clear();
    useTourStore.setState(useTourStore.getInitialState(), true);
    Object.assign(mockNet, { who: null, accounts: {}, mode: 'ok', hold: false, parked: [], requests: 0, empty: 0 });
    const model: Record<string, Tour> = {};
    const log: string[] = [];
    let triggers = 0;
    let user: string | null = null;
    const signIn = async (id: string) => { user = id; mockNet.who = id; model[id] ??= { skipped: false, seen: [] }; triggers += 1; void hydrateTour(id); if (r() < 0.8) await flush(); };
    const leave = () => { useTourStore.setState(useTourStore.getInitialState(), true); user = null; mockNet.who = null; };
    await signIn('a');
    for (let step = 0; step < 14; step++) {
      const x = r();
      const me = user ? model[user] : null;
      if (!user) { const id: string = people === 'two people' && r() < 0.5 ? 'b' : 'a'; log.push(`in ${id}`); await signIn(id); continue; }
      if (x < 0.16) { log.push('skip'); skipTour(); triggers += 1; me!.skipped = true; }
      else if (x < 0.30) { log.push('restart'); restartTour(); triggers += 1; Object.assign(me!, { skipped: false, seen: [] }); }
      else if (x < 0.46) { const id = IDS[Math.floor(r() * 4)]; if (useTourStore.getState().known) { log.push(`seen ${id}`); markSeen(id); triggers += 1; if (!me!.seen.includes(id)) me!.seen.push(id); } }
      else if (x < 0.60) { log.push('front'); triggers += 1; void hydrateTour(user); }
      else if (x < 0.72) { log.push('close/sign out'); await flush(); leave(); }
      else if (x < 0.90) { mockNet.mode = (['ok', 'offline', 'lost', '500', '403', 'older', 'html'] as const)[Math.floor(r() * 7)]; log.push(mockNet.mode); }
      else if (mockNet.hold) { log.push('answers come'); mockNet.hold = false; mockNet.parked.splice(0).forEach((g) => g()); }
      else { log.push('answers wait'); mockNet.hold = true; }
      if (r() < 0.6) await flush();
    }
    // At the end everything answers and each person opens the app once more, then comes to the front once.
    mockNet.hold = false; mockNet.mode = 'ok';
    mockNet.parked.splice(0).forEach((g) => g());
    await flush();
    for (const id of Object.keys(model)) {
      leave(); await signIn(id); await flush(); triggers += 1; void hydrateTour(id); await flush();
      const s = useTourStore.getState();
      const good = JSON.stringify(sorted(model[id])) === JSON.stringify(sorted(mockNet.accounts[id] ?? { skipped: false, seen: [] }))
        && JSON.stringify(sorted(s)) === JSON.stringify(sorted(model[id])) && !s.unsent.skipped && !s.unsent.restart && !s.unsent.seen.length;
      if (!good) wrong.push({ seed, id, said: model[id], account: mockNet.accounts[id], phone: sorted(s), unsent: s.unsent, log: log.join(', ') });
    }
    // Not more than two requests a trigger: its own, and one more for a tap that came while one was under way.
    if (mockNet.requests > triggers || mockNet.empty) wrong.push({ seed, requests: mockNet.requests, triggers, empty: mockNet.empty });
  }
  console.log(`LSFUZZ ${people}: ${wrong.length} wrong of 1500; ${JSON.stringify(wrong.slice(0, 4))}`);
  expect(wrong.length).toBe(0);
}, 240000);

describe('two phones of one person, both open at the same time', () => {
  type Phone = { store: typeof import('../tourStore'); storage: typeof AsyncStorage };
  beforeEach(() => { Object.assign(mockNet, { who: 'a', accounts: {}, mode: 'ok', hold: false, parked: [] }); });
  const makePhone = (): Phone => {
    let p: Phone | null = null;
    jest.isolateModules(() => {
      const storage = require('@react-native-async-storage/async-storage');
      p = { store: require('../tourStore'), storage: storage.default ?? storage };
      void p.store.readTourCopy('nobody'); // imports here are lazy: the first use must happen inside, or both phones share one storage
    });
    return p!;
  };
  it('no "Show the tips again" on either: one Skip anywhere is a Skip everywhere at the end, never undone on the way, and no seen part is lost', async () => {
    const phones = [makePhone(), makePhone()];
    // The two phones must not share a storage, or this proves nothing (it did in my first run).
    void phones[0].store.hydrateTour('probe'); await flush();
    expect([await phones[0].storage.getItem('tgp.tour.v1:probe'), await phones[1].storage.getItem('tgp.tour.v1:probe')]).toEqual([expect.any(String), null]);
    const wrong: unknown[] = [];
    for (let seed = 1; seed <= 800; seed++) {
      const r = rng(seed * 104729);
      for (const p of phones) { await p.storage.clear(); p.store.useTourStore.setState(p.store.useTourStore.getInitialState(), true); }
      Object.assign(mockNet, { who: 'a', accounts: {}, mode: 'ok', hold: false, parked: [], requests: 0, empty: 0 });
      const log: string[] = [];
      let skipped = false;
      const seen = new Set<string>();
      const here = [false, false]; // this phone was told, or told us, of the skip
      for (const p of phones) void p.store.hydrateTour('a');
      await flush();
      for (let step = 0; step < 16; step++) {
        const i = r() < 0.5 ? 0 : 1; const { store } = phones[i]; const x = r();
        if (x < 0.12) { log.push(`${i} skip`); store.skipTour(); skipped = true; here[i] = true; }
        else if (x < 0.40 && store.useTourStore.getState().known) { const id = IDS[Math.floor(r() * 4)]; log.push(`${i} ${id}`); store.markSeen(id); seen.add(id); }
        else if (x < 0.55) { log.push(`${i} front`); void store.hydrateTour('a'); }
        else if (x < 0.70) { log.push(`${i} closed and opened`); await flush(); store.useTourStore.setState(store.useTourStore.getInitialState(), true); void store.hydrateTour('a'); }
        else if (x < 0.88) { mockNet.mode = (['ok', 'ok', 'offline', 'lost', '500', 'older', 'html'] as const)[Math.floor(r() * 7)]; log.push(mockNet.mode); }
        else if (mockNet.hold) { mockNet.hold = false; log.push('answers come'); mockNet.parked.splice(0).forEach((g) => g()); }
        else { mockNet.hold = true; log.push('answers wait'); }
        if (r() < 0.6) await flush();
        phones.forEach((p, k) => { const s = p.store.useTourStore.getState(); if (here[k] && s.known && !s.skipped) wrong.push({ seed, back: k, log: log.join(', ') }); if (s.skipped) here[k] = true; });
      }
      mockNet.hold = false; mockNet.mode = 'ok'; mockNet.parked.splice(0).forEach((g) => g());
      await flush();
      for (let round = 0; round < 2; round++) for (const { store } of phones) {
        store.useTourStore.setState(store.useTourStore.getInitialState(), true); void store.hydrateTour('a'); await flush();
      }
      const want = JSON.stringify({ skipped, seen: [...seen].sort() });
      const got = [mockNet.accounts.a ?? { skipped: false, seen: [] }, ...phones.map((p) => p.store.useTourStore.getState())].map((t) => JSON.stringify(sorted(t)));
      if (got.some((g) => g !== want)) wrong.push({ seed, want, got, log: log.join(', ') });
    }
    console.log(`LSFUZZ two phones: ${wrong.length} wrong of 800; ${JSON.stringify(wrong.slice(0, 4))}`);
    expect(wrong.length).toBe(0);
  }, 240000);
});
