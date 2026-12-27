/** Lane only, never committed: each part of the repair undone once; its suites must turn red. */
import * as fs from 'fs';
import { spawnSync } from 'child_process';
const R = 'src/components/home/rings/'; const MOVE = `${R}__tests__/movements.test.ts`; const PAGE = 'src/screens/client/__tests__/RingsHomeScreen.today.test.tsx';
const QUEUE = 'src/offline/sync/__tests__/unsentCompletions.test.ts'; const AGAIN = 'src/__tests__/ringsReopenedNoSignal.home.test.tsx';
const M = `${R}movements.ts`; const U = `${R}useWorkoutsToday.ts`; const E = 'src/offline/sync/sync-engine.ts'; const P = 'src/screens/client/home/RingsHomeScreen.tsx';
const SINCE = '(!!kept?.sentSince && !kept.sentSince.includes(id))';
const BREAKS: [string, string, string, string, string][] = [
  ['41 the ring never takes the kept list', M, 'assignments ?? kept?.list', 'assignments', AGAIN],
  ['42 what was sent since is not asked', M, SINCE, 'true', AGAIN],
  ['43 what was sent cannot be read, and it is a zero', M, SINCE, '!kept?.sentSince?.includes(id)', MOVE],
  ['44 what waits cannot be read, and it is a zero', M, '!!unsent && (!!assignments', '(!!assignments', MOVE],
  ['45 Home does not write its read down', U, "if (assignments.status === 'fulfilled') queryClient.setQueryData(ASSIGNMENTS, assignments.value);", '', AGAIN],
  ['46 Home looks at the list once and does not hold it', U, 'const { data, dataUpdatedAt } = useQuery<ClientWorkoutAssignmentWithPlan[]>(', 'const { data, dataUpdatedAt } = ((..._: unknown[]) => queryClient.getQueryState<ClientWorkoutAssignmentWithPlan[]>(ASSIGNMENTS) ?? { data: undefined, dataUpdatedAt: 0 })(', PAGE],
  ["47 yesterday's list counts", U, 'bucketDateLocal(new Date(dataUpdatedAt)) === day && ', '', `${PAGE} ${AGAIN}`],
  ["48 another person's list counts", U, ' && data.every((a) => a?.client_id === userId)', '', `${PAGE} ${AGAIN}`],
  ['49 a zero while the server is asked', U, 'now.settled ? now.sentSince : null', 'now.sentSince', PAGE],
  ['50 the finish is not written into the kept list', E, 'if (parsed && finished) keepFinish(parsed, finished);', '', `${QUEUE} ${AGAIN}`],
  ['51 a refused finish is written as done', E, 'let finished: Partial<ClientWorkoutAssignment> | null = null;', 'let finished: Partial<ClientWorkoutAssignment> | null = {};', QUEUE],
  ['52 the finish makes the list younger', E, '  list.setState({\n', '  list.setState({ dataUpdatedAt: Date.now(),\n', QUEUE],
  ['53 a finish that waits is called sent', E, "sync_status = 'synced' AND assignment_json IS NULL AND logged_at", "sync_status = 'synced' AND logged_at", QUEUE],
  ["54 another person's workouts are called sent", E, "user_id = ? AND sync_status = 'synced' AND assignment_json IS NULL", "(user_id = ? OR 1) AND sync_status = 'synced' AND assignment_json IS NULL", QUEUE],
  ['55 the dash is heard as done', P, "v.value === '\u2014' ? 'not loaded' : ", '', PAGE],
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
}, 300000);
