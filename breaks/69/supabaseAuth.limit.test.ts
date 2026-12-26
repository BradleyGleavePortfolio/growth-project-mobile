/**
 * COACH-SETTINGS-2-M: Change password ends by itself, and says only what is known. Real: utils/supabaseAuth and the
 * library itself (set by __setSupabaseForTests, since Jest here cannot run an import()); the wire and the clock stand in.
 */
import { __setSupabaseForTests, updateSupabasePassword } from '../../src/utils/supabaseAuth';

let mockStore: () => Promise<string | null>;
jest.mock('../../src/utils/supabaseAuth', () => jest.requireActual('./supabaseAuth'));
jest.mock('../../src/services/secureStorage', () => ({
  secureStorage: { getItem: jest.fn((key: string) => (key === 'supabase_token' ? mockStore() : Promise.resolve('refresh-test'))) },
}));
jest.mock('../../src/config/env', () => ({ env: { SUPABASE_URL: 'https://project.example.test', SUPABASE_ANON_KEY: 'anon-test-key' } }));

const NOT_REACHED = 'The app could not reach the server, so your password was not changed. Check your connection, then try again.';
const NO_ANSWER = 'No answer yet. Check your connection, then tap again.';
const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: 'u1', exp: 4102444800 })}.c2lnbmF0dXJl`;
const USER = { id: 'u1', aud: 'authenticated', email: 'one@example.org', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };

type Wire = (init: RequestInit) => Promise<unknown>;
const says = (status: number, body: unknown): Wire => async () => ({ ok: status < 300, status, json: async () => body, headers: { get: () => null } });
const lost: Wire = async () => { throw new TypeError('Network request failed'); };
/** No answer until the test gives one, or the phone ends the request. */
let ends: (() => void)[] = [];
const held = () => {
  let give: (answer: unknown) => void = () => undefined;
  const wire: Wire = () => new Promise((done, fail) => {
    give = done;
    ends.push(() => fail(new TypeError('Network request failed')));
  });
  return { wire, give: async (status: number, body: unknown) => give(await says(status, body)({})) };
};
let look: Wire; // GET /user: who is signed in, asked before anything is changed
let change: Wire; // PUT /user: the change itself
let sent: string[];
const realFetch = global.fetch;

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  mockStore = async () => token;
  [look, change, sent] = [says(200, USER), says(200, USER), []];
  global.fetch = ((_: string, init: RequestInit) => {
    if (init.method !== 'PUT') return look(init);
    sent.push((JSON.parse(String(init.body)) as { password: string }).password);
    return change(init);
  }) as never;
  __setSupabaseForTests(async () => jest.requireActual('@supabase/supabase-js'));
});
afterEach(async () => {
  // Nothing of this case is still on its way in the next one.
  ends.splice(0).forEach((end) => end());
  await after(0);
  global.fetch = realFetch;
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const after = (ms: number) => jest.advanceTimersByTimeAsync(ms);
/** What a change has said until now. */
const start = (password: string, page?: Parameters<typeof updateSupabasePassword>[1]) => {
  const it: { said?: unknown } = {};
  void updateSupabasePassword(password, page).then((r) => { it.said = r; });
  return it;
};

it('a change the server takes: sent once, and said', async () => {
  const one = start('New-passw0rd');
  await after(0);
  expect([one.said, sent]).toEqual([{ ok: true }, ['New-passw0rd']]);
});

it('no answer before the change was sent: it ends at 15 seconds, "was not changed" is true and stays true', async () => {
  const slow = held();
  look = slow.wire;
  const one = start('New-passw0rd');
  await after(14900);
  expect(one.said).toBeUndefined();
  await after(200);
  expect(one.said).toEqual({ ok: false, message: NOT_REACHED });
  await slow.give(200, USER);
  await after(60000);
  expect(sent).toEqual([]);
});

it('a phone that does not give its own token ends the same way', async () => {
  let give: (v: string) => void = () => undefined;
  mockStore = () => new Promise((done) => { give = done; });
  const one = start('New-passw0rd');
  await after(15100);
  expect(one.said).toEqual({ ok: false, message: NOT_REACHED });
  give(token);
  await after(60000);
  expect(sent).toEqual([]);
});

it('no answer after the change was sent: it ends at 15 seconds and does not say the password was not changed', async () => {
  change = held().wire;
  const one = start('New-passw0rd');
  await after(14900);
  expect([one.said, sent]).toEqual([undefined, ['New-passw0rd']]);
  await after(200);
  expect(one.said).toEqual({ ok: false, message: NO_ANSWER, unsure: true });
});

it.each([['the connection goes', lost], ['a gateway answers in its place (504)', says(504, {})]] as const)(
  'the change was sent and %s: nobody knows, and that is said at once', async (_, wire) => {
    change = wire;
    const one = start('New-passw0rd');
    await after(0);
    expect(one.said).toEqual({ ok: false, message: NO_ANSWER, unsure: true });
  });

it('with no connection at all the words are of the connection, not of a sign-in that expired', async () => {
  look = lost;
  const one = start('New-passw0rd');
  await after(0);
  expect([one.said, sent]).toEqual([{ ok: false, message: NOT_REACHED }, []]);
});

it.each([
  ['the password it has', 422, { error_code: 'same_password', msg: 'New password should be different from the old password.' }, { ok: false, message: 'Choose a password different from your current one.', same: true }],
  ['a weak one', 422, { error_code: 'weak_password', msg: 'weak', weak_password: { reasons: ['length'] } }, { ok: false, message: 'Choose a stronger password: at least 8 characters, with an uppercase letter, a number and a special character.' }],
  ['an error of its own', 500, { error_code: 'unexpected_failure', msg: 'raw text' }, { ok: false, message: 'Your password was not changed. Try again in a moment.' }],
])('a server that answers keeps its words: %s', async (_, status, body, said) => {
  change = says(status, body);
  const one = start('New-passw0rd');
  await after(0);
  expect(one.said).toEqual(said);
});

it('a sign-in the server does not know any more is told as that', async () => {
  look = says(403, { error_code: 'bad_jwt', msg: 'invalid JWT' });
  const one = start('New-passw0rd');
  await after(0);
  expect([one.said, sent]).toEqual([{ ok: false, message: 'Your sign-in has expired. Sign out, sign in again, then change your password.' }, []]);
});

it('one change at a time: a new one gives up the one before it was sent, so an older password never comes after a newer one', async () => {
  const slow = held();
  look = slow.wire;
  start('Older-passw0rd');
  await after(1000);
  look = says(200, USER);
  const two = start('Newer-passw0rd');
  await after(0);
  await slow.give(200, USER);
  await after(60000);
  expect([two.said, sent]).toEqual([{ ok: true }, ['Newer-passw0rd']]);
});

it('a newer password waits until the older one that was sent has ended, so the older one never counts last', async () => {
  const slow = held();
  change = slow.wire;
  start('Older-passw0rd');
  await after(15100);
  change = says(200, USER);
  const two = start('Newer-passw0rd');
  await after(5000);
  expect([two.said, sent]).toEqual([undefined, ['Older-passw0rd']]);
  await slow.give(200, USER);
  await after(0);
  expect([two.said, sent]).toEqual([{ ok: true }, ['Older-passw0rd', 'Newer-passw0rd']]);
});

it('while the older one never ends, the newer one ends at 15 seconds too, is not sent later, and nothing is said that nobody knows', async () => {
  const slow = held();
  change = slow.wire;
  start('Older-passw0rd');
  await after(15100);
  const two = start('Newer-passw0rd');
  await after(14900);
  expect(two.said).toBeUndefined();
  await after(200);
  expect(two.said).toEqual({ ok: false, message: NO_ANSWER });
  await slow.give(200, USER);
  await after(60000);
  expect(sent).toEqual(['Older-passw0rd']);
});

it.each([['first', 0], ['second', 1]])('the same password again does not wait; another one waits for both, also when the %s ends before', async (_, i) => {
  const both = [held(), held()];
  change = both[0].wire;
  start('New-passw0rd');
  await after(15100);
  change = both[1].wire;
  start('New-passw0rd');
  await after(1000);
  expect(sent).toEqual(['New-passw0rd', 'New-passw0rd']);
  await both[i].give(200, USER);
  await after(0);
  change = says(200, USER);
  const three = start('Other-passw0rd');
  await after(1000);
  expect(sent).toHaveLength(2);
  await both[1 - i].give(200, USER);
  await after(0);
  expect([three.said, sent[2]]).toEqual([{ ok: true }, 'Other-passw0rd']);
});

// Fix round 1: once a change was sent and got no answer, nobody says "was not changed" until the server has settled it.
const SAME = { error_code: 'same_password', msg: 'New password should be different from the old password.' };
const said = async (password: string) => {
  const one = start(password);
  await after(0);
  return one.said;
};

it.each([['a yes', 200, USER], ['"the same password"', 422, SAME]])(
  'after a change without an answer neither a server in trouble (500) nor a lost line says "was not changed"; %s settles it', async (_, status, body) => {
    change = lost;
    expect(await said('New-passw0rd')).toEqual({ ok: false, message: NO_ANSWER, unsure: true });
    change = says(500, { error_code: 'unexpected_failure', msg: 'raw text' });
    expect(await said('New-passw0rd')).toEqual({ ok: false, message: NO_ANSWER });
    look = lost;
    expect(await said('Other-passw0rd')).toEqual({ ok: false, message: NO_ANSWER });
    [look, change] = [says(200, USER), says(status, body)];
    await said('New-passw0rd');
    look = lost;
    expect(await said('Other-passw0rd')).toEqual({ ok: false, message: NOT_REACHED });
  });

it('nor while the first one is still on its way', async () => {
  change = held().wire;
  start('New-passw0rd');
  await after(1000);
  look = lost;
  expect(await said('Other-passw0rd')).toEqual({ ok: false, message: NO_ANSWER });
});

it('a no that comes late settles its own change and no other', async () => {
  const [one, two] = [held(), held()];
  change = one.wire;
  start('New-passw0rd');
  await after(15100);
  await one.give(422, { error_code: 'weak_password', msg: 'weak' });
  look = lost;
  expect(await said('New-passw0rd')).toEqual({ ok: false, message: NOT_REACHED });
  [look, change] = [says(200, USER), lost];
  await said('New-passw0rd');
  change = two.wire;
  start('New-passw0rd');
  await after(15100);
  await two.give(422, { error_code: 'weak_password', msg: 'weak' });
  look = lost;
  expect(await said('New-passw0rd')).toEqual({ ok: false, message: NO_ANSWER });
});

it('a page that was left before the password was sent: it is not sent, and nothing is said', async () => {
  const [slow, older] = [held(), held()];
  let gone = false;
  look = slow.wire;
  const one = start('New-passw0rd', { left: () => gone });
  await after(1000);
  gone = true;
  await slow.give(200, USER);
  await after(0);
  expect([one.said, sent]).toEqual([{ ok: false, message: '' }, []]);
  // The same while it waits for an older one.
  gone = false;
  [look, change] = [says(200, USER), older.wire];
  start('Older-passw0rd');
  await after(1000);
  const two = start('Newer-passw0rd', { left: () => gone });
  await after(1000);
  gone = true;
  await older.give(200, USER);
  await after(0);
  expect([two.said, sent]).toEqual([{ ok: false, message: '' }, ['Older-passw0rd']]);
});

it('a page that was left after the password was sent hears what became of it', async () => {
  const slow = held();
  let gone = false;
  change = slow.wire;
  const one = start('New-passw0rd', { left: () => gone });
  await after(1000);
  gone = true;
  await slow.give(200, USER);
  await after(0);
  expect([one.said, sent]).toEqual([{ ok: true }, ['New-passw0rd']]);
});

it('a yes after the limit is told once; a yes in time and a no after the limit are not', async () => {
  const onLate = jest.fn();
  start('New-passw0rd', { onLate });
  await after(0);
  for (const [status, body, told] of [[422, { error_code: 'weak_password', msg: 'weak' }, 0], [200, USER, 1]] as const) {
    const slow = held();
    change = slow.wire;
    const one = start('New-passw0rd', { onLate });
    await after(15100);
    expect(one.said).toEqual({ ok: false, message: NO_ANSWER, unsure: true });
    expect(onLate).not.toHaveBeenCalled();
    await slow.give(status, body);
    await after(0);
    expect(onLate).toHaveBeenCalledTimes(told);
  }
  // And it settles the change.
  look = lost;
  expect(await said('Other-passw0rd')).toEqual({ ok: false, message: NOT_REACHED });
});

it('a yes after the limit is not told again when a later try has settled it', async () => {
  const [slow, onLate] = [held(), jest.fn()];
  change = slow.wire;
  start('New-passw0rd', { onLate });
  await after(15100);
  change = says(422, SAME);
  expect(await said('New-passw0rd')).toMatchObject({ same: true });
  await slow.give(200, USER);
  await after(0);
  expect(onLate).not.toHaveBeenCalled();
});

it('a yes after the limit, while the same password is on its way again: the second try tells it, whatever becomes of that one', async () => {
  const [slow, onLate] = [held(), jest.fn()];
  change = slow.wire;
  start('New-passw0rd', { onLate });
  await after(15100);
  change = held().wire;
  const two = start('New-passw0rd', { onLate });
  await after(1000);
  await slow.give(200, USER);
  await after(15000);
  expect([two.said, onLate.mock.calls]).toEqual([{ ok: true }, []]);
});

it('a yes after the limit, while another password waits for it: it is told, and the other one goes', async () => {
  const [slow, onLate] = [held(), jest.fn()];
  change = slow.wire;
  start('Older-passw0rd', { onLate });
  await after(15100);
  change = says(200, USER);
  const two = start('Newer-passw0rd');
  await after(1000);
  await slow.give(200, USER);
  await after(0);
  expect([two.said, onLate.mock.calls.length, sent]).toEqual([{ ok: true }, 1, ['Older-passw0rd', 'Newer-passw0rd']]);
});

it('a yes in time, while another password waits for it, is told by the call alone', async () => {
  const [slow, onLate] = [held(), jest.fn()];
  change = slow.wire;
  const one = start('Older-passw0rd', { onLate });
  await after(1000);
  change = says(200, USER);
  const two = start('Newer-passw0rd');
  await after(1000);
  await slow.give(200, USER);
  await after(0);
  expect([one.said, two.said, onLate.mock.calls]).toEqual([{ ok: true }, { ok: true }, []]);
});
