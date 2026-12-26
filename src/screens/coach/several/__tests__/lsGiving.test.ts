/** LS lens on the run itself, against a server that remembers: who was given how often. */
jest.mock('../../../../services/api', () => ({ __esModule: true, default: {}, coachApi: {} }));
jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
import type { GiveResult } from '../../../../api/mealTemplatesApi';
import { resetUserScopedStores } from '../../../../services/authActions';
import { useGiving } from '../../../../store/givingStore';
import { canTryAgain, giveAgain, giveSeen, resultLine, runLine, runTitle, startGiving, whyRefused, type Give, type Run } from '../giving';

const people = (n: number, p = 'c') => Array.from({ length: n }, (_, i) => ({ id: `${p}${i}`, name: `Client ${i}` }));
const given = new Map<string, number>();
const server = async (ids: string[]): Promise<{ results: GiveResult[] }> => ({ results: ids.map((client_id) => {
  if (given.has(client_id)) return { client_id, status: 'already_assigned' };
  given.set(client_id, 1);
  return { client_id, status: 'assigned' };
}) });
const lost = async (ids: string[]) => { await server(ids); throw Object.assign(new Error('timeout'), { isAxiosError: true }); };
const status = (code: number, data: object = {}) => async () => { throw { response: { status: code, data } }; };
const send = jest.fn();
const give = (n: number, more: Partial<Give> = {}) => startGiving({ name: 'Lean week', from: '2027-01-11', people: people(n), send, after: () => undefined, refusal: (e) => whyRefused(e, 'give the meal plan'), ...more });
const run = (key: number) => useGiving.getState().runs.find((r) => r.key === key) as Run;
const settle = async () => { for (let i = 0; i < 40; i += 1) await Promise.resolve(); };
const failed = (key: number) => Object.values(run(key).results).filter(canTryAgain).map((x) => x.client_id);
const sizes = () => send.mock.calls.map(([ids]) => ids.length);
beforeEach(() => { jest.clearAllMocks(); given.clear(); useGiving.setState({ runs: [] }); send.mockReset(); send.mockImplementation(server); });

it('LS1: a 429 at the second of three blocks ends the run, the 70 read why, and Try again gives each once', async () => {
  send.mockImplementationOnce(server).mockImplementationOnce(status(429));
  const key = give(120); await settle();
  expect([sizes(), runTitle(run(key)), given.size]).toEqual([[50, 50], 'Given to 50 of 120', 50]);
  expect(resultLine(run(key), 'c119')).toBe('Could not give the meal plan: too many requests in a short time. Wait a minute, then retry.');
  giveAgain(key, failed(key)); await settle();
  expect([sizes(), runTitle(run(key)), given.size]).toEqual([[50, 50, 50, 20], 'Given to 120 clients', 120]);
});

it('LS2: a 500, a 502 and a 408 are no answer, not a no; the run goes on', async () => {
  for (const s of [500, 502, 408]) {
    send.mockReset(); send.mockImplementationOnce(status(s)).mockImplementation(server);
    const key = give(60); await settle();
    expect([s, sizes(), resultLine(run(key), 'c0')]).toEqual([s, [50, 10], 'No answer came back. Try again, nobody gets it twice.']);
    given.clear();
  }
});

it('LS3: a block whose answer is lost although the server gave it: what the title and the list line say before and after', async () => {
  send.mockImplementationOnce(lost);
  const key = give(4); await settle();
  expect(given.size).toBe(4);
  expect([runTitle(run(key)), runLine(run(key))]).toEqual(['Given to 0 of 4', 'Given to 0 of 4 clients.']); // the server has given it to all four
  giveAgain(key, failed(key)); giveAgain(key, failed(key)); await settle();
  expect([sizes(), runTitle(run(key)), given.size]).toEqual([[4, 4], '4 have it', 4]);
});

it('LS4: signed out while a block is under way, another coach gives at once: the first run never goes on, whether its answer comes, is lost or is a no', async () => {
  for (const end of ['answer', 'lost', 'no'] as const) {
    send.mockReset(); given.clear();
    let done: () => void = () => undefined; let fail: (e: unknown) => void = () => undefined;
    send.mockImplementationOnce((ids: string[]) => new Promise((ok, bad) => { done = () => ok(ids.map(() => null) && { results: [] }); fail = bad; })).mockImplementation(server);
    give(120);
    resetUserScopedStores();
    const second = jest.fn(server);
    const key = startGiving({ name: 'Cut', from: '2027-01-11', people: people(2, 'z'), send: second, after: () => undefined, refusal: () => undefined });
    if (end === 'answer') done(); else fail(end === 'lost' ? new Error('x') : { response: { status: 429 } });
    await settle();
    expect([end, send.mock.calls.length, second.mock.calls]).toEqual([end, 1, [[['z0', 'z1']]]]);
    expect([useGiving.getState().runs.length, Object.keys(run(key).results), JSON.stringify(useGiving.getState().runs).includes('"c0"')]).toEqual([1, ['z0', 'z1'], false]);
  }
});

it('LS5: Back and the same thing again while the first still runs: each client once, and both runs end', async () => {
  const first = give(60); const again = give(60); await settle();
  expect([given.size, run(first).going, run(again).going]).toEqual([60, undefined, undefined]);
  const words = people(60).map(({ id }) => [resultLine(run(first), id), resultLine(run(again), id)].sort());
  expect(new Set(words.map(String))).toEqual(new Set(['From Mon, Jan 11,Has it already']));
});

it('LS6: a client picked twice is asked for once', async () => {
  give(2, { people: [...people(2), ...people(2)] }); await settle();
  expect(send.mock.calls).toEqual([[['c0', 'c1']]]);
});

it('LS7: an unseen run stays while another starts, a seen one goes', async () => {
  const a = give(1); await settle(); const b = give(1); await settle();
  expect(useGiving.getState().runs.map((r) => r.key)).toEqual([a, b]);
  giveSeen(a); giveSeen(b); const c = give(1); await settle();
  expect(useGiving.getState().runs.map((r) => r.key)).toEqual([c]);
});

it('LS8: an answer without a list of results still ends the run', async () => {
  const quiet = jest.fn(); process.once('unhandledRejection', quiet);
  send.mockImplementationOnce(async () => ({}));
  const key = give(2); await settle();
  expect([run(key).going, failed(key)]).toEqual([undefined, ['c0', 'c1']]);
});
