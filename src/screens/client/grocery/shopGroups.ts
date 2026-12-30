/**
 * GROCERY-PAGE-M: where a food stands in the shop. A table and no guess: it holds the 247 foods of the 108 recipes and five of the
 * next ones, by their whole name, and nothing else (lines.test.ts reads all 108 against it). A food that is not here stands under
 * "Other". A new recipe with a new food needs a line here; the server sends no group.
 */

/** One food under its name for one and for many: "egg" and "eggs", "potato" and "potatoes". No other names are put together. */
export function nameKey(name: string): string {
  const key = name.trim().toLowerCase().replace(/\s+/g, ' ');
  if (/(?:o|x|ch|sh|ss)es$/.test(key)) return key.slice(0, -2);
  return /[^s]s$/.test(key) ? key.slice(0, -1) : key;
}

const foods = (names: string) => names.replace(/\s+/g, ' ').trim().split('; ');

export const SHOP_GROUPS = {
  'Vegetables and fruit': foods(`
    apple; arugula or salad greens; asparagus; avocado; avocados; baby carrots; banana; bananas; bell pepper; bell peppers; broccoli
    florets; broccoli stalk; carrot; carrots; cauliflower; cauliflower rice; celery; cherry tomatoes; coleslaw mix; cucumber; cucumbers;
    extra-firm tofu; fresh chives; fresh cilantro; fresh fruit; fresh ginger; fresh mint; fresh or thawed berries; fresh parsley; fresh
    spinach; frozen berries; frozen blueberries; frozen carrot, onion and celery mix; frozen chopped spinach; frozen cut green beans; frozen
    diced potatoes; frozen edamame in the pod; frozen mango or other fruit; frozen mixed vegetables; frozen peas; frozen peppers and onions;
    frozen stir-fry vegetables; frozen strawberries; garlic; jalapeno; lemon; lemon juice; lemon zest; lime; lime juice; mango; mixed fresh
    vegetables; mixed vegetables; mushrooms; napa cabbage; onion; pineapple; potato; potatoes; red grapes; ripe mango; romaine lettuce;
    salad greens; scallions; shelled edamame; shredded cabbage; soft tofu; stir-fry vegetables; sweet potato; tomato; tomatoes; yellow
    squash; zucchini`),
  'Meat and fish': foods(`
    beef top sirloin steak; boneless pork chops; boneless pork shoulder; chicken breast; chicken tenders; chicken wings; cooked chicken
    breast; cooked Italian chicken sausage; deli ham; deli turkey; lean ground beef; lean ground chicken; lean ground turkey; lean lamb;
    pepperoni; pork tenderloin; salmon fillet; salmon fillets; shrimp; turkey breakfast sausage; white fish fillets`),
  'Dairy and eggs': foods(`
    cheddar; cottage cheese; crumbled feta; egg; egg yolk; eggs; grated Parmesan; lowfat milk; part-skim ricotta; plain nonfat Greek yogurt;
    plain reduced-fat Greek yogurt; reduced-fat cream cheese; reduced-fat milk; shredded cheddar; shredded mozzarella; shredded reduced-fat
    cheddar; unsalted butter; unsweetened soy milk; vanilla nonfat Greek yogurt`),
  'Dry goods': foods(`
    all-purpose flour; almonds; anchovy-free Italian dressing; baking powder; baking soda; balsamic vinegar; barbecue sauce; black beans;
    brown sugar; canned black beans; canned peaches in juice; canned white beans; canola oil; capers; chia seeds; chicken breast in water;
    chickpeas; coconut milk; cooked brown rice; cooked salmon; cooking spray; corn; corn tortillas; cornstarch; couscous; crushed pineapple
    in juice; crushed tomatoes; diced green chiles; diced tomatoes; diced tomatoes with green chiles; Dijon mustard; dill pickles; dried
    cranberries; dry onion soup mix; egg noodles; fat-free evaporated milk; fettuccine; granola; green or brown lentils; ground flaxseed;
    hemp hearts; honey; hot sauce; instant brown rice; ketchup; kidney beans; lasagna noodles; lentils; light tuna in water; low-sodium beef
    broth; low-sodium chicken broth; low-sodium vegetable broth; macaroni; maple syrup; mayonnaise; mixed beans; mustard; nonfat dry milk
    powder; nutritional yeast; olive oil; olive oil mayonnaise; panko breadcrumbs; pasta; peanut butter; pinto beans; pitted kalamata
    olives; pumpkin puree; quick-cooking brown rice; quinoa; raisins; red enchilada sauce; red lentils; red wine vinegar; reduced-sodium
    beef broth; reduced-sodium soy sauce; rice vinegar; rolled oats; salmon in water; salsa; seaweed snack; semisweet chocolate chips;
    sliced carrots; sliced water chestnuts; smooth peanut butter; spaghetti; spinach or collard greens; sriracha; sugar; sweet and sour
    sauce; sweet pickle relish; tahini; toasted sesame oil; tomato paste; tomato sauce; tuna in water; unsweetened cocoa powder; walnuts;
    white beans; white vinegar; whole almonds; whole grain bread; whole grain pasta; whole wheat English muffin; whole wheat flour; whole
    wheat hamburger buns; whole wheat pita; whole wheat pitas; whole wheat tortilla; whole wheat tortillas; Worcestershire sauce`),
  'Spices': foods(`
    black pepper; cayenne; chili powder; curry powder; dried basil; dried dill; dried oregano; dried rosemary; dried sage; dried thyme;
    fajita seasoning; fennel seed; garam masala; garlic powder; ground cinnamon; ground coriander; ground cumin; ground ginger; ground
    turmeric; Italian seasoning; onion powder; paprika; ranch seasoning mix; red pepper flakes; salt; salt-free taco seasoning; sesame
    seeds; taco seasoning; vanilla extract`),
} as const;
/** Sold by the piece: one of them is "1". One of any other food, with no unit, is a line that had no amount ("Olive oil"). */
export const BY_THE_PIECE: ReadonlySet<string> = new Set(foods(`
    apple; avocado; banana; bell pepper; carrot; corn tortilla; cucumber; egg; egg yolk; jalapeno; lemon; lime; mango; onion; pineapple; potato;
    salmon fillet; scallion; sweet potato; tomato; white fish fillet; whole wheat english muffin; whole wheat pita; whole wheat tortilla;
    yellow squash; zucchini`));
export type ShopGroup = keyof typeof SHOP_GROUPS | 'Other';

const GROUP_OF = new Map((Object.keys(SHOP_GROUPS) as (keyof typeof SHOP_GROUPS)[]).flatMap((group) => SHOP_GROUPS[group].map((food) => [nameKey(food), group] as const)));

export const groupOf = (food: string): ShopGroup => GROUP_OF.get(nameKey(food)) ?? 'Other';
