/** Seat LO, round 2 of #1295: what the call remembers, seen by the next person on the same phone. Meant to be red (C1). */
import { __setSupabaseForTests, updateSupabasePassword } from '../supabaseAuth';

const mockTokens: { now: string } = { now: '' };
jest.mock('../../services/secureStorage', () => ({
  secureStorage: { getItem: jest.fn(async (key: string) => (key === 'supabase_token' ? mockTokens.now : 'refresh-test')) },
}));
jest.mock('../../config/env', () => ({ env: { SUPABASE_URL: 'https://project.example.test', SUPABASE_ANON_KEY: 'anon-test-key' } }));

const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const tokenOf = (id: string) => `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: id, exp: 4102444800 })}.c2lnbmF0dXJl`;
const user = (id: string) => ({ id, aud: 'authenticated', email: `${id}@example.org`, app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' });
const reply = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body, headers: { get: () => null } });
let puts: { who: string; password: string; give: (r: unknown) => void; fail: () => void }[] = [];
let lookFails = false;
const realFetch = global.fetch;
const after = (ms: number) => jest.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  [puts, lookFails] = [[], false];
  global.fetch = ((_: string, init: RequestInit) => {
    const auth = JSON.stringify(init.headers instanceof Headers ? Object.fromEntries((init.headers as never as { entries(): Iterable<[string, string]> }).entries()) : init.headers);
    const who = auth.includes(tokenOf('second')) ? 'second' : 'first';
    if (init.method !== 'PUT') return lookFails ? Promise.reject(new TypeError('Network request failed')) : Promise.resolve(reply(200, user(who)));
    return new Promise((done, fail) => {
      puts.push({ who, password: (JSON.parse(String(init.body)) as { password: string }).password, give: done, fail: () => fail(new TypeError('gone')) });
    });
  }) as never;
  __setSupabaseForTests(async () => jest.requireActual('@supabase/supabase-js'));
  mockTokens.now = tokenOf('first');
});
afterEach(async () => {
  puts.forEach((p) => p.fail());
  await after(0);
  global.fetch = realFetch;
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it('LO C1a: the late yes of the first person does not end the try of the next person as done', async () => {
  void updateSupabasePassword('Same-passw0rd', { onLate: jest.fn() });
  await after(15100);
  mockTokens.now = tokenOf('second');
  let said: unknown;
  void updateSupabasePassword('Same-passw0rd').then((r) => { said = r; });
  await after(0);
  expect(puts.map((p) => p.who)).toEqual(['first', 'second']); // each change goes with its own sign-in
  puts[0].give(reply(200, user('first')));
  await after(0);
  puts[1].give(reply(422, { code: 'weak_password', msg: 'weak', weak_password: { reasons: ['length'] } }));
  await after(0);
  expect(said).toMatchObject({ ok: false });
});

it('LO C1b: the next person, with no line at all and nothing sent, is told that nothing was changed', async () => {
  void updateSupabasePassword('First-passw0rd');
  await after(15100);
  mockTokens.now = tokenOf('second');
  lookFails = true;
  let said: { message?: string } = {};
  void updateSupabasePassword('Other-passw0rd').then((r) => { said = r as never; });
  await after(15100);
  expect(puts.length).toBe(1);
  expect(said.message).toContain('was not changed');
});

it('LO control: the same person, with a mark standing, is not told that nothing was changed', async () => {
  void updateSupabasePassword('First-passw0rd');
  await after(15100);
  lookFails = true;
  let said: { message?: string } = {};
  void updateSupabasePassword('Other-passw0rd').then((r) => { said = r as never; });
  await after(15100);
  expect(said.message).toContain('No answer yet');
});
