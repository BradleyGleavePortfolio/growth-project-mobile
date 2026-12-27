/** Lane only, never committed: each new part undone once; its suites must turn red. */
import * as fs from 'fs';
import { spawnSync } from 'child_process';
const R = 'src/components/home/rings/'; const T = `${R}__tests__/`; const P = 'src/screens/client/__tests__/';
const MOVE = `${T}movements.test.ts`; const PAGE = `${P}RingsHomeScreen.today.test.tsx`; const HOME = 'src/__tests__/ringsTodayM.home.test.tsx'; const QUEUE = 'src/offline/sync/__tests__/unsentCompletions.test.ts';
const M = `${R}movements.ts`; const U = `${R}useWorkoutsToday.ts`; const E = 'src/offline/sync/sync-engine.ts';
const BREAKS: [string, string, string, string, string][] = [
  ['02 no set left counts as done', M, 'p.sets > 0 && p.marked === p.sets', 'p.marked === p.sets', MOVE],
  ['03 the swapped-away part alone is done', M, 'return done && !last.away;', 'return done;', MOVE],
  ['20 the queue is not heard', U, "workoutSyncEvents.on('queued', changed);", '', PAGE],
  ['23 the number of the person before', U, 'known.userId === userId && known.day === day ? known', 'known.day === day ? known', PAGE],
  ['24 yesterday stays', U, 'known.userId === userId && known.day === day ? known', 'known.userId === userId ? known', PAGE],
  ['34 old-style figures in the ring', `${R}HomeDial.tsx`, "'lining-nums', ", '', `${PAGE} ${T}HomeDial.web.test.tsx`],
  ['37 Home does not turn with the day', 'src/screens/client/HomeScreen.tsx', 'useToday(rings)', 'useToday(false)', PAGE],
  ['38 the day of food is not read at midnight', 'src/screens/client/HomeScreen.tsx', 'selectedDate, rings && day]', 'selectedDate]', PAGE],
];
it.each(BREAKS)('%s', (_name, file, from, to, suites) => {
  const whole = fs.readFileSync(file, 'utf8');
  expect(whole.split(from)).toHaveLength(2);
  fs.writeFileSync(file, whole.replace(from, () => to));
  try {
    const run = spawnSync('npx', ['jest', ...suites.split(' '), '--silent', '--ci'], { encoding: 'utf8', env: { ...process.env, JEST_WORKER_ID: undefined } });
    const named = run.stderr.split('\n').filter((l) => l.includes('●')).slice(0, 3).join(' | ');
    // eslint-disable-next-line no-console
    console.log(`● BREAK ${_name}: ${run.status === 0 ? 'NOT CAUGHT' : 'caught'} ${named}`);
    expect(run.status).not.toBe(0);
    expect(named).toContain('●');
  } finally { fs.writeFileSync(file, whole); }
}, 120000);
