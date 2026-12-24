/**
 * PROFILE-TRUE-M: a copy of the server's rule that hides recipes by saved answers, for tests only.
 * Source: growth-project-backend src/recipes/allergens.ts at main d23e0937afb374440ed25010d98ef3b0f0d795e6
 * (SAVED_ANSWER_ALLERGENS, fold and allergensFromRestrictions, unchanged).
 */
const ORDER = ['peanuts', 'tree_nuts', 'dairy', 'eggs', 'fish', 'shellfish', 'soy', 'sesame', 'gluten'];

export const SAVED_ANSWER_ALLERGENS: ReadonlyMap<string, readonly string[]> = new Map([
  ['peanuts', ['peanuts']],
  ['tree nuts', ['tree_nuts']],
  ['dairy', ['dairy']],
  ['eggs', ['eggs']],
  ['fish', ['fish']],
  ['shellfish', ['shellfish']],
  ['soy', ['soy']],
  ['sesame', ['sesame']],
  ['gluten', ['gluten']],
  ['nut allergy', ['peanuts', 'tree_nuts']],
  ['peanut allergy', ['peanuts']],
  ['shellfish allergy', ['shellfish']],
  ['egg allergy', ['eggs']],
  ['dairy allergy', ['dairy']],
  ['gluten free', ['gluten']],
  ['no fish', ['fish']],
  ['nut free', ['peanuts', 'tree_nuts']],
  ['nuts', ['peanuts', 'tree_nuts']],
]);

const fold = (raw: string): string => raw.trim().toLowerCase().replace(/[\s_-]+/g, ' ');

/** What the server hides for a saved list, in its own order. */
export function allergensFromRestrictions(saved: readonly string[]): string[] {
  const found = new Set(saved.flatMap((raw) => SAVED_ANSWER_ALLERGENS.get(fold(raw)) ?? []));
  return ORDER.filter((code) => found.has(code));
}
