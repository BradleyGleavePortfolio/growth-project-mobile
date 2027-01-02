/**
 * FAST-FOOD-M (owner #DYN-E125): what was eaten in one sentence, "2 large eggs, 1 slice turkey bacon": the amount the client
 * saved, then the food. "serving" becomes the food's own word where its serving is one of something ("1 slice (16g)").
 */
import type { RecordedFoodEntry } from '../../api/coachFoodReviewApi';

const OWN_WORD = /^1 (fl oz|extra large|[a-z]{2,})\b/i;
const NO_PLURAL = /^(g|kg|mg|ml|l|oz|fl oz|lb|tbsp|tsp|extra large|small|medium|large|jumbo|whole|half|each|ct)$|[^s]s$/;
/** Written large in the middle of a sentence too. */
const ALWAYS_LARGE = /^(American|Asian|Belgian|Brazil|Brussels|Caesar|Canadian|Chinese|Cobb|Dijon|Dutch|English|French|German|Greek|Hawaiian|Indian|Irish|Italian|Japanese|Korean|Mediterranean|Mexican|Polish|Spanish|Swiss|Thai|Turkish)\b/;

const many = (word: string) => {
  if (NO_PLURAL.test(word)) return word;
  if (/(s|x|z|ch|sh)$/.test(word)) return `${word}es`;
  return /[^aeiou]y$/.test(word) ? `${word.slice(0, -1)}ies` : `${word}s`;
};

function foodWords({ original_quantity: quantity, original_unit: unit, food_item: food }: RecordedFoodEntry): string {
  if (quantity == null) return food.name;
  const saved = (unit ?? 'serving').trim();
  const word = (saved === 'serving' ? OWN_WORD.exec(food.serving_description ?? '')?.[1].toLowerCase() : null) ?? saved;
  const amount = `${Math.round(quantity * 100) / 100}\u00A0${quantity > 1 ? many(word) : word}`;
  // "1 egg" of the food "Eggs": said once.
  if ([word, many(word)].includes(food.name.toLowerCase())) return amount;
  const small = !food.brand_or_restaurant && /^[A-Z][a-z][^A-Z]*$/.test(food.name) && !ALWAYS_LARGE.test(food.name);
  return `${amount} ${small ? food.name[0].toLowerCase() + food.name.slice(1) : food.name}`;
}

/** The foods of a meal, or one of them. A name with commas of its own ("Egg, whole, raw") is parted from the next by a semicolon. */
export const eatenWords = (foods: RecordedFoodEntry[]): string =>
  foods.map(foodWords).join(foods.some((f) => f.food_item.name.includes(',')) ? '; ' : ', ');
