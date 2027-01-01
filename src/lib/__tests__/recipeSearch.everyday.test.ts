/**
 * RECIPE-SEARCH-3-M: searches of every day that found nothing though a dish is there: a doubled letter in the wrong place, a word for the
 * day beside a meal, a time said in another way. What is asked away stays away. Over the 92 recipes and the 16.
 */
import library92 from '../__fixtures__/library92.json';
import libraryNew16 from '../__fixtures__/libraryNew16.json';
import { listedAllergens } from '../recipeAllergens';
import { withWords, type LibraryRecipe } from '../recipeLibrary';

const LIBRARY: LibraryRecipe[] = [...library92, ...libraryNew16].map((one) => ({ ...one, id: one.title, library_key: `tgp/${one.title}` }));
const dish = (title: string, ingredients: string[] = [], allergens: string[] = []): LibraryRecipe => ({ id: title, title, ingredients, allergens, allergens_declared: true, created_by_id: 'sam' });
/** The two files say no times: each third dish takes 20 minutes, 45 or 90. */
const TIMED = LIBRARY.map((one, i) => ({ ...one, prep_time_min: 5, cook_time_min: [15, 40, 85][i % 3] }));
const titles = (typed: string, list = LIBRARY) => withWords(list, typed).map(({ title }) => title);
/** It finds what the search beside it finds, and that is something. */
const same = (typed: string, right: string, list = LIBRARY) => {
  expect([typed, titles(typed, list)]).toEqual([typed, titles(right, list)]);
  expect([right, titles(right, list).length > 0]).toEqual([right, true]);
};

it.each([['brocolli', 'broccoli'], ['brocoli', 'broccoli'], ['broccolli', 'broccoli'], ['cinammon', 'cinnamon'], ['cinamon', 'cinnamon'], ['blubery', 'blueberry'], ['mozarela', 'mozzarella'], ['zuchinni', 'zucchini'],
  ['meatlofe', 'meatloaf'], ['meat lofe', 'meat loaf'], ['casadilla', 'quesadilla'], ['quesadila', 'quesadilla'], ['cinammon oats', 'cinnamon oats']])('"%s" is "%s"', (typed, right) => {
  same(typed, right, [...LIBRARY, dish('Blueberry Muffins', ['1 cup blueberries']), dish('Meat Loaf', ['1 lb ground turkey'])]);
});
it('a word that is no other word\'s slip finds nothing: "pulled" is not "peeled", and a "no" stuck to a food is no doubled letter', () => {
  for (const typed of ['pulled pork', 'plled pork', 'pork frreee', 'chicken ffreee', 'salmonno', 'cheeseno', 'walnutsno', 'eggsno', 'kettle', 'muffler']) expect([typed, titles(typed)]).toEqual([typed, []]);
});
it('a name is found without its apostrophe and with each kind of it', () => {
  const list = [dish('Shepherd\'s Pie'), dish('Mom\u2019s Chili'), dish('Bean Pie')];
  for (const typed of ['shepherds pie', 'shepherd\'s pie', 'shepherd\u2019s pie', 'shepherd\u2018s pie', 'shepherd`s pie', 'Shepherds']) expect([typed, titles(typed, list)]).toEqual([typed, ['Shepherd\'s Pie']]);
  for (const typed of ['moms chili', 'mom\'s chili', 'mom\u2019s chili']) expect([typed, titles(typed, list)]).toEqual([typed, ['Mom\u2019s Chili']]);
});
it('"brusselsprouts" are brussels sprouts', () => {
  const sprouts = [...LIBRARY, dish('Roast Brussels Sprouts'), dish('Bean Sprouts')];
  for (const typed of ['brusselsprouts', 'brussel sprouts', 'brusselssprout', 'brussels sprout']) expect([typed, titles(typed, sprouts)]).toEqual([typed, ['Roast Brussels Sprouts']]);
});
it.each([['glutin free', 'gluten free'], ['glutin free dinner', 'gluten free dinner'], ['no glutin', 'no gluten'], ['glutin-free', 'gluten free'], ['diary free', 'dairy free'], ['diary and glutin free', 'dairy and gluten free'],
  ['no diary', 'no dairy'], ['without penuts', 'without peanuts'], ['peanutt free', 'peanut free'], ['no eggss', 'no eggs']])('"%s" asks away what "%s" does', (typed, right) => {
  same(typed, right);
});
it.each([['dinner for tonight', 'dinner'], ['dinner tonight', 'dinner'], ['sunday dinner', 'dinner'], ['afternoon snack', 'snack'], ['breakfast to go', 'breakfast'], ['weeknight chicken', 'chicken'], ['lunch for work', 'lunch'],
  ['no eggs tonight', 'no eggs'], ['dairy free dinner for sunday', 'dairy free dinner'], ['weekend dinner without nuts', 'dinner without nuts']])('"%s" finds what "%s" finds', same);
it('a word for the day is left out only beside a word that asks for a dish, and where no dish has it', () => {
  for (const typed of ['tonight', 'sunday', 'to go', 'for tonight', 'sunday evening', 'octopus dinner', 'octopus tonight', 'dinner for octopus']) expect([typed, titles(typed)]).toEqual([typed, []]);
  const roast = [dish('Sunday Roast', ['2 lb chicken']), dish('Pot Roast', ['2 lb chicken'])];
  expect([titles('sunday roast', roast), titles('monday roast', roast)]).toEqual([['Sunday Roast'], ['Sunday Roast', 'Pot Roast']]);
});
it.each(['30 minutes or less', '30 min or less', '30 minutes or under', 'less than 30 minutes', 'ready in 30 minutes', 'in less than 30 min', '30 minuts', '30 mintues', '30 minuets', 'half hour', 'half an hour', 'in half an hour', 'half hour meals', 'half-hour'])('"%s" is 30 minutes', (typed) => {
  same(typed, '30 minutes', TIMED);
  expect(withWords(TIMED, typed).filter((one) => one.cook_time_min !== 15)).toEqual([]);
});
it.each(['1 hour', 'one hour', 'an hour', 'under an hour', '1 hour or less', '1 hr', 'less than 1 hour'])('"%s" is 60 minutes', (typed) => {
  same(`${typed} dinner`, '60 minutes dinner', TIMED);
});
it('a time beside other words: nothing is lost and nothing is let in', () => {
  expect(titles('1 hour 30 minutes', TIMED)).toEqual([]); // not 30 minutes
  same('eggs less than 30 minutes', 'eggs 30 minutes', TIMED);
  same('no eggs less than 30 minutes', 'no eggs 30 minutes', TIMED);
  const list = [{ ...dish('1-Hour Pot Roast'), prep_time_min: 15, cook_time_min: 60 }, { ...dish('Half Hour Chili'), prep_time_min: 15, cook_time_min: 30 }, dish('Tea', ['5 mint leaves']), { ...dish('Stew'), tags: ['ready in 1 hour'] }];
  expect(['1 hour pot roast', 'half hour chili', '5 mint', '1 hour stew'].map((typed) => titles(typed, list))).toEqual([['1-Hour Pot Roast'], ['Half Hour Chili'], ['Tea'], ['Stew']]);
});
it.each([['dinner - dairy free', 'dinner dairy free'], ['dinner - dairy and egg free', 'dinner dairy and egg free'], ['lunch - gluten-free', 'lunch gluten free'], ['dinner - nut/dairy free', 'dinner nut dairy free']])('"%s" is "%s"', same);
it('a dash before a food that is not "free" still asks it away', () => {
  same('dinner - dairy', 'dinner no dairy');
  same('dinner - eggs', 'dinner no eggs');
  expect(titles('chicken - cheese freekeh', [dish('Chicken Bowl', ['1 cup freekeh', '2 oz cheese'], ['dairy', 'gluten']), dish('Chicken Plate', ['1 cup freekeh'], ['gluten'])])).toEqual([]); // a dish of a person has no tag that says "no dairy"
  expect(withWords(LIBRARY, 'eggs - dairy free').filter((one) => /eggs|dairy/.test(listedAllergens(one).join()))).toEqual([]); // both, as "eggs, dairy free"
});
it('a slip of "minus" and "skip", and "skim" before a food that is no milk, show no dish with the food', () => {
  const wrong = ['% frreee', '% ffreee', '% frrees', '% freees', '% ffrree dinner', 'withhoutt %', 'minius %', 'minis %', 'mius %', 'mins %', 'minuss %', 'skiip %', 'skim %', 'dinner skim %', 'minius % dinner', '% minis'].flatMap((way) => [['eggs', /\beggs\b/], ['nuts', /nuts/], ['salmon', /\bfish\b/], ['tofu', /\bsoy\b/]].flatMap(([food, listed]) => {
    const typed = way.split('%').join(String(food));
    return withWords(LIBRARY, typed).filter((one) => (listed as RegExp).test(listedAllergens(one).join('\n'))).map(({ title }) => `${typed}: ${title}`);
  }));
  expect(wrong).toEqual([]);
  const skillet = [dish('Egg Skillet', ['4 eggs', '1 cup milk'], ['eggs', 'dairy'])];
  expect(['skil milk', 'skil eggs', 'eggs ski', 'egg skillet'].map((typed) => titles(typed, skillet).length)).toEqual([0, 0, 1, 1]); // the third is on its way to the last
  const milk = [dish('Shake', ['1 cup skim milk'], ['dairy']), dish('Bake', ['1 cup part-skim mozzarella'], ['dairy']), dish('Mini Egg Muffins', ['4 eggs'], ['eggs'])];
  expect(['skim milk', 'part skim mozzarella', 'mini egg muffins'].map((typed) => titles(typed, milk))).toEqual([['Shake'], ['Bake'], ['Mini Egg Muffins']]);
});

// The two seats at #1390, round 1.
it('a word beside a "no" or a "free" that is no slip of one of the nine stays itself: "three" is no "tree"', () => {
  for (const typed of ['three bean chili no dairy', 'three-bean chili dairy free', 'gluten free three bean chili', 'three bean chili nut free', 'Three-Bean Chili, no dairy', 'three beans no dairy', 'no dairy three bean chili', 'no dairy, dinner, three bean chili']) {
    expect([typed, titles(typed)]).toEqual([typed, ['Three-Bean Chili']]);
  }
  same('gluten free three bean chili', 'gluten free three-bean chili');
  for (const word of ['daily', 'daisy', 'milky', 'fishy', 'wheaty', 'eggos', 'glute', 'glutes']) for (const typed of [`${word} no nuts`, `no soy ${word}`]) expect([typed, titles(typed)]).toEqual([typed, []]);
  expect(titles('gluten free trees')).toEqual(['Three-Bean Chili']); // as before: a slip of "three", never of "tree"
  const held = [dish('Penut Shake', ['1 banana']), dish('Glutes Day Bowl', ['1 cup rice']), dish('Penut Bars', ['1 cup penuts'], ['peanuts'])];
  expect(titles('glutes no dairy', [{ ...held[1], tags: ['dairy-free'] }])).toEqual(['Glutes Day Bowl']);
  expect(titles('no dairy nutso bowl', [{ ...dish('Nutso Bowl', ['1 cup rice']), tags: ['dairy-free'] }])).toEqual(['Nutso Bowl']); // a dish holds it: it is its word, and no "nuts"
  expect(titles('penut no eggs', held)).toEqual(['Penut Shake', 'Penut Bars']); // a dish holds it: it is its word
  expect(titles('no eggs penut', held.slice(2))).toEqual([]); // but not where that dish lists the food itself
});
it('"less" before a measure is no slip of "less"', () => {
  const list = [dish('Rice Bowl', ['1 lb boneless chicken', '1 tbsp low sodium soy sauce'], ['soy']), dish('Bake', ['1 lb skinless chicken', '2 oz low fat cheese'], ['dairy']), dish('Toast', ['1 boneless thigh', '1 tsp butter', '1 pinch salt'], ['dairy'])];
  expect(['less sodium soy sauce', 'less fat cheese', 'less salt butter'].map((typed) => titles(typed, list))).toEqual([['Rice Bowl'], ['Bake'], ['Toast']]);
  for (const typed of ['less eggs', 'eggs less', 'eggs lesss', 'eggs les']) expect([typed, titles(typed).filter((title) => /egg/i.test(title))]).toEqual([typed, []]);
});
it('"brunch" is breakfast and no "bunch"; a coach\'s brunch is found too', () => {
  same('sunday brunch', 'breakfast');
  expect(titles('brunch', [dish('Birthday Brunch'), dish('Pesto', ['1 bunch basil'])])).toEqual(['Birthday Brunch']);
});
it('"1 hour and 30 minutes" is not 30 minutes', () => {
  for (const typed of ['1 hour and 30 minutes', '1 hour, 30 minutes', 'an hour and 30 minutes', 'no eggs 1 hour and 30 minutes', '1 hour, and 30 min']) expect([typed, titles(typed, TIMED)]).toEqual([typed, []]);
});
it('a word for the day that is typed alone is looked for: "work" on its way to "workout"', () => {
  const list = [dish('Workout Shake'), dish('Fish Fridays'), dish('Tomorrow\'s Oats'), dish('Rice Bowl')];
  expect(['work', 'friday', 'tomorrow', 'tonight'].map((typed) => titles(typed, list))).toEqual([['Workout Shake'], ['Fish Fridays'], ['Tomorrow\'s Oats'], []]);
  expect(titles('rice for work', list)).toEqual(['Rice Bowl']);
});
it.each([['tonights dinner', 'dinner'], ['tonight\'s dinner', 'dinner'], ['todays lunch', 'lunch'], ['friday night dinner', 'dinner'], ['week lunch', 'lunch'], ['lunch for the week', 'lunch']])('"%s" finds what "%s" finds', same);
