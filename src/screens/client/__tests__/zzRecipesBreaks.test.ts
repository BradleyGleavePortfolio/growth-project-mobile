// Sent through the lane only, never committed: undoes each part of the change once and runs the tests that hold it.
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
const at = (f: string) => path.resolve(__dirname, '../../../..', f);
const [PURE, ROW, PAGE, PHONE, COPY] = ['src/lib/__tests__/recipeLibrary.test.ts', 'src/components/recipes/__tests__/RecipeRow.test.tsx', 'src/screens/client/__tests__/RecipesLibrary.test.tsx', 'src/screens/client/__tests__/RecipesLibrary.phone.test.tsx', 'src/components/__tests__/AllergySafetyPrompt.copy.test.tsx'];
const [LIB, R, S, K, A] = ['src/lib/recipeLibrary.ts', 'src/components/recipes/RecipeRow.tsx', 'src/screens/client/RecipesScreen.tsx', 'src/screens/client/kitchen/KitchenScreen.tsx', 'src/components/AllergySafetyPrompt.tsx'];
type Break = [name: string, tests: string[], edits: [file: string, from: string, to: string][]];
const BREAKS: Break[] = [
  ['0 nothing undone', [PURE, ROW, PAGE, PHONE, COPY, 'src/screens/client/__tests__/zzRecipesAttacks.test.tsx'], []],
  ['1a hours from 60 minutes on', [PURE], [[LIB, 'if (all < 90)', 'if (all < 60)']]],
  ['1b overnight not said', [PURE], [[LIB, "if (hasTag(recipe, 'overnight')) return 'Overnight';", '']]],
  ['1c fish only maybe in it draws the fish', [PURE], [[LIB, "(recipe.allergens ?? []).filter((code) => !(recipe.allergens_may_contain ?? []).includes(code))", '(recipe.allergens ?? [])']]],
  ['1d a missing number says 0', [ROW], [[R, "Number.isFinite(n) ? Math.round(n).toLocaleString('en-US') : null)", "Number.isFinite(n) ? Math.round(n).toLocaleString('en-US') : '0')"]]],
  ['1e the kcal not said by VoiceOver', [ROW], [[R, '...(kcal ? [`${kcal} kcal`] : []), allergens]', 'allergens]']]],
  ['1f the kcal at the right at large text too', [ROW, PHONE], [[R, '{big || !kcal ? null : (', '{!kcal ? null : (']]],
  ['1g the whole recipe handed over', [ROW, PAGE], [[R, 'onPress={() => onPress(recipe.id)}', 'onPress={() => onPress(recipe as never)}']]],
  ['2a the chosen chip not filled', [PAGE], [[S, '[styles.chip, chip === label && styles.chipChosen]', 'styles.chip']]],
  ['2b the chosen chip not said', [PAGE], [[S, 'accessibilityState={{ selected: chip === label }}', '']]],
  ['2c a coach\'s "High Protein" is no tag', [PURE], [[LIB, ".toLowerCase().replace(/[\\s_]+/g, '-');", ';']]],
  ['3a a recipe stands twice', [PURE], [[LIB, 'recipes.filter((recipe) => !above.has(recipe))', '[...recipes]']]],
  ['3b the same five each day', [PURE], [[LIB, '(day + k * Math.floor', '(0 + k * Math.floor']]],
  ['3c five in a row', [PURE], [[LIB, 'k * Math.floor(fit.length / FIVE)', 'k']]],
  ['3d a recipe of three hours among the five', [PURE], [[LIB, ' && (minutesOf(recipe) ?? 61) <= 60)', ')']]],
  ['3e overnight among the five', [PURE], [[LIB, " && !hasTag(recipe, 'overnight') &&", ' &&']]],
  ['3f the hour stays as it was at the start', [PAGE], [[S, '    setNow(readNow());\n', '']]],
  ['4a only the title is searched', [PURE, PAGE], [[LIB, '[recipe.title, ...(recipe.tags ?? []), ...(recipe.ingredients ?? [])]', '[recipe.title]']]],
  ['4b one of the words is enough', [PURE, PAGE], [[LIB, 'asked.every((word)', 'asked.some((word)']]],
  ['4c a new chip does not start at the top', [PAGE], [[S, 'useEffect(() => { list.current?.scrollToOffset({ offset: 0, animated: false }); }, [chip, search]);', '']]],
  ['5a the diet narrows a coach\'s recipe', [PURE, PAGE], [[LIB, '!isApps(recipe) || (', '(']]],
  ['5b the milder of two diets', [PURE], [[LIB, 'way: WAYS.find(', 'way: [...WAYS].reverse().find(']]],
  ['5c kosher without the shellfish', [PURE], [[LIB, "  { food: 'shellfish', names: ['Kosher only'], holds: (recipe: LibraryRecipe) => (recipe.allergens ?? []).includes('shellfish') },\n", '']]],
  ['5d "Show all" does nothing', [PAGE], [[S, 'const fit = words && !everything ?', 'const fit = words ?']]],
  ['5e a saved recipe narrowed', [PAGE], [[S, '!showingSaved && holdsLibrary(read)', 'holdsLibrary(read)']]],
  ['6a the question to one who answered', [PAGE], [[S, "allergenGuide.rule === 'on' && currentUser && !foodAnswered(profile) ?", "allergenGuide.rule === 'on' && currentUser ?"]]],
  ['6b the question while the server hides nothing', [PAGE], [[S, "allergenGuide.rule === 'on' && currentUser && !foodAnswered", 'currentUser && !foodAnswered']]],
  ['6c the sheet by itself for one who answered at sign-up', [PAGE], [[S, 'if (!currentUser || foodAnswered(currentUser.profile)) return;', 'if (!currentUser || (currentUser.profile as { diet_restrictions?: unknown } | undefined)?.diet_restrictions) return;']]],
  ['6d the list not read again on coming back', [PAGE], [[S, "    void queryClient.invalidateQueries({ queryKey: ['recipes'] });\n  }, { foreground: true });", '  }, { foreground: true });']]],
  ['7a the old sentence', [COPY], [[A, 'narrow the TGP recipes to yours', 'are saved but do not hide recipes']]],
  ['7b the answer not kept on the phone', [PAGE], [[S, 'await patchUserCache({ profile: { diet_restrictions: restrictions } });', '']]],
  ['7c a failed save says nothing', [PAGE], [[S, 'if (held()) setSaveFailed(true);', '']]],
  ['8a the diet not named as the reason', [PAGE], [[S, ') : nothingFits && diet ? (', ') : false && diet ? (']]],
  ['8b the line stands twice', [PAGE], [[S, '{!diet || nothingFits ? null', '{!diet ? null']]],
  ['8c a failed read takes the list away', [PAGE], [[S, 'data={rows}', 'data={isError ? [] : rows}']]],
  ['8d empty before the read has ended', [PAGE], [[S, 'isLoading || (data === undefined && !isError) ? (', 'false ? (']]],
  ['8e "Show all" below the fold on a low phone', [PHONE], [[S, 'low && styles.emptyLow', 'undefined']]],
  ['10 the Kitchen counts what is left out', [PAGE], [[K, 'forDiet(recipes.data, dietOf(profile))', 'recipes.data']]],
  ['11 a line of a diet that narrows nothing', [PAGE], [[S, '!showingSaved && holdsLibrary(read) ?', '!showingSaved ?']]],
  ['L the line over the list lower than 44', [PHONE], [[S, 'lineButton: { minHeight: 44,', 'lineButton: { minHeight: 24,']]],
];
jest.setTimeout(1_400_000);
const ONLY = ['0 nothing', 'L the', '8e'];
it('each part undone once', () => {
  for (const [name, tests, edits] of BREAKS) {
    if (!ONLY.some((o) => name.startsWith(o))) continue;
    const kept = new Map(edits.map(([f]) => [f, fs.readFileSync(at(f), 'utf8')]));
    let missed = '';
    for (const [f, from, to] of edits) {
      const now = fs.readFileSync(at(f), 'utf8');
      if (now.split(from).length !== 2) { missed = `${f}: ${now.split(from).length - 1} places`; break; }
      fs.writeFileSync(at(f), now.replace(from, () => to));
    }
    const said: string[] = [];
    if (!missed) {
      const out = at(`.breaks-${process.pid}.json`);
      try { execFileSync('npx', ['jest', '--ci', '--json', `--outputFile=${out}`, ...tests], { cwd: at('.'), stdio: 'ignore', env: { ...process.env, JEST_WORKER_ID: undefined as never } }); } catch { /* red is what is asked for */ }
      const got = JSON.parse(fs.readFileSync(out, 'utf8')) as { numPassedTests: number; testResults: { message: string; assertionResults: { status: string; fullName: string }[] }[] };
      const red = got.testResults.flatMap((r) => r.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName));
      said.push(`BREAK ${name}: ${red.length} red, ${got.numPassedTests} green`, ...red.slice(0, 5).map((r) => `    BREAK> ${r}`), ...(red.length ? [] : [`    BREAK> NOTHING RED ${got.testResults.map((r) => r.message.slice(0, 200).replace(/\n/g, ' ')).join(' ')}`]));
      fs.unlinkSync(out);
    } else said.push(`BREAK ${name}: NOT APPLIED ${missed}`);
    for (const [f, was] of kept) fs.writeFileSync(at(f), was);
    process.stdout.write(`\n${said.join('\n')}\n`);
  }
});
