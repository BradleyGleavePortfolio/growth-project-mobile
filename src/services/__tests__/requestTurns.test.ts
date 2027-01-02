/** SPEED-13: which request goes first on a phone that sends five at a time (Android), and one answer for several askers. */
import type { InternalAxiosRequestConfig } from 'axios';
import { LONGEST_WAIT_MS, askedTogether, inTurn } from '../requestTurns';

const get = (url: string, method = 'get') => ({ url, method }) as InternalAxiosRequestConfig;
const LATER = '/v1/wearables/connections';

/** A server that answers when it is told to. */
function server() {
  const sent: string[] = [];
  const open = new Map<string, { answer: () => void; fail: () => void }>();
  const send = jest.fn((c: InternalAxiosRequestConfig) => new Promise<never>((ok, no) => {
    sent.push(c.url as string);
    open.set(c.url as string, { answer: ok as () => void, fail: () => no(new Error('Network Error')) });
  }));
  return { sent, open, ask: inTurn(send) };
}
const settle = async () => { for (let i = 0; i < 5; i += 1) await Promise.resolve(); };

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it('what the first picture does not need waits while four requests are on their way; the day and the workouts do not', async () => {
  const { sent, open, ask } = server();
  ['/a', '/b', '/c', '/d'].forEach((u) => void ask(get(u)).catch(() => undefined)); // one of them fails below
  const later = ask(get(LATER));
  void ask(get('/assignments/me'));
  await settle();
  expect(sent).toEqual(['/a', '/b', '/c', '/d', '/assignments/me']);
  open.get('/a')?.answer();
  await settle();
  expect(sent).not.toContain(LATER); // four are still on their way
  open.get('/b')?.fail();
  await settle();
  expect(sent).toContain(LATER);
  open.get(LATER)?.answer();
  await expect(later).resolves.toBeUndefined();
});

it('nobody waits for good: after the limit it goes out, whatever the others do', async () => {
  const { sent, ask } = server();
  ['/a', '/b', '/c', '/d'].forEach((u) => void ask(get(u)));
  void ask(get(LATER));
  await jest.advanceTimersByTimeAsync(LONGEST_WAIT_MS - 1);
  expect(sent).not.toContain(LATER);
  await jest.advanceTimersByTimeAsync(1);
  expect(sent).toContain(LATER);
});

it('a write never waits, and with room nothing waits', async () => {
  const { sent, ask } = server();
  void ask(get(LATER));
  ['/a', '/b', '/c'].forEach((u) => void ask(get(u)));
  void ask(get('/v1/wearables/connections/x', 'delete'));
  await settle();
  expect(sent).toEqual([LATER, '/a', '/b', '/c', '/v1/wearables/connections/x']);
});

it('a count that several parts of a page ask for in one breath is read once; the next time it is read anew', async () => {
  let n = 0;
  const read = jest.fn(async () => (n += 1));
  const ask = askedTogether(read);
  expect(await Promise.all([ask(), ask(), ask()])).toEqual([1, 1, 1]);
  await jest.advanceTimersByTimeAsync(0);
  expect(await ask()).toBe(2);
  expect(read).toHaveBeenCalledTimes(2);
});
