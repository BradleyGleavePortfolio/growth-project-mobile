import type { BuiltMeal, Menu, MenuGroup } from '../types';
import { AMOUNTS } from '../types';
import { readMenu } from '../readMenu';
import {
  allIn, amountOf, amountsFor, canLog, changeStart, factorOf, firstMissing, leftInLimit, mealWords, missingIn, movesOn, newMeal,
  offeredParts, partTotal, pickOf, portionWords, refit, setAll, setAmount, setCount, stepTotal, stepsOf, tapPart, totalOf, whyNot,
} from '../rules';

// The server's own files and the sums a second program made of them (BOWL-SERVER's contract, point 6).
const MENUS: Record<string, Menu> = Object.fromEntries(['chipotle', 'subway', 'chick-fil-a'].map((key) => {
  const menu = readMenu({ ...jest.requireActual(`./fixtures/${key}.json`), version: 'v1' });
  if (!menu) throw new Error(`${key} is no menu`);
  return [key, menu];
}));
interface Vector { what: string; chain: string; start: string; count?: number; picks: BuiltMeal['picks']; shown: Record<string, number> }
const VECTORS: Vector[] = jest.requireActual('./fixtures/vectors.json');

const bowls = MENUS.chipotle;
const subs = MENUS.subway;
const finished = MENUS['chick-fil-a'];
const tapped = (menu: Menu, start: string, ...parts: string[]) => parts.reduce((m, p) => tapPart(menu, m, p), newMeal(menu, start));
const groupOf = (menu: Menu, start: string, key: string): MenuGroup =>
  stepsOf(menu, { start }).flatMap((s) => s.groups).find((g) => g.key === key) as MenuGroup;
const kcal = (menu: Menu, meal: BuiltMeal) => totalOf(menu, meal).kcal;

describe('the sums of whole meals', () => {
  it.each(VECTORS.map((v) => [v.what, v] as const))('%s', (_, v) => {
    const menu = MENUS[v.chain];
    // Tapped one by one, as on the page: each amount after its part.
    let meal = newMeal(menu, v.start);
    if (v.count) meal = setCount(menu, meal, v.count);
    for (const p of v.picks) meal = setAmount(menu, tapPart(menu, meal, p.part), p.part, p.amount);
    expect(meal.picks).toEqual(v.picks);
    expect(totalOf(menu, meal)).toEqual({ ...v.shown, without: [] });
    expect(canLog(menu, meal)).toBe(true);
  });
});

describe('every choice with every amount', () => {
  const TIMES = { half: 0.5, normal: 1, double: 2 };
  it.each(Object.keys(MENUS))('%s: one part by itself adds its own numbers, and out again leaves nothing', (key) => {
    const menu = MENUS[key];
    let tried = 0;
    for (const start of menu.start.choices) {
      for (const count of start.count?.choices ?? [undefined]) {
        const empty = count ? setCount(menu, newMeal(menu, start.key), count) : newMeal(menu, start.key);
        const tacos = count && start.count ? count / start.count.of : 1;
        for (const step of stepsOf(menu, empty)) for (const { part } of step.groups.flatMap((g) => g.parts)) {
          const meal = tapPart(menu, empty, part);
          expect(pickOf(meal, part)).toEqual({ part, amount: 'normal' });
          const own = menu.parts[part];
          for (const amount of AMOUNTS) {
            const next = setAmount(menu, meal, part, amount);
            if (!amountsFor(menu, meal, part).includes(amount)) { expect(next).toBe(meal); continue; }
            const factor = TIMES[amount] * (step.times ?? 1) * tacos;
            expect(factorOf(menu, next, part)).toBeCloseTo(factor, 9);
            for (const n of ['kcal', 'protein_g', 'carbs_g', 'fat_g'] as const) {
              const exact = (start[n] as number) * tacos + (own[n] as number) * factor;
              expect(totalOf(menu, next)[n]).toBe(Math.max(0, Math.floor(exact + 0.5 + 1e-6)));
            }
            tried += 1;
          }
          expect(tapPart(menu, meal, part)).toEqual(empty);
        }
      }
    }
    expect(tried).toBeGreaterThan(90);
  });
});

describe('a shared portion', () => {
  it('two proteins are half each, and Double is one whole of each', () => {
    const one = tapped(bowls, 'bowl', 'chicken');
    expect([kcal(bowls, one), amountOf(bowls, one, 'chicken')]).toEqual([180, 'normal']);
    const two = tapPart(bowls, one, 'steak');
    expect([kcal(bowls, two), amountOf(bowls, two, 'chicken'), amountOf(bowls, two, 'steak')]).toEqual([165, 'half', 'half']);
    const double = setAmount(bowls, two, 'steak', 'double');
    expect(double.picks).toEqual([{ part: 'chicken', amount: 'double' }, { part: 'steak', amount: 'double' }]);
    expect([kcal(bowls, double), amountOf(bowls, double, 'chicken')]).toEqual([330, 'normal']);
  });
  it('an amount two picks do not have falls back to normal', () => {
    const half = setAmount(bowls, tapped(bowls, 'bowl', 'white-rice'), 'white-rice', 'half');
    expect(kcal(bowls, half)).toBe(105);
    const both = tapPart(bowls, half, 'brown-rice');
    expect(both.picks.map((p) => p.amount)).toEqual(['normal', 'normal']);
    expect([kcal(bowls, both), amountsFor(bowls, both, 'white-rice')]).toEqual([210, ['normal']]);
  });
  it('a third protein does nothing and says why', () => {
    const two = tapped(bowls, 'bowl', 'chicken', 'steak');
    expect(tapPart(bowls, two, 'carnitas')).toBe(two);
    expect([whyNot(bowls, two, 'carnitas'), whyNot(bowls, two, 'chicken'), whyNot(bowls, two, 'cheese')]).toEqual(['most', null, null]);
  });
});

describe('tacos and the limit', () => {
  it('one taco is a third of three, added up before it is rounded', () => {
    const three = tapped(bowls, 'soft-tacos', 'steak', 'tomato-salsa', 'cheese', 'guacamole');
    expect([three.count, kcal(bowls, three), kcal(bowls, setCount(bowls, three, 1))]).toEqual([3, 765, 255]);
    expect(setCount(bowls, three, 2)).toBe(three);
  });
  it('five together, a double counts two, guacamole and queso beside them', () => {
    const four = tapped(bowls, 'soft-tacos', 'chicken', 'white-rice', 'black-beans', 'cheese', 'sour-cream');
    expect(leftInLimit(bowls, four)).toBe(1);
    const five = setAmount(bowls, four, 'cheese', 'double');
    expect(leftInLimit(bowls, five)).toBe(0);
    expect([tapPart(bowls, five, 'red-salsa'), whyNot(bowls, five, 'red-salsa')]).toEqual([five, 'limit']);
    expect([setAmount(bowls, five, 'sour-cream', 'double'), whyNot(bowls, five, 'sour-cream', 'double')]).toEqual([five, 'limit']);
    expect(pickOf(tapPart(bowls, five, 'guacamole'), 'guacamole')).toBeTruthy();
    expect(leftInLimit(bowls, tapped(bowls, 'bowl', 'cheese'))).toBeNull();
  });
  it('one protein on a taco: the second takes the place of the first', () => {
    expect(tapped(bowls, 'soft-tacos', 'chicken', 'steak').picks).toEqual([{ part: 'steak', amount: 'normal' }]);
  });
});

describe('the switch for all of them', () => {
  it('puts the missing ones in with normal, keeps an amount that was tapped, and takes all out', () => {
    const toppings = groupOf(bowls, 'supergreens', 'toppings');
    const some = setAmount(bowls, tapped(bowls, 'supergreens', 'chicken', 'cheese'), 'cheese', 'half');
    const all = setAll(bowls, some, toppings, true);
    expect([allIn(bowls, all, toppings), all.picks.length, pickOf(all, 'cheese')?.amount]).toEqual([true, 10, 'half']);
    expect(setAll(bowls, all, toppings, false)).toEqual(tapped(bowls, 'supergreens', 'chicken'));
  });
});

describe('what comes next', () => {
  it('bread cannot be skipped and goes on by itself; protein can be', () => {
    const [bread, protein] = stepsOf(subs, { start: '6-inch' });
    const empty = newMeal(subs, '6-inch');
    expect([missingIn(empty, bread)?.more, movesOn(bread), firstMissing(subs, empty)?.key, canLog(subs, empty)]).toEqual([1, true, 'bread', false]);
    const meal = tapPart(subs, empty, 'italian');
    expect([missingIn(meal, bread), missingIn(meal, protein), movesOn(protein), canLog(subs, meal)]).toEqual([null, null, false, true]);
  });
  it('an empty bowl cannot be logged, a finished sandwich can', () => {
    expect([canLog(bowls, newMeal(bowls, 'bowl')), canLog(finished, newMeal(finished, 'deluxe')), canLog(bowls, { start: 'gone', picks: [] })])
      .toEqual([false, true, false]);
  });
  it('a wrap has no bread step', () => {
    expect(stepsOf(subs, { start: 'wrap' }).map((s) => s.key)).toEqual(['protein', 'cheese', 'vegetables', 'sauce']);
  });
});

describe('plus and minus', () => {
  it('a part that takes away is below 0 by itself, the meal never is', () => {
    const meal = tapped(finished, 'deluxe', 'bun-none');
    expect(partTotal(finished, meal, 'bun-none').kcal).toBe(-180);
    expect(kcal(finished, meal)).toBe((finished.start.choices.find((s) => s.key === 'deluxe')?.kcal as number) - 180);
    const odd: Menu = { ...finished, parts: { ...finished.parts, 'bun-none': { ...finished.parts['bun-none'], kcal: -9000 } } };
    expect(kcal(odd, meal)).toBe(0);
  });
});

describe('another start, a newer menu', () => {
  it('keeps what goes with it and drops the rest', () => {
    const salad = tapped(bowls, 'supergreens', 'chicken', 'steak', 'honey-vinaigrette', 'cheese');
    expect(changeStart(bowls, salad, 'bowl').picks.map((p) => p.part)).toEqual(['chicken', 'steak', 'cheese']);
    expect(changeStart(bowls, salad, 'crispy-tacos')).toEqual({ start: 'crispy-tacos', count: 3, picks: tapped(bowls, 'crispy-tacos', 'chicken', 'cheese').picks });
  });
  it('a kept meal opens whole, with a part that is no longer sold', () => {
    const meal = setAmount(bowls, tapped(bowls, 'bowl', 'chicken', 'steak', 'cheese'), 'chicken', 'double');
    const off: Menu = { ...bowls, parts: { ...bowls.parts, steak: { ...bowls.parts.steak, off: true } } };
    expect(refit(off, meal)).toEqual({ meal, lost: [] });
    const proteins = groupOf(off, 'bowl', 'protein');
    expect(offeredParts(off, meal, proteins).some((r) => r.part === 'steak')).toBe(true);
    expect(offeredParts(off, newMeal(off, 'bowl'), proteins).some((r) => r.part === 'steak')).toBe(false);
  });
  it('names what the menu no longer has, and says when the start is gone', () => {
    const meal: BuiltMeal = { start: 'bowl', picks: [{ part: 'chicken', amount: 'normal' }, { part: 'pollo', amount: 'normal' }] };
    expect(refit(bowls, meal)).toEqual({ meal: { start: 'bowl', picks: [{ part: 'chicken', amount: 'normal' }] }, lost: ['pollo'] });
    expect(refit(bowls, { start: 'bread-bowl', picks: [] })).toBeNull();
  });
});

describe('a number the chain does not give', () => {
  it('is not in the total and the part is named', () => {
    const { kcal: _kcal, ...rest } = bowls.parts.cheese;
    const menu: Menu = { ...bowls, parts: { ...bowls.parts, cheese: rest } };
    expect(totalOf(menu, tapped(menu, 'bowl', 'chicken', 'cheese'))).toEqual({ kcal: 180, protein_g: 38, carbs_g: 1, fat_g: 15, without: ['Cheese'] });
  });
});

describe('words', () => {
  it('says the meal in the order of the counter', () => {
    const meal = setAll(bowls, tapped(bowls, 'supergreens', 'steak', 'chicken'), groupOf(bowls, 'supergreens', 'toppings'), true);
    expect(mealWords(bowls, meal)).toBe('Supergreens, half chicken, half steak, all nine toppings');
    expect(mealWords(bowls, setAmount(bowls, tapPart(bowls, meal, 'queso-blanco'), 'cheese', 'double')))
      .toBe('Supergreens, half chicken, half steak, fajita veggies, tomato salsa, corn salsa, green salsa, red salsa, double cheese, sour cream, guacamole');
    expect(mealWords(bowls, setCount(bowls, tapped(bowls, 'soft-tacos', 'steak'), 1))).toBe('1 soft taco, steak');
    expect(mealWords(subs, setAmount(subs, tapped(subs, 'footlong', 'italian', 'american', 'bbq'), 'american', 'half'))).toBe('Footlong, Italian, half American, BBQ');
  });
  it('says the portion', () => {
    const two = tapped(bowls, 'bowl', 'chicken', 'steak');
    expect(portionWords(bowls.parts.chicken.portion, factorOf(bowls, two, 'chicken'))).toBe('2 oz');
    expect(portionWords({ n: 2, unit: 'strips' }, 0.5)).toBe('1 strip');
    expect(portionWords({ n: 4, unit: 'oz' }, 1 / 3)).toBe('1.3 oz');
    expect(portionWords(undefined, 1)).toBe('');
  });
  it('a step says its own sum', () => {
    const meal = setAll(bowls, newMeal(bowls, 'supergreens'), groupOf(bowls, 'supergreens', 'toppings'), true);
    expect(stepsOf(bowls, meal).map((s) => stepTotal(bowls, meal, s).kcal)).toEqual([0, 0, 740]);
  });
});
