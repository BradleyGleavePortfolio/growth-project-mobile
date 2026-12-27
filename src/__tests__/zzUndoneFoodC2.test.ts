/** Throwaway, never committed: undoes one part of FOOD-C2-MATCH-M at a time and wants a red case for it. */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
const V = 'src/components/log/FoodDayView.tsx', D = 'src/components/log/day/', L = 'src/screens/client/LogScreen.tsx';
const T = 'src/components/log/__tests__/';
const MATCH = T + 'FoodDayView.match.test.tsx', LINE = T + 'FoodDayView.line.test.tsx', PHOTO = T + 'LogScreen.photoOfMeal.test.tsx';
const WATER = 'src/components/log/day/__tests__/WaterRow.test.tsx', DAY = 'src/utils/log/__tests__/foodDay.test.ts';
const PARTS: Array<[string, string, string, string, string]> = [
  ['row 1, the photo button second', V, "testID: 'food-day-first-manual' },\n          ]}", "testID: 'food-day-first-manual' },\n          ].reverse()}", MATCH],
  ['row 1, the photo button on Android', L, 'onPhotoOfMeal={mealPhotoOffered() ?', 'onPhotoOfMeal={true ?', PHOTO],
  ['row 1, the photo choice comes again when the sheet stands again', L, 'keyboardIfWanted(); setPhotoFirst(false);', 'keyboardIfWanted();', PHOTO],
  ['row 1, the two glyphs not at one height', D + 'DayTools.tsx', "alignItems: 'flex-start',\n", "alignItems: 'flex-start', justifyContent: 'center',\n", LINE],
  ['row 2, another pencil', 'src/components/log/AddSheetGlyphs.tsx', 'M5 19h4l10-10-4-4L5 15z', 'M5 19h4L5 15z', T + 'FoodDayView.goal930.test.tsx'],
  ['row 3, a logged meal without its calories', V, 'head(m.label, mine.length ? kcal : null)', 'head(m.label, null)', MATCH],
  ['row 3, the number may part from KCAL', V, '\\u00A0KCAL', ' KCAL', MATCH],
  ['row 4, the food with the fewest calories', D + 'MealTile.tsx', 'l.calories > most.calories', 'l.calories < most.calories', MATCH],
  ['row 4, the name runs under the drawing', V, 'isDone && drawn && s.besideTile', 'false && s.besideTile', LINE],
  ['row 4, no drawing on a first day', V, 'mine.length && drawn ? <MealTile', 'false ? <MealTile', MATCH],
  ['row 4, the drawing stays at large text', D + 'MealTile.tsx', '120 * textSize', '120', MATCH],
  ['row 5, the line left of the dots', V, 'left: RAIL_MIDDLE - 0.75', 'left: 0', LINE],
  ['row 5, the gold rule from the edge', V, 'marginLeft: RAIL_MIDDLE - RAIL', 'marginLeft: -RAIL', LINE],
  ['row 6, 12 in the place of 16', D + 'WaterRow.tsx', 'amounts[0], amounts[2]', 'amounts[0], amounts[1]', WATER],
  ['row 6, one tap adds two glasses', D + 'WaterRow.tsx', 'onPress={() => water.onAdd(toOz(amount))}', 'onPress={() => { water.onAdd(toOz(amount)); water.onAdd(toOz(amount)); }}', WATER],
  ['row 6, a waiting glass is not said', D + 'WaterRow.tsx', '{offline ?? `', '{`', WATER],
  ['row 6, Remove lost on the sheet', D + 'WaterRow.tsx', '<WaterTracker {...water} onSheet />', '<WaterTracker {...water} onRemove={undefined} onSheet />', WATER],
  ['row 6, another day called today', D + 'WaterRow.tsx', `today ? "today's" : "this day's"`, `"today's"`, WATER],
  ['row 7, the card in the darker cream', V, 'palette.nextCard', 'palette.cream', MATCH],
  ['row 8, every day named', 'src/utils/log/foodDay.ts', 'days.slice(0, 2)', 'days', DAY],
  ['row 9, Quick add first', 'src/components/log/FoodSearchView.tsx', "spoken: 'Quick add, enter a food manually' },\n        ]}", "spoken: 'Quick add, enter a food manually' },\n        ].reverse()}", T + 'FoodSearchView.mealPhoto.test.tsx'],
];
it('each part undone alone turns a case red', () => {
  const said: string[] = [];
  let green = 0;
  for (const [name, file, from, to, spec] of PARTS) {
    const src = fs.readFileSync(file, 'utf8');
    if (src.split(from).length !== 2) { green++; said.push(`NOT APPLIED | ${name}`); continue; }
    fs.writeFileSync(file, src.replace(from, () => to));
    const out = '/tmp/undone.json';
    try { fs.unlinkSync(out); } catch { /* first */ }
    spawnSync('node', ['node_modules/jest/bin/jest.js', spec, '--runInBand', '--silent', '--json', `--outputFile=${out}`], { stdio: 'ignore', timeout: 150000 });
    fs.writeFileSync(file, src);
    const r = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : null;
    const red = r ? r.testResults.flatMap((x: any) => x.assertionResults).filter((x: any) => x.status === 'failed') : [];
    if (!red.length) green++;
    said.push(`${red.length} red | ${name} | ${red[0]?.fullName ?? 'NONE'}`);
  }
  throw new Error(`UNDONE ${PARTS.length - green} of ${PARTS.length}\n${said.map((l) => `UNDONE-LINE ${l}`).join('\n')}`);
}, 3000000);
