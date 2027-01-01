import { doorFor, findChain, sampleMeal, singleParts } from '../findChain';
import { refit } from '../rules';
import type { KeptMenus } from '../keptMenus';
import type { ChainEntry, Menu, Usual } from '../types';

const file = (key: string): Menu => ({ ...jest.requireActual(`./fixtures/${key}.json`), version: 'v1' });
const menus = { chipotle: file('chipotle'), subway: file('subway'), 'chick-fil-a': file('chick-fil-a') };
const chains: ChainEntry[] = [
  ...Object.values(menus).map(({ key, name, also }) => ({ key, name, also, numbers: true, version: 'v1' })),
  { key: 'chili-hut', name: 'Chili Hut', also: [], numbers: true, version: 'v1' },
  { key: 'corner-grill', name: 'Corner Grill', also: [], numbers: false },
];
const usualAt = (chain: string, meal_type: string, date: string): Usual => ({
  food_item_id: `${chain}-1`, chain, chain_name: chain, name: `${chain} meal`, words: 'Supergreens', meal: { start: 'supergreens', picks: [] },
  kcal: 910, protein_g: 46, carbs_g: 50, fat_g: 56, last: { date, meal_type },
});

describe('the chain in the letters typed', () => {
  it.each([
    ['chipotle', 'chipotle'], ['Chipo', 'chipotle'], ['chipolte', 'chipotle'], ['CHIPOTLE mexican grill', 'chipotle'], ['chipotle bowl', 'chipotle'],
    ['subw', 'subway'], ['sub way', 'subway'], ['chick fil a', 'chick-fil-a'], ['Chick-fil-A', 'chick-fil-a'], ['chickfila', 'chick-fil-a'],
    ['cfa', 'chick-fil-a'], ['corner gr', 'corner-grill'],
  ])('%s is %s', (typed, key) => expect(findChain(chains, typed)?.chain.key).toBe(key));

  // What people type on their way to chicken, chips and a submarine roll: nothing jumps in.
  it.each([['ch'], ['chi'], ['chic'], ['chick'], ['chicken'], ['chicken breast'], ['chip'], ['chips'], ['sub'], ['2 eggs'], ['submarine'], [''], ['  ']])(
    '%s is none of them', (typed) => expect(findChain(chains, typed)).toBeNull());

  it('two chains with one beginning: neither, until a letter tells them apart', () => {
    const two = [...chains, { ...chains[3], key: 'chili-hub', name: 'Chili Hub' }];
    expect(findChain(chains, 'chili hu')?.chain.key).toBe('chili-hut');
    expect(findChain(two, 'chili hu')).toBeNull();
    expect(findChain(two, 'chili hut')?.chain.key).toBe('chili-hut');
  });

  it('what is typed after the name is looked for in its menu', () => {
    const names = (rest: string, key: keyof typeof menus = 'chipotle') => singleParts(menus[key], rest).map((p) => p.part.name);
    expect(findChain(chains, 'chipotle guac')).toMatchObject({ chain: { key: 'chipotle' }, rest: 'guac' });
    expect(names('guac')).toEqual(['Guacamole']);
    expect(names('zzz')).toEqual([]);
    expect(names('')).toEqual(['Chicken', 'Guacamole', 'Black beans', 'White rice', 'Cheese']);
    expect(names('', 'chick-fil-a')).toEqual([]);
  });

  it('no part that is a difference to a finished meal stands by itself, and no part twice', () => {
    for (const menu of Object.values(menus)) {
      const all = singleParts(menu, 'e', 500);
      expect(all.every(({ part }) => (part.kcal ?? -1) >= 0 && part.kind !== 'none')).toBe(true);
      expect(new Set(all.map(({ part }) => part.name)).size).toBe(all.length);
    }
    const swaps = Object.values(menus['chick-fil-a'].forms).flatMap((f) => f.steps).filter((s) => s.comes_with).flatMap((s) => s.groups[0].parts.map((p) => p.part));
    expect(swaps.length).toBeGreaterThan(5);
    expect(singleParts(menus['chick-fil-a'], 'italian', 500).filter((p) => swaps.includes(p.key))).toEqual([]);
  });
});

describe('the door in the food search', () => {
  const kept = { chains, menus, usuals: [usualAt('chipotle', 'lunch', '2027-01-04'), usualAt('subway', 'lunch', '2027-01-06')] };
  const kind = (k: Partial<KeptMenus>, typed: string, meal = 'lunch', open = true) => {
    const door = doorFor({ ...kept, ...k }, typed, meal, open);
    return door && (door.kind === 'usual' ? `usual ${door.usual.chain}` : door.kind);
  };
  it('on a server without chains there is none, whatever is typed', () => {
    for (const typed of ['', 'chipotle', 'subway']) expect(kind({ chains: [], menus: {}, usuals: [] }, typed)).toBeNull();
  });
  it('nothing typed: the usual last eaten at this meal, while the meal is empty', () => {
    expect(kind({}, '')).toBe('usual subway');
    expect(kind({}, '', 'dinner')).toBeNull();
    expect(kind({}, '', 'lunch', false)).toBeNull();
  });
  it('a chain typed: its usual, else its builder, else why there is none', () => {
    expect(kind({}, 'chipotle', 'dinner', false)).toBe('usual chipotle');
    expect(kind({}, 'chipotle guacamole')).toBe('build');
    expect(kind({}, 'chipotle bowl')).toBe('usual chipotle');
    expect(kind({ usuals: [] }, 'chipotle')).toBe('build');
    expect(kind({ menus: {} }, 'chipotle')).toBe('coming');
    expect(kind({}, 'corner grill')).toBe('numberless');
    expect(kind({}, 'salmon')).toBeNull();
  });
});

it('the meal on the card before the first one has something of every step, and is one the counter would make', () => {
  const parts = (key: keyof typeof menus) => sampleMeal(menus[key]).picks.map((p) => p.part);
  expect(parts('chipotle').slice(0, 5)).toEqual(['chicken', 'steak', 'white-rice', 'brown-rice', 'fajita-veggies']);
  expect(parts('chipotle')).toHaveLength(13);
  expect(parts('subway')).toEqual(['italian', 'grilled-chicken', 'turkey', 'american', 'provolone', 'lettuce', 'spinach', 'sweet-onion-teriyaki', 'mayonnaise']);
  for (const menu of Object.values(menus)) expect(refit(menu, sampleMeal(menu))?.lost).toEqual([]);
});
