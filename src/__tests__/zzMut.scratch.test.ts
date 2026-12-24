/** Scratch: each part of the change undone alone, and the tests that go red. Never committed. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync, writeSync } from 'fs';

const T = 'src/utils/log/types.ts', H = 'src/hooks/useFoodBrowse.ts', L = 'src/screens/client/LogScreen.tsx', V = 'src/components/log/FoodSearchView.tsx', M2 = 'src/components/log/FoodSearchModal.tsx';
const Q = 'src/utils/log/__tests__/quickLog.test.ts', W = 'src/screens/client/__tests__/LogScreen.foodPagesWeekOne.test.tsx';
const R = 'src/components/log/__tests__/FoodSearchView.reach.test.tsx', S = 'src/components/log/__tests__/SavedMealsTab.kitchenDoor.test.tsx';
const ONLY: Record<string, string> = {
  [W]: 'the food just logged stands|asks for no keyboard in the next one|an empty list shows the small spinner',
  [S]: 'the block over the rows scrolls', [R]: '360 by 640', [Q]: 'typedServings',
};
const M: [string, string, string, string, string][] = [
  ['t1 a cup before the slices is not looked at', T, 'if (at < 0 || countsElse ||', 'if (at < 0 ||', Q],
  ['t2 "1 oz slice" counts ounces', T, " && !(ounceEach && word === 'oz')", '', Q],
  ['t3 "1 oz pieces" counts pieces', T, "each === 1 && !/s$/i.test(words[at] ?? '')", 'each === 1', Q],
  ['t4 "3 oz spiral slice" counts slices', T, 'const ounceEach = each === 1 && ', 'const ounceEach = ', Q],
  ['t5 pc is not a piece', T, ", pc: 'piece'", '', Q],
  ['t6 tbs is not a tablespoon', T, " tb: 'tbsp',", '', Q],
  ['t7 the least amount of 0.01', T, 'Math.max(0.01, Math.round((quantity / each) * 100) / 100)', 'Math.round((quantity / each) * 100) / 100', Q],
  ['t8 only the first word is read', T, 'if (at < 0 || countsElse ||', 'if (at !== 0 || countsElse ||', Q],
  ['t9 a hyphen joins two words', T, 'after.split(/[\\s.-]+/)', 'after.split(/\\s+/)', Q],
  ['h1 the food just logged is not in Recent', H, 'recentFoods: recentWithLogged,', 'recentFoods,', W],
  ['h2 it never leaves again', H, '      if (whole && !waiting) setJustLogged((now) => now.filter((food) => !before.includes(food)));\n', '', W],
  ['h3 a food that waits on the phone is dropped', H, 'if (whole && !waiting)', 'if (whole)', W],
  ['h4 it is dropped when a day could not be read', H, 'if (whole && !waiting)', 'if (!waiting)', W],
  ['h5 a read that began before the save drops it', H, 'now.filter((food) => !before.includes(food))', '[]', W],
  ['h6 logged twice, there twice', H, 'setJustLogged((now) => mergeWithLoggedMatches([food], now))', 'setJustLogged((now) => [food, ...now])', W],
  ['h7 the server\'s own row of it stands there too', H, 'mergeWithLoggedMatches(justLogged, recentFoods).slice', '[...justLogged, ...recentFoods.filter((f) => !justLogged.some((j) => j.id === f.id))].slice', W],
  ['h8 an older answer takes the place of a newer one', H, '      if (read < reads.current.shown) return nothing;\n', '', W],
  ['h9 an older read ends the loading', H, 'if (read === reads.current.begun) setBrowseLoading(false);', 'setBrowseLoading(false);', W],
  ['l1 the page does not hand the food over', L, '      addLogged({ ...selectedFood, last_quantity: qty, last_unit: selectedUnit, typed_servings: undefined });\n', '', W],
  ['l2 the typed count stays with it', L, 'last_unit: selectedUnit, typed_servings: undefined }', 'last_unit: selectedUnit }', W],
  ['l3 the portion logged is not kept', L, 'addLogged({ ...selectedFood, last_quantity: qty, last_unit: selectedUnit,', 'addLogged({ ...selectedFood,', W],
  ['l4 only after "Add another food"', L, '      addLogged({', "      if (tap === 'keep') addLogged({", W],
  ['l5 a closed sheet asks for the keyboard in the next one', L, 'if (await loadBrowseFoods()) opened.wants = true;', 'if (await loadBrowseFoods()) sheet.current.wants = true;', W],
  ['l6 the page does not say that foods wait', L, '    pendingFoods > 0,\n', '', W],
  ['v1 no loading sign', V, '<ActivityIndicator size="small" color={sc.accentText} style={styles.emptyStateContainer} testID="food-browse-loading" />', 'null', W],
  ['v2 the loading sign beside foods', V, "searchQuery.length < 2 && browseList.length === 0 ? browseLoading ? (", "searchQuery.length < 2 && (browseLoading || browseList.length === 0) ? browseLoading ? (", W],
  ['v3 the block stands still over the list', V, '    <View style={styles.modalBody}>\n      <FlatList\n', '    <View style={styles.modalBody}>\n      {planMeal ? null : top}\n      <FlatList\n', R],
  ['v7 the meal choice and the "Added" line stand still', M2, '{manualMode ? over : null}', '{over}', R],
  ['v4 the line of a meal that was not added stays out of sight', V, 'list.current?.scrollToOffset({ offset: place.current.top, animated: false })', 'undefined', S],
  ['v5 the list jumps when the line is in sight', V, 'if (saved?.failure && place.current.at > place.current.top)', 'if (saved?.failure)', S],
  ['v6 a search box of its own on Saved meals', V, '      <FlatList\n        ref={list}\n', "      <FlatList\n        key={savedOn ? 'saved' : 'foods'}\n        ref={list}\n", S],
];
it('each part undone', () => {
  const out: string[] = [];
  const only: string[] = ["t9"];
  for (const [name, file, from, to, test] of M) {
    if (only.length && !only.includes(name.split(' ')[0])) continue;
    const was = readFileSync(file, 'utf8');
    if (was.split(from).length !== 2) { out.push(`MUT ${name}: NOT FOUND ${was.split(from).length - 1}`); continue; }
    let now = was.replace(from, () => to);
    if (name.startsWith('v7')) now = now.replace('                      over={over}\n', () => '');
    if (name.startsWith('v3')) now = now.replace('{top}</View>{head}</>', () => '{planMeal ? top : null}</View>{head}</>');
    writeFileSync(file, now);
    try {
      const env = { ...process.env }; delete env.JEST_WORKER_ID;
      const r = spawnSync('npx', ['jest', '--ci', '--runInBand', test, '-t', ONLY[test]], { encoding: 'utf8', env, maxBuffer: 1 << 28 });
      const said = `${r.stdout}\n${r.stderr}`.replace(/\x1b\[[0-9;]*m/g, '');
      const red = [...new Set(said.split('\n').filter((l) => /^ {2}● (?!Console)/.test(l)).map((l) => l.trim()))];
      out.push(`MUT ${name}: ${r.status ? 'RED' : 'GREEN'} ${/^Tests: .*$/m.exec(said)?.[0] ?? said.slice(-300)}\n${red.slice(0, 4).map((l) => `      ${l}`).join('\n')}`);
    } finally { writeFileSync(file, was); }
    writeSync(2, `\n${out[out.length - 1]}\n`);
  }
  process.stdout.write(`\nMUTATIONS\n${out.join('\n')}\nEND OF MUTATIONS\n`);
  expect(out.filter((l) => !/: RED /.test(l))).toEqual([]);
}, 22 * 60 * 1000);
