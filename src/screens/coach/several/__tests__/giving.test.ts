/** SEVERAL-GIVE-M: the run and its words. The number in a case's name is the point of the order it holds. */
jest.mock('../../../../services/api', () => ({ __esModule: true, default: {}, coachApi: {} }));
jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
import type { GiveResult } from '../../../../api/mealTemplatesApi';
import { resetUserScopedStores } from '../../../../services/authActions';
import { useGiving } from '../../../../store/givingStore';
import { canTryAgain, giveAgain, inOrder, resultLine, runLine, runTitle, startGiving, whyRefused, type Give, type Run } from '../giving';

const people = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `c${i}`, name: `Client ${i}` }));
const got = (ids: string[], status: GiveResult['status'] = 'assigned'): { results: GiveResult[] } => ({ results: ids.map((client_id) => ({ client_id, status })) });
const lost = () => Object.assign(new Error('Network Error'), { isAxiosError: true });
const refused = (status: number, code?: string) => ({ response: { status, data: { code, message: 'server words' } } });
const send = jest.fn();
const after = jest.fn();
const give = (n: number, more: Partial<Give> = {}) => startGiving({ name: 'Lean week', from: '2027-01-11', people: people(n), send, after, refusal: (e) => whyRefused(e, 'give the meal plan'), ...more });
const run = (key: number) => useGiving.getState().runs.find((r) => r.key === key) as Run;
const settle = async () => { for (let i = 0; i < 20; i += 1) await Promise.resolve(); };
const sizes = () => send.mock.calls.map(([ids]) => ids.length);
/** A run that has ended with these answers. */
const ended = (results: GiveResult[], had?: Record<string, string>): Run => ({ key: 1, name: 'x', from: '2027-01-11', people: [...results.map((r) => ({ id: r.client_id, name: r.client_id })), ...Object.keys(had ?? {}).map((id) => ({ id, name: id }))], had, send, after, refusal: () => undefined,
  results: Object.fromEntries(results.map((r) => [r.client_id, r])), seen: false });
const r = (client_id: string, status: GiveResult['status'], more: Partial<GiveResult> = {}): GiveResult => ({ client_id, status, ...more });

beforeEach(() => { jest.clearAllMocks(); useGiving.setState({ runs: [] }); send.mockImplementation(async (ids: string[]) => got(ids)); });

it('6: 120 go in blocks of 50, one after the other, and the title counts along', async () => {
  const answer: (() => void)[] = [];
  send.mockImplementation((ids: string[]) => new Promise((done) => { answer.push(() => done(got(ids))); }));
  const key = give(120);
  expect([sizes(), runTitle(run(key))]).toEqual([[50], 'Giving 50 of 120']);
  answer[0](); await settle();
  expect([sizes(), runTitle(run(key))]).toEqual([[50, 50], 'Giving 100 of 120']);
  answer[1](); await settle();
  expect([sizes(), runTitle(run(key))]).toEqual([[50, 50, 20], 'Giving 120 of 120']);
  expect(after).not.toHaveBeenCalled();
  answer[2](); await settle();
  expect(runTitle(run(key))).toBe('Given to 120 clients');
  expect(after).toHaveBeenCalledTimes(1);
  expect(new Set(send.mock.calls.flatMap(([ids]) => ids)).size).toBe(120);
});

it('6, 8: the answer of the middle block is lost: the third still goes, and once more sends those 50 alone', async () => {
  send.mockImplementationOnce(async (ids: string[]) => got(ids)).mockRejectedValueOnce(lost());
  const key = give(120);
  await settle();
  expect([sizes(), runTitle(run(key))]).toEqual([[50, 50, 20], 'Given to 70 of 120']);
  expect(resultLine(run(key), 'c50')).toBe('No answer came back. Try again, nobody gets it twice.');
  const failed = Object.values(run(key).results).filter(canTryAgain).map((x) => x.client_id);
  expect(failed).toEqual(people(120).slice(50, 100).map((p) => p.id));
  send.mockImplementationOnce(async (ids: string[]) => got(ids, 'already_assigned')); // the server had it all along
  giveAgain(key, failed);
  await settle();
  expect(send.mock.calls[3][0]).toEqual(failed);
  expect([runTitle(run(key)), resultLine(run(key), 'c50')]).toEqual(['120 have it', 'Has it already']);
});

it('7: a refusal that is the same for everyone ends the run, and each client reads why', async () => {
  send.mockRejectedValue(refused(409, 'program_archived'));
  const key = give(120);
  await settle();
  expect(sizes()).toEqual([50]);
  expect(Object.keys(run(key).results)).toHaveLength(120);
  expect(resultLine(run(key), 'c119')).toBe('This program is archived. Restore it first, then edit or assign it.');
  expect(runTitle(run(key))).toBe('Given to 0 of 120');
});

it('7: a refusal nobody foresaw is no lost answer', async () => {
  send.mockRejectedValue(refused(400));
  const key = give(2);
  await settle();
  expect(resultLine(run(key), 'c0')).toBe('Something went wrong. Not given.');
});

it('7: a client the answer leaves out has not got it for sure', async () => {
  send.mockImplementation(async (ids: string[]) => got(ids.slice(1)));
  const key = give(3);
  await settle();
  expect([runTitle(run(key)), canTryAgain(run(key).results.c0)]).toEqual(['Given to 2 of 3', true]);
});

it('8: a second press while it runs sends nothing', async () => {
  let done: (v: unknown) => void = () => undefined;
  send.mockImplementationOnce(() => new Promise((ok) => { done = ok; }));
  const key = give(2);
  giveAgain(key, ['c0']); giveAgain(key, ['c1']);
  expect(send).toHaveBeenCalledTimes(1);
  done(got(['c0', 'c1'])); await settle();
  expect(send).toHaveBeenCalledTimes(1);
});

it('10: signing out empties the run, and no further block goes', async () => {
  let done: (v: unknown) => void = () => undefined;
  send.mockImplementationOnce(() => new Promise((ok) => { done = ok; }));
  give(120);
  resetUserScopedStores();
  expect(useGiving.getState().runs).toEqual([]);
  done(got([])); await settle();
  expect(send).toHaveBeenCalledTimes(1);
  expect(useGiving.getState().runs).toEqual([]);
});

it('4: who had it before the press is not sent, is not counted and stays in the list', async () => {
  const key = give(4, { had: { c1: 'Has it already' } });
  await settle();
  expect(send.mock.calls).toEqual([[['c0', 'c2', 'c3']]]);
  expect(runTitle(run(key))).toBe('Given to 3 clients');
  expect(resultLine(run(key), 'c1')).toBe('Has it already');
  expect(inOrder(run(key)).map((p) => p.id)).toEqual(['c0', 'c2', 'c3', 'c1']);
});

it.each<[string, GiveResult[], string, string]>([
  ['some', [r('a', 'assigned'), r('b', 'assigned'), r('c', 'failed')], 'Given to 2 of 3', 'Given to 2 of 3 clients.'],
  ['all', [r('a', 'assigned'), r('b', 'assigned')], 'Given to 2 clients', 'Given to 2 clients.'],
  ['one', [r('a', 'assigned')], 'Given to 1 client', 'Given to 1 client.'],
  ['nobody', [r('a', 'failed'), r('b', 'failed')], 'Given to 0 of 2', 'Given to 0 of 2 clients.'],
  ['a lost answer before', [r('a', 'assigned'), r('b', 'already_assigned'), r('c', 'already_assigned')], '3 have it', '3 clients have it.'],
  ['a lost answer before, one missing', [r('a', 'already_assigned'), r('b', 'already_assigned'), r('c', 'failed')], '2 of 3 have it', '2 of 3 clients have it.'],
  ['one of one, before', [r('a', 'already_assigned')], '1 has it', '1 client has it.'],
])('7, 8, 10: the title and the quiet line: %s', (_name, results, title, line) => {
  expect([runTitle(ended(results)), runLine(ended(results))]).toEqual([title, line]);
});

it('7: each result in words, the failed first in the words of the server', () => {
  const run = ended([
    r('a', 'assigned'), r('b', 'assigned', { also_on: { name: 'Cutting', ends_on: '2027-01-17' } }), r('c', 'assigned', { also_on: { name: 'Cutting', ends_on: null } }),
    r('d', 'already_assigned'), r('e', 'failed', { code: 'not_your_client', message: 'This person is not on your client list, so nothing was given.' }), r('f', 'failed', { code: 'assign_failed', message: 'A server problem, reference 0b0c.' }),
  ], { g: 'Has it until Jan 17' });
  expect(inOrder(run).map(({ id }) => [id, resultLine(run, id)])).toEqual([
    ['e', 'This person is not on your client list, so nothing was given.'], ['f', 'Something went wrong. Not given.'],
    ['a', 'From Mon, Jan 11'], ['b', 'From Mon, Jan 11. Also on Cutting until Jan 17.'], ['c', 'From Mon, Jan 11. Also on Cutting.'],
    ['d', 'Has it already'], ['g', 'Has it until Jan 17'],
  ]);
  // 9: asking once more for somebody who left would get the same answer
  expect([canTryAgain(run.results.e), canTryAgain(run.results.f), canTryAgain(run.results.a)]).toEqual([false, true, false]);
});
