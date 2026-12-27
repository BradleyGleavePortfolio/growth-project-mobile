/** Throwaway, never committed. */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
const D = 'src/components/log/day/', L = 'src/screens/client/LogScreen.tsx', T = 'src/components/log/__tests__/';
const PARTS: Array<[string, string, string, string, string]> = [
  ['row 1, the photo choice comes again when the sheet stands again', L, 'keyboardIfWanted(); setPhotoFirst(false);', 'keyboardIfWanted();', T + 'LogScreen.photoOfMeal.test.tsx'],
  ['row 1, the two glyphs not at one height', D + 'DayTools.tsx', "alignItems: 'flex-start',\n", "alignItems: 'flex-start', justifyContent: 'center',\n", T + 'FoodDayView.line.test.tsx'],
  ['row 9, Quick add first', 'src/components/log/FoodSearchView.tsx', "spoken: 'Quick add, enter a food manually' },\n        ]}", "spoken: 'Quick add, enter a food manually' },\n        ].reverse()}", T + 'FoodSearchView.mealPhoto.test.tsx'],
  ['row 9, Quick add first (the other file)', 'src/components/log/FoodSearchView.tsx', "spoken: 'Quick add, enter a food manually' },\n        ]}", "spoken: 'Quick add, enter a food manually' },\n        ].reverse()}", T + 'FoodSearchModal.refine968.test.tsx'],
];
it('each part undone alone turns a case red', () => {
  const said: string[] = [];
  for (const [name, file, from, to, spec] of [['nothing undone, line', D + 'DayTools.tsx', 'gap: 8', 'gap: 8', T + 'FoodDayView.line.test.tsx'], ['nothing undone, photo', D + 'DayTools.tsx', 'gap: 8', 'gap: 8', T + 'LogScreen.photoOfMeal.test.tsx'], ...PARTS]) {
    const src = fs.readFileSync(file, 'utf8');
    if (src.split(from).length !== 2) { said.push(`NOT APPLIED | ${name}`); continue; }
    fs.writeFileSync(file, src.replace(from, () => to));
    const out = '/tmp/undone.json';
    try { fs.unlinkSync(out); } catch { /* first */ }
    const p = spawnSync('node', ['node_modules/jest/bin/jest.js', spec, '--runInBand', '--silent', '--json', `--outputFile=${out}`], { encoding: 'utf8', timeout: 200000 });
    fs.writeFileSync(file, src);
    const r = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : null;
    const red = r ? r.testResults.flatMap((x: any) => x.assertionResults).filter((x: any) => x.status === 'failed') : [];
    said.push(`${red.length} red of ${r?.numTotalTests} | ${name} | ${red[0]?.fullName ?? 'NONE'} | ${red.length ? '' : String(p.stderr).slice(-600).replace(/\s+/g, ' ')}`);
  }
  throw new Error(`UNDONE\n${said.map((l) => `UNDONE-LINE ${l}`).join('\n')}`);
}, 3000000);
