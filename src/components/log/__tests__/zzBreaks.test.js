/** Throwaway, on a ci/dup branch only: takes one part of FOOD-DAY-ONE-M back at a time and names the cases that turn red. */
const fs = require('fs'); const { spawnSync } = require('child_process');
const D = 'src/components/log/', T = `${D}__tests__/`;
const V = `${D}FoodDayView.tsx`, F = `${D}day/FirstDay.tsx`, L = `${D}day/DayTotalsLine.tsx`, W = `${D}day/WaterRow.tsx`, S = 'src/screens/client/LogScreen.tsx';
const O = `${T}FoodDayView.otherDay.test.tsx`, G = `${T}FoodDayView.line.test.tsx`, WT = `${D}day/__tests__/WaterRow.test.tsx`, TL = 'src/utils/log/__tests__/foodTimeline.test.ts';
const breaks = [
  ['the line and "Add" in one row whatever the room', V, "end: { flexDirection: 'row', flexWrap: 'wrap',", "end: { flexDirection: 'row',", [G]],
  ['a base width in place of the least width (the phone does not break the row)', L, '{ minWidth: room }', '{ flexBasis: room }', [G]],
  ['the least width of the line wider than the page', L, ', width - 2 * layout.gutter - s.endLine.marginLeft);', ', Infinity);', [G]],
  ['no room over the line', V, '    paddingVertical: 8, flexGrow: 1, flexShrink: 1, flexBasis: 0 },', '    flexGrow: 1, flexShrink: 1, flexBasis: 0 },', [G]],
  ['the line not in line with the names', V, 'marginLeft: gutter + 8 + RAIL,\n    paddingVertical', 'marginLeft: gutter,\n    paddingVertical', [G]],
  ['the line alone at the top of its row', V, "alignContent: 'center', justifyContent: 'flex-end', minHeight", "justifyContent: 'flex-end', minHeight", [G]],
  ['two messages when the day and the plan are both down', V, 'p.ready && p.coached && plan.isLoadingError', 'p.coached && plan.isLoadingError', [O]],
  ['the time of the refusal is not kept', 'src/utils/log/queuedDay.ts', "...(item.parkedAt ? { refused_at: new Date(item.parkedAt).toISOString() } : {})", '', ['src/screens/client/progress/__tests__/weightHistory.oww.test.ts']],
];
jest.setTimeout(25 * 60 * 1000);
it('each part undone turns a case red', () => {
  const mine = (i) => i >= 0;
  const out = [];
  for (const [name, file, from, to, specs] of breaks.filter((_b, i) => mine(i))) {
    const was = fs.readFileSync(file, 'utf8');
    if (was.split(from).length !== 2) { out.push(`NOT APPLIED (${was.split(from).length - 1}) ${name}`); continue; }
    fs.writeFileSync(file, was.replace(from, () => to));
    const json = `/tmp/break-${out.length}.json`;
    try {
      spawnSync('npx', ['jest', '--ci', '--silent', '--json', `--outputFile=${json}`, ...specs], { encoding: 'utf8', maxBuffer: 1 << 28, timeout: 240000 });
      const r = JSON.parse(fs.readFileSync(json, 'utf8'));
      const red = r.testResults.flatMap((t) => t.assertionResults.filter((a) => a.status === 'failed').map((a) => a.title));
      const broken = r.testResults.filter((t) => t.assertionResults.length === 0).length;
      out.push(`${red.length ? 'RED  ' : 'GREEN'} ${String(red.length).padStart(2)} of ${r.numTotalTests} ${broken ? `(files that did not run: ${broken}) ` : ''}| ${name} | ${red.slice(0, 2).join(' // ')}`);
    } catch (e) { out.push(`NO ANSWER ${name}: ${e.message}`); } finally { fs.writeFileSync(file, was); }
  }
  fs.writeFileSync('/tmp/breaks-out.txt', out.join('\n'));
  // The lane prints the lines of a red case: this one is red on purpose, with the whole list.
  throw new Error(`\n${out.map((l) => `● BREAK ${l}`).join('\n')}\n`);
});
