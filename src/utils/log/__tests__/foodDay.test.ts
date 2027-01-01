import { buildPlanDay, buildUsualDay, dayWord, joinNames, loggedOn, nextSlot, weekday, type PastDay } from '../foodDay';
import type { DailyMealPlan, SlotLabel } from '../../../api/mealTemplatesApi';
import type { FoodLog } from '../../../types';

const slot = (id: string, slot_label: SlotLabel, name: string, kcal: number, order = 0) => ({
  id, daily_meal_plan_id: 'plan', meal_template_id: `t-${id}`, slot_label, order,
  meal_template: {
    id: `t-${id}`, name, calories_kcal: kcal, protein_g: 30, carbs_g: 40, fats_g: 10,
    items: [{ name: `${name} base`, grams: 120 }, { name: 'Berries', portion: '1 cup' }],
  },
}) as unknown as DailyMealPlan['slots'][number];

const plan = {
  id: 'plan', name: 'Lean week 2', notes: null,
  // Alphabetical, as the backend orders slot labels: the day order is rebuilt.
  slots: [
    slot('d', 'dinner', 'Salmon and rice', 610),
    slot('l', 'lunch', 'Chicken bowl', 560),
    slot('p', 'preworkout', 'Banana', 100),
    slot('b', 'breakfast', 'Overnight oats', 390),
  ],
} as unknown as DailyMealPlan;

const log = (id: string, mealType: FoodLog['mealType'], foodName: string, extra: Partial<FoodLog> = {}): FoodLog => ({
  id, userId: 'u', coachId: 'c', date: '2026-10-09', mealType, foodName, calories: 100, protein: 10, carbs: 10, fat: 1,
  quantity: 1, unit: 'serving', createdAt: '2026-10-09T08:00:00.000Z', ...extra,
});

describe('buildPlanDay', () => {
  it('puts the coach meals in day order and maps pre-workout to snack', () => {
    const day = buildPlanDay([plan], []);
    expect(day.slots.map((x) => x.name)).toEqual(['Overnight oats', 'Banana', 'Chicken bowl', 'Salmon and rice']);
    expect(day.slots[1]).toMatchObject({ label: 'Pre-workout', mealType: 'snack', kcal: 100, status: null, logs: [] });
    expect(day.slots[0].foods).toEqual([{ name: 'Overnight oats base', portion: '120 g' }, { name: 'Berries', portion: '1 cup' }]);
    expect(nextSlot(day)?.name).toBe('Overnight oats');
  });

  it('marks a meal planned only from a food logged for it under its own name, and moves next on', () => {
    const day = buildPlanDay([plan], [log('1', 'breakfast', 'overnight oats', { planSlotId: 'b' })]);
    expect(day.slots[0].status).toBe('Logged as planned');
    expect(nextSlot(day)?.name).toBe('Banana');
  });

  it('names a changed amount, or the foods logged for it through Something else, as the change', () => {
    const amount = buildPlanDay([plan], [log('1', 'breakfast', 'Overnight oats', { quantity: 1.5, planSlotId: 'b' })]);
    expect(amount.slots[0].status).toBe('Logged with a change: 1.5 servings');
    const swap = buildPlanDay([plan], [log('1', 'dinner', 'Pasta', { planSlotId: 'd' }), log('2', 'dinner', 'Salad', { planSlotId: 'd' })]);
    expect(swap.slots[3].status).toBe('Logged with a change: Pasta and Salad');
    expect(swap.slots[3].logs.map((l) => l.id)).toEqual(['1', '2']);
    expect(nextSlot(swap)?.name).toBe('Overnight oats');
    const plus = buildPlanDay([plan], [log('1', 'lunch', 'Chicken bowl', { planSlotId: 'l' }), log('2', 'lunch', 'Avocado', { planSlotId: 'l' })]);
    expect(plus.slots[2].status).toBe('Logged with a change: Chicken bowl and Avocado');
  });

  it('keeps every unlinked food an extra, even one with the plan meal\'s own name', () => {
    const day = buildPlanDay([plan], [log('1', 'lunch', 'Chicken bowl'), log('2', 'breakfast', 'Overnight oats'), log('3', 'lunch', 'Avocado')]);
    expect(day.extras.map((l) => l.foodName)).toEqual(['Chicken bowl', 'Overnight oats', 'Avocado']);
    expect(day.slots.every((x) => x.logs.length === 0)).toBe(true);
  });

  it('turns a linked food moved to another meal, or linked to another plan, into an extra', () => {
    const day = buildPlanDay([plan], [log('1', 'lunch', 'Toast', { planSlotId: 'b' }), log('2', 'dinner', 'Pasta', { planSlotId: 'gone' })]);
    expect(day.extras.map((l) => l.foodName)).toEqual(['Toast', 'Pasta']);
    expect(nextSlot(day)?.name).toBe('Overnight oats');
  });

  it('fills pre-workout and snack, which both log to snack, each only from its own link', () => {
    const withSnack = { ...plan, slots: [...plan.slots, slot('s', 'snack', 'Banana', 100)] };
    const day = buildPlanDay([withSnack], [log('1', 'snack', 'Banana', { planSlotId: 's' })]);
    expect(day.slots.find((x) => x.key === 'p')?.logs).toEqual([]);
    expect(day.slots.find((x) => x.key === 's')?.status).toBe('Logged as planned');
    expect(nextSlot(day)?.key).toBe('b');
  });

  it('has no next meal once every meal is logged', () => {
    const day = buildPlanDay([plan], [
      log('1', 'breakfast', 'Overnight oats', { planSlotId: 'b' }), log('2', 'snack', 'Banana', { planSlotId: 'p' }),
      log('3', 'lunch', 'Chicken bowl', { planSlotId: 'l' }), log('4', 'dinner', 'Salmon and rice', { planSlotId: 'd' }),
    ]);
    expect(nextSlot(day)).toBeNull();
    expect(day.extras).toEqual([]);
  });

  it('UI-3c: lays two plans out as one day, names each meal\'s plan, and ticks a meal off only from its own plan', () => {
    const smoothies = { id: 'smoothies', name: 'Morning smoothies', notes: null,
      slots: [slot('n', 'snack', 'Green smoothie', 200), slot('m', 'breakfast', 'Berry smoothie', 300)] } as unknown as DailyMealPlan;
    const day = buildPlanDay([smoothies, plan], [log('1', 'breakfast', 'Overnight oats', { planSlotId: 'b' })]);
    expect(day.slots.map((x) => `${x.name} (${x.plan})`)).toEqual([
      'Berry smoothie (Morning smoothies)', 'Overnight oats (Lean week 2)', 'Banana (Lean week 2)', 'Chicken bowl (Lean week 2)',
      'Green smoothie (Morning smoothies)', 'Salmon and rice (Lean week 2)',
    ]);
    // Each meal also carries its plan's place in the day (newest first), which picks the plan's dot.
    expect(day.slots.map((x) => x.planNo)).toEqual([0, 1, 1, 1, 0, 1]);
    expect([day.slots[1].status, day.slots[0].logs, nextSlot(day)?.key, day.extras]).toEqual(['Logged as planned', [], 'm', []]);
    // A food logged for one plan's breakfast never fills the other plan's breakfast.
    const other = buildPlanDay([smoothies, plan], [log('2', 'breakfast', 'Berry smoothie', { planSlotId: 'm' })]);
    expect([other.slots[0].status, other.slots[1].logs, nextSlot(other)?.key]).toEqual(['Logged as planned', [], 'b']);
    expect(buildPlanDay([plan], []).slots.some((x) => 'plan' in x || 'planNo' in x)).toBe(false);
  });
});

it('joins names the way a sentence does', () => {
  expect(joinNames(['Oats'])).toBe('Oats');
  expect(joinNames(['Oats', 'Berries'])).toBe('Oats and Berries');
  expect(joinNames(['Oats', 'Berries', 'Honey'])).toBe('Oats, Berries and Honey');
});

const eat = (meal: FoodLog['mealType'], id: string, name: string, k = 1, qty?: number, unit?: string) => ({
  meal_type: meal, food_item_id: id, quantity_multiplier: k, original_quantity: qty, original_unit: unit,
  food_item: { id, name, calories: 200, protein_g: 10, carbs_g: 20, fat_g: 5, nutrient_basis: 'PER_100G' },
}) as PastDay['entries'][number];
const oats = [eat('breakfast', 'oats', 'Rolled oats', 0.6, 60, 'g'), eat('breakfast', 'milk', 'Milk', 2)];
const eggs = [eat('breakfast', 'eggs', 'Eggs', 1)];

describe('buildUsualDay', () => {
  it('takes the meal eaten on the most days, the newest on a tie, and needs two days', () => {
    const day = buildUsualDay([
      { date: '2026-10-05', entries: eggs }, { date: '2026-10-08', entries: oats }, { date: '2026-10-07', entries: eggs },
      { date: '2026-10-06', entries: oats }, { date: '2026-10-04', entries: [eat('lunch', 'soup', 'Soup')] },
    ], []);
    expect(day.kind).toBe('usual');
    expect(day.slots.map((x) => x.mealType)).toEqual(['breakfast']);
    const b = day.slots[0];
    expect(b.name).toBe('Rolled oats and Milk');
    expect(b.usual?.days).toEqual(['2026-10-08', '2026-10-06']);
    expect(b.usual?.meal.entries[0]).toEqual({
      foodItemId: 'oats', name: 'Rolled oats', calories: 120, quantityMultiplier: 0.6, originalQuantity: 60, originalUnit: 'g',
      // LS-931 B3: what the day shows for it when it is repeated offline (per unit, as the search sheet's Repeat).
      shown: expect.objectContaining({ name: 'Rolled oats', calories: 200 }),
    });
    expect(b.foods).toEqual([{ name: 'Rolled oats', portion: '60 g' }, { name: 'Milk', portion: '200 g' }]);
    expect(b.kcal).toBe(520);
    expect(nextSlot(day)).toBe(b);
  });

  // LAST-MENDS-2 (the walk, CLIENT 2): the rule of #694, where only "Repeat" and "Something else" filled a meal, is over.
  it('fills a meal with whatever is logged to it, and never counts a food twice', () => {
    const past = [{ date: '2026-10-08', entries: oats }, { date: '2026-10-07', entries: oats }];
    const day = buildUsualDay(past, [log('1', 'breakfast', 'Egg'), log('2', 'lunch', 'Chipotle bowl'), log('3', 'dinner', 'Pizza'), log('4', 'dinner', 'Salad')]);
    expect(day.slots.map((x) => [x.label, x.name, x.status, x.logs.map((l) => l.id)])).toEqual([
      ['Breakfast', 'Egg', null, ['1']], ['Lunch', 'Chipotle bowl', null, ['2']], ['Dinner', 'Pizza and Salad', '2 foods', ['3', '4']],
    ]);
    expect([day.extras, nextSlot(day)]).toEqual([[], null]);
    // The usual breakfast is still there to repeat beside the egg; not once the meal holds a food of it. A lunch has no usual.
    expect(day.slots.map((x) => x.usual?.meal.date)).toEqual(['2026-10-08', undefined, undefined]);
    const repeated = buildUsualDay(past, [log('1', 'breakfast', 'Egg'), log('5', 'breakfast', 'Rolled oats', { foodItemId: 'oats' })]);
    expect([repeated.slots[0].logs.map((l) => l.id), repeated.slots[0].usual]).toEqual([['1', '5'], undefined]);
  });

  it('leaves the meal a food was moved away from open, and a snack with no usual snack an extra', () => {
    const past = [{ date: '2026-10-08', entries: oats }, { date: '2026-10-07', entries: oats }];
    const day = buildUsualDay(past, [log('4', 'lunch', 'Toast', { fillsUsualMeal: true }), log('6', 'snack', 'Apple')]);
    expect([day.slots.map((x) => [x.mealType, x.logs.length]), nextSlot(day)?.mealType]).toEqual([[['breakfast', 0], ['lunch', 1]], 'breakfast']);
    expect(day.extras.map((l) => l.id)).toEqual(['6']);
    expect(buildUsualDay(past.slice(0, 1), [log('3', 'dinner', 'Pizza')])).toEqual({ kind: 'usual', slots: [], extras: [] });
  });
});

it('names the days a meal was logged', () => {
  expect(dayWord('2026-10-08', '2026-10-08')).toBe('yesterday');
  expect(dayWord('2026-10-08', null)).toBe(weekday('2026-10-08'));
  expect(loggedOn(['2026-10-08', '2026-10-06'], '2026-10-08')).toBe(`Logged yesterday and on ${weekday('2026-10-06')}`);
  expect(loggedOn(['2026-10-05'], '2026-10-08')).toBe('Logged on Monday');
  // FOOD-C2-MATCH-M (C_usual): of more days only the two newest, not a list of the week.
  expect(loggedOn(['2026-10-08', '2026-10-07', '2026-10-06', '2026-10-05', '2026-10-04'], '2026-10-08')).toBe('Logged yesterday and on Wednesday');
  expect(loggedOn(['2026-10-07', '2026-10-06', '2026-10-05'], '2026-10-08')).toBe('Logged on Wednesday and on Tuesday');
});
