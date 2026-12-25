// Sent through the lane only, never committed: undoes each part of the change once and runs the tests that hold it.
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
const at = (f: string) => path.resolve(__dirname, '../../../..', f);
const [PURE, ROW, PAGE, PHONE, COPY] = ['src/lib/__tests__/recipeLibrary.test.ts', 'src/components/recipes/__tests__/RecipeRow.test.tsx', 'src/screens/client/__tests__/RecipesLibrary.test.tsx', 'src/screens/client/__tests__/RecipesLibrary.phone.test.tsx', 'src/components/__tests__/AllergySafetyPrompt.copy.test.tsx'];
const [LO, LS] = ['src/screens/client/__tests__/RecipesAllergyLine.LO1267.btest.test.tsx', 'src/lib/__tests__/recipeSearch.free.LS1267.test.ts'];
const [LIB, R, S, K, A] = ['src/lib/recipeLibrary.ts', 'src/components/recipes/RecipeRow.tsx', 'src/screens/client/RecipesScreen.tsx', 'src/screens/client/kitchen/KitchenScreen.tsx', 'src/components/AllergySafetyPrompt.tsx'];
type Break = [name: string, tests: string[], edits: [file: string, from: string, to: string][]];
const BREAKS: Break[] = [
  ['0 nothing undone', [PURE, PAGE, COPY, LO, LS], []],
  ['1a the page shows what the line names', [PAGE, LO], [[S, "withoutListed(Array.isArray(data) ? data : [], hidden ? hidden.split('|') : [], me)", '(Array.isArray(data) ? data : [])']]],
  ['1b the own recipe goes too', [PURE, PAGE], [[LIB, ' || (me !== undefined && recipe.created_by_id === me)', '']]],
  ['1c nobody known counts as the author', [PURE], [[LIB, 'me !== undefined && recipe', 'recipe']]],
  ['1d the codes are not turned into the names of the line', [PURE], [[LIB, 'allergenName(String(code))', 'String(code)']]],
  ['2a no ask is read at all', [PURE, LS], [[LIB, 'const asked = line.replace(AWAY,', 'const asked = line.replace(/$^/,']]],
  ['2b "x free" is not read', [PURE, LS], [[LIB, '(?:free|less)`', '(?:less)`']]],
  ['2c "no x" is not read', [PURE], [[LIB, '`(?:no|without|free of', '`(?:without|free of']]],
  ['2d "without x" is not read', [PURE], [[LIB, '`(?:no|without|free of', '`(?:no|free of']]],
  ['2e "free of x" is not read', [PURE], [[LIB, '|free of|', '|']]],
  ['2f "free from x" is not read', [PURE], [[LIB, '|free from|', '|']]],
  ['2g "non x" is not read', [PURE], [[LIB, '|non(?= ${ALLERGEN})', '']]],
  ['2h "x less" is not read', [PURE], [[LIB, '(?:free|less)`', '(?:free)`']]],
  ['2i the tag is not asked for, the food is dropped', [PURE, LS], [[LIB, 'tags.every((tag) => own.includes(tag))', 'true']]],
  ['2j "x-free" is not read', [PURE], [[LIB, ".replace(/-free\\b/g, ' free')", '']]],
  ['2k "no-x" and "non-x" are not read', [PURE], [[LIB, ".replace(/(^|\\s)(no|non)-/g, '$1$2 ')", '']]],
  ['2l a comma is a letter', [PURE], [[LIB, ".replace(/[,;]/g, ' ')", '']]],
  ['2m double spaces', [PURE], [[LIB, ".replace(/\\s+/g, ' ').trim();\n  const asked", ".trim();\n  const asked"]]],
  ['2n "egg and dairy free" asks for dairy alone', [PURE], [[LIB, '(?:${FOOD} ${AND} |${ALLERGEN} )*${FOOD})', '(?:${ALLERGEN} )*${FOOD})']]],
  ['2o "egg dairy free" asks for dairy alone', [PURE], [[LIB, '(?:${FOOD} ${AND} |${ALLERGEN} )*${FOOD})', '(?:${FOOD} ${AND} )*${FOOD})']]],
  ['2p "no dairy or eggs" asks for dairy alone', [PURE], [[LIB, '(?: ${AND} ${FOOD}| ${ALLERGEN})*', '(?: ${ALLERGEN})*']]],
  ['2q "no dairy, eggs" asks for dairy alone', [PURE], [[LIB, '(?: ${AND} ${FOOD}| ${ALLERGEN})*', '(?: ${AND} ${FOOD})*']]],
  ['2r "no" and "free" are foods', [PURE], [[LIB, '(?!(?:free|less|no|without)(?= |$))', '']]],
  ['2s the "and" after an ask is a word to find', [PURE], [[LIB, '(?: ${AND}(?= ))?(?= |$)', '(?= |$)']]],
  ['2t a name with the phrase does not count', [PURE], [[LIB, ' || spaced(recipe.title).includes(phrase)', '']]],
  ['2u part of a word is a phrase', [PURE], [[LIB, 'includes(phrase))', 'includes(phrase.trim()))']]],
  ['3a None is an empty list again', [COPY, PAGE], [[A, 'await onSubmit(selected);', "await onSubmit(selected.includes('None') ? [] : selected);"]]],
  ['4a the choices alone are sent', [PAGE], [[S, 'const saved = row.dietary_restrictions ?? [];', 'const saved: string[] = [];']]],
  ['4b None clears what the sheet has not shown', [PAGE], [[S, "others ? picked.filter((word) => word !== 'None') : picked", 'picked']]],
  ['4c sent without an answer to the read', [PAGE], [[S, "if (!row) throw new Error('saved restrictions unknown');\n        const saved = row.dietary_restrictions ?? [];", 'const saved = row?.dietary_restrictions ?? [];']]],
  ['4d sent though signed out during the read', [PAGE], [[S, "readServerProfile(who?.id);\n        if (!held()) return;\n", "readServerProfile(who?.id);\n"]]],
  ['5a "Couldn\'t save" stays over the answer', [PAGE], [[S, '{saveFailed && !foodAnswered(profile) ? (', '{saveFailed ? (']]],
  ['5b "Couldn\'t save" stays after "Set this up later"', [PAGE], [[S, "    setSaveFailed(false);\n    track('allergy_prompt_deferred');", "    track('allergy_prompt_deferred');"]]],
  ['6a the words of the chips are not known', [PURE], [[LIB, '...(recipe.ingredients ?? []), ...chips]', '...(recipe.ingredients ?? [])]']]],
];
jest.setTimeout(1_400_000);
it('each part undone once', () => {
  for (const [name, tests, edits] of BREAKS) {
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
