/**
 * Two things about recipes (STORE-ROWS-M and COACH-FIRST-DAY-M, owner #203-E221; RECIPES-ON-M). Constants, not switches: no env value
 * reads them, and the routes and pages stay either way.
 *
 * RECIPES_READY: a client has recipes to open, the app's own library, which the server sends to every account. The foot of the Food day
 * and the Kitchen have a row to Recipes and one to the Prep guide (RECIPES-FOOD-M). Until the library is loaded both pages say that there are no recipes yet.
 */
export const RECIPES_READY: boolean = true;
/** Nobody can write a recipe in the app yet, so a coach has none to link: no block about recipes on a meal that has none. */
export const RECIPES_CAN_BE_WRITTEN: boolean = false;
