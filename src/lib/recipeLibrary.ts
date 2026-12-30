/**
 * RECIPES-M: the plain functions under the Recipes page, its row and the count in the Kitchen: the chips, the search, the
 * client's diet and the parts of the list. A recipe of the app's own library has a `library_key` and nobody as its author;
 * every other one was written by a person. Every key is read as optional: an older server sends no library.
 */
import type { MealType } from '../types';
import type { CurrentUser } from '../hooks/useCurrentUser';
import { restrictionNames } from './foodRestrictions';
import { resolveProfileFields } from './profileCompletion';
import { allergenName, isListWhole, listedAllergens, listWords, type RecipeAllergenFields } from './recipeAllergens';

export interface LibraryRecipe extends RecipeAllergenFields {
  id: string;
  title: string;
  library_key?: string | null;
  created_by_id?: string | null;
  tags?: string[] | null;
  ingredients?: string[] | null;
  prep_time_min?: number | null;
  cook_time_min?: number | null;
  servings?: number | null;
  calories?: number | null;
  protein?: number | null;
  carbs?: number | null;
  fat?: number | null;
  image_url?: string | null;
  /** The part of `allergens` that a brand may add; the rest is in the recipe itself. */
  allergens_may_contain?: string[] | null;
}
type Profile = CurrentUser['profile'];

/** A coach writes tags as they like: "High Protein" is "high-protein". */
const fold = (tag: unknown) => String(tag).trim().toLowerCase().replace(/[\s_]+/g, '-');
const hasTag = (recipe: LibraryRecipe, tag: string) => (recipe.tags ?? []).some((own) => fold(own) === tag);
const isApps = (recipe: LibraryRecipe) => !!recipe.library_key;
const minutesOf = ({ prep_time_min: prep, cook_time_min: cook }: LibraryRecipe) =>
  typeof prep === 'number' && typeof cook === 'number' && Number.isFinite(prep + cook) ? prep + cook : null;

/** "45 min", from 90 minutes "3 hr 15 min"; "Overnight" for one that stands for hours first; '' without the numbers. */
export function recipeTime(recipe: LibraryRecipe): string {
  if (hasTag(recipe, 'overnight')) return 'Overnight';
  const all = minutesOf(recipe);
  if (all === null) return '';
  if (all < 90) return `${all} min`;
  return [`${Math.floor(all / 60)} hr`, all % 60 ? `${all % 60} min` : ''].filter(Boolean).join(' ');
}

/** The sign on the tile of a recipe without a photo. */
export function recipeIcon(recipe: LibraryRecipe): string {
  if (hasTag(recipe, 'breakfast')) return 'cafe-outline';
  if (hasTag(recipe, 'snack')) return 'nutrition-outline';
  const inIt = (recipe.allergens ?? []).filter((code) => !(recipe.allergens_may_contain ?? []).includes(code));
  const fish = inIt.includes('fish') || inIt.includes('shellfish');
  return fish && hasTag(recipe, 'pescatarian') ? 'fish-outline' : 'restaurant-outline';
}

// The chips and the search

export const ALL = 'All';
export const SAVED = 'Saved';
export const CHIPS: readonly { label: string; tag?: string }[] = [
  { label: ALL }, { label: SAVED }, // not tags: everything, and GET /recipes/saved
  { label: 'Breakfast', tag: 'breakfast' }, { label: 'Lunch', tag: 'lunch' }, { label: 'Dinner', tag: 'dinner' }, { label: 'Snacks', tag: 'snack' },
  { label: 'High protein', tag: 'high-protein' }, { label: 'Low carb', tag: 'low-carb' }, { label: 'Quick', tag: 'quick' }, { label: 'Cook ahead', tag: 'meal-prep' },
  { label: 'Vegetarian', tag: 'vegetarian' }, { label: 'Vegan', tag: 'vegan' }, { label: 'No dairy listed', tag: 'dairy-free' }, { label: 'No gluten listed', tag: 'gluten-free' },
];

export function withChip<T extends LibraryRecipe>(recipes: T[], label: string): T[] {
  const tag = CHIPS.find((chip) => chip.label === label)?.tag;
  return tag ? recipes.filter((recipe) => bears(recipe, tag)) : recipes;
}

/** The same food under another name on the list of nine. */
const LISTED_AS: Record<string, string> = { milk: 'dairy', wheat: 'gluten' };
/** Its own list names the food, or says that a brand may add it: "fish" also where the list says shellfish. */
const lists = (recipe: LibraryRecipe, food: string) => answers(wordsOf(listedAllergens(recipe).join(' ')), askedWord(LISTED_AS[food] ?? food)) > 0;
/**
 * The tag; and where the tag says that one of the nine is not in it, the recipe's own list too: it must be whole and not name the
 * food. A list that says nothing never counts as a list without it.
 */
function bears(recipe: LibraryRecipe, tag: string): boolean {
  const foods = tag.endsWith('-free') ? wordsOf(tag).filter((word) => ONE_OF_NINE.test(word)) : []; // "tree-nut-free" and "dairy/egg free" too
  return hasTag(recipe, tag) && (foods.length === 0 || (isListWhole(recipe) && !foods.some((food) => lists(recipe, food))));
}
/**
 * A dish for "no eggs". The library has a tag for no dairy and no gluten alone; for the rest of the nine the recipe's own list decides, whole
 * and without the food, a brand's "may contain" counted in, and no word of its name or ingredients may be the food either: a person can
 * forget one on the list. The app's own recipes are marked where pork or beef is in them.
 */
function goesWithout(recipe: LibraryRecipe, food: string): boolean {
  const listed = LISTED_AS[food] ?? food;
  if (bears(recipe, `${food}-free`) || bears(recipe, `${listed}-free`)) return true;
  if (ONE_OF_NINE.test(food)) {
    const named = wordsOf([recipe.title, ...(recipe.ingredients ?? [])].join(' ')).some((word) => ![0, 2].includes(answer(word, askedWord(food)))); // 2 is "nutmeg"
    return !/^(?:dairy|gluten)$/.test(listed) && isListWhole(recipe) && !lists(recipe, food) && !named;
  }
  return /^(?:pork|beef)$/.test(food) && isApps(recipe) && !hasTag(recipe, `has-${food}`);
}

/** The iPhone's keyboard types a curly apostrophe. */
const plain = (text: string) => text.toLowerCase().replace(/[\u2018\u2019]/g, "'");
/** Whole words alone: "No-Bake Bites" is no, bake, bites, and "Shepherd's" is found without its apostrophe. */
const wordsOf = (text: string) => plain(text).replace(/'/g, '').match(/[\p{L}\p{N}]+/gu) ?? [];
const spaced = (text: string) => ` ${wordsOf(text).join(' ')} `;

/** One of a thing and many of it are one word, whichever was typed: "egg" and "eggs", "potato" and "potatoes", "berry" and "berries", "loaf" and "loaves". */
const oneAndMany = (word: string) => [word, `${word}s`, `${word}es`, word.replace(/y$/, 'ies'), word.replace(/fe?$/, 'ves'),
  word.replace(/s$/, ''), word.replace(/es$/, ''), word.replace(/ies$/, 'y'), word.replace(/ves$/, 'f')];
interface Asked { typed: string; forms: string[] }
const askedWord = (word: string): Asked => ({ typed: word, forms: oneAndMany(word) });

/**
 * How a word of a dish answers a typed one: 4 it is the word as it was typed; 3 its other form; 2 it begins so, "chick" and "sandwiche"
 * while they are typed; 1 it ends so, "blueberries" for "berry" and "lowfat" for "fat"; 0 not at all: "oats" is not in "boats", nor "egg" in "veggie".
 */
function answer(word: string, { typed, forms }: Asked): number {
  if (word === typed) return 4;
  if (forms.includes(word)) return 3;
  if (`${word}es`.startsWith(typed)) return 2;
  return forms.some((form) => form.length > 2 && word.length > form.length + 2 && word.endsWith(form)) ? 1 : 0;
}
const answers = (words: string[], asked: Asked): number => Math.max(0, ...words.map((word) => answer(word, asked)));

/** Behind the same first letter one letter too many, too few or another, or two that changed places. */
function isSlip(typed: string, word: string): boolean {
  let from = 0;
  while (from < typed.length && typed[from] === word[from]) from += 1;
  let a = typed.slice(from), b = word.slice(from);
  while (a && a.at(-1) === b.at(-1)) { a = a.slice(0, -1); b = b.slice(0, -1); }
  return from > 0 && (Math.max(a.length, b.length) === 1 || (a.length === 2 && b.length === 2 && a[0] === b[1] && a[1] === b[0]));
}
/**
 * What a typed word asks for, given all the words of the dishes: itself, or where no dish answers it the word that it is one slip away
 * from, "chiken" and "protien". A short one is more often another food ("pears" is not "peas"): from six letters on, with five only
 * where a letter is missing ("omlet"). It is never read as one of the nine foods or as "without": "non penuts" and "wihout nuts" ask
 * for a dish without. null: nothing is near.
 */
function readAs(asked: Asked, words: string[]): Asked | null {
  if (answers(words, asked) > 0) return asked;
  const { typed } = asked;
  const meant = words.filter((word) => word !== 'without' && !ONE_OF_NINE.test(word)
    && [typed, `${typed}s`, typed.replace(/s$/, '')].some((form) => (typed.length > 5 || (typed.length === 5 && word.length > form.length)) && isSlip(form, word)));
  return meant.length > 0 ? { typed: meant[0], forms: meant.flatMap(oneAndMany) } : null;
}

/** One line of a recipe: its words, and which of them are a food itself. */
interface Line { words: string[]; food: boolean[] }
/**
 * A food itself is the last word of a name, and more than a seasoning of it. In "1 tbsp olive oil" and "red pepper flakes" that is the
 * oil and the flakes, never the olive or the pepper; in "1/4 tsp black pepper" it is none.
 */
function lineOf(text: string): Line {
  const line = plain(text).replace(/'/g, '');
  const found = [...line.matchAll(/[\p{L}\p{N}]+/gu)];
  const seasoning = found.some(([word]) => /^(?:tsp|teaspoons?|pinch|dash)$/.test(word));
  return { words: found.map(([word]) => word), food: found.map(({ 0: word, index }) => !seasoning && /^\s*(?:$|[^\s\p{L}\p{N}-]|(?:and|or|with|in)\b)/u.test(line.slice(index + word.length))) };
}
/** How a line answers a typed word: the food itself before what is made of it, each as it was typed before its other form; for "nut" walnuts before nutritional yeast. */
const placeIn = ({ words, food }: Line, asked: Asked): number => Math.max(0, ...words.map((word, i) => {
  const how = answer(word, asked);
  return how === 1 ? 2.5 : how > 2 && food[i] ? how + 2 : how;
}));

/**
 * A food to stay away from is one ask: "egg free", "no eggs", "without eggs", "free of eggs". So is a list of them, "egg and
 * milk free", "no dairy, almonds", also where an allergen's name stands beside another with nothing between: "egg dairy free".
 */
const AND = '(?:and|or|nor|&|\\+|,|DASH)'; // the last is a dash that stands alone
const NINE = '(?:tree|nuts?|peanuts?|dairy|milk|eggs?|fish|shellfish|soy|sesame|gluten|wheat)';
const ALLERGEN = `(?:${NINE}(?= |$))`;
const ONE_OF_NINE = new RegExp(`^${NINE}$`);
const FREE = '(?:fre+|less)'; // "fre" is "free" while it is typed
const NO = '(?:no|not|without|sans)';
const FOOD = `(?!(?:${NO}|${FREE}|${AND})(?= |$))\\S+`;
// "no dairy, almonds" asks both away; a meal behind the comma is wanted: "no dairy, dinner".
const MEAL = `(?:${[...new Set(CHIPS.flatMap(({ label, tag }) => (tag && !tag.endsWith('-free') ? wordsOf(label) : [])))].join('|')})`;
const AFTER = `(?:${NO}|free of|free from|(?:non|low|cut|${FREE})(?= ${ALLERGEN})) (${FOOD}(?:(?: ${AND})+ (?!${MEAL}(?= |$))${FOOD}(?! ${FREE}(?= |$))| ${ALLERGEN})*)`;
const BEFORE = `((?:${FOOD} (?:and|or|nor|&|\\+) |${ALLERGEN} (?:(?:,|DASH) )?)*${FOOD}) ${FREE}(?! (?:of|from)(?= |$))`;
const AWAY = new RegExp(`(?:^| )(${AFTER}|${BEFORE})(?= |$)`, 'g');
const JOINS = new RegExp(`^${AND}$`);

/**
 * The one rule under every ask to stay away: a food of the nine that is named beside it, also by its own name, is asked away too, and then
 * nothing is shown. Wanted it is only in a clear shape: right behind "x free" ("dairy free salmon", "gluten free mac and cheese"), or
 * before a "no" ("salmon, no dairy", "eggs without dairy"). An ask that is not understood shows nothing at all.
 */
const FOOD_NAME = `(?:${NINE}|(?:almond|walnut|pecan|cashew|pistachio|hazelnut|macadamia|salmon|tuna|cod|tilapia|trout|sardine|anchovy|anchovie|shrimp|prawn|crab|lobster|scallop|clam|mussel|oyster|`
  + 'cheese|butter|cream|yogurt|yoghurt|cheddar|feta|mozzarella|parmesan|ricotta|tofu|edamame|miso|tempeh|soybean|tahini|flour)s?)';
const NAMED = new RegExp(`^${FOOD_NAME}$`);
const NOT_CLEAR = /^(?:no|not|without|sans|fre+|x|minus|avoid\w*|except|exclud\w*|skip|never|cant|cannot|dont|allerg\w*|intoleran\w*|sin)$/;
const MISTYPED_NO = /^(?:\p{L}|on|ex|cut) |(?: fe| f r.*)$/u; // "n nuts", "on nuts", "nuts fe": beside one of the foods
/** "low", "zero" and the like are about these; before any other word they are not clear either. */
const MEASURED = ['fat', 'carb', 'sugar', 'salt', 'sodium', 'calorie', 'protein'];
const isMeasure = (word: string, next = '') => (/^(?:low|less|reduced)$/.test(word) && next === '') || (next !== '' && MEASURED.some((one) => one.startsWith(next) || next.startsWith(one)));
const NO_X = 'NO', X_FREE = 'FREE'; // they stand where an ask stood; what is typed is read in small letters
const isAsk = (word: string) => word === NO_X || word === X_FREE;
const parts = (word: string) => /^(?:,|DASH|n?or)$/.test(word);
function isWanted(text: string[], at: number): boolean {
  let from = at - 1;
  while (from >= 0 && !isAsk(text[from]) && !parts(text[from])) from -= 1;
  if (from >= 0) return text[from] === X_FREE && !JOINS.test(text[from + 1]);
  const next = text.findIndex((word, i) => i > at && (isAsk(word) || parts(word)));
  return text[/^(?:,|DASH)$/.test(text[next]) ? next + 1 : next] === NO_X && !JOINS.test(text[next - 1]);
}

const DASH = '[-\u2010-\u2015\u2212]';
/** What the marks in a search mean, one after the other. */
const MARKS = ([
  [/[\p{Cf}\uFE0E\uFE0F\u20E3]/gu, ''], [/(\p{L})'(?=\p{L})/gu, '$1'], // nothing to see; "shepherd's"
  [/(^|[^\p{L}\p{N}])w(?:[^\p{L}\p{N}]{1,3}o(?:ut)?(?![\p{L}\p{N}])|o(?=\s+\S))/gu, '$1without'], // "w/o", "wo"
  [/(^|[^\p{L}\p{N}])w\//gu, '$1w '], // "w/ eggs"
  [new RegExp(`(^|\\s)(?:${DASH}+|!)(?=\\p{L}|\\s+${FOOD_NAME})(?!free|less)`, 'gu'), '$1no '], // "-nuts"
  [new RegExp(`(^|\\s)${DASH}+(?=\\s|$)`, 'g'), ' DASH '], [new RegExp(`([\\p{L}\\p{N}])${DASH}(?=[\\p{L}\\p{N}])`, 'gu'), '$1 '],
  [new RegExp(`[/|\\\\\u2044]\\s*(?=${FREE}(?![\\p{L}\\p{N}]))`, 'gu'), ' '], [/[/|\\\u2044]/g, ' or '], // "dairy/free", "dairy/walnuts"
  [new RegExp(`(?:[\\n\\r,;:.!?\u00bf\u00a1()\\[\\]{}'"\u201c-\u201e\u00ab\u00bb*_#%\u2022\u00b7\u3001\u3002]|${DASH})+`, 'g'), ' , '],
] as const);
const GLUED = new RegExp(`(^| )(${NINE})(free|less)(?= |$)`, 'g');
const HALF = new RegExp(`(^| )(${NINE}) fr?$`); // on the way to "nut free"
/** Marks that say nothing: a second one, one between an ask and its meaning ("dairy - free", "no: dairy"). */
const IDLE = ([
  [new RegExp(`(?: ${AND})+( (?:and|or|nor|&|\\+))(?= )`, 'g'), '$1'], [new RegExp(` (?:,|DASH)(?: (?:,|DASH))* (?=${FREE}(?: (?!of |from )|$))`, 'g'), ' '],
  [new RegExp(`(^| )(${NO}|non|free of|free from)(?: ${AND})+(?= )`, 'g'), '$1$2'], [GLUED, '$1$2 $3'], [HALF, '$1$2 free'],
] as const);

/** What was typed, in the words that the recipes are written in, one after the other. */
const REWRITTEN = ([
  [new RegExp(`(^| )[nw] o(${NINE})(?= |$)`, 'g'), '$1no $2'], // "n onuts", "w/ onuts"
  // "mac n cheese", "nut n dairy free"; before one of the nine alone it stays: "n nuts" is a mistyped "no nuts"
  [new RegExp(`(\\S )n(?= (?!${NINE}(?: |$)))`, 'g'), '$1and'], [new RegExp(`(${NINE} )n(?= ${NINE}(?: |$))`, 'g'), '$1and'],
  [/(\S )w(?:ith)? (?=\S)/g, '$1'], // "rice w/ eggs"
  [/(^| )low fat (?=(?:plain |greek )*(?:milk|yogh?urt|cheese|cheddar|cream|cottage)(?: |$))/g, '$1fat '], // a pack says "lowfat", "nonfat", "reduced-fat"
  [/(^| )omelettes?(?= |$)/g, '$1omelet'], [/(^| )scrambled(?= |$)/g, '$1scramble'], [/(^| )crock(?: ?p(?:o|ots?)?)?(?= |$)/g, '$1slow cooker'],
  [/(^| )bbq(?= |$)/g, '$1barbecue'], [/(^| )stirfry(?= |$)/g, '$1stir fry'],
] as const);

/**
 * What was typed as words with one space between. A mark between two foods makes a list of them. "nutfree" is two words. A picture or
 * any other sign stays a word of its own: it is in no recipe, so what is not understood finds nothing.
 */
function askOf(search: string): string {
  const typed = MARKS.reduce((text, [mark, means]) => text.replace(mark, means), plain(search.replace(/[`\u00b4]/g, "'").normalize('NFKC')));
  return [...REWRITTEN, ...IDLE].reduce((text, [mark, means]) => text.replace(mark, means), (typed.match(/[\p{L}\p{N}]+|\S/gu) ?? []).join(' '));
}

const NAMES = 'tree nut nuts peanut peanuts dairy milk egg eggs fish shellfish soy sesame gluten wheat'.split(' ');
/** "eggss", "peanu", "uts": on the way to the name of one of the nine foods, or a slip away from it. */
const nearNine = (word: string) => NAMES.some((name) => isSlip(word, name) || name.slice(1) === word || (word.length > 2 && name.startsWith(word)));

/**
 * Whether a text may hold a refusal that is mistyped or half typed: "on nuts", "egg fren", "nuts e dairy free", "no dairy eggss". Then a
 * dish too few is better than one with the food. A word that stands whole in a dish is no refusal, but for "on" and "skin" (nuts), nor is
 * the last one while it is typed ("egg s"), unless it is a slip away from one.
 */
function mayRefuse(text: string[], words: string[]): boolean {
  const whole = (word: string) => answers(words, askedWord(word)) > 2;
  const near = (word: string) => !words.includes(word) && nearNine(word); // "dish" and "mild" are words of a dish
  const nine = text.some((word) => ONE_OF_NINE.test(word) || near(word));
  const refused = text.includes(NO_X) || text.includes(X_FREE);
  return text.some((word, i) => {
    const last = i === text.length - 1;
    if (word === NO_X || word === X_FREE || ONE_OF_NINE.test(word) || /^\d+$/.test(word)) return false;
    if (/^(?:n+o*|nor|on)$/.test(word) && (nine || !last)) return true;
    if (near(word) && refused && !text.slice(0, i).includes(X_FREE)) return true;
    return nine && (word === 'skin' || (!last && word.length < (whole(word) ? 3 : 4))
      || (!whole(word) && ['free', 'fre', 'less', 'not', 'without'].some((no) => isSlip(word, no))));
  });
}

/** Words that say nothing of a dish: "egg recipes", "easy dinner", "healthy snacks", "dinner ideas". Every dish answers them. */
const ANY = 'recipe idea meal dish easy simple healthy homemade';
/** Its ingredients say "8 oz spaghetti"; a client types "pasta". */
const PASTA = /\b(?:spaghetti(?! squash)|macaroni|fettuccine|lasagna|linguine|penne|rigatoni|rotini|ziti|orzo)\b/;

/** The lines of a recipe, the title first; read once for a recipe, not again for each letter that is typed. */
const LINES = new WeakMap<LibraryRecipe, Line[]>();
function linesOf(recipe: LibraryRecipe): Line[] {
  const known = LINES.get(recipe);
  if (known) return known;
  const tags = (recipe.tags ?? []).filter((tag) => bears(recipe, fold(tag))); // "dairy f", on the way to "dairy free"
  const chips = CHIPS.filter(({ tag }) => tag && bears(recipe, tag)).map(({ label }) => label);
  // "protein shake" asks for a dish with protein in it, 10 g and more; "high protein" keeps to the tag, and dishes with the tag stand first.
  const protein = (recipe.protein ?? 0) >= 10 ? ['protein dish'] : [];
  const pasta = (recipe.ingredients ?? []).some((line) => PASTA.test(plain(String(line)))) ? ['pasta'] : [];
  const lines = [recipe.title, ...tags, ...(recipe.ingredients ?? []), ...chips, ...protein, ...pasta, ANY].map((text) => lineOf(String(text ?? '')));
  LINES.set(recipe, lines);
  return lines;
}

/**
 * Every word asked for, in the title, the tags, the ingredients or the chips that hold the recipe. An ask to stay away from a
 * food is never answered by the food's own name: it takes the tag "x-free" for each, with the recipe's own list (bears), or a title
 * that says the same as one phrase, and never a recipe whose own list names the food.
 * On top stand the dishes with every word in the title, then those where the words stand together in one line ("ground beef"),
 * then the rest; in each part the one whose title says more of them first, then the one that holds the food itself (placeIn).
 */
export function withWords<T extends LibraryRecipe>(recipes: T[], search: string): T[] {
  if (search.trim() === '') return recipes;
  const away: { phrase: string; foods: string[] }[] = [];
  const text = askOf(search).replace(AWAY, (_, phrase: string, after?: string, before?: string) => {
    const foods = (after ?? before ?? '').split(' ').filter((word) => !JOINS.test(word));
    if (away.every((ask) => ask.phrase !== spaced(phrase))) away.push({ phrase: spaced(phrase), foods: [...new Set(foods)] });
    return ` ${after ? NO_X : X_FREE}`;
  }).split(' ').filter(Boolean);
  const typed = text.filter((word) => !JOINS.test(word) && !isAsk(word)); // "chicken and rice"
  const unclear = typed.length > 1 && typed.some((word, i) => NOT_CLEAR.test(word) || (/^(?:non|0|zero|low|less|reduced)$/.test(word) && !isMeasure(word, typed[i + 1])));
  if (unclear || (typed.length === 0 && away.length === 0)) return []; // "(" is in no recipe
  const wanted = recipes.filter((recipe) => away.every(({ phrase, foods }) => !foods.some((food) => lists(recipe, food))
    && (foods.every((food) => goesWithout(recipe, food)) || bears(recipe, `${foods.join('-')}-free`) || spaced(recipe.title).includes(phrase))));
  const words = [...new Set(wanted.flatMap((recipe) => linesOf(recipe).flatMap((line) => line.words)))];
  const read = new Map(typed.map((word) => [word, askedWord(word)] as const));
  for (const [word, itself] of read) {
    const meant = readAs(itself, words);
    if (!meant) return []; // one word that no dish answers is enough
    read.set(word, meant);
  }
  const named = (word: string) => NAMED.test(word) || NAMED.test(read.get(word)?.typed ?? '');
  if (away.length > 0 ? text.some((word, i) => named(word) && !isWanted(text, i)) : text.includes('DASH') || (typed.some(named) && MISTYPED_NO.test(typed.join(' ')))) return [];
  if (mayRefuse(text.filter((word) => word === 'nor' || !JOINS.test(word)), words)) return [];
  return ranked(wanted, [...read.values()]);
}

const together = (lines: Line[], asked: Asked[]): boolean =>
  lines.some(({ words }) => words.some((_, i) => asked.every((word, k) => answers(words.slice(i + k, i + k + 1), word) > 0)));

/** The dishes that answer every word, the best first. Protein, carbs and fat keep the word before them: "low protein" is no dish low in carbs and high in protein. */
function ranked<T extends LibraryRecipe>(recipes: T[], asked: Asked[]): T[] {
  const found = recipes.flatMap((recipe) => {
    const [title, ...rest] = linesOf(recipe);
    const named = asked.map((word) => answers(title.words, word));
    const held = asked.map((word, k) => (named[k] > 1 ? named[k] + 10 : Math.max(named[k], ...rest.map((line) => placeIn(line, word)))));
    if (held.includes(0)) return [];
    if (!asked.every(({ typed }, k) => !/^(?:protein|carbs?|fat)$/.test(typed) || !/^(?:high|low)$/.test(asked[k - 1]?.typed) || together(linesOf(recipe), asked.slice(k - 1, k + 1)))) return [];
    return [{ recipe, place: (named.every((how) => how > 1) ? 2000 : together(linesOf(recipe), asked) ? 1000 : 0) + held.reduce((sum, how) => sum + how, 0) }];
  });
  return found.sort((a, b) => b.place - a.place).map(({ recipe }) => recipe);
}

/**
 * Without the recipes that list what "Recipes that list ... are hidden." names: the server leaves them out too, but the list on
 * the phone can be older than that line. A recipe the client wrote stays, as on the server.
 */
export function withoutListed<T extends LibraryRecipe>(recipes: T[], names: readonly string[], me: string | undefined): T[] {
  const lists = ({ allergens }: T) => Array.isArray(allergens) && allergens.some((code) => names.includes(allergenName(String(code))));
  return recipes.filter((recipe) => !lists(recipe) || (me !== undefined && recipe.created_by_id === me));
}

// The profile: what the client eats, and whether the food question was answered

/** A list as saved, one text as older copies hold it, or undefined: never answered. */
function savedWords(profile: Profile): string[] | undefined {
  const saved = profile ? resolveProfileFields(profile).diet_restrictions : undefined;
  const words = Array.isArray(saved) ? saved : typeof saved === 'string' && saved.trim() ? saved.split(',') : undefined;
  return words?.filter((word): word is string => typeof word === 'string');
}
export const foodAnswered = (profile: Profile): boolean => savedWords(profile) !== undefined;

/** The strictest first: whoever is saved as two of them is kept to the first. */
const WAYS = [
  { name: 'Vegan', tag: 'vegan', is: 'Vegan only' },
  { name: 'Vegetarian', tag: 'vegetarian', is: 'Vegetarian only' },
  { name: 'Pescatarian', tag: 'pescatarian', is: 'Fish, no meat' },
];
/** What is left out for a saved answer. The app does not promise halal or kosher food; it can leave these out. */
const LEFT_OUT = [
  { food: 'pork', names: ['No Pork', 'Halal only', 'Kosher only'], holds: (recipe: LibraryRecipe) => hasTag(recipe, 'has-pork') },
  { food: 'beef', names: ['No Beef'], holds: (recipe: LibraryRecipe) => hasTag(recipe, 'has-beef') },
  { food: 'shellfish', names: ['Kosher only'], holds: (recipe: LibraryRecipe) => (recipe.allergens ?? []).includes('shellfish') },
];
export interface Diet { way?: (typeof WAYS)[number]; without: typeof LEFT_OUT }

export function dietOf(profile: Profile): Diet {
  const type = profile ? resolveProfileFields(profile).diet_type : undefined;
  const names = restrictionNames([...(typeof type === 'string' ? [type] : []), ...(savedWords(profile) ?? [])]);
  return { way: WAYS.find(({ name }) => names.includes(name)), without: LEFT_OUT.filter((line) => line.names.some((name) => names.includes(name))) };
}

/** The app's recipes that fit the diet, and every recipe a person wrote: somebody chose those for the client. */
export function forDiet<T extends LibraryRecipe>(recipes: T[], { way, without }: Diet): T[] {
  return recipes.filter((recipe) => !isApps(recipe) || ((!way || hasTag(recipe, way.tag)) && !without.some(({ holds }) => holds(recipe))));
}

/** What the diet does, in words, and the words that bring it back; one at a time, the way of eating first. */
export function dietWords({ way, without }: Diet): { is: string; undo: string } | null {
  if (way) return { is: way.is, undo: way.is };
  const foods = without.map(({ food }) => food);
  return foods.length > 0 ? { is: `Recipes with ${listWords(foods, 'or')} are left out`, undo: `Leave out ${listWords(foods)}` } : null;
}

/** Whether a diet has anything to narrow: an older server sends none of the app's recipes. */
export const holdsLibrary = (recipes: LibraryRecipe[]): boolean => recipes.some(isApps);

// The parts of "All"

export const dayOfYear = (date: Date): number =>
  (Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(date.getFullYear(), 0, 0)) / 86_400_000;

const FOR_MEAL: Record<MealType, string> = { breakfast: 'For breakfast', lunch: 'For lunch', snack: 'For a snack', dinner: 'For dinner' };
const FIVE = 5;
/** Five that stand apart in the list, so never five kinds of chicken, and others tomorrow. */
const fiveOf = <T,>(fit: T[], day: number): T[] =>
  fit.length <= FIVE ? fit : Array.from({ length: FIVE }, (_, k) => fit[(day + k * Math.floor(fit.length / FIVE)) % fit.length]);

export type RecipeListRow<T> = { id: string; heading: string } | { id: string; recipe: T };
export const recipeRow = <T extends LibraryRecipe>(recipe: T): RecipeListRow<T> => ({ id: recipe.id, recipe });

/**
 * "All" without a search: what the coach shares; five of the app's for the meal of the hour that can be eaten within it;
 * the rest. No recipe stands twice. The rest alone needs no heading.
 */
export function recipeRows<T extends LibraryRecipe>(recipes: T[], { coachId, coachHeading, meal, day }: { coachId: string | null | undefined; coachHeading: string; meal: MealType; day: number }): RecipeListRow<T>[] {
  const coachs = coachId ? recipes.filter((recipe) => recipe.created_by_id === coachId) : [];
  const now = fiveOf(recipes.filter((recipe) => isApps(recipe) && hasTag(recipe, meal) && !hasTag(recipe, 'overnight') && (minutesOf(recipe) ?? 61) <= 60), day);
  const above = new Set([...coachs, ...now]);
  const rest = recipes.filter((recipe) => !above.has(recipe));
  const part = (heading: string, list: T[]) => (list.length > 0 ? [{ id: `part ${heading}`, heading }, ...list.map(recipeRow)] : []);
  return above.size === 0 ? rest.map(recipeRow) : [...part(coachHeading, coachs), ...part(FOR_MEAL[meal], now), ...part('More recipes', rest)];
}

// The amounts of the Prep guide

const PARTS: readonly (readonly [number, string])[] = [[1 / 8, '1/8'], [1 / 4, '1/4'], [1 / 3, '1/3'], [3 / 8, '3/8'], [1 / 2, '1/2'], [5 / 8, '5/8'], [2 / 3, '2/3'], [3 / 4, '3/4'], [7 / 8, '7/8']];
const MANY: Record<string, string> = Object.fromEntries([
  ...['cup', 'can', 'clove', 'slice', 'bag', 'block', 'packet', 'package', 'container', 'link', 'sheet'].map((one) => [one, `${one}s`]),
  ...['pinch', 'pouch', 'bunch'].map((one) => [one, `${one}es`]),
]);
const METRIC = /^(k?g|m?l|(kilo)?grams?|(milli)?lit(er|re)s?)$/i;
/** "1 1/2 cups", "2/3 cup", "3", "2.5 kg"; a sum that no spoon or cup has "0.8 cup". */
export function amountWords(quantity: number, unit?: string | null): string {
  if (!(quantity > 0)) return '';
  const whole = Math.floor(quantity + 0.01);
  const part = METRIC.test(unit ?? '') ? undefined : PARTS.find(([size]) => Math.abs(quantity - whole - size) < 0.01); // the server keeps 1/3 as 0.33
  const number = part || quantity - whole < 0.01 ? [whole || '', part?.[1]].filter(Boolean).join(' ') : String(Math.round(quantity * 10) / 10);
  return unit ? `${number} ${quantity > 1 ? MANY[unit] ?? unit : unit}` : number;
}
