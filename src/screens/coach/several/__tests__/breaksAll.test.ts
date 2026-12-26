/** Throwaway: each part undone once; the case that turns red is named. */
import { execFileSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
const S = 'src/screens/coach/several/', M = 'src/screens/coach/meals/MealPlanAssignScreen.tsx', P = 'src/screens/coach/programs/ProgramAssignScreen.tsx', G = S + 'giving.ts';
const BREAKS: [string, string, string, string][] = [
  ['nothing', G, '', ''],
  ['5 the day is not the one picked', S + 'GiveWorkoutScreen.tsx', 'scheduled_for: day }', 'scheduled_for: toIsoDate(new Date()) }'],
  ['5 the result says From', S + 'GiveWorkoutScreen.tsx', 'once: true, ', ''],
  ['5 a workout without exercises can be tapped, or the row is not there', S + 'SeveralActionsScreen.tsx', "key: 'workout'", "key: 'gone'"],
  ['5 archived is not said', S + 'GiveWorkoutScreen.tsx', 'httpStatus(err) === 404', '1 > 2'],
];
const run = () => {
  let out = '';
  try { out = execFileSync('npx', ['jest', '--json', '--silent', '--testTimeout=20000', ...['giving.test.ts', 'severalGive.test.tsx', 'severalGivePhone.test.tsx'].map((f) => `${S}__tests__/${f}`)], { encoding: 'utf8', maxBuffer: 1e9, stdio: ['ignore', 'pipe', 'ignore'], timeout: 200000 }); } catch (e) { out = String((e as { stdout: string }).stdout ?? ''); }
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
