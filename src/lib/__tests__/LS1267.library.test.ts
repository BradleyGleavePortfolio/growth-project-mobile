/** LS seat, round 1 of #1267: attack on the plain functions. Never merge this file. The 80 stand here as numbers, tags, minutes and allergens alone. */
import { CHIPS, dietOf, dietWords, forDiet, recipeRows, recipeTime, withChip, withWords, type LibraryRecipe } from '../recipeLibrary';
import { mealOfHour } from '../../screens/client/kitchen/kitchen';
const SLIM: [string, number, number, string, string][] = [
  ["breakfast vegetarian pescatarian gluten-free quick", 5, 0, "peanuts dairy", "tree_nuts soy"],
  ["breakfast vegetarian pescatarian", 10, 15, "dairy eggs gluten", "tree_nuts soy sesame"],
  ["breakfast vegetarian pescatarian meal-prep overnight", 10, 0, "dairy", "gluten"],
  ["breakfast vegetarian pescatarian dairy-free quick", 5, 5, "eggs", "gluten"],
  ["lunch high-protein quick", 5, 10, "dairy", "fish soy gluten"],
  ["lunch dairy-free high-protein meal-prep has-beef", 10, 15, "soy gluten", ""],
  ["dinner high-protein meal-prep has-beef", 5, 25, "eggs gluten", "dairy soy"],
  ["breakfast vegetarian pescatarian meal-prep overnight", 5, 0, "dairy", "gluten"],
  ["breakfast vegetarian pescatarian gluten-free high-protein quick meal-prep", 10, 0, "dairy", ""],
  ["lunch vegetarian pescatarian quick meal-prep", 5, 5, "dairy gluten", "soy sesame"],
  ["lunch vegetarian vegan pescatarian dairy-free gluten-free meal-prep", 10, 20, "", ""],
  ["breakfast vegetarian vegan pescatarian dairy-free quick", 5, 5, "tree_nuts soy", "peanuts gluten"],
  ["breakfast high-protein quick has-pork", 5, 5, "dairy eggs gluten", "soy sesame"],
  ["breakfast vegetarian pescatarian gluten-free meal-prep", 20, 15, "dairy eggs", "soy"],
  ["dinner high-protein", 15, 20, "dairy gluten", "soy sesame"],
  ["dinner meal-prep has-pork", 5, 25, "", "dairy soy gluten"],
  ["breakfast vegetarian pescatarian gluten-free high-protein quick", 5, 5, "dairy eggs", "soy"],
  ["dinner high-protein meal-prep", 15, 20, "gluten", "dairy soy"],
  ["dinner meal-prep", 5, 25, "dairy", "soy gluten"],
  ["dinner high-protein meal-prep", 10, 15, "", "dairy soy gluten"],
  ["lunch high-protein quick", 5, 5, "", "dairy soy gluten"],
  ["dinner dairy-free high-protein meal-prep", 15, 15, "soy gluten", ""],
  ["snack vegetarian pescatarian dairy-free gluten-free quick meal-prep", 15, 0, "eggs", "soy"],
  ["dinner vegetarian pescatarian", 15, 15, "dairy", "gluten"],
  ["dinner vegetarian pescatarian meal-prep", 5, 20, "dairy gluten", "eggs fish soy"],
  ["breakfast vegetarian vegan pescatarian dairy-free meal-prep overnight", 10, 0, "tree_nuts soy", "peanuts gluten"],
  ["lunch vegetarian vegan pescatarian dairy-free meal-prep", 20, 10, "sesame gluten", ""],
  ["lunch pescatarian dairy-free gluten-free quick", 20, 0, "fish", "soy"],
  ["lunch gluten-free meal-prep", 20, 10, "dairy eggs", "soy"],
  ["dinner pescatarian high-protein", 20, 10, "dairy eggs fish", "soy gluten"],
  ["snack vegetarian pescatarian quick", 5, 0, "dairy", "peanuts tree_nuts soy sesame gluten"],
  ["snack vegetarian pescatarian quick", 5, 10, "dairy soy gluten", ""],
  ["breakfast vegetarian pescatarian gluten-free quick", 5, 5, "dairy eggs", ""],
  ["breakfast vegetarian vegan pescatarian dairy-free gluten-free quick", 5, 0, "soy", ""],
  ["lunch meal-prep", 10, 15, "", "dairy soy gluten"],
  ["lunch quick has-pork", 5, 5, "dairy", "soy gluten"],
  ["dinner pescatarian dairy-free high-protein", 20, 15, "fish soy sesame gluten", ""],
  ["snack vegetarian vegan pescatarian dairy-free gluten-free quick meal-prep", 15, 5, "", ""],
  ["lunch pescatarian dairy-free gluten-free quick", 15, 0, "fish", "soy"],
  ["breakfast vegetarian pescatarian gluten-free high-protein quick", 10, 10, "dairy eggs", "soy"],
  ["snack vegetarian pescatarian gluten-free quick", 5, 0, "dairy", ""],
  ["lunch vegetarian vegan pescatarian dairy-free gluten-free meal-prep", 20, 30, "", ""],
  ["dinner high-protein meal-prep has-beef", 15, 10, "eggs gluten", "dairy soy sesame"],
  ["dinner high-protein meal-prep has-beef", 15, 25, "eggs fish gluten", "dairy soy sesame"],
  ["breakfast vegetarian pescatarian quick", 5, 5, "dairy", "gluten"],
  ["snack vegetarian pescatarian quick", 10, 5, "peanuts dairy gluten", "tree_nuts soy sesame"],
  ["snack vegetarian pescatarian gluten-free quick meal-prep", 10, 0, "peanuts dairy", "tree_nuts soy"],
  ["snack vegetarian vegan pescatarian dairy-free gluten-free quick", 5, 0, "peanuts soy", "tree_nuts"],
  ["breakfast vegetarian pescatarian meal-prep overnight", 5, 0, "peanuts dairy", "tree_nuts soy gluten"],
  ["dinner dairy-free high-protein meal-prep has-pork", 20, 15, "eggs soy sesame gluten", ""],
  ["breakfast vegetarian pescatarian gluten-free quick", 5, 15, "dairy eggs", ""],
  ["snack vegetarian pescatarian", 5, 35, "dairy", "eggs soy gluten"],
  ["dinner vegetarian vegan pescatarian meal-prep", 20, 25, "", "dairy soy gluten"],
  ["dinner dairy-free gluten-free meal-prep has-pork", 5, 30, "", ""],
  ["lunch pescatarian high-protein", 10, 0, "tree_nuts dairy eggs fish gluten", "peanuts soy sesame"],
  ["lunch pescatarian quick", 5, 0, "eggs fish gluten", "dairy soy sesame"],
  ["dinner pescatarian high-protein", 15, 20, "shellfish gluten", "dairy soy sesame"],
  ["dinner meal-prep has-beef", 10, 20, "dairy fish gluten", "soy"],
  ["dinner dairy-free high-protein meal-prep", 15, 130, "gluten", "tree_nuts"],
  ["dinner dairy-free gluten-free high-protein meal-prep", 15, 180, "", ""],
  ["dinner high-protein meal-prep", 20, 30, "", "dairy soy gluten"],
  ["dinner pescatarian dairy-free gluten-free high-protein quick", 5, 5, "eggs fish", "soy"],
  ["dinner gluten-free high-protein meal-prep", 15, 25, "dairy eggs", "soy"],
  ["dinner vegetarian vegan pescatarian dairy-free quick meal-prep", 5, 10, "soy gluten", ""],
  ["dinner dairy-free high-protein quick meal-prep has-pork", 5, 10, "", "soy gluten"],
  ["lunch vegetarian vegan pescatarian dairy-free gluten-free quick meal-prep", 5, 5, "", ""],
  ["dinner vegetarian vegan pescatarian dairy-free gluten-free meal-prep", 10, 35, "", ""],
  ["breakfast vegetarian vegan pescatarian dairy-free quick", 5, 15, "soy", "gluten"],
  ["snack vegetarian pescatarian gluten-free quick", 5, 0, "dairy", ""],
  ["dinner vegetarian pescatarian meal-prep", 10, 25, "dairy gluten", "eggs soy"],
  ["lunch pescatarian dairy-free gluten-free quick meal-prep", 10, 0, "eggs fish", "soy"],
  ["lunch pescatarian quick", 5, 5, "dairy eggs fish gluten", "soy sesame"],
  ["lunch pescatarian dairy-free high-protein quick", 15, 0, "fish soy sesame gluten", "shellfish"],
  ["lunch high-protein quick", 10, 0, "dairy gluten", "soy sesame"],
  ["dinner gluten-free high-protein meal-prep", 20, 25, "dairy", ""],
  ["dinner high-protein meal-prep has-beef", 10, 30, "dairy", "soy gluten"],
  ["breakfast vegetarian pescatarian gluten-free meal-prep", 20, 30, "dairy eggs", "soy"],
  ["breakfast vegetarian pescatarian dairy-free gluten-free quick", 5, 5, "eggs", "soy"],
  ["lunch high-protein quick meal-prep", 5, 15, "", "dairy soy gluten"],
  ["dinner pescatarian dairy-free gluten-free high-protein", 10, 15, "fish", "soy"],
];
const list = (s: string) => s.split(' ').filter(Boolean);
const EIGHTY: LibraryRecipe[] = SLIM.map(([tags, prep, cook, has, may], i) => ({ id: `r${i}`, title: `Dish ${i}`, library_key: `tgp/${i}`, created_by_id: null, tags: list(tags), prep_time_min: prep, cook_time_min: cook, ingredients: [], allergens: [...list(has), ...list(may)], allergens_may_contain: list(may), allergens_declared: true, calories: 300, protein: 20 }));
const SAMS: LibraryRecipe[] = ['a', 'b'].map((id) => ({ id: `sam-${id}`, title: `Sam ${id}`, library_key: null, created_by_id: 'sam', tags: ['dinner'], prep_time_min: 5, cook_time_min: 5 }));
const HOURS: [number, number][] = [[7, 12], [10, 30], [14, 59], [15, 0], [17, 41], [23, 0]];
const five = (all: LibraryRecipe[], h: number, m: number, day: number, coachId: string | null) => {
  const rows = recipeRows(all, { coachId, coachHeading: 'From Sam', meal: mealOfHour(h * 60 + m), day });
  const heads = rows.flatMap((r, i) => ('heading' in r ? [{ i, heading: r.heading }] : []));
  const at = heads.findIndex((r) => r.heading.startsWith('For '));
  return { rows, part: at < 0 ? [] : rows.slice(heads[at].i + 1, heads[at + 1]?.i).map((r) => (r as { recipe: LibraryRecipe }).recipe) };
};
describe('the 80', () => {
  it('are 80', () => expect(EIGHTY).toHaveLength(80));
  it.each([['with a coach', 'sam'], ['without', null]] as const)('parts of All, %s: six hours, a whole year: once each, five that can be eaten within the hour, no neighbours, others tomorrow', (_, coachId) => {
    const all = [...SAMS, ...EIGHTY], bad: string[] = [];
    for (const [h, m] of HOURS) for (let day = 1; day <= 366; day++) {
      const { rows, part } = five(all, h, m, day, coachId);
      const ids = rows.flatMap((r) => ('recipe' in r ? [r.recipe.id] : []));
      if (ids.length !== 82 || new Set(ids).size !== 82) bad.push(`${h}:${m} day ${day}: ${ids.length} rows, ${new Set(ids).size} own`);
      if (part.length !== 5) bad.push(`${h}:${m} day ${day}: ${part.length}`);
      if (part.some((r) => r.tags!.includes('overnight') || r.prep_time_min! + r.cook_time_min! > 60)) bad.push(`${h}:${m} day ${day}: late`);
      const at = part.map((r) => Number(r.id.slice(1))).sort((a, b) => a - b);
      if (at.some((n, i) => i > 0 && n - at[i - 1] < 2)) bad.push(`${h}:${m} day ${day}: neighbours ${at}`);
      const next = five(all, h, m, day + 1, coachId).part;
      if (next.every((r) => part.includes(r))) bad.push(`${h}:${m} day ${day}: the same tomorrow`);
    }
    expect(bad.slice(0, 12)).toEqual([]);
  });
  it('chips, each number against the file', () => {
    expect(Object.fromEntries(CHIPS.map(({ label }) => [label, withChip(EIGHTY, label).length]))).toEqual({ All: 80, Saved: 80, Breakfast: 20, Lunch: 20, Dinner: 30, Snacks: 10, 'High protein': 31, Quick: 38, 'Cook ahead': 43, Vegetarian: 40, Vegan: 13, 'Dairy free': 29, 'Gluten free': 30 });
  });
  it('the chips Dairy free and Gluten free hold nothing that lists it, not even a trace', () => {
    expect(withChip(EIGHTY, 'Dairy free').filter((r) => r.allergens!.includes('dairy'))).toEqual([]);
    expect(withChip(EIGHTY, 'Gluten free').filter((r) => r.allergens!.includes('gluten'))).toEqual([]);
  });
  it('4: fish and kosher: shellfish is out as well, the line says fish alone', () => {
    const both = dietOf({ dietary_pattern: 'pescatarian', dietary_restrictions: ['kosher'] }), fish = dietOf({ dietary_pattern: 'pescatarian' });
    expect(dietWords(both)).toEqual(dietWords(fish));
    console.log('LS fish', forDiet(EIGHTY, fish).length, 'fish and kosher', forDiet(EIGHTY, both).length);
    expect(forDiet(EIGHTY, both).some((r) => r.allergens!.includes('shellfish'))).toBe(false);
  });
  it('195 minutes, and nothing at all', () => expect([recipeTime({ id: '', title: '', prep_time_min: 15, cook_time_min: 180 }), recipeTime({ id: '', title: '' })]).toEqual(['3 hr 15 min', '']));
});
