// DAY-READ-REST-M: one save key per planned meal and day until its answer is known, whichever page sends it again meanwhile.
import { forgetSaveKeys, withSaveKey } from '../saveKey';
import { submitManualLogOffline, submitManualLogOnlineWithId } from '../logSubmit';
import { foodApi, logApi } from '../../../services/api';
import { enqueue } from '../../../services/foodLogQueue';

jest.mock('../../../services/foodLogQueue', () => ({ enqueue: jest.fn(async () => undefined) }));
const lost = () => Object.assign(new Error('Network Error'), { request: {} });
const MEAL = ['food', '2026-11-05', 'breakfast', 1, 's-bre', false, 'oats'];
/** One send of the meal: its key at once, its answer when the case says so. */
const send = (once = true) => {
  let key = '';
  let ok: () => void = () => undefined;
  let no: (e: Error) => void = () => undefined;
  const done = withSaveKey(MEAL, (k) => { key = k; return new Promise<void>((y, n) => { ok = y; no = n; }); }, once).catch(() => undefined);
  return { key, answered: () => { ok(); return done; }, lost: () => { no(lost()); return done; } };
};
beforeEach(() => { forgetSaveKeys(); jest.clearAllMocks(); });
afterEach(() => jest.restoreAllMocks());

it('sent again while it is out it carries the same key; once it is answered, the next is a save of its own', async () => {
  const first = send();
  const second = send();
  expect(second.key).toBe(first.key);
  await first.answered();
  const third = send();
  expect(third.key).not.toBe(first.key);
  await second.answered();
  expect(send().key).toBe(third.key);
});

it.each([['the first', 0, 1], ['the second', 1, 0]])('%s loses its answer and the other is answered: the key is spent, so a meal eaten once more is never swallowed', async (_which, a, b) => {
  const both = [send(), send()];
  await both[a].lost();
  await both[b].answered();
  expect(send().key).not.toBe(both[0].key);
  const again = [send(), send()];
  await again[b].answered();
  await again[a].lost();
  expect(send().key).not.toBe(again[0].key);
});

it('both lose their answers: the key is kept once, as for one save', async () => {
  const both = [send(), send()];
  await both[0].lost();
  await both[1].lost();
  const next = send(false);
  expect(next.key).toBe(both[0].key);
  expect(send(false).key).not.toBe(both[0].key);
});

it('without it two saves of one intent stay two (the same food twice in a repeated meal), and a sign-out ends it', async () => {
  expect(send(false).key).not.toBe(send(false).key);
  const before = send();
  forgetSaveKeys();
  expect(send().key).not.toBe(before.key);
});

it('a planned meal: the signal goes while its save is out, and the meal waiting on the phone carries that save\'s key; a typed food twice is two', async () => {
  jest.spyOn(foodApi, 'create').mockResolvedValue({ data: { id: 'made' } } as never);
  const sent = jest.spyOn(logApi, 'logFood').mockImplementation(() => new Promise(() => undefined));
  const meal = (link?: { planSlotId: string }) => ({ foodName: 'Overnight oats', calories: '420', protein: '24', carbs: '55', fat: '12', quantity: '1', unit: 'serving',
    date: '2026-11-05', mealType: 'breakfast' as const, link });
  void submitManualLogOnlineWithId(meal({ planSlotId: 's-bre' }));
  await new Promise((r) => setTimeout(r, 0));
  await submitManualLogOffline(meal({ planSlotId: 's-bre' }));
  expect(jest.mocked(enqueue).mock.calls[0][1]).toBe(sent.mock.calls[0][0].client_uuid);
  void submitManualLogOnlineWithId(meal());
  void submitManualLogOnlineWithId(meal());
  await new Promise((r) => setTimeout(r, 0));
  expect(new Set(sent.mock.calls.map(([body]) => body.client_uuid)).size).toBe(3);
});
