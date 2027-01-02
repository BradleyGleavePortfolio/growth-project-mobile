/** ROMAN-LOGS-M: the amounts, numbers, lines and words of the box in Roman's chat. The boxes come from the server's own code. */
import type { RomanLogBox } from '../../../api/romanLogBox';
import { logBoxOf } from '../../../api/romanLogBox';
import boxes from '../../../screens/roman/logbox/__tests__/boxes.json';
import {
  amountWords, askedLine, boxUnits, dayWords, firstAmount, foodOf, itemOf, linesOf, listWords, namesOf, oneSource, portionOf, shortName, stateOf, sumOf, toLog, type KeptEntries,
} from '../logBox';

const box = (name: keyof typeof boxes, more: Partial<RomanLogBox> = {}): RomanLogBox => ({ ...logBoxOf({ box: boxes[name].box }, 100)!, ...more });
const food = (name: keyof typeof boxes, n: number) => box(name).lines[n].food!;
const item = (name: keyof typeof boxes, n: number) => itemOf(food(name, n))!;

it('a changed amount is counted by the rule of the Food tab and said as the server says it', () => {
  const butter = item('eggs', 2);
  const two = portionOf(butter, 2, 'tsp')!;
  expect([two.label, two.kcal, two.protein_g, two.grams]).toEqual(['2 teaspoons', 67, 0, 9.4]);
  expect(two.save).toEqual({ food_item_id: butter.id, quantity_multiplier: expect.closeTo(0.094, 3), original_quantity: 2, original_unit: 'tsp' });
  const three = portionOf(item('eggs', 0), 3, 'serving')!;
  expect([three.label, three.kcal]).toEqual(['3 large', 215]);
  expect(portionOf(item('bigmac', 0), 2, 'serving')!.label).toBe('2 sandwiches');
  expect([amountWords(null, 1.5, 'cup'), amountWords(null, 1, 'g'), amountWords({ serving_size: '2 tbsp (32g)' }, 1, 'serving'), amountWords({ serving_size: '12 fl oz' }, 2, 'serving'),
    amountWords({ serving_size: '6 inch sub' }, 1, 'serving')]).toEqual(['1½ cups', '1 gram', '2 tablespoons', '24 fluid ounces', '6 inch sub']);
});

it('the same portion as the server sent gives the same numbers and the same words', () => {
  for (const name of ['eggs', 'bigmac', 'mixed'] as const) {
    for (const line of box(name).lines) {
      const sent = line.food!;
      const own = portionOf(itemOf(sent)!, sent.quantity, sent.unit)!;
      expect([own.kcal, own.protein_g, own.carbs_g, own.fat_g]).toEqual([sent.kcal, sent.protein_g, sent.carbs_g, sent.fat_g]);
      if (sent.unit === 'serving') expect(own.label).toBe(sent.label);
    }
  }
});

it('no calories, no weight to hold, or more than one entry holds: no portion', () => {
  const egg = item('eggs', 0);
  expect(portionOf({ ...egg, calories: NaN }, 1, 'serving')).toBeNull();
  expect(portionOf(egg, 5001, 'g')).toBeNull();
  expect(portionOf({ ...egg, id: '' }, 1, 'serving')).toBeNull();
});

it('a serving that only counts another measure has no tab of its own, and the page opens in that measure', () => {
  expect(boxUnits(item('eggs', 2))).toEqual(['g', 'oz', 'cup', 'tbsp', 'tsp']);
  expect(firstAmount(item('eggs', 2), food('eggs', 2), false)).toEqual({ quantity: '1', unit: 'tbsp' });
  expect(boxUnits(item('eggs', 0))).toEqual(['serving', 'g', 'oz']);
  expect(firstAmount(item('eggs', 0), food('eggs', 0), false)).toEqual({ quantity: '2', unit: 'serving' });
  expect(firstAmount(item('eggs', 0), food('eggs', 0), true)).toEqual({ quantity: '100', unit: 'g' });
});

it('what this phone saved or took out counts until the server is read after it', () => {
  const b = box('eggs');
  const key = b.lines[0].key;
  const saved: KeptEntries = { [key]: { id: 'entry-1', at: 200 } };
  expect(linesOf(b, {}, saved, {})[0]).toMatchObject({ saved: 'logged', entry_id: 'entry-1' });
  // Read after the save: the server's word counts, also when the food was taken out on Food since.
  expect(linesOf({ ...b, readAt: 300 }, {}, saved, {})[0]).toMatchObject({ saved: null, entry_id: null });
  const logged = { ...b, lines: b.lines.map((l) => ({ ...l, entry_id: `e-${l.key}` })) };
  expect(stateOf(logged, linesOf(logged, {}, {}, {}), null)).toBe('done');
  const undone = Object.fromEntries(b.lines.map((l) => [l.key, { id: null, at: 200 }]));
  expect(stateOf(logged, linesOf(logged, {}, undone, {}), null)).toBe('waiting');
});

it('a box waits, asks one question at a time, is part, done, put away or over', () => {
  const at = (b: RomanLogBox, kept: KeptEntries = {}, put: boolean | null = null) => stateOf(b, linesOf(b, {}, kept, {}), put);
  const save = (b: RomanLogBox, ...n: number[]) => Object.fromEntries(n.map((i) => [b.lines[i].key, { id: `e${i}`, at: 200 }]));
  expect(at(box('eggs'))).toBe('waiting');
  expect(at(box('mixed'))).toBe('ask');
  expect(askedLine(linesOf(box('mixed'), {}, {}, {}))?.asked).toBe('oatmeal');
  expect(at(box('eggs'), save(box('eggs'), 0))).toBe('part');
  expect(at(box('cake'), save(box('cake'), 0))).toBe('done'); // the cake is in no list: it waits in the finished box
  expect([at(box('eggs', { state: 'dismissed' })), at(box('eggs', { state: 'dismissed' }), {}, false), at(box('eggs', { state: 'expired' }))]).toEqual(['dismissed', 'waiting', 'expired']);
  // "Make it 3": the newer box of the chat holds its foods now.
  const moved = box('eggs', { state: 'expired' });
  expect(at({ ...moved, lines: moved.lines.map((l) => ({ ...l, key: `${l.key}:moved` })) })).toBe('moved');
  expect(toLog(linesOf(box('cake'), {}, {}, {})).map((l) => l.asked)).toEqual(['eggs']);
});

it('a food that waits on this phone shows as it was saved, also when the chat was closed since', () => {
  const b = box('eggs');
  const butter = b.lines[2];
  const queued = { [butter.key]: {
    id: butter.key, createdAt: 1, kind: 'search' as const, foodItemId: 'x', shown: { name: 'Butter, salted', calories: 717, protein_g: 0.9, carbs_g: 0.1, fat_g: 81.1 },
    log: { date: b.day, meal_type: 'breakfast' as const, quantity_multiplier: 0.0933, original_quantity: 2, original_unit: 'tsp' },
  } };
  expect(linesOf(b, {}, {}, queued)[2]).toMatchObject({ saved: 'offline', food: { label: '2 teaspoons', kcal: 67 } });
  expect(linesOf(b, {}, {}, { [butter.key]: { ...queued[butter.key], parkedAt: 5 } })[2]).toMatchObject({ saved: null, food: { kcal: 100 } });
});

it('the sum adds the rounded lines; one source is said once, two are said by each line', () => {
  expect(sumOf(linesOf(box('eggs'), {}, {}, {}))).toEqual({ kcal: 321, protein: 15 });
  expect(oneSource(linesOf(box('eggs'), {}, {}, {}))).toBe('usda');
  expect(oneSource(linesOf(box('bigmac'), {}, {}, {}))).toBeNull();
  const own = foodOf({ ...item('eggs', 0), id: 'other' }, portionOf(item('eggs', 0), 1, 'serving')!, food('eggs', 0));
  expect(own.source).toBeNull(); // another food: the source of the first is not said of it
});

it('names, days and lists in plain words', () => {
  expect(namesOf({ asked: 'eggs', food: food('eggs', 0) })).toEqual({ title: 'Eggs', of: 'Egg, whole, raw' });
  expect(namesOf({ asked: 'Big Mac', food: food('bigmac', 0) }).of).toBe('McDonald’s Big Mac');
  expect(shortName('Cereals, oats, regular and quick and instant, unenriched, cooked with water (includes boiling and microwaving), with salt')).toBe('Oats, cooked with water, with salt');
  expect(shortName('Chicken, broilers or fryers, breast, meat only, cooked, roasted')).toBe('Chicken, breast, meat only, cooked, roasted');
  expect([dayWords('2027-01-02', '2027-01-02'), dayWords('2027-01-01', '2027-01-02'), dayWords('2026-12-30', '2027-01-02')]).toEqual([null, 'yesterday, Fri, Jan 1', 'Wed, Dec 30']);
  expect([listWords(['eggs']), listWords(['eggs', 'toast']), listWords(['eggs', 'toast', 'butter'])]).toEqual(['eggs', 'eggs and toast', 'eggs, toast and butter']);
});
