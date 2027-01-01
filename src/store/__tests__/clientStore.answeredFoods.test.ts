// FOOD-DAY-ONE-M, fix round 1 (B1): the store holds a food the server answered until a good read of its day that began after the answer.
// Real store and real online saves (logSubmit, quickLog, kitchenAdd); only the network is a stand-in.
import { useClientStore } from '../clientStore';
import { submitManualLogOnline, submitSearchLogOnline } from '../../utils/log/logSubmit';
import { repeatPastMeal } from '../../utils/log/quickLog';
import { addSavedMeal } from '../../screens/client/kitchen/kitchenAdd';
import { featureFlags } from '../../config/featureFlags';
import type { PastMeal } from '../../hooks/useFoodBrowse';
import type { SearchResult } from '../../utils/log/types';

const DAY = '2026-11-05';
const OTHER = '2026-11-04';
jest.mock('../../config/featureFlags', () => {
  const real = jest.requireActual('../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, foodPlanChecklist: true, offlineFoodInDay: true } };
});
const flags = featureFlags as { offlineFoodInDay: boolean };
const mockDaily = jest.fn();
const mockLog = jest.fn();
const mockSavedMeal = jest.fn();
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: { post: (...a: unknown[]) => mockSavedMeal(...a) },
  foodApi: { create: jest.fn(async () => ({ data: { id: 'made' } })) },
  logApi: { getDaily: (...a: unknown[]) => mockDaily(...a), logFood: (...a: unknown[]) => mockLog(...a) },
  waterApi: { getDaily: jest.fn(async () => ({ data: { total_ml: 0, logs: [] } })) },
}));
jest.mock('../../utils/logger', () => ({ logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn() } }));
jest.mock('../../services/foodLogQueue', () => ({ ...jest.requireActual('../../services/foodLogQueue'), readQueue: async () => [],
  readSent: async () => [], readWaterWeight: async () => ({ queue: [], sent: [] }) }));

const egg: SearchResult = { id: 'egg', name: 'Egg', calories: 70, protein: 6, carbs: 1, fat: 5 } as SearchResult;
const store = () => useClientStore.getState();
const eat = (date = DAY, multiplier = 2) => submitSearchLogOnline({ food: egg, date, mealType: 'breakfast', multiplier, originalQuantity: multiplier, originalUnit: 'serving' });
const shown = () => [store().foodLogs.map((f) => [f.id, f.foodName, f.calories]), store().dailyTotals.calories];
const empty = { data: { entries: [], total_calories: 0, total_protein_g: 0, total_carbs_g: 0, total_fat_g: 0 } };
const read = (entries: { id: string; client_uuid?: string }[]) => ({ data: { entries: entries.map((e) => ({ food_item_id: 'egg', user_id: 'client', meal_type: 'breakfast',
  quantity_multiplier: 2, food_item: { id: 'egg', name: 'Egg', calories: 70, protein_g: 6, carbs_g: 1, fat_g: 5 }, ...e })), total_calories: 140 * entries.length } });

beforeEach(async () => {
  jest.clearAllMocks();
  flags.offlineFoodInDay = true;
  store().reset();
  mockDaily.mockResolvedValue(empty);
  // An answer that names no food: the row is then built from what was sent.
  let n = 0;
  mockLog.mockImplementation(async () => { n += 1; return { data: { id: `e${n}` } }; });
  await store().loadDayData('client', DAY);
  mockDaily.mockRejectedValue(new Error('Network Error'));
});

it.each([true, false])('a saved food counts at once and after a failed read, with the entry\'s own id (offlineFoodInDay %s)', async (flag) => {
  flags.offlineFoodInDay = flag;
  await eat();
  expect(shown()).toEqual([[['e1', 'Egg', 140]], 140]);
  await store().refreshShownDay('client', DAY, true);
  expect(shown()).toEqual([[['e1', 'Egg', 140]], 140]);
  expect(store().foodLogs[0].offline).toBeUndefined();
  expect(store().loadError).toMatch(/could not refresh/);
});

it('a good read settles it; one that began before the answer does not take it away', async () => {
  let land: (v: unknown) => void = () => undefined;
  mockDaily.mockImplementationOnce(() => new Promise((r) => { land = r; }));
  const slow = store().loadDayData('client', DAY);
  await new Promise((r) => setTimeout(r, 0));
  await eat();
  land(empty);
  await slow;
  expect(shown()).toEqual([[['e1', 'Egg', 140]], 140]);
  mockDaily.mockResolvedValue(empty);
  await store().loadDayData('client', DAY);
  expect(shown()).toEqual([[], 0]);
  expect(store().answeredFoods).toEqual([]);
});

// MEAL-AGAIN-M (LS C1 of #1328, round 2): red at 084b450f and on main 0d872187.
it('a read that began before the save and lands after the read that followed it is dropped: the food stays, once', async () => {
  let land: (v: unknown) => void = () => undefined;
  mockDaily.mockImplementationOnce(() => new Promise((r) => { land = r; }));
  const slow = store().loadDayData('client', DAY);
  await new Promise((r) => setTimeout(r, 0));
  await eat();
  mockDaily.mockResolvedValueOnce(read([{ id: 'e1' }]));
  await store().refreshShownDay('client', DAY, true);
  land(empty);
  await slow;
  expect(shown()).toEqual([[['e1', 'Egg', 140]], 140]);
  expect([store().isLoading, store().loadError]).toEqual([false, null]);
  // The next read counts again.
  mockDaily.mockResolvedValueOnce(empty);
  await store().loadDayData('client', DAY);
  expect(shown()).toEqual([[], 0]);
});

it('nor does one that began before the save and fails after the read that followed it say that the day could not refresh', async () => {
  let fail: (e: Error) => void = () => undefined;
  mockDaily.mockImplementationOnce(() => new Promise((_, r) => { fail = r; }));
  const slow = store().loadDayData('client', DAY);
  await new Promise((r) => setTimeout(r, 0));
  await eat();
  mockDaily.mockResolvedValueOnce(read([{ id: 'e1' }]));
  await store().refreshShownDay('client', DAY, true);
  fail(new Error('Network Error'));
  await slow;
  expect([store().isLoading, store().loadError]).toEqual([false, null]);
  expect(shown()).toEqual([[['e1', 'Egg', 140]], 140]);
});

it('a read that began before the save still lands when the read that followed the save failed, and the food stays', async () => {
  let land: (v: unknown) => void = () => undefined;
  mockDaily.mockImplementationOnce(() => new Promise((r) => { land = r; }));
  const slow = store().loadDayData('client', DAY);
  await new Promise((r) => setTimeout(r, 0));
  await eat();
  await store().refreshShownDay('client', DAY, true);
  land(read([{ id: 'old' }]));
  await slow;
  expect(shown()).toEqual([[['old', 'Egg', 140], ['e1', 'Egg', 140]], 280]);
});

it('a read that began before the answer and holds the food already shows it once, by its key or by its id', async () => {
  for (const by of ['key', 'id']) {
    let land: (v: unknown) => void = () => undefined;
    mockDaily.mockImplementationOnce(() => new Promise((r) => { land = r; }));
    const slow = store().loadDayData('client', DAY);
    await new Promise((r) => setTimeout(r, 0));
    await eat();
    const { row } = store().answeredFoods.at(-1) as { row: { id: string; clientUuid?: string } };
    land(read([by === 'key' ? { id: 'stored', client_uuid: row.clientUuid } : { id: row.id }]));
    await slow;
    expect([store().foodLogs.length, store().dailyTotals.calories]).toEqual([1, 140]);
    mockDaily.mockResolvedValueOnce(empty);
    await store().loadDayData('client', DAY);
  }
});

it('it belongs to its own day: another day never shows it, and coming back without a read still does', async () => {
  await eat();
  mockDaily.mockResolvedValue(empty);
  await store().loadDayData('client', OTHER);
  expect(shown()).toEqual([[], 0]);
  mockDaily.mockRejectedValue(new Error('Network Error'));
  await store().loadDayData('client', DAY);
  expect(store().foodLogs.map((f) => f.id)).toEqual(['e1']);
  expect(store().hasLoadedDay).toBe(false);
});

it('taken out again it leaves the list and the numbers as the read had them; a food the server still holds comes back in', async () => {
  mockDaily.mockResolvedValue(read([{ id: 'old' }]));
  await store().loadDayData('client', DAY);
  mockDaily.mockRejectedValue(new Error('Network Error'));
  await eat();
  expect(store().dailyTotals.calories).toBe(280);
  store().removeFoodLogLocally('e1');
  expect(shown()).toEqual([[['old', 'Egg', 140]], 140]);
  const old = store().foodLogs[0];
  store().removeFoodLogLocally('old');
  expect(shown()).toEqual([[], 0]);
  store().holdAnsweredFoods([old]);
  await store().refreshShownDay('client', DAY);
  expect(shown()).toEqual([[['old', 'Egg', 140]], 140]);
});

it('a food that also waits in the phone\'s queue under the same key stands once', async () => {
  await eat();
  const key = store().foodLogs[0].clientUuid as string;
  store().showQueuedFoods([{ id: key, kind: 'search', createdAt: 1, shown: { name: 'Egg', calories: 70, protein_g: 6, carbs_g: 1, fat_g: 5 }, log: { date: DAY, meal_type: 'breakfast', quantity_multiplier: 2 } }]);
  expect(shown()).toEqual([[['e1', 'Egg', 140]], 140]);
});

it('every online save says so: by hand, Repeat (only the foods that were taken), a saved meal', async () => {
  await submitManualLogOnline({ foodName: 'Soup', calories: '200', protein: '10', carbs: '20', fat: '5', quantity: '1', unit: 'serving', date: DAY, mealType: 'lunch', link: { planSlotId: 'l' } });
  expect(store().foodLogs.at(-1)).toMatchObject({ id: 'e1', foodName: 'Soup', mealType: 'lunch', planSlotId: 'l', calories: 200, protein: 10 });
  mockLog.mockResolvedValueOnce({ data: { id: 'r1' } }).mockRejectedValueOnce(new Error('Network Error'));
  const past = { date: OTHER, entries: [{ foodItemId: 'egg', name: 'Egg', calories: 140, quantityMultiplier: 2, originalQuantity: 2, originalUnit: 'serving' },
    { foodItemId: 'toast', name: 'Toast', calories: 90, quantityMultiplier: 1, originalQuantity: 1, originalUnit: 'serving' }] } as unknown as PastMeal;
  expect(await repeatPastMeal(past, DAY, 'breakfast', { fillsUsualMeal: true })).toEqual({ added: 1, failedNames: ['Toast'] });
  expect(store().foodLogs.at(-1)).toMatchObject({ id: 'r1', foodName: 'Egg', calories: 140, fillsUsualMeal: true });
  mockSavedMeal.mockResolvedValue({ data: read([{ id: 's1' }, { id: 's2' }]).data.entries });
  expect(await addSavedMeal('m1', DAY, 'breakfast')).toBe('added');
  expect(store().foodLogs.map((f) => f.id)).toEqual(['e1', 'r1', 's1', 's2']);
  expect(store().dailyTotals.calories).toBe(200 + 140 + 280);
});

it('nothing of it passes to the next account', async () => {
  await eat();
  store().reset();
  expect(store().answeredFoods).toEqual([]);
});
