// MEAL-AGAIN-M: how a page reads the day by itself. An answer that a save or a Remove overtook is asked again.
import { logApi } from '../../../services/api';
import { nextStep, readDayLog, setStepOf, stepNow, stepOf } from '../dayLog';
import { useClientStore } from '../../../store/clientStore';

jest.mock('../../../services/api', () => ({ __esModule: true, default: {}, logApi: { getDaily: jest.fn() }, waterApi: {}, foodApi: {} }));
const daily = jest.mocked(logApi.getDaily) as unknown as jest.Mock;
const DAY = '2026-11-05';
beforeEach(() => { daily.mockReset(); useClientStore.getState().reset(); });

it('one that nothing overtook is asked once, and knows when it was asked; any other log is older than every food', async () => {
  const day = { entries: [] };
  daily.mockResolvedValue({ data: day });
  nextStep();
  expect(await readDayLog(DAY)).toBe(day);
  expect(daily.mock.calls).toEqual([[DAY]]);
  expect(stepOf(day)).toBe(stepNow());
  expect([stepOf({ entries: [] }), stepOf(null), stepOf(undefined)]).toEqual([-1, -1, -1]);
});

it('an answer that is no log (the sign-in page of a hotel\'s network) is handed on and not marked', async () => {
  daily.mockResolvedValue({ data: '<html></html>' });
  expect(await readDayLog(DAY)).toBe('<html></html>');
  expect(() => setStepOf('<html></html>', 1)).not.toThrow();
});

it.each([
  ['a food the server saved', () => useClientStore.getState().holdAnsweredFoods([{ id: 'e1', date: DAY } as never])],
  ['a food taken out', () => useClientStore.getState().removeFoodLogLocally('e1')],
  ['foods the offline queue sent', () => useClientStore.getState().holdSentFoods([])],
])('%s while it is out: asked again, and the old answer never lands', async (_what, change) => {
  let land: (v: unknown) => void = () => undefined;
  daily.mockImplementationOnce(() => new Promise((r) => { land = r; })).mockResolvedValueOnce({ data: { entries: ['new'] } });
  const read = readDayLog(DAY);
  change();
  land({ data: { entries: [] } });
  expect(await read).toEqual({ entries: ['new'] });
  expect(daily).toHaveBeenCalledTimes(2);
});

it('asked again and no answer: the read fails, so the page keeps the log it had', async () => {
  let land: (v: unknown) => void = () => undefined;
  daily.mockImplementationOnce(() => new Promise((r) => { land = r; })).mockRejectedValueOnce(new Error('Network Error'));
  const read = readDayLog(DAY);
  nextStep();
  land({ data: { entries: [] } });
  await expect(read).rejects.toThrow('Network Error');
});
