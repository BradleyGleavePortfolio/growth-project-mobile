import React from 'react';
import { AccessibilityInfo, Dimensions } from 'react-native';
import { render, screen, cleanup } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { writeFileSync, appendFileSync } from 'fs';
import { allAnswered } from '../../../testSupport/answers';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import { readIngredientLine } from './loIngredientLine';
const lib = require('./loLibrary.json') as any[];
const of = (r: any) => ({ ...r, id: 'r1', isSaved: false, image_url: null, allergens: [...r.contains, ...r.may_contain], allergens_may_contain: r.may_contain, allergens_declared: true, ingredient_lines: r.ingredients.map(readIngredientLine) });
let mockNow: any;
jest.mock('../../../services/api', () => ({ __esModule: true, default: {}, recipesApi: { getById: async () => ({ data: mockNow }) }, listsApi: {}, foodApi: {}, logApi: {} }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ goBack: () => undefined }), useRoute: () => ({ params: { recipeId: 'r1' } }), useFocusEffect: () => undefined, useIsFocused: () => true }));
import RecipeDetailScreen from '../RecipeDetailScreen';
const OUT = process.env.LO_OUT + '/layout.txt';
writeFileSync(OUT, '');
type Size = [number, number, number, number, number];
const end = (p: Placed) => p.y + p.height;
const words = (p: Placed): string => { const own = (part: Part): string => (part.children ?? []).map((c) => (typeof c === 'string' ? c : own(c))).join(''); return own(p.part); };
async function look(r: any, [width, height, top, bottom, fontScale]: Size) {
  mockNow = r;
  const window = { width, height, scale: 3, fontScale };
  Dimensions.set({ window, screen: window });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  await render(<SafeAreaProvider initialMetrics={{ insets: { top, bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}><QueryClientProvider client={client}><RecipeDetailScreen /></QueryClientProvider></SafeAreaProvider>);
  await screen.findByTestId('recipe-foot'); await allAnswered(client);
  const all = onPhone([screen.toJSON()].flat() as unknown as Part[], { width, height: height - 64 - bottom, fontScale });
  const foot = all.find((p) => p.part.props.testID === 'recipe-foot')!;
  const texts = all.filter((p) => p.part.type === 'Text' && [...words(p)].length > 1);
  const label = texts.find((p) => words(p) === 'Brands differ. Read the labels before you cook.')!;
  const said = texts[texts.indexOf(label) - 1];
  const tops = new Set(texts.filter((p) => ['kcal', 'Protein', 'Carbs', 'Fat', 'Fiber'].includes(words(p))).map((p) => Math.round(p.y)));
  const bad = texts.filter((p) => p.x + p.width > width - 23.5 || p.x < 23.5).map(words);
  const res = { said: words(said), sentence: Math.round(foot.y - end(said)), brands: Math.round(foot.y - end(label)), numberRows: tops.size, bad, footEnd: Math.round(height - 64 - bottom - end(foot)) };
  await cleanup(); client.clear();
  return res;
}
const line = (s: string) => appendFileSync(OUT, s + '\n');
const NAMES: any = { peanuts: 'peanuts', tree_nuts: 'tree nuts', dairy: 'dairy', eggs: 'eggs', fish: 'fish', shellfish: 'shellfish', soy: 'soy', sesame: 'sesame', gluten: 'gluten' };
const list = (a: string[]) => { const n = Object.keys(NAMES).filter((k) => a.includes(k)).map((k) => NAMES[k]); return n.length < 2 ? n[0] : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`; };
const expected = (r: any) => [r.contains.length ? `Contains ${list(r.contains)}.` : '', r.may_contain.length ? `May contain ${list(r.may_contain)}.` : ''].filter(Boolean).join(' ') || 'Lists none of the 9 common allergens.';
jest.setTimeout(900000);
const LONGEST = { ...of(lib.find((r) => r.title === 'Rosemary Tuna Sandwich')), title: 'White Fish with Cucumber and Capers', description: 'Crisp under the broiler, cauliflower hidden inside.', calories: 511, protein: 35.9, carbs: 43.4, fat: 22.4, fiber: 10 };
it('all 92 at the sizes of the order', async () => {
  for (const size of [[360, 780, 28, 24, 1], [360, 780, 28, 24, 1.3], [390, 844, 47, 34, 1], [390, 844, 47, 34, 1.3], [412, 915, 28, 24, 1], [412, 915, 28, 24, 1.3], [375, 667, 20, 0, 1], [375, 667, 20, 0, 1.3]] as Size[]) {
    let min = 1e9, who = '', under = 0, wrap: string[] = [], wrong = 0, bad = 0;
    for (const r of lib) { const x = await look(of(r), size); if (x.said !== expected(r)) { wrong++; line(`WRONG ${r.title}: ${x.said} / ${expected(r)}`); } if (x.brands < min) { min = x.brands; who = r.title; } if (x.sentence < 0) under++; if (x.numberRows > 1) wrap.push(r.title); bad += x.bad.length; if (x.bad.length) line(`BAD ${r.title} ${x.bad.join('|')}`); }
    line(`ALL92 ${size.join(' ')}: least room under the brands line ${min} (${who}); sentence under the foot ${under}; numbers on two lines ${wrap.length} ${wrap.slice(0, 5).join('; ')}; wrong ${wrong}; past the edge ${bad}`);
  }
});
it('the longest and a coach at more phones', async () => {
  const coach = { ...LONGEST, library_key: null, source_name: null, fiber: null, allergens_may_contain: undefined, title: 'High Protein Sheet Pan Chicken with Roasted Vegetables and Feta', allergens: ['peanuts', 'tree_nuts', 'dairy', 'eggs', 'fish', 'shellfish', 'soy', 'sesame', 'gluten'], description: 'My favorite dinner after a heavy leg day. Prep the vegetables the night before, keep the chicken in the fridge, and it is on the table in under an hour. Works as lunch for the next two days as well.' };
  const undeclared = { ...coach, allergens: [], allergens_declared: false };
  for (const size of [[360, 640, 24, 0, 1], [360, 712, 24, 0, 1], [360, 740, 24, 48, 1], [360, 740, 24, 24, 1], [360, 760, 28, 48, 1], [360, 780, 28, 48, 1], [360, 780, 28, 48, 1.1], [360, 780, 28, 48, 1.15], [360, 800, 28, 48, 1], [360, 800, 28, 48, 1.15], [375, 812, 50, 34, 1], [375, 812, 50, 34, 1.12], [390, 844, 47, 34, 1.12], [393, 852, 59, 34, 1], [393, 852, 59, 34, 1.12], [412, 915, 28, 48, 1], [412, 915, 28, 48, 1.15], [320, 693, 40, 28, 1], [320, 693, 40, 28, 1.3], [360, 740, 24, 48, 1.3], [360, 780, 28, 48, 1.3], [360, 780, 28, 48, 2], [390, 844, 47, 34, 2], [412, 915, 28, 48, 2]] as Size[]) {
    const [a, b, c] = [await look(LONGEST, size), await look(coach, size), await look(undeclared, size)];
    line(`MORE ${size.join(' ')}: longest ${a.sentence}/${a.brands} rows ${a.numberRows}; coach ${b.sentence}/${b.brands} rows ${b.numberRows}; undeclared ${c.sentence}/${c.brands} "${c.said}"; edge ${[a, b, c].map((x) => x.bad.length).join(',')} foot ${a.footEnd}`);
  }
});
