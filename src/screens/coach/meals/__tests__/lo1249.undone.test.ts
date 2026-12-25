import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
const PAGE = 'src/screens/coach/CoachMealTemplatesScreen.tsx', FOODS = 'src/screens/coach/meals/MealFoodsScreen.tsx', BLOCK = 'src/screens/coach/meals/MealFoodsBlock.tsx';
const UNDO: [string, string, string, string][] = [
  ['the same hand-back read again', PAGE, 'if (!picked || picked.at === applied.current) return;', 'if (!picked) return;'],
  ['nobody typed those numbers', PAGE, "(mealSum(meal?.items) ? [calories, protein, carbs, fats] : ['', '', '', ''])", "['', '', '', '']"],
  ['items sent every time', PAGE, '...(items ? { items } : null),', 'items: foods,'],
  ['the other params of the meal page', FOODS, ', { merge: true });', ');'],
  ['a food over twenty', BLOCK, 'blocked={full} ', ''],
  ['Back and the swipe', FOODS, 'usePreventRemove(added.length > 0 && !left, leave);', 'usePreventRemove(false, leave);'],
  ['the row that turns', BLOCK, 'words: { flex: 1, minWidth: 130 }', "words: { flexGrow: 1, flexShrink: 1, flexBasis: 130 }"],
];
it('three and more parts undone, one at a time', () => {
  for (const [what, file, from, to] of UNDO) {
    const whole = readFileSync(file, 'utf8');
    if (whole.split(from).length !== 2) throw new Error(`${what}: not once in ${file}`);
    writeFileSync(file, whole.replace(from, to));
    try {
      const r = spawnSync('npx', ['jest', '-i', 'src/screens/coach/meals/__tests__/mealFoods.pages.test.tsx', 'src/screens/coach/meals/__tests__/mealFoods.phone.test.tsx'], { encoding: 'utf8', env: { ...process.env, CI: '1' }, maxBuffer: 1e9 });
      const red = [...new Set((r.stdout + r.stderr).split('\n').filter((l) => /^\s+● /.test(l) && !/Console/.test(l)).map((l) => l.trim()))];
      process.stdout.write(`\nLOSAY UNDONE ${what}: ${red.length} red; ${red.slice(0, 3).join(' | ').slice(0, 500)}; ${(/Tests: .*/.exec(r.stdout + r.stderr) ?? [''])[0]}\n`);
    } finally { writeFileSync(file, whole); }
  }
}, 900000);
