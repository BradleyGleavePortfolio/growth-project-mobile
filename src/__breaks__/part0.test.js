/** Throwaway, on a ci/dup branch only: takes one part of FOOD-DAY-ONE-M back at a time and names the cases that turn red. */
const fs = require('fs'); const { spawnSync } = require('child_process');
const D = 'src/components/log/', T = `${D}__tests__/`;
const V = `${D}FoodDayView.tsx`, F = `${D}day/FirstDay.tsx`, L = `${D}day/DayTotalsLine.tsx`, W = `${D}day/WaterRow.tsx`, S = 'src/screens/client/LogScreen.tsx';
const O = `${T}FoodDayView.otherDay.test.tsx`, G = `${T}FoodDayView.line.test.tsx`, WT = `${D}day/__tests__/WaterRow.test.tsx`, TL = 'src/utils/log/__tests__/foodTimeline.test.ts';
const breaks = [
  ['another day without a plan goes back to the older page', V, "if (!on) return <>{children}</>;", "if (!on || p.selectedDate !== getTodayString()) return <>{children}</>;", [O]],
  ['a day that did not load goes back to the older page', V, "if (!on) return <>{children}</>;", "if (!on || (!p.ready && !p.dayLoading)) return <>{children}</>;", [O]],
  ['the account not known yet: the day is mounted and reads', V, 'return known ?', 'return known || !known ?', [O]],
  ['a failed refresh takes the day away', S, 'ready={hasLoadedDay}', 'ready={hasLoadedDay && !loadError}', [O]],
  ['the message of the day is not on the first-day page', F, '        {p.problem}\n', '', [O]],
  ['the message of the day is not on the plan day', V, '        {p.problem}\n', '', [O]],
  ['the plan that did not load is not said', F, '        {notice}\n', '', [O]],
  ['"Try again" of the plan does nothing', V, 'onRetry={() => void plan.refetch()}', 'onRetry={() => undefined}', [O]],
  ['"Try again" of the day does nothing', S, 'onRetry={() => void onRefresh()}', 'onRetry={() => undefined}', [O]],
  ['a failed day calls its meals empty', F, 'slots: failed ? slots.filter((x) => x.logs.length > 0) : slots', 'slots', [O]],
  ['a failed day shows water and the line', F, '        {failed ? null : (\n          <>', '        {(\n          <>', [O]],
  ['a failed day shows what is left', F, "{failed ? null : <Text style={[s.mastLine, s.mastGap]}>{leftLine ?? 'No target'}</Text>}", "<Text style={[s.mastLine, s.mastGap]}>{leftLine ?? 'No target'}</Text>", [O]],
  ['a failed day totals a food that waits on the phone', F, 'mine.length && !failed ?', 'mine.length ?', [O]],
  ['another day is titled as today', F, "{isToday && !failed ? 'Log what you eat today' : 'Food log'}", "{'Log what you eat today'}", [O]],
  ['the sentence of the usual day on another day', F, '{isToday && !failed && !notice ?', '{!failed && !notice ?', [O]],
  ['the sentence of the usual day under a plan that did not load', F, '{isToday && !failed && !notice ?', '{isToday && !failed ?', [O]],
  ['no "Add" on another day', F, 'onAdd={isToday ? undefined : () => p.onSomethingElse(next)}', 'onAdd={undefined}', [O]],
  ['a second "Add" today', F, 'onAdd={isToday ? undefined : () => p.onSomethingElse(next)}', 'onAdd={() => p.onSomethingElse(next)}', [O, G]],
  ['no line on the first day', F, 'totals={p.totals} onAdd', 'onAdd', [O]],
  ['no line on the plan and usual day', V, '<DayTotalsLine s={s} totals={p.totals}', '<DayTotalsLine s={s}', [O]],
  ['the line in the lighter start', L, "totals && totals.mode !== 'simple'", 'totals', [O]],
  ['"of 0 g" without a target', L, "target > 0 ?", "target >= 0 ?", [O]],
  ['"today\'s target" on another day', V, `\${isToday ? "today's" : 'the'} target`, "today's target", [O]],
  ['no word of what was eaten without a target', V, '!isToday && p.eaten.calories > 0 ?', 'false ?', [O]],
  ['the clock of the next morning on yesterday', 'src/utils/log/foodTimeline.ts', ' || (log.date && bucketDateLocal(d) !== log.date)', '', [O, TL]],
  ['the meal loses its word when it has no time', F, "{min != null ? <Text style={s.time}>{clockOf(min)}</Text>", "{min != null || mine.length ? <Text style={s.time}>{min != null ? clockOf(min) : ''}</Text>", [O]],
  ['the line not in line with the names', V, 'marginLeft: gutter + 8 + RAIL,\n    flexGrow', 'marginLeft: gutter,\n    flexGrow', [G]],
  ['the line and "Add" in one row whatever the room', V, "end: { flexDirection: 'row', flexWrap: 'wrap',", "end: { flexDirection: 'row',", [G]],
  ['the line alone at the top of its row', V, "alignContent: 'center', justifyContent: 'flex-end', minHeight", "justifyContent: 'flex-end', minHeight", [G]],
  ['the water amounts do not wrap', W, "adds: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }", "adds: { flexDirection: 'row', gap: 8 }", [G]],
  ['the words of the water row wider than the page', W, 'Math.min(96 * fontScale, width - 2 * layout.gutter)', '96 * fontScale', [G]],
  ['the skeleton of yesterday says today', V, '`Loading ${isToday ? "today\'s" : "this day\'s"} meals`', '"Loading today\'s meals"', [O]],
  ['a refused glass is said for good', W, 'return told || !after;', 'return true;', [WT]],
  ['a refused glass is forgotten when the page opens again', W, '\n      || at(e.logged_at) > at(refused.refused_at) + 60 * 1000));', '));', [WT]],
  ['glasses sent with it hide it', W, 'at(refused.refused_at) + 60 * 1000', 'at(refused.logged_at)', [WT]],
  ['the time of the refusal is not kept', 'src/utils/log/queuedDay.ts', "...(item.parkedAt ? { refused_at: new Date(item.parkedAt).toISOString() } : {})", '', ['src/screens/client/progress/__tests__/weightHistory.oww.test.ts']],
  ['the card writes +16oz', 'src/components/WaterTracker.tsx', '{waterAddLabel(amount, unit)}</Text>', "+{amount}{metric ? ' ml' : 'oz'}</Text>", [WT, 'src/components/__tests__/WaterTracker.goal.test.tsx']],
];
jest.setTimeout(25 * 60 * 1000);
it('each part undone turns a case red', () => {
  const mine = (i) => i % 3 === Number(/part(\d)/.exec(__filename)[1]);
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
