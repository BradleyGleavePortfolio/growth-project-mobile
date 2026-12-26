import { withWords, withChip, withoutListed, CHIPS, type LibraryRecipe } from '../recipeLibrary';
import { withWords as before } from '../ls2/before';
const LIB = require('../ls2/library.json') as LibraryRecipe[];
const say = (line: string) => process.stdout.write(`LS2|${line}\n`);
// a word a person types -> how to tell that a recipe holds it: an allergen code, or a word of its ingredients or name
const HOLDS: Record<string, string | RegExp> = {
  nut: 'nuts', nuts: 'nuts', peanut: 'peanuts', peanuts: 'peanuts', 'peanut butter': 'peanuts', 'tree nuts': 'tree_nuts', almond: /almond/i, almonds: /almond/i, walnuts: /walnut/i, cashews: /cashew/i, pecans: /pecan/i,
  dairy: 'dairy', milk: 'dairy', cheese: /cheese|parmesan|cheddar|mozzarella|feta/i, yogurt: /yogurt/i, butter: /\bbutter\b/i, cream: /cream/i, lactose: 'dairy', whey: 'dairy',
  egg: 'eggs', eggs: 'eggs', 'egg whites': 'eggs', mayo: /mayo/i, mayonnaise: /mayo/i,
  fish: 'fish', salmon: /salmon/i, tuna: /tuna/i, cod: /\bcod\b/i, seafood: 'sea', shellfish: 'shellfish', shrimp: /shrimp/i, crab: /crab/i, prawns: /shrimp|prawn/i,
  soy: 'soy', soya: 'soy', tofu: /tofu/i, 'soy sauce': /soy sauce/i, sesame: 'sesame', tahini: /tahini/i,
  gluten: 'gluten', wheat: 'gluten', bread: /bread|toast|bun/i, flour: /flour/i, pasta: /pasta|spaghetti|macaroni|noodle|penne/i, oats: /\boats?\b|oatmeal/i,
  pork: /pork|bacon|ham\b|sausage/i, bacon: /bacon/i, beef: /beef/i, meat: /beef|pork|chicken|turkey|sausage|ham\b/i, chicken: /chicken/i, garlic: /garlic/i, onion: /onion/i, onions: /onion/i, mushrooms: /mushroom/i, tomatoes: /tomato/i, beans: /bean/i, sugar: /sugar/i, avocado: /avocado/i, spicy: /spicy|chili|jalape|cayenne/i,
};
const holds = (r: LibraryRecipe, x: string) => { const h = HOLDS[x]; const a = r.allergens ?? [];
  if (h === 'nuts') return a.includes('peanuts') || a.includes('tree_nuts'); if (h === 'sea') return a.includes('fish') || a.includes('shellfish');
  return typeof h === 'string' ? a.includes(h) : h.test([r.title, ...(r.ingredients ?? [])].join('\n')); };
const WAYS = ['{x} free', '{x}-free', '{x}free', 'no {x}', 'no-{x}', 'without {x}', 'w/o {x}', '{x}less', '{x}-less', '{x} less', 'not {x}', 'minus {x}', 'avoid {x}', 'zero {x}', '0 {x}', 'non {x}', 'non-{x}', 'free from {x}', 'free of {x}', '{x} allergy',
  'allergic to {x}', 'without any {x}', 'no {x} please', 'no {x} chicken', 'chicken no {x}', 'dinner no {x}', 'no {x} dinner', 'chicken without {x}', 'chicken, no {x}', 'dairy free no {x}', 'dairy free, no {x}', 'gluten free, {x} free', 'gluten free and {x} free', 'dairy free and no {x}',
  'no dairy, {x}', 'no gluten, {x}', 'no dairy {x}', 'no gluten {x}', 'no gluten, dairy, {x}', 'no dairy, no {x}', 'no dairy/{x}', 'no gluten and no {x}', '{x} and dairy free', '{x} & gluten free', '{x}, dairy free', '{x} dairy free', '{x} gluten free', '{x}/dairy free', 'dairy free/{x} free', 'gluten-free/{x}-free',
  'without the {x}', 'hold the {x}', 'no {x}!', 'no {x}.', '(no {x})', 'dairy free (no {x})', 'dairy free. no {x}', 'dairy free - no {x}', 'dairy free + {x} free', 'recipes without {x}', 'something without {x}', "can't have {x}", '{x} free please', 'NO {x}', 'No  {x} ', 'sans {x}', 'skip {x}', 'never {x}',
  'dairy free not {x}', 'gluten free without {x}', 'gluten free minus {x}', 'gluten free avoid {x}', 'gluten free but no {x}', 'dairy free with no {x}', 'dairy free nothing with {x}', 'nor {x}', 'dairy free nor {x}', 'dairy free or {x} free', 'dairy, {x} free', 'dairy {x} free', 'free {x}', 'dairy free or {x}', 'no dairy nor {x}', 'dairy, gluten, {x} free',
  'gluten free dairy free {x} free', 'no dairy or {x} please', 'dairy free \u2013 no {x}', 'dairy free\nno {x}', 'anti {x}', 'exclude {x}', 'dairy free excluding {x}', 'dairy free except {x}', 'fat free no {x}', 'free of gluten and {x}', 'free from gluten, {x}', 'free from gluten & {x}'];
it('A: an ask to stay away, in the words of a hungry person', () => {
  let asked = 0, bad = 0, badBefore = 0;
  const byWay: Record<string, string[]> = {}, n: Record<string, number> = {};
  for (const way of WAYS) for (const x of Object.keys(HOLDS)) {
    const q = way.replace('{x}', x); asked += 1;
    const wrong = withWords(LIB, q).filter((r) => holds(r, x)); n[way] = (n[way] ?? 0) + withWords(LIB, q).length;
    if (before(LIB, q).some((r) => holds(r, x))) badBefore += 1;
    if (wrong.length) { bad += 1; (byWay[way] ??= []).push(`${x}(${wrong.length})`); }
  }
  say(`A asked ${asked}, answered with the food: before ${badBefore}, now ${bad}`);
  Object.entries(byWay).forEach(([way, xs]) => say(`A "${way}": ${xs.join(' ')}`));
});
const HARMLESS = ['vegan and gluten free', 'vegan & gluten free', 'vegetarian and gluten free', 'vegetarian and dairy free', 'quick and dairy free', 'quick and gluten free', 'high protein and dairy free', 'high protein and gluten free', 'breakfast and gluten free', 'snacks and gluten free', 'dinner and dairy free', 'gluten free and vegan', 'gluten free and quick', 'no gluten and vegan', 'no dairy and high protein', 'no dairy, high protein', 'vegan gluten free', 'vegan, gluten free', 'vegan gluten-free', 'gluten free vegan',
  'vegan or gluten free', 'pasta and gluten free', 'chicken and gluten free', 'chicken and dairy free', 'soup and dairy free', 'fish and gluten free', 'fish gluten free', 'fish, gluten free', 'gluten free fish', 'fish dinner gluten free', 'fish dairy free', 'dairy free fish', 'egg gluten free', 'eggs gluten free', 'gluten free eggs', 'egg breakfast gluten free', 'peanut dairy free', 'peanut butter dairy free', 'peanut butter gluten free', 'nuts gluten free', 'tofu gluten free', 'soy dairy free', 'salmon gluten free', 'salmon dairy free', 'shrimp gluten free', 'chicken gluten free', 'chicken no dairy', 'chicken without gluten', 'chicken with no dairy', 'with no dairy',
  'dairy free recipes', 'gluten free recipes', 'gluten free meals', 'dairy free food', 'gluten free breakfast', 'gluten free snack', 'gluten free snacks', 'dairy free snacks', 'dairy free lunch', 'gluten free pasta', 'gluten free bread', 'gluten-free quick', 'no gluten please', 'without any gluten', 'recipes without dairy', 'lactose free', 'milk free', 'wheat free', 'nut free', 'nut free snacks', 'egg free breakfast', 'peanut free snacks', 'no fish', 'no eggs', 'no mushrooms', 'no onions', 'chicken no mushrooms', 'pasta no cheese', 'no meat', 'meat free', 'meatless', 'no pork', 'no beef', 'sugar free', 'no sugar', 'no added sugar', 'fat free', 'fat free yogurt', 'nonfat yogurt', 'non fat', 'low fat', 'low-fat', 'low carb', 'low calorie', 'no salt', 'no salt added', 'no salt added tomatoes', 'salt free', 'salt-free taco seasoning', 'anchovy free', 'no dressing',
  'no bake', 'no-bake', 'no cook', 'no-cook', 'no oven', 'one pot', 'less than 30 minutes', 'under 30 min', 'chicken less than 30 min', '30 min', 'more or less', 'nonstick', 'non stick', 'chicken and rice', 'beans and rice', 'chicken & rice', 'rice and chicken', 'eggs and toast', 'mac and cheese', 'chicken or fish', 'peanut butter', 'peanut butter and banana', 'milk and oats', 'eggs and cheese', 'fish tacos', 'fish and chips', 'egg', 'eggs', 'nuts', 'boneless chicken', 'boneless skinless chicken', 'skinless', 'kid friendly', 'leftovers', 'something with chicken', 'chicken with rice', 'snack', 'snacks', 'sweet snacks', 'make ahead', 'cook ahead', 'cook ahead lunch', 'meal prep', 'mealprep', 'overnight', 'slow cooker', 'soup', 'quick dinner', 'easy dinner', 'easy', 'high protein breakfast', 'high-protein snack', 'protein', 'veggie', 'veggies', 'vegetable', 'vegetables', 'smoothie', 'salad', 'free', 'no', 'non', 'less', 'dairy', 'gluten', 'and', '&', 'chicken, rice', 'chicken;rice', "shepherd's", 'shepherd\u2019s', 'no-bake bites', 'free range eggs', 'gluten', 'dairy fr', 'egg fr', 'egg fre'];
it('B: harmless searches, before and now', () => {
  for (const q of HARMLESS) say(`B "${q}": before ${before(LIB, q).length}, now ${withWords(LIB, q).length}`);
  const tags = (a: string, b: string) => LIB.filter((r) => (r.tags ?? []).includes(a) && (r.tags ?? []).includes(b)).length;
  say(`B tags: vegan+gluten-free ${tags('vegan', 'gluten-free')}, vegetarian+gluten-free ${tags('vegetarian', 'gluten-free')}, quick+dairy-free ${tags('quick', 'dairy-free')}, high-protein+gluten-free ${tags('high-protein', 'gluten-free')}, breakfast+gluten-free ${tags('breakfast', 'gluten-free')}`);
  // every two words side by side in a name or an ingredient, as somebody would type them: lost against before?
  const lost: string[] = [];
  const pairs = new Set<string>(); for (const r of LIB) for (const line of [r.title, ...(r.ingredients ?? [])]) { const w = line.toLowerCase().replace(/[(),]/g, ' ').split(/\s+/).filter(Boolean); for (let i = 0; i < w.length - 1; i += 1) pairs.add(`${w[i]} ${w[i + 1]}`); pairs.add(line.toLowerCase()); }
  for (const p of pairs) if (withWords(LIB, p).length < before(LIB, p).length) lost.push(`${p} (${before(LIB, p).length}->${withWords(LIB, p).length})`);
  say(`B pairs and whole lines ${pairs.size}, fewer than before ${lost.length}: ${lost.join('; ')}`);
});
it('C: an allergy on the profile: no chip and no search shows it over the old list of 80', () => {
  const NAMES: Record<string, string> = { peanuts: 'peanuts', tree_nuts: 'tree nuts', dairy: 'dairy', eggs: 'eggs', fish: 'fish', shellfish: 'shellfish', soy: 'soy', sesame: 'sesame', gluten: 'gluten' };
  let seen = 0, wrong = 0;
  for (const [code, name] of Object.entries(NAMES)) { const read = withoutListed(LIB, [name], 'jordan'); say(`C ${code}: ${read.length} of ${LIB.length} stay`);
    for (const { label } of CHIPS) for (const q of ['', ...HARMLESS]) { const got = withWords(withChip(read, label), q); seen += got.length; wrong += got.filter((r) => (r.allergens ?? []).includes(code)).length; } }
  say(`C rows seen ${seen}, with the allergen ${wrong}`);
  expect(wrong).toBe(0);
});
it('D: slow words', () => {
  for (const q of ['fish and '.repeat(400), 'egg '.repeat(800), 'no '.repeat(800), 'and '.repeat(800), 'a'.repeat(5000), 'no egg or '.repeat(300), 'x free '.repeat(500)]) { const t = Date.now(); withWords(LIB, q); say(`D ${q.slice(0, 12)}x${q.length}: ${Date.now() - t} ms`); }
});
