/** Throwaway: each part undone once; the case that turns red is named. */
import { execFileSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
const S = 'src/screens/coach/several/', M = 'src/screens/coach/meals/MealPlanAssignScreen.tsx', P = 'src/screens/coach/programs/ProgramAssignScreen.tsx', G = S + 'giving.ts';
const BREAKS: [string, string, string, string][] = [
  ['nothing', G, '', ''],
  ['1 until when is not said before the press', M, 'hasIt(last, ends)', 'hasIt()'],
  ['1 until when is not said after it', G, "hasIt('held' in r ? r.held?.ends_on?.slice(0, 10) : undefined, run.to)", 'hasIt()'],
  ['1 it is said although all days are covered', G, '(!to || last < to)', '(1 < 2)'],
  ['1 a later start does not count the client in', M, '(!r.to || r.to >= starts)', '(1 < 2)'],
  ['2 who left is asked for a meal plan', M, 'fresh && !known ? LEFT', '1 > 2 ? LEFT'],
  ['2 who left is asked for a program', P, 'had: Object.fromEntries(left.map((id) => [id, LEFT])),', ''],
  ['2 who left is counted for a program', P, 'selected.size - left.length', 'selected.size'],
  ['2 the foot says everyone has it', M, 'picked.some((c) => c.had === LEFT) ? null : ', ''],
  ['2 who left is asked for a workout', S + 'GiveWorkoutScreen.tsx', 'p.left ? [[p.id, LEFT]] : []', '[]'],
  ['3 namesakes look the same', S + 'several.ts', '`${name} (${c.email})`', 'name'],
  ['4 no short form over the button', M, 'fontScale / height > 0.0021', '1 > 2'],
  ['5 a second press for a program', P, 'given.current || count === 0', 'count === 0'],
  ['5 the press before the plans are read', M, '!p || !read || !fresh', '!p || !fresh'],
  ['5 a second press for a workout', S + 'GiveWorkoutScreen.tsx', 'if (given.current) return;', ''],
];
const run = () => {
  let out = '';
  try { out = execFileSync('npx', ['jest', '--json', '--silent', '--testTimeout=20000', ...['giving.test.ts', 'severalGive.test.tsx', 'severalGiveUntil.test.tsx', 'severalGivePhone.test.tsx'].map((f) => `${S}__tests__/${f}`)], { encoding: 'utf8', maxBuffer: 1e9, stdio: ['ignore', 'pipe', 'ignore'], timeout: 200000 }); } catch (e) { out = String((e as { stdout: string }).stdout ?? ''); }
  try {
    const r = JSON.parse(out.slice(out.indexOf('{')));
    return { total: r.numTotalTests as number, red: (r.testResults as { assertionResults: { status: string; fullName: string; failureMessages: string[] }[] }[]).flatMap((t) => t.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName + ' :: ' + a.failureMessages.join(' ').slice(0, 500))) };
  } catch { return { total: -1, red: ['no result'] }; }
};
const said: string[] = [];
it.each(BREAKS)('%s', (name, file, from, to) => {
  const was = readFileSync(file, 'utf8');
  if (from && was.split(from).length !== 2) throw new Error(`NOT FOUND ONCE ${name}`);
  if (from) writeFileSync(file, was.replace(from, () => to));
  let r; try { r = run(); } finally { writeFileSync(file, was); }
  said.push(`${name}: ${r.red.length} of ${r.total} red: ${(name === 'nothing' ? r.red : r.red.map((x) => x.split(' :: ')[0]).slice(0, 2)).join(' | ')}`);
  if (name === 'nothing' ? r.red.length > 0 : r.red.length === 0) throw new Error(`${name === 'nothing' ? 'RED' : 'STILL GREEN'} ${said[said.length - 1]}`);
}, 240000);
afterAll(() => { for (const s of said) process.stdout.write(`##[error]B ${s.replace(/\n/g, ' ')}\n`); });
