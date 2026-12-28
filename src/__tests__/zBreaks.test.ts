/** Scratch, only on a ci branch: takes each condition of LINE-MENU-M out once and says which cases turn red. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';

const L = 'src/screens/client/active-workout/line/';
const [menu, list, model, nav, phone] = [`${L}__tests__/lineMenu.screen.test.tsx`, `${L}__tests__/lineList.screen.test.tsx`, `${L}__tests__/lineModel.test.ts`, 'src/navigation/__tests__/lineMenu.nav.test.tsx', `${L}__tests__/lineMenu.phone.test.tsx`];
const result = `${L}__tests__/lineResult.test.ts`;
const rules = `${L}__tests__/lineRules.test.ts`;
const A = 'src/screens/client/ActiveWorkoutScreen.tsx';
const B: Array<[name: string, file: string, from: string, to: string, tests: string[]]> = [
  ['the next set passes over a skipped one', 'src/screens/client/active-workout/supersetRounds.ts', 'exercise.swappedAway || exercise.skipped ?', 'exercise.swappedAway ?', [menu, list, model]],
  ['a pair without its skipped one', `${L}lineModel.ts`, 'block.includes(at.exercise))).filter((i) => !exercises[i].skipped);', 'block.includes(at.exercise)));', [menu, list, model]],
  ['rounds without the skipped one', `${L}lineModel.ts`, 'block.filter((i) => !exercises[i].skipped);\n  const rounds', '[...block];\n  const rounds', [menu, list, model]],
  ['the bar, a skipped one is full', `${L}lineModel.ts`, 'return last ? share(exercises[i]) : 1;', 'return share(exercises[i]);', [model]],
  ['the bar, last page', `${L}lineModel.ts`, 'return last ? share(exercises[i]) : 1;', 'return 1;', [model]],
  ['the one count', `${L}lineResult.ts`, 'const counted = { done: totals.done, of: totals.sets };', 'const counted = { done: exercises.flatMap((e) => e.sets).filter((s) => s.completed).length, of: exercises.flatMap((e) => e.sets).length };', [result, menu]],
  ['0s move with a removed set', `${L}LineWorkout.tsx`, 'onRemoved={removed}', 'onRemoved={() => undefined}', [menu]],
  ['the last page opens after a skip', `${L}LineWorkout.tsx`, 'toDo.current = !!nextSet(exercises);', 'toDo.current = true;', [menu]],
  ['the swapped-in one stays in front', `${L}LineWorkout.tsx`, 'if (cursor) setPicked({ exercise, set: 0, id });', '', [menu, list]],
  ['and only when it was picked', `${L}LineWorkout.tsx`, 'if (cursor) setPicked({ exercise, set: 0, id });', 'setPicked({ exercise, set: 0, id });', [menu, list]],
  ['Back only with something over', `${L}LineWorkout.tsx`, 'useBack(!finished.open && (behind !== null || cursor !== null)', 'useBack(!finished.open', [nav]],
  ['Back only in front', `${L}LineRows.tsx`, 'if (!now.current.inFront()) return false;', '', [nav, menu, list]],
  ['Skip read from the place in the plan', `${L}LineMenu.tsx`, '{!isAssigned(exercise) ?', '{!engine.assignmentId ?', [menu]],
  ['no Skip on a done or skipped one', `${L}LineMenu.tsx`, 'skipped || sets.every((one) => one.completed) ? null', 'false ? null', [menu]],
  ['Add set brings back', `${L}LineMenu.tsx`, 'if (skipped) engine.skip(i, false);', '', [menu]],
  ['Add set from a done set goes to the new one', `${L}LineMenu.tsx`, 'if (sets[set].completed) onPick({ exercise: i, set: sets.length }); else onClose();', 'onClose();', [menu, list]],
  ['the coach\'s own rest stays a chip', `${L}LineMenu.tsx`, 'const [own] = useState(restSec);', 'const own = restSec;', [menu]],
  ['no Remove set for the only one', `${L}LineMenu.tsx`, '{sets.length > 1 ? (', '{sets.length > 0 ? (', [menu]],
  ['swap opens on the muscle', `${L}LineMenu.tsx`, 'engine.swap(i, chipOf(exercise), onSwapped)', 'engine.swap(i, undefined, onSwapped)', [menu]],
  ['a muscle without a chip opens on All', `${L}LineMenu.tsx`, 'MUSCLES.find((word) => word === (exerciseById(exerciseId) ?? exerciseByName(PICKER_ROWS, exerciseName))?.muscle)', '(exerciseById(exerciseId) ?? exerciseByName(PICKER_ROWS, exerciseName))?.muscle', [menu]],
  ['a mark brings a skipped one back', A, "if (sessionExercises[exIdx].skipped) skipExercise(exIdx, false); // the client does it after all", '', [menu, list]],
  ['the replacement stands behind the done sets', A, 'swapIndex + Number(sessionExercises[swapIndex].sets.some((s) => s.completed))', 'swapIndex', [menu, list]],
  ['the chip stands beside All', 'src/screens/client/active-workout/ExercisePicker.tsx', 'new Set([MUSCLES[0], began.muscle, ...MUSCLES])', 'new Set([...MUSCLES])', [menu]],
  ['a tap in the list brings back', `${L}LineList.tsx`, 'if (left) engine.skip(i, false);', '', [list]],
  ['a row that is brought back opens on its set', `${L}LineList.tsx`, 'const next = left ? back : nextSet(exercises, i);', 'const next = nextSet(exercises, i);', [list]],
  ['one of a pair skipped is two entries', `${L}LineList.tsx`, '.filter((i) => !exercises[i].skipped);\n  return together', ';\n  return together', [list]],
  ['no arrow that does nothing', `${L}LineList.tsx`, 'off={!!exercises[i].swappedAway || moveExercise(exercises, from, direction) === exercises}', 'off={false}', [list]],
  ['Back closes Change order first', `${L}LineList.tsx`, 'useBack(ordering || sets !== null, engine, up);', '', [nav]],
  ['Not done only on a done set', `${L}LineRows.tsx`, 'if (!engine.exercises[at.exercise].sets[at.set].completed) return null;', '', [list, menu]],
  ['a weight of 0 is not told', `${L}lineWords.ts`, 'bw: !numbers.weight', 'bw: numbers.bw', [list]],
  ['a note of an exercise has its own limit', `${L}LineNotes.tsx`, 'engine.setNote(of, text), EXERCISE_MAX]', 'engine.setNote(of, text), WORKOUT_MAX]', [menu]],
  ['the row\'s words stand in its middle', `${L}LineRows.tsx`, "alignContent: 'center', ", '', [phone]],
  ['room under the numbers', `${L}lineRules.ts`, "under === 'figure' || (under === 'box' && ['lead', 'figure', 'last'].includes(over))", "under === 'figure'", [rules]],
];

const part = Number(readFileSync('.breaks-part', 'utf8'));
it('each break is seen', () => {
  const lines: string[] = [];
  B.forEach(([name, file, from, to, tests], n) => {
    if (!/^(a mark brings|a pair without|and only when|Back only in front|a muscle without|the replacement stands)/.test(name)) return;
    const was = readFileSync(file, 'utf8');
    if (was.split(from).length !== 2) { lines.push(`NOT ONCE (${was.split(from).length - 1})  ${name}`); return; }
    writeFileSync(file, was.replace(from, () => to));
    const run = spawnSync('npx', ['jest', '--ci', ...tests], { encoding: 'utf8', maxBuffer: 1 << 28 });
    writeFileSync(file, was);
    const red = [...new Set([...`${run.stderr}${run.stdout}`.matchAll(/^\s+\u25cf (.*)$/gm)].map((m) => m[1]).filter((l) => !/Console|obsolete/.test(l)))];
    lines.push(`${run.status === 0 ? 'STAYS GREEN' : `RED ${red.length}`}  ${name}${red.length ? `\n      ${red.slice(0, 3).join('\n      ')}` : ''}`);
  });
  process.stdout.write(`\nBREAKS\n${lines.join('\n')}\nEND BREAKS\n`);
  expect(lines.length).toBeGreaterThan(0);
}, 1_400_000);
