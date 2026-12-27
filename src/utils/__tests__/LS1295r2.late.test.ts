/** LS round 2, #1295: a late yes after another person signed in; a late "the same". */
import { __setSupabaseForTests, updateSupabasePassword } from '../supabaseAuth';

const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const tokenOf = (sub: string) => `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub, exp: 4102444800 })}.c2lnbmF0dXJl`;
let mockToken = '';
jest.mock('../../services/secureStorage', () => ({ secureStorage: { getItem: jest.fn(async (key: string) => (key === 'supabase_token' ? mockToken : 'refresh-test')) } }));
jest.mock('../../config/env', () => ({ env: { SUPABASE_URL: 'https://project.example.test', SUPABASE_ANON_KEY: 'anon-test-key' } }));
type Wire = (init: RequestInit) => Promise<unknown>;
const USER = { id: 'u1', aud: 'authenticated', email: 'one@example.org', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const answer = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body, headers: { get: () => null } });
const lost: Wire = async () => { throw new TypeError('Network request failed'); };
const SAME = answer(422, { error_code: 'same_password', msg: 'New password should be different from the old password.' });
let look: Wire; let change: Wire; let sentBy: string[];
const realFetch = global.fetch;
const after = (ms: number) => jest.advanceTimersByTimeAsync(ms);
const auth = (init: RequestInit) => { const h = new Headers(init.headers as never).get('authorization') ?? ''; return JSON.parse(Buffer.from(h.split('.')[1] ?? 'e30', 'base64url').toString()).sub; };
const start = (password: string, page = {}) => { const it: { said?: unknown } = {}; void updateSupabasePassword(password, page).then((r) => { it.said = r; }); return it; };
beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  mockToken = tokenOf('u1'); sentBy = []; look = async () => answer(200, USER);
  global.fetch = ((_: string, init: RequestInit) => { if (init.method !== 'PUT') return look(init); sentBy.push(auth(init)); return change(init); }) as never;
  __setSupabaseForTests(async () => jest.requireActual('@supabase/supabase-js'));
});
afterEach(() => { global.fetch = realFetch; jest.useRealTimers(); jest.restoreAllMocks(); });

it('C1 a: a late yes reaches the page of the person who has signed out', async () => {
  let give: (a: unknown) => void = () => undefined;
  change = () => new Promise((d) => { give = d; });
  const onLate = jest.fn(); let gone = false;
  const one = start('New-passw0rd', { onLate, left: () => gone });
  await after(15100);
  gone = true; mockToken = tokenOf('u2');
  give(answer(200, USER)); await after(0);
  console.log('C1a', JSON.stringify(one.said), 'told', onLate.mock.calls.length);
});
it('C1 b: same words typed by the next person, whose own change is refused', async () => {
  let give: (a: unknown) => void = () => undefined; let give2: (a: unknown) => void = () => undefined; let n = 0;
  change = () => new Promise((d) => { if (n++ === 0) give = d; else give2 = d; });
  start('New-passw0rd'); await after(15100);
  mockToken = tokenOf('u2'); const two = start('New-passw0rd'); await after(100);
  give(answer(200, USER)); await after(0); give2(answer(500, { msg: 'x' })); await after(0);
  console.log('C1b', JSON.stringify(two.said), sentBy);
});
it('C2: a late "the same" clears the marks and tells nobody', async () => {
  let give: (a: unknown) => void = () => undefined; let n = 0;
  change = () => (n++ === 0 ? new Promise((d) => { give = d; }) : lost({}));
  const onLate = jest.fn();
  const one = start('New-passw0rd', { onLate }); await after(15100);
  const two = start('New-passw0rd', { onLate }); await after(0);
  give(SAME); await after(0); look = lost;
  const three = start('New-passw0rd', { onLate }); await after(15100);
  console.log('C2', JSON.stringify([one.said, two.said, three.said]), 'told', onLate.mock.calls.length);
});
