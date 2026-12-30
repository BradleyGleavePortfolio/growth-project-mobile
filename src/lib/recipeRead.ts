/**
 * RECIPES-READY-M: the one read of a recipe, GET /recipes/:id, for every page that opens or uses it; all of them share its copy on the
 * phone, which stays for a day (services/queryClient.ts). A 404 is an answer like any other and takes the place of the copy: a recipe
 * that the server hides or no longer has does not come back when the next read fails.
 */
import { recipesApi } from '../services/api';
import { errorStatus } from '../types/common';
import { isHiddenForAllergens } from './recipeAllergens';

/** 'allergens': it lists an allergen saved on the profile. */
export interface NotGiven { notGiven: 'allergens' | 'gone' }
export type RecipeAnswer<T> = T | NotGiven;

export const whyNot = (answer: object | undefined): NotGiven['notGiven'] | undefined => (answer as NotGiven | undefined)?.notGiven;
/** The recipe, where the server gave one. */
export const given = <T extends object>(answer: RecipeAnswer<T> | undefined): T | undefined => (whyNot(answer) ? undefined : (answer as T | undefined));

export const recipeRead = <T extends object>(id: string) => ({
  queryKey: ['recipe', id],
  queryFn: (): Promise<RecipeAnswer<T>> => recipesApi.getById(id).then((r) => r.data as T, (error: unknown): NotGiven => {
    if (errorStatus(error) !== 404) throw error;
    return { notGiven: isHiddenForAllergens(error) ? 'allergens' : 'gone' };
  }),
  // One that is not given is asked for at each visit: an allergy may have been taken off the profile.
  staleTime: ({ state }: { state: { data?: RecipeAnswer<T> } }) => (whyNot(state.data) ? 0 : 5 * 60 * 1000),
});

/** What a page says in the recipe's place. */
export const notGivenWords = (why: NotGiven['notGiven'] | undefined): string =>
  (why === 'allergens' ? 'This recipe is hidden because it lists an allergen saved on your profile.'
    : why ? 'This recipe is no longer available.' : 'Could not load this recipe. Check your connection and try again.');
