/** GROCERY-PAGE-M, points 2, 3 and 5: rows of the list become lines, in the groups of a shop, each with where it comes from. */
import { linesOf, sectionsOf, sourcesOf, type ListItem } from '../lines';
import { SHOP_GROUPS, groupOf } from '../shopGroups';
import library16 from './library16.json';
import library92 from './library92.json';

const library = [...library92, ...library16];

let n = 0;
const row = (name: string, more: Partial<ListItem> = {}): ListItem => ({ id: `r${(n += 1)}`, name, quantity: 1, unit: null, is_checked: false, added_at: '2026-12-28T10:00:00Z', ...more });
const recipe = (id: string) => library.find((r) => r.id === id)!.lines.map((line) => row(line, { source_recipe_id: id }));
const said = (items: ListItem[]) => linesOf(items).map((l) => `${l.name}${l.amount ? `, ${l.amount}` : ''}`);

describe('one food, one line', () => {
  it('adds the same food of two recipes, of two days and of a plan', () => {
    const items = [row('1 cup onion (160 g), diced', { source_recipe_id: 'a' }), row('onion', { quantity: 0.5, unit: 'cup', source_recipe_id: 'b' }),
      row('Onion', { unit: '1/4 cup', plan_assignment_id: 'p' })];
    expect(said(items)).toEqual(['Onion, 1 3/4 cups']);
    expect(linesOf(items)[0].rows).toHaveLength(3);
    expect(linesOf(items)[0].from).toEqual(['a', 'b', 'plan']);
  });

  it('never joins or changes a line a person typed, the same word beside a recipe\'s food included', () => {
    const items = [row('onion', { quantity: 2 }), row('Onion', { quantity: 1, unit: 'bag' }), row('1 onion (150 g)', { source_recipe_id: 'a' }), row('2 cups onion, diced')];
    expect(said(items)).toEqual(['onion, 2', 'Onion, 1 bag', '2 cups onion, diced', 'Onion, 1']);
    expect(linesOf(items).map((l) => l.typed)).toEqual([true, true, true, false]);
  });

  it('never makes an amount of a plan food\'s own name: "7 grain bread" is no seven breads', () => {
    const items = [row('7 grain bread', { source_plan_slot_id: 's' }), row('3 bean salad', { plan_assignment_id: 'p' }), row('7 grain bread', { source_plan_slot_id: 's', unit: '2 slices' })];
    expect(said(items)).toEqual(['3 bean salad', '7 grain bread, 2 slices']);
  });

  it('a ticked food and the same food added later stay two lines, so nothing already in the cart is asked for again', () => {
    const items = [row('2 eggs', { source_recipe_id: 'a', is_checked: true }), row('3 eggs', { source_recipe_id: 'b' })];
    expect(linesOf(items).map((l) => [l.amount, l.checked])).toEqual([['3', false], ['2', true]]);
  });

  it('keeps one key for a line whatever order the server sends', () => {
    const items = [...recipe('beef-and-bean-chili'), ...recipe('chicken-fajitas')];
    const keys = (list: ListItem[]) => linesOf(list).map((l) => l.key);
    expect(keys([...items].reverse())).toEqual(keys(items));
    expect(new Set(keys(items)).size).toBe(keys(items).length);
  });

  it('all 108 recipes at once: each food once, none lost, never "unit"', () => {
    const items = library.flatMap((r) => recipe(r.id));
    const lines = linesOf(items);
    expect(lines.flatMap((l) => l.rows)).toHaveLength(items.length);
    expect(new Set(lines.map((l) => l.name.toLowerCase())).size).toBe(lines.length);
    expect(lines.filter((l) => /\bunit\b|NaN|undefined/.test(`${l.name} ${l.amount}`))).toEqual([]);
    expect(lines.find((l) => l.name === 'Eggs')?.amount).toMatch(/^\d+$/);
  });
});

describe('the groups of a shop', () => {
  it('knows the group of every food of all 108 recipes, and each food stands in one group only', () => {
    const foods = [...new Set(library.flatMap((r) => r.foods))].filter((food) => food !== 'water' && food !== 'ice cubes');
    expect(foods).toHaveLength(247);
    expect(foods.filter((food) => groupOf(food) === 'Other')).toEqual([]);
    const all = Object.values(SHOP_GROUPS).flat();
    expect(new Set(all).size).toBe(all.length);
    // Nothing stands in the table that no recipe has: a name nobody has looked at is not guessed.
    expect(all.filter((food) => !library.some((r) => r.foods.includes(food)))).toEqual(['asparagus', 'boneless pork shoulder', 'chicken wings', 'canned black beans', 'semisweet chocolate chips']); // of the next recipes
  });

  it.each([
    ['fresh spinach', 'Vegetables and fruit'], ['frozen peas', 'Vegetables and fruit'], ['lemon juice', 'Vegetables and fruit'], ['garlic', 'Vegetables and fruit'], ['extra-firm tofu', 'Vegetables and fruit'],
    ['chicken breast', 'Meat and fish'], ['shrimp', 'Meat and fish'], ['deli turkey', 'Meat and fish'],
    ['eggs', 'Dairy and eggs'], ['egg', 'Dairy and eggs'], ['unsweetened soy milk', 'Dairy and eggs'], ['crumbled feta', 'Dairy and eggs'],
    ['tuna in water', 'Dry goods'], ['chicken breast in water', 'Dry goods'], ['black beans', 'Dry goods'], ['olive oil', 'Dry goods'], ['peanut butter', 'Dry goods'], ['whole wheat tortillas', 'Dry goods'],
    ['romaine lettuce', 'Vegetables and fruit'], ['pepperoni', 'Meat and fish'], ['beef top sirloin steak', 'Meat and fish'],
    ['cheddar', 'Dairy and eggs'], ['part-skim ricotta', 'Dairy and eggs'], ['reduced-fat cream cheese', 'Dairy and eggs'],
    ['fat-free evaporated milk', 'Dry goods'], ['whole wheat hamburger buns', 'Dry goods'], ['dill pickles', 'Dry goods'], ['unsweetened cocoa powder', 'Dry goods'],
    ['spaghetti', 'Dry goods'], ['macaroni', 'Dry goods'], ['fettuccine', 'Dry goods'], ['lasagna noodles', 'Dry goods'],
    ['asparagus', 'Vegetables and fruit'], ['chicken wings', 'Meat and fish'], ['boneless pork shoulder', 'Meat and fish'], ['canned black beans', 'Dry goods'], ['semisweet chocolate chips', 'Dry goods'],
    ['garlic powder', 'Spices'], ['black pepper', 'Spices'], ['red pepper flakes', 'Spices'], ['ground ginger', 'Spices'], ['salt', 'Spices'],
    ['Wasabi', 'Other'], ['egg tart', 'Other'], ['constructor', 'Other'],
  ])('%s stands under %s', (food, group) => { expect(groupOf(food)).toBe(group); });

  it('a long list stands in these groups, in this order, each A to Z; what a person typed stands on top, under the field it was typed in', () => {
    const items = [row('Paper towels'), ...recipe('beef-and-bean-chili'), ...recipe('chicken-fajitas'), ...recipe('veggie-egg-muffins'), row('1 jar kimchi', { source_recipe_id: 'mine' })];
    const sections = sectionsOf(linesOf(items));
    expect(sections.map((s) => s.title)).toEqual(['Added by you', 'Vegetables and fruit', 'Meat and fish', 'Dairy and eggs', 'Dry goods', 'Spices', 'Other']);
    for (const s of sections) expect(s.lines.map((l) => l.name)).toEqual([...s.lines.map((l) => l.name)].sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : 1)));
    expect(sections[0].lines.map((l) => l.name)).toEqual(['Paper towels']);
  });

  it('a short list, and a list of typed lines alone, stays one block; ticking never changes which of the two it is', () => {
    const short = [row('Milk'), row('2 eggs', { source_recipe_id: 'a' }), row('1 onion', { source_recipe_id: 'a' })];
    expect(sectionsOf(linesOf(short)).map((s) => [s.title, s.lines.map((l) => l.name)])).toEqual([['To get', ['Milk', 'Eggs', 'Onion']]]);
    expect(sectionsOf(linesOf(Array.from({ length: 30 }, (_, i) => row(`Typed ${i}`)))).map((s) => s.title)).toEqual(['To get']);
    const long = [...recipe('beef-and-bean-chili'), ...recipe('chicken-fajitas')];
    const names = (items: ListItem[]) => sectionsOf(linesOf(items)).map((s) => s.title);
    const before = names(long);
    expect(before.length).toBeGreaterThan(3);
    const most = long.map((r, i) => ({ ...r, is_checked: i > 1 }));
    expect(names(most)).not.toContain('To get');
    expect(names(most).at(-1)).toBe('Checked');
  });
});

describe('where a line comes from', () => {
  it('names each recipe and the plan once, with how many foods stand on the list because of it', () => {
    const items = [row('Milk'), row('2 eggs', { source_recipe_id: 'a' }), row('1 onion', { source_recipe_id: 'a' }), row('3 eggs', { source_recipe_id: 'b', is_checked: true }),
      row('Rice', { unit: '1 cup', plan_assignment_id: 'p1' }), row('Beans', { unit: '2 cans', source_plan_slot_id: 's1' })];
    expect(sourcesOf(linesOf(items))).toEqual([
      { id: 'a', foods: 2, rows: [items[1].id, items[2].id] }, { id: 'b', foods: 1, rows: [items[3].id] }, { id: 'plan', foods: 2, rows: [items[5].id, items[4].id] },
    ]);
  });
});
