import { readIngredientLine } from './loIngredientLine';
import { groceryOf as mainGrocery } from './loMainRecipePage';
import { groceryOf, ingredientRows, ingredientsTitle, numbersOf, pageTime, servingsWords, sourceWords, type PageRecipe } from '../recipePage';
import { writeFileSync } from 'fs';
const lib = require('./loLibrary.json') as any[];
const of = (r: any): PageRecipe => ({ ...r, id: r.library_key, allergens: [...r.contains, ...r.may_contain], allergens_may_contain: r.may_contain, allergens_declared: true, ingredient_lines: r.ingredients.map(readIngredientLine) });
const bare = (s: string) => s.toLowerCase().replace(/[(),]/g, ' ').replace(/\s+/g, ' ').trim().split(' ').sort().join(' ');
const out: string[] = [];
afterAll(() => writeFileSync(process.env.LO_OUT + '/data.txt', out.join('\n')));
it('every word of each of the lines of the 92 stands in its row, once', () => {
  let n = 0, whole = 0; const lost: string[] = [];
  for (const r of lib) {
    const recipe = of(r); const rows = ingredientRows(recipe);
    expect(rows).toHaveLength(r.ingredients.length);
    rows.forEach((row, i) => {
      n++; if (!row.amount) { whole++; out.push(`WHOLE ${row.name}`); }
      const said = bare([row.name, row.amount, row.note, row.grams].filter(Boolean).join(' '));
      if (said !== bare(r.ingredients[i])) lost.push(`${r.title}: "${r.ingredients[i]}" -> "${[row.name, row.amount, row.note, row.grams].join('|')}"`);
      out.push(`ROW ${[row.name, row.amount, row.grams, row.note].filter(Boolean).join(', ')}`);
    });
    expect(groceryOf(recipe)).toEqual(mainGrocery(recipe as any));
    out.push(`META ${r.title} | ${pageTime(recipe)} | ${servingsWords(r.servings)} | ${ingredientsTitle(recipe)} | ${numbersOf(recipe).map((x) => x.join(' ')).join(', ')} | ${sourceWords(recipe)}`);
  }
  out.push(`N ${n} whole ${whole} lost ${lost.length}`, ...lost);
  expect(lost).toEqual([]);
});
it('odd lines of a coach', () => {
  const odd = ['Salt, to taste', 'salt and pepper to taste', '1-2 cloves garlic', '1 to 2 cups rice', '½ cup oats', '1½ cups oats', '1 ½ cups oats', '2 1/2 cups milk', '1/2 onion', '200g chicken breast', '1,5 l water', '1 cup milk or almond milk', '1 cup peanut butter, or almond butter if allergic', '2 cups flour (240 g) sifted (not packed)', '1 can (400 g) tomatoes', '1 pinch of salt', '3 eggs', '1 cup   rice  (190 g),  rinsed', '- 1 cup rice', '1. Rice', 'For the sauce:', '2 x 400g cans beans', '1 cup, heaped, oats', '1 cup (240 g)', 'Juice of 1 lemon', '1 cup / 240 ml milk', '2 (6 oz) salmon fillets', '1 tbsp. olive oil', '0 g sugar', '1 cup oats (gluten free)', '1 cup oats (80 g, gluten free)', '1 packet stevia, optional (contains dairy)', 'éclair', '500 ml', '1 lb', '12 oz', '1 cup oats (80.5 g)', '1/2 cup low-fat milk (1%)', '4 cups water, divided', '1 scoop whey protein (30 g) or soy protein', '1 egg (50 g)/1 egg white', 'x'.repeat(300), '1 cup ' + 'very long words '.repeat(20)];
  const recipe = { id: 'c', title: 't', ingredients: odd, instructions: [], ingredient_lines: odd.map(readIngredientLine) } as any;
  ingredientRows(recipe).forEach((row, i) => out.push(`ODD "${odd[i].slice(0, 70)}" -> name="${row.name.slice(0, 70)}" amount="${row.amount ?? ''}" grams="${row.grams ?? ''}" note="${row.note ?? ''}"${bare([row.name, row.amount, row.note, row.grams].filter(Boolean).join(' ')) === bare(odd[i]) ? '' : '   <<< DIFFERS'}`));
  expect(groceryOf(recipe)).toEqual(mainGrocery(recipe));
  for (const t of [[0, 0], [30, 59], [30, 60], [0, 120], [1000, 2000], [null, 5], [undefined, undefined], [-5, 0]] as any[]) for (const tags of [[], ['Overnight'], null]) out.push(`TIME ${JSON.stringify(t)} ${JSON.stringify(tags)} -> "${pageTime({ prep_time_min: t[0], cook_time_min: t[1], tags } as any)}"`);
});
