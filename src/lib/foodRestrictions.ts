/**
 * PROFILE-TRUE-M: the one list of what a saved "can't or won't eat" answer is called on the phone. Sign-up saves its
 * own words ("nuts"), Edit profile saves its choices ("Nut Allergy"), and the server keeps each word as it came.
 *
 * Safety: a word stands beside a choice only when both hide the same recipes on the server (its src/recipes/allergens.ts,
 * which also compares words folded as here). So taking a choice out takes out all that hides those recipes, and nothing
 * else. No saved word is ever dropped: one without a line here is shown as it was saved.
 */
const NONE = 'None';

/** Edit profile's choices, in page order; after each, the other words saved for the same answer. */
const ON_THE_PAGE: readonly (readonly [string, ...string[]])[] = [
  [NONE, 'nothing'],
  ['Nut Allergy', 'nuts', 'nut free'], // both nuts and peanuts on the server, as "nuts" is; never Peanut Allergy, which was not named
  ['Peanut Allergy', 'peanuts'],
  ['Shellfish Allergy', 'shellfish'],
  ['Egg Allergy', 'eggs'],
  ['Dairy Allergy', 'dairy'],
  ['Soy', 'soy'],
  ['Sesame', 'sesame'],
  ['Fish', 'fish'], // "No Fish" is its own choice: a client may have saved both
  ['Gluten-Free', 'gluten'],
  ['Vegetarian'],
  ['Vegan'],
  ['Pescatarian'],
  ['No Pork', 'pork'],
  ['No Beef'],
  ['No Fish'],
  ['No Spicy'],
];
/** Sign-up answers with no choice on Edit profile: shown there while saved, in sign-up's own words. */
const ONLY_AT_SIGN_UP: readonly (readonly [string, ...string[]])[] = [
  ['Halal only', 'halal'],
  ['Kosher only', 'kosher'],
  ['Something else', 'other'],
];

export const FOOD_ANSWERS = [...ON_THE_PAGE, ...ONLY_AT_SIGN_UP];
export const RESTRICTION_CHOICES: readonly string[] = ON_THE_PAGE.map(([name]) => name);

const fold = (word: string): string => word.trim().toLowerCase().replace(/[\s_-]+/g, ' ');
const NAMES = new Map(FOOD_ANSWERS.flatMap((line) => line.map((word) => [fold(word), line[0]] as const)));

/** What a saved word is called: its choice, else the word itself. */
export function restrictionName(word: string): string {
  const own = word.replace(/_/g, ' ').trim();
  return NAMES.get(fold(word)) ?? own.charAt(0).toUpperCase() + own.slice(1);
}

/** What a saved list is called, each answer once. "None" beside another answer is not said. */
export function restrictionNames(saved: readonly string[]): string[] {
  const names = [...new Set(saved.map(restrictionName))].filter(Boolean);
  return names.length > 1 ? names.filter((name) => name !== NONE) : names;
}

/** The list after a tap on one name. Picked again, an answer comes back in the words it was saved with. */
export function toggleRestriction(list: readonly string[], name: string, saved: readonly string[]): string[] {
  const picked = restrictionNames(list).includes(name);
  if (name === NONE) return picked ? [] : [NONE];
  const others = list.filter((word) => ![name, NONE].includes(restrictionName(word)));
  if (picked) return others;
  const own = saved.filter((word) => restrictionName(word) === name);
  return [...others, ...(own.length > 0 ? own : [name])];
}

/**
 * The list to save: the saved one, less what the client took out, plus all the page shows as picked. `opened` is the
 * list the page showed first, `now` the one it shows. A word it never showed (saved on another phone since) stays, and
 * an allergy it shows as picked is always saved. None clears all.
 */
export function applyRestrictionPicks(saved: readonly string[], opened: readonly string[], now: readonly string[]): string[] {
  const before = restrictionNames(opened), after = restrictionNames(now);
  if (after.includes(NONE)) return [NONE];
  const kept = saved.filter((word) => {
    const name = restrictionName(word);
    return name !== NONE && (after.includes(name) || !before.includes(name));
  });
  const there = kept.map(restrictionName);
  return [...kept, ...now.filter((word) => !there.includes(restrictionName(word)))];
}
