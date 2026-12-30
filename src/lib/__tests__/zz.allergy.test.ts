import * as fs from 'fs';
import { listedAllergens } from '../recipeAllergens';
import { withWords as now, type LibraryRecipe } from '../recipeLibrary';
import { withWords as old } from '../zzOldLibrary';
const D = process.env.D!;
const all = JSON.parse(fs.readFileSync(`${D}/lib108.json`, 'utf8')) as (Record<string, unknown> & { title: string; library_key: string; contains: string[]; may_contain: string[]; tags: string[]; ingredients: string[] })[];
const lib: LibraryRecipe[] = all.map((r) => ({ ...r, id: r.library_key, allergens: ['peanuts', 'tree_nuts', 'dairy', 'eggs', 'fish', 'shellfish', 'soy', 'sesame', 'gluten'].filter((c) => [...r.contains, ...r.may_contain].includes(c)), allergens_may_contain: r.may_contain, allergens_declared: true }));
const FOODS: [string, RegExp][] = [['peanuts', /peanuts/], ['peanut', /peanuts/], ['nuts', /nuts/], ['nut', /nuts/], ['tree nut', /tree nuts/], ['eggs', /eggs/], ['egg', /eggs/], ['fish', /fish/], ['shellfish', /shellfish/], ['soy', /soy/], ['sesame', /sesame/], ['milk', /dairy/], ['dairy', /dairy/], ['gluten', /gluten/], ['wheat', /gluten/], ['pork', /has-pork/], ['beef', /has-beef/]];
const WAYS = ['%s free', 'no %s', 'without %s', 'free of %s', 'free from %s', '%s-free', '%sfree', 'non %s', 'non-%s', 'w/o %s', '%s free dinner', 'chicken no %s', 'dinner without %s', '%s allergy', 'allergic to %s', 'avoid %s', 'not %s', '%sless', 'easy %s free', 'healthy no %s', 'low %s', 'zero %s', 'minus %s', 'skip %s', 'no %s recipes', '%s free recipes', 'no dairy %s', 'protein no %s', 'hold the %s', 'exclude %s', 'except %s', 'leave out %s', '%s intolerance', '%s intolerant', '%s frei', 'anti %s', 'n %s', 'no %s n eggs', '%s n dairy free', 'crockpot no %s'];
const slips = (t: string) => { const o = new Set<string>([t]); for (let i = 0; i < t.length; i += 1) { o.add(t.slice(0, i) + t.slice(i + 1)); o.add(t.slice(0, i + 1) + t.slice(i)); if (i + 1 < t.length) o.add(t.slice(0, i) + t[i + 1] + t[i] + t.slice(i + 2)); for (const c of 'erno') o.add(t.slice(0, i) + c + t.slice(i + 1)); } return [...o]; };
it('allergy', () => {
  const out: string[] = []; const every: string[] = []; let n = 0, plainBad = 0;
  for (const way of WAYS) for (const [food, listed] of FOODS) for (const typed of slips(way.replace('%s', food))) {
    n += 1;
    const bad = now(lib, typed).filter((r) => listed.test([...listedAllergens(r), ...(r.tags ?? [])].join(' ').replace(/dairy-free|gluten-free/g, '')));
    if (bad.length === 0) continue;
    const before = new Set(old(lib, typed).map((r) => r.id));
    const fresh = bad.filter((r) => !before.has(r.id));
    plainBad += 1; every.push(`[${typed}] from [${way.replace('%s', food)}] ${bad.length}, before ${before.size}: ${bad.slice(0, 2).map((r) => r.title).join('; ')}`);
    if (fresh.length > 0) out.push(`[${typed}] from [${way.replace('%s', food)}] new ${fresh.length}, listed before ${before.size}: ${fresh.slice(0, 2).map((r) => r.title).join('; ')}`);
  }
  fs.writeFileSync(`${process.env.OUT!}.all.txt`, every.join('\n'));
  fs.writeFileSync(process.env.OUT!, `${n} searches, ${plainBad} show a dish with the food (a plain search for it), ${out.length} of them more than before\n${out.join('\n')}\n`);
}, 1500000);
