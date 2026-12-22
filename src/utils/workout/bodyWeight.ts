/**
 * FIX-928-BW (agent 197, owner #197-E10): a body-weight exercise shows "BW"
 * where the weight goes ("BW × 60 sec", "BW × 10") and is spoken "body weight".
 *
 * Body-weight comes from the exercise, never from a 0 weight: the catalog's
 * equipment value (GET /exercises/:id, or the copy of the list in the app). A
 * weighted exercise at 0 keeps "0 lb"; a body-weight exercise with an added
 * load (a 20 lb dip belt) keeps its number.
 *
 * EXERCISE-LIST-M: these are the list's words for equipment that has no weight
 * to enter, with the spaces out.
 */
const NO_WEIGHT_TO_ENTER = new Set([
  'bodyweight', 'pullupbar', 'dipbars', 'rings', 'suspensionstraps', 'plyobox', 'abwheel', 'rope', 'foamroller', 'bench', 'stabilityball',
]);
export function isBodyWeightEquipment(equipment: unknown): boolean {
  return typeof equipment === 'string' && NO_WEIGHT_TO_ENTER.has(equipment.toLowerCase().replace(/\s+/g, ''));
}

/** A body-weight exercise, by its equipment; one whose name starts with "Weighted" (Weighted Pull Up) has a weight to enter. */
export const isBodyWeightExercise = ({ name, equipment }: { name?: unknown; equipment?: unknown }): boolean =>
  isBodyWeightEquipment(equipment) && !/^\s*weighted\b/i.test(String(name ?? ''));

/** True when this weight reads BW: a body-weight exercise with no added load. */
export const readsBW = (bodyWeight: boolean | undefined, weight: number | null | undefined): boolean =>
  !!bodyWeight && !((weight ?? 0) > 0);
