/** QUICK-ADD: carbs and fat that the client does not know leave the phone as null, never as 0, and every sum says so. */
import { foodApi, logApi } from '../../../services/api';
import { enqueue } from '../../../services/foodLogQueue';
import { useClientStore } from '../../../store/clientStore';
import { carbsTile } from '../../../components/home/rings/homeTiles';
import { foodMacroLine } from '../../../macros/macroDisplay';
import { macrosTold } from '../../../screens/coach/call-page/callWords';
import type { CallPage } from '../../../api/callPageApi';
import { entryOfFoodLog, foodLogFromDailyEntry, type DailyLogEntry } from '../dailyEntry';
import { submitManualLogOffline, submitManualLogOnline } from '../logSubmit';
import { carbsFatWords, notKnownIn, notKnownLine } from '../notKnown';

jest.mock('../../../services/foodLogQueue', () => ({
  ...jest.requireActual('../../../services/foodLogQueue'), enqueue: jest.fn(async () => undefined), getQueueLength: jest.fn(async () => 0),
}));
jest.mock('../../../services/api', () => ({
  __esModule: true, default: {}, foodApi: { create: jest.fn() }, logApi: { getDaily: jest.fn(), logFood: jest.fn() },
  waterApi: { getDaily: jest.fn(async () => ({ data: { total_ml: 0, logs: [] } })) },
}));

const DAY = '2027-01-02';
const typed = { foodName: 'Shake', calories: '180', protein: '30', carbs: '', fat: '', quantity: '1', unit: 'serving', date: DAY, mealType: 'snack' as const };
const entry = (carbs_g: number | null, fat_g: number | null, id = 'e1'): DailyLogEntry => ({
  id, food_item_id: `f-${id}`, user_id: 'u', meal_type: 'snack', quantity_multiplier: 2, logged_at: `${DAY}T08:00:00Z`,
  food_item: { id: `f-${id}`, name: 'Shake', calories: 180, protein_g: 30, carbs_g, fat_g, nutrient_basis: 'PER_SERVING' },
});
const daily = jest.mocked(logApi.getDaily) as unknown as jest.Mock;
beforeEach(() => { jest.clearAllMocks(); useClientStore.getState().reset(); });

it('with and without a signal the food is sent with null for both, once the server takes it', async () => {
  (foodApi.create as unknown as jest.Mock).mockResolvedValue({ data: { id: 'f1' } });
  (logApi.logFood as unknown as jest.Mock).mockResolvedValue({ data: { id: 'e1' } });
  await submitManualLogOnline({ ...typed, carbsFatOptional: true });
  expect((foodApi.create as unknown as jest.Mock).mock.calls[0][0]).toMatchObject({ calories: 180, protein_g: 30, carbs_g: null, fat_g: null });
  await submitManualLogOffline({ ...typed, carbsFatOptional: true });
  expect(jest.mocked(enqueue).mock.calls[0][0]).toMatchObject({ food: { protein_g: 30, carbs_g: null, fat_g: null } });
  await expect(submitManualLogOffline({ ...typed, carbsFatOptional: true, protein: '' })).rejects.toThrow('Enter calories and protein.');
  await expect(submitManualLogOffline(typed)).rejects.toThrow('Enter protein, carbs and fat.');
});

it("the day's answer says whether this server takes it: a server of today does not, and a sign-out forgets it", async () => {
  const read = async (data: object) => { daily.mockResolvedValue({ data }); await useClientStore.getState().loadDayData('u', useClientStore.getState().selectedDate); };
  const says = () => useClientStore.getState().carbsFatOptional;
  await read({ entries: [] });
  expect(says()).toBe(false);
  await read({ entries: [], foods_without_number: { carbs_g: 0, fat_g: 0 } });
  expect(says()).toBe(true);
  useClientStore.getState().reset();
  expect(says()).toBe(false);
});

it('a row of the day keeps "not known", also on its way back into the log that the phone keeps', () => {
  const row = foodLogFromDailyEntry(entry(null, 4), DAY);
  expect(row).toMatchObject({ carbs: 0, fat: 8, notKnown: { carbs: true, fat: false } });
  expect(entryOfFoodLog(row).food_item).toMatchObject({ carbs_g: null, fat_g: 4 });
  expect(foodLogFromDailyEntry(entry(1, 4), DAY).notKnown).toBeUndefined();
  expect(foodMacroLine(row, 'full')).toBe('P: 60g · C: — · F: 8g');
});

it('the words of a sum that is not whole', () => {
  const rows = (...list: [number | null, number | null][]) => list.map(([c, f], i) => foodLogFromDailyEntry(entry(c, f, `e${i}`), DAY));
  const line = (...list: [number | null, number | null][]) => notKnownLine(notKnownIn(rows(...list)));
  expect(line([1, 2])).toBeNull();
  expect(line([null, null], [1, 2])).toBe('Carbs and fat of 1 food are not known.');
  expect(line([null, null], [null, null])).toBe('Carbs and fat of 2 foods are not known.');
  expect(line([null, 2])).toBe('Carbs of 1 food are not known.');
  expect(line([1, null])).toBe('Fat of 1 food is not known.');
  expect(line([null, null], [null, 2])).toBe('Carbs of 2 foods and fat of 1 food are not known.');
  expect([undefined, { carbs: true, fat: true }, { carbs: true, fat: false }, { carbs: false, fat: true }].map((not) => carbsFatWords('12 g', '4 g', not)))
    .toEqual(['12 g carbs, 4 g fat', 'carbs and fat not known', 'carbs not known, 4 g fat', '12 g carbs, fat not known']);
  // A food that the server refused is in no sum, so it is not missing from one either.
  expect(notKnownIn(rows([null, null]).map((r) => ({ ...r, offline: 'refused' as const })))).toBeNull();
});

it("Home's tile and the coach's page before the call say it too", () => {
  const tile = { ready: true, carbs: 50, fat: 5, target: 200, fatTarget: 70 };
  expect(carbsTile({ ...tile, notKnown: { carbs: 1, fat: 1, foods: 1 } }).sub).toBe('Fat 5 g of 70\nWithout 1 food');
  expect(carbsTile({ ...tile, notKnown: null }).sub).toBe('Fat 5 g of 70');
  const page = (food: object) => ({ shares: { food: true }, food, targets: null }) as unknown as CallPage;
  const average = { calories: 1500, protein_g: 120, carbs_g: 90, fat_g: 40 };
  expect(macrosTold(page({ logged_days: 7, average, foods_without_number: { carbs_g: 2, fat_g: 2 } }), 'A').under)
    .toEqual(['Average of all 7 days', 'No targets set', 'Carbs and fat of 2 foods are not known.']);
  expect(macrosTold(page({ logged_days: 7, average }), 'A').under).toEqual(['Average of all 7 days', 'No targets set']);
});
