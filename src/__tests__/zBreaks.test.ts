/** Scratch, only on a ci branch: takes each condition of LINE-ON-M out once and says which cases turn red. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';

const A = 'src/screens/client/ActiveWorkoutScreen.tsx';
const walk = 'src/navigation/__tests__/lineWalk.nav.test.tsx';
const B: Array<[name: string, file: string, from: string, to: string, tests: string[]]> = [
  ['one key of a workout in the queue', A, "if (!queueKeyRef.current) {\n            queueKeyRef.current = `${userId || 'local'}:${sessionStartMsRef.current}`;", "{\n            queueKeyRef.current = `${userId || 'local'}:${Math.random()}`;", [walk]],
  ['the key of the workout is kept with it', A, 'idempotencyKeyRef.current = session.idempotencyKey;', 'idempotencyKeyRef.current = randomUuid();', [walk, 'src/__tests__/workoutResume131.test.tsx']],
  ['no signal: it waits on the phone', A, 'queued = true;\n            localWriteSucceeded = true;', 'queued = false;\n            localWriteSucceeded = true;', [walk, 'src/__tests__/workoutSummaryC5.engine.test.tsx']],
  ['a workout is saved on the day it began', A, 'workoutSaveDay(sessionStartMsRef.current, logDay)', 'workoutSaveDay(Date.now(), logDay)', ['src/__tests__/loWorkout187AfterMidnight.screen.test.tsx']],
  ['its person is still signed in', A, 'if (!stillSignedIn()) {', 'if (false) {', ['src/__tests__/signOutFinishWaits.app.test.tsx']],
  ['a removed set takes its hold with it', 'src/screens/client/active-workout/line/LineWorkout.tsx', '    hold.end();\n', '', ['src/screens/client/active-workout/line/__tests__/lineList.screen.test.tsx']],
  ['a number without a word stays', 'src/screens/client/active-workout/line/lineWords.ts', '`RPE ${rpe}`', "''", ['src/__tests__/assignedWorkoutRedo133.test.tsx']],
];

it('each break is seen', () => {
  const lines: string[] = [];
  B.forEach(([name, file, from, to, tests], n) => {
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
