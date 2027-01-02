/**
 * OK-SEND: "I have the OK" goes to the server too, once, and nothing on the pages changes. An OK that is on the phone already goes
 * when the app opens signed in; one that did not get through waits on the phone. The real hook, stores, request layer (axios with
 * its interceptors) and sign-in copies, over a pretend server at the transport.
 */
import { act, cleanup, renderHook } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import * as SecureStore from 'expo-secure-store';
import api from '../../services/api';
import { clearUserCache, setUserCache } from '../../lib/userCache';
import { secureStorage } from '../../services/secureStorage';
import { PHYSICIAN_LAST_KEY, PHYSICIAN_OK_KEY, stopKeepingPhysicianAnswer } from '../../storage/physicianOk';
import { authEvents } from '../../utils/authEvents';
import { usePhysicianOk } from '../usePhysicianOk';

const mockOpen = new Set<() => void>();
jest.mock('../useRefreshOnOpen', () => ({
  useRefreshOnOpen: (again: () => void) => {
    const latest = jest.requireActual('react').useRef(again);
    latest.current = again;
    jest.requireActual('react').useEffect(() => { const go = () => latest.current(); mockOpen.add(go); return () => { mockOpen.delete(go); }; }, []);
  },
}));

const OK_URL = '/me/onboarding/physician-ok';
const SENT_KEY = 'physician_ok_sent';
const secure = (SecureStore as unknown as { __store: Map<string, string> }).__store;
const part = (of: object) => Buffer.from(JSON.stringify(of)).toString('base64').replace(/=+$/, '');
/** Made-up, unsigned. */
const token = (sub: string) => `${part({ alg: 'none' })}.${part({ sub })}.x`;

/** The pretend server: whose OK it holds, by the sign-in of the request. `route` false: the server of before. */
let server: { signal: boolean; route: boolean; days: Record<string, string | null> };
let posts: { by: string; body: unknown }[];
let answer: () => Promise<void>;
const sub = (c: InternalAxiosRequestConfig) => JSON.parse(Buffer.from(String(c.headers?.Authorization).split('.')[1], 'base64').toString()).sub as string;

const settle = (ms = 50) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const signIn = async (id: string) => {
  await secureStorage.setItem('supabase_token', token(`sub-${id}`));
  await secureStorage.setItem('supabase_refresh_token', 'r');
  await setUserCache({ id, email: `${id}@example.test`, role: 'client' });
  authEvents.emit('login');
};
/** What services/authActions.signOut does to these keys, in its order. */
const signOut = async () => {
  stopKeepingPhysicianAnswer();
  await Promise.all([clearUserCache(), ...['supabase_token', 'supabase_refresh_token', PHYSICIAN_OK_KEY, PHYSICIAN_LAST_KEY, SENT_KEY].map((k) => secureStorage.removeItem(k))]);
  authEvents.emit('logout');
};
/** The app is closed and opened: Home and its tile ask, as two pages. */
const open = async () => {
  await cleanup();
  const { result } = await renderHook(() => [usePhysicianOk(), usePhysicianOk()] as const);
  await settle();
  return () => result.current[0];
};
/** The app comes back to the front. */
const back = async () => { await act(async () => { mockOpen.forEach((go) => go()); }); await settle(); };
const tap = async (now: () => { haveIt: () => void }) => { await act(async () => { now().haveIt(); }); await settle(); };
let day = Date.parse('2027-01-04T09:00:00Z');
/** The next day, so that the hour for which an answered server is left alone is over. */
const later = () => { day += 24 * 3_600_000; jest.setSystemTime(day); };

beforeEach(async () => {
  jest.useFakeTimers();
  secure.clear();
  await AsyncStorage.clear();
  later();
  server = { signal: true, route: true, days: {} };
  posts = [];
  answer = async () => undefined;
  api.defaults.adapter = async (config) => {
    const reply = (status: number, data: unknown) => ({ status, data, statusText: '', headers: {}, config });
    const refuse = (status: number) => { throw new AxiosError(`HTTP ${status}`, 'ERR_BAD_REQUEST', config, {}, reply(status, {})); };
    if (!server.signal) throw new AxiosError('Network Error', 'ERR_NETWORK', config);
    if (config.url === '/me/onboarding') {
      return reply(200, { answers: { P2: 'yes' }, completed: true, ...(server.route ? { physician_ok_at: server.days[sub(config)] ?? null } : {}) });
    }
    if (config.url !== OK_URL || config.method !== 'post') return refuse(404);
    posts.push({ by: sub(config), body: JSON.parse(config.data as string) });
    await answer();
    if (!server.route) return refuse(404);
    const day = (server.days[sub(config)] ??= new Date().toISOString());
    return reply(200, { physician_ok_at: day });
  };
  await signIn('client-a');
});
afterEach(async () => { await cleanup(); jest.restoreAllMocks(); jest.useRealTimers(); });

it('an OK that is on the phone already is sent once, however often the app is opened, and stays on the phone', async () => {
  secure.set(PHYSICIAN_OK_KEY, 'client-a');
  for (let i = 0; i < 100; i += 1) {
    const now = await open();
    expect(now()).toMatchObject({ known: true, waits: false });
    if (i % 10 === 0) { later(); await back(); }
  }
  expect(posts).toEqual([{ by: 'sub-client-a', body: {} }]);
  expect(secure.get(PHYSICIAN_OK_KEY)).toBe('client-a');
});

it('a tap is sent once, also when two pages say it at once, and holds after the next start', async () => {
  const now = await open();
  expect(now().waits).toBe(true);
  await act(async () => { now().haveIt(); now().haveIt(); });
  expect(now().waits).toBe(false);
  await settle();
  await back();
  expect((await open())().waits).toBe(false);
  expect(posts).toHaveLength(1);
  expect(server.days['sub-client-a']).toEqual(expect.any(String));
});

it('who has not said it sends nothing', async () => {
  await open();
  await back();
  expect(posts).toEqual([]);
});

it('without a signal the OK stays on the phone and goes when the app comes back to the front with one', async () => {
  const now = await open();
  server.signal = false;
  await tap(now);
  await back();
  expect(now().waits).toBe(false);
  expect(secure.get(PHYSICIAN_OK_KEY)).toBe('client-a');
  expect(secure.has(SENT_KEY)).toBe(false);
  server.signal = true;
  await back();
  await back();
  expect(posts).toHaveLength(1);
  expect(secure.get(PHYSICIAN_OK_KEY)).toBe('client-a');
});

it('a server without the route changes nothing: asked once in an hour at most, and sent once it has the route', async () => {
  server.route = false;
  const now = await open();
  await tap(now);
  for (let i = 0; i < 10; i += 1) await back();
  expect(posts).toHaveLength(1);
  expect((await open())()).toMatchObject({ known: true, waits: false });
  expect(secure.get(PHYSICIAN_OK_KEY)).toBe('client-a');
  server.route = true;
  later();
  await open();
  expect(posts).toHaveLength(2);
  expect(server.days['sub-client-a']).toEqual(expect.any(String));
  later();
  await open();
  expect(posts).toHaveLength(2);
});

it('a phone too full to keep the mark that it was sent sends it once an hour at most, not at every look at Home', async () => {
  secure.set(PHYSICIAN_OK_KEY, 'client-a');
  const write = SecureStore.setItemAsync as jest.Mock;
  const real = write.getMockImplementation() as (k: string, v: string) => Promise<void>;
  write.mockImplementation(async (k: string, v: string) => { if (k === SENT_KEY) throw new Error('full'); return real(k, v); });
  await open();
  for (let i = 0; i < 10; i += 1) await back();
  expect(posts).toHaveLength(1);
  expect(secure.get(PHYSICIAN_OK_KEY)).toBe('client-a');
  write.mockImplementation(real);
  later();
  await back();
  expect(posts).toHaveLength(2);
  expect(secure.get(SENT_KEY)).toBe('client-a');
});

describe('two accounts on one phone', () => {
  it('the OK of one is not sent for the other', async () => {
    secure.set(PHYSICIAN_OK_KEY, 'client-a');
    await signIn('client-b');
    const now = await open();
    await back();
    expect(posts).toEqual([]);
    expect(now().waits).toBe(true);
  });

  it('another sign-in while the OK is on its way out: it is not sent with the new sign-in', async () => {
    secure.set(PHYSICIAN_OK_KEY, 'client-a');
    const read = SecureStore.getItemAsync as jest.Mock;
    const real = read.getMockImplementation() as (k: string) => Promise<string | null>;
    let reads = 0;
    // The request layer reads the sign-in after the send has begun: by then somebody else has signed in.
    read.mockImplementation(async (k: string) => {
      if (k === SENT_KEY) { reads += 1; secure.set('supabase_token', token('sub-client-b')); }
      return real(k);
    });
    await open();
    read.mockImplementation(real);
    expect(reads).toBeGreaterThan(0);
    expect(posts).toEqual([]);
    expect(secure.has(SENT_KEY)).toBe(false);
  });

  it('a sign-out while the send is on its way leaves nothing of it on the phone, and the next person sends nothing', async () => {
    let arrive: () => void = () => undefined;
    answer = () => new Promise((done) => { arrive = done; });
    const now = await open();
    await tap(now);
    expect(posts).toHaveLength(1);
    await act(async () => { await signOut(); });
    await act(async () => { arrive(); });
    await settle();
    expect([...secure.keys()].filter((k) => k.startsWith('physician'))).toEqual([]);
    answer = async () => undefined;
    await act(async () => { await signIn('client-b'); });
    expect((await open())().waits).toBe(true);
    expect(posts).toHaveLength(1);
  });
});

it('a question that turns to yes later: the server asks anew, the phone does not say the old OK again by itself, a new tap does', async () => {
  const now = await open();
  await tap(now);
  expect(posts).toHaveLength(1);
  server.days['sub-client-a'] = null; // the server takes the OK away with a new yes
  await open();
  await back();
  later();
  await open();
  await back();
  expect(posts).toHaveLength(1);
  await act(async () => { await signOut(); });
  await act(async () => { await signIn('client-a'); });
  const again = await open();
  expect(again().waits).toBe(true);
  server.signal = false;
  await tap(again);
  server.signal = true;
  await back();
  expect(posts).toHaveLength(2);
  expect(server.days['sub-client-a']).toEqual(expect.any(String));
});

it.each([['sent', {}], ['without the route', { route: false }], ['without a signal', { signal: false }]])('nothing of it is written to a log: %s', async (_how, how) => {
  const now = await open();
  const said = (['log', 'info', 'warn', 'error', 'debug'] as const).map((level) => jest.spyOn(console, level).mockImplementation(() => undefined));
  Object.assign(server, how);
  await tap(now);
  await back();
  said.forEach((spy) => expect(spy).not.toHaveBeenCalled());
  expect(posts.every(({ body }) => JSON.stringify(body) === '{}')).toBe(true);
});
