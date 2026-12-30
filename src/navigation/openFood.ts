/**
 * RECIPES-FOOD-M: Food is a stack of its own (FoodDay, then Recipes, the Kitchen and what they open). What opens Food from
 * outside, or the day from a page in Food, leads to the day itself, as it did when the tab was that one page: a page left
 * open over it would hide what was asked for (Home's Water tile, "Log food"). A tap on the tab opens it as it was left.
 */
export function openFood(navigation: { navigate: (tab: string, to?: object) => void }): void {
  navigation.navigate('Log', { screen: 'FoodDay', pop: true });
}
