/**
 * Whether recipes are ready to offer (STORE-ROWS-M, owner #203-E221).
 *
 * false: nobody can write a recipe in the app, so Recipes and the Prep guide
 * would be empty for everybody, and You and the Kitchen show no row to them.
 * true brings the four rows back at their old places. It turns true in the
 * change that lets a person write a recipe (RECIPES-*). A constant, not a
 * switch: no env value reads it. The navigator registers Recipes, a recipe's
 * page and the Prep guide only while it is true (HIDDEN-OUT-M): a store build
 * holds no page that nothing opens.
 */
export const RECIPES_READY: boolean = false;
