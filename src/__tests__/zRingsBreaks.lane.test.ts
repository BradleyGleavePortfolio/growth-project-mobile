/** Lane only, never committed: each new part undone once; its suites must turn red. */
import * as fs from 'fs';
import { spawnSync } from 'child_process';
const R = 'src/components/home/rings/'; const T = `${R}__tests__/`; const P = 'src/screens/client/__tests__/';
const MOVE = `${T}movements.test.ts`; const PAGE = `${P}RingsHomeScreen.today.test.tsx`; const HOME = 'src/__tests__/ringsTodayM.home.test.tsx'; const QUEUE = 'src/offline/sync/__tests__/unsentCompletions.test.ts';
const M = `${R}movements.ts`; const U = `${R}useWorkoutsToday.ts`; const E = 'src/offline/sync/sync-engine.ts';
const BREAKS: [string, string, string, string, string][] = [
  ['01 one set is enough', M, 'p.sets > 0 && p.marked === p.sets', 'p.marked > 0', MOVE],
  ['02 no set left counts as done', M, 'p.sets > 0 && p.marked === p.sets', 'p.marked === p.sets', MOVE],
  ['03 the swapped-away part alone is done', M, 'return done && !last.away;', 'return done;', MOVE],
  ['04 a removed set does not wait for the new exercise', M, '(last.away || sets < asked)', 'last.away', MOVE],
  ['05 swapped before a set stands for nothing', M, 'if (instead && movementDone(instead, row.sets)) count += 1;', '', MOVE],
  ['06 a skipped workout counts', M, '&& !a.skipped_at)', ')', MOVE],
  ['07 every day counts as today', M, 'assignmentDay(a) === today && ', '', MOVE],
  ['08 a zero while the phone is not read', M, 'movementsOf(a, phone, !!unsent)', 'movementsOf(a, phone, true)', MOVE],
  ['09 the coach changes a workout under way', M, 'here?.began?.length ? here.began : rows', 'rows', MOVE],
  ['10 a workout opened again undoes the finished one', M, ' && (!w.parts || trained(w.parts).length > 0)', '', MOVE],
  ['11 one workout twice, open and refused', M, "!active || !u.key.endsWith(`:${active.startedAtMs}`)", 'true', MOVE],
  ['12 the stored workout counted twice', M, 'w.serverId ? w.serverId === r.id : ', '', MOVE],
  ['13 own training without the history read', M, 'if (!history || !unsent) return unknown;', 'if (!unsent) return unknown;', MOVE],
  ['14 no readable finish is no movement', M, 'parts ? rowsDone(plan, parts) : plan.length', 'parts ? rowsDone(plan, parts) : 0', MOVE],
  ['15 a finish read by nothing but the name', M, 'row = free((r) => r.id === p.id);', '', MOVE],
  ['16 the day of the clock, not the day it began', M, 'day: workoutSaveDay(active.startedAtMs, active.logDay)', 'day: workoutSaveDay(Date.now(), active.logDay)', MOVE],
  ['17 a failed read forgets the good list', U, 'assignments.value : k.assignments', 'assignments.value : null', PAGE],
  ['18 a failed read of the phone is an empty one', U, 'listUnsentCompletions(userId).catch(() => null)', 'listUnsentCompletions(userId).catch(() => [])', PAGE],
  ['19 no second look at the logger', U, 'void readPhone(); }, LOGGER_HAS_WRITTEN_MS', '}, LOGGER_HAS_WRITTEN_MS', PAGE],
  ['20 the queue is not heard', U, "workoutSyncEvents.on('queued', changed);", '', PAGE],
  ['21 what was sent is not read again', U, "workoutSyncEvents.on('synced', synced);", '', PAGE],
  ['22 a sent workout is gone until the server is read', U, '[...now.unsent, ...now.sent]', 'now.unsent', PAGE],
  ['23 the number of the person before', U, 'known.userId === userId && known.day === day ? known', 'known.day === day ? known', PAGE],
  ['24 yesterday stays', U, 'known.userId === userId && known.day === day ? known', 'known.userId === userId ? known', PAGE],
  ["25 the button offers tomorrow's", U, '(!done || assignmentDay(open) === today)', 'true', PAGE],
  ['26 the button offers what is finished here', U, '.filter((a) => !finished.some((u) => u.assignmentId === a.id))', '', PAGE],
  ['27 a workout finished here is not done today', U, 'finished.some((u) => u.day === today) || ', '', PAGE],
  ['28 a refused workout is not read', E, "sync_status IN ('pending', 'dead_letter') OR", "sync_status = 'pending' OR", QUEUE],
  ['29 a finish that waits is not read', E, " OR (sync_status = 'synced' AND assignment_json IS NOT NULL)", '', QUEUE],
  ['30 one bad row stops the list', E, 'return []; // a row nobody can read', 'throw new Error(); // a row nobody can read', QUEUE],
  ['31 protein below zero', `${R}homeRings.ts`, '`${formatCount(Math.max(0, target - eaten))} g`, unit', '`${formatCount(target - eaten)} g`, unit', `${T}homeRings.test.ts`],
  ['32 a zero while the day is not read', `${R}homeRings.ts`, "if (!input.ready) return { value: '—', unit, sub", "if (!input.ready) return { value: '0 g', unit, sub", `${T}homeRings.test.ts`],
  ['33 the wide number runs into the ring', `${R}HomeDial.tsx`, 'DIAL_SIZE - 30', 'DIAL_SIZE - 6', PAGE],
  ['34 old-style figures in the ring', `${R}HomeDial.tsx`, "'lining-nums', ", '', `${PAGE} ${T}HomeDial.web.test.tsx`],
  ['35 Carbs in the simple start', `${R}HomeTiles.tsx`, 'day.simple ? [] : [', '[', PAGE],
  ['36 Connect opens Health', `${R}HomeTiles.tsx`, "noSource && sleep.source !== 'health' ? ", 'false ? ', `${PAGE} ${P}RingsHomeScreen.test.tsx`],
  ['37 Home does not turn with the day', 'src/screens/client/HomeScreen.tsx', 'useToday(rings)', 'useToday(false)', PAGE],
  ['38 the day of food is not read at midnight', 'src/screens/client/HomeScreen.tsx', 'selectedDate, rings && day]', 'selectedDate]', PAGE],
  ['39 back in the app nothing is read', 'src/screens/client/HomeScreen.tsx', '`${refreshing} ${foregrounds}`', "''", PAGE],
  ['40 the logger is not read at all', U, '(await loadActiveWorkoutSession(userId).catch(() => null))?.session ?? null', 'null', HOME],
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
