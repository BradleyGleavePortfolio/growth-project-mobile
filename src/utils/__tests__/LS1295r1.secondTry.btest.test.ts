/** LS round 1, #1295: which password counts last, and what is said, with a server that keeps what it was sent. Real: supabaseAuth and the library. */
import { __setSupabaseForTests, updateSupabasePassword } from '../supabaseAuth';

const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const tokenOf = (sub: string) => `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub, exp: 4102444800 })}.c2lnbmF0dXJl`;
let mockToken = '';
jest.mock('../../services/secureStorage', () => ({ secureStorage: { getItem: jest.fn(async (key: string) => (key === 'supabase_token' ? mockToken : 'refresh-test')) } }));
jest.mock('../../config/env', () => ({ env: { SUPABASE_URL: 'https://project.example.test', SUPABASE_ANON_KEY: 'anon-test-key' } }));
const NO_ANSWER = 'No answer yet. Check your connection, then tap again.';
type Wire = (init: RequestInit) => Promise<unknown>;
const USER = { id: 'u1', aud: 'authenticated', email: 'one@example.org', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const answer = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body, headers: { get: () => null } });
const lost: Wire = async () => { throw new TypeError('Network request failed'); };
let current: string;
let look: Wire;
let change: Wire;
let ends: (() => void)[];
const realFetch = global.fetch;
const passwordOf = (init: RequestInit) => (JSON.parse(String(init.body)) as { password: string }).password;
const takes: Wire = async (init) => {
  if (passwordOf(init) === current) return answer(422, { error_code: 'same_password', msg: 'New password should be different from the old password.' });
  current = passwordOf(init);
  return answer(200, USER);
};
const takesAndIsLost: Wire = async (init) => { await takes(init); throw new TypeError('Network request failed'); };
/** The server takes it; the line then says nothing until the phone's request ends. */
const takesAndHangs: Wire = async (init) => { const a = await takes(init); return new Promise((done) => { ends.push(() => done(a)); }); };
const hangs: Wire = () => new Promise((_, fail) => { ends.push(() => fail(new TypeError('Network request failed'))); });
const after = (ms: number) => jest.advanceTimersByTimeAsync(ms);
const start = (password: string) => {
  const it: { said?: { ok: boolean; message?: string } } = {};
  void updateSupabasePassword(password).then((r) => { it.said = r; });
  return it;
};
beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  mockToken = tokenOf('u1');
  [current, look, change, ends] = ['Old-passw0rd', async () => answer(200, USER), takes, []];
  global.fetch = ((_: string, init: RequestInit) => (init.method === 'PUT' ? change(init) : look(init))) as never;
  __setSupabaseForTests(async () => jest.requireActual('@supabase/supabase-js'));
});
afterEach(async () => {
  ends.splice(0).forEach((end) => end());
  await after(0);
  global.fetch = realFetch;
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it.each([
  ['its answer was lost, then the line is down at once', takesAndIsLost, lost],
  ['its answer was lost, then the line hangs', takesAndIsLost, hangs],
  ['it still hangs, then the line is down at once', takesAndHangs, lost],
  ['it still hangs, then the line hangs too', takesAndHangs, hangs],
])('LS O5 [B]: the first change went through but %s: the second try does not say "was not changed"', async (_, first, second) => {
  change = first;
  start('New-passw0rd');
  await after(15100);
  expect(current).toBe('New-passw0rd');
  look = second;
  const two = start('New-passw0rd');
  await after(15100);
  expect(two.said?.message).not.toMatch(/was not changed/);
});
