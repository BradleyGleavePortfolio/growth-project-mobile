// throwaway, never merged: each limit undone once, and the type check and lint with room enough
const { spawnSync } = require('child_process');
const fs = require('fs');
const F = 'src/services/authActions.ts';
const whole = fs.readFileSync(F, 'utf8');
const T = ['src/services/__tests__/authActions.signOutLimit.test.ts', 'src/services/__tests__/authActions.signOutUnsynced.test.ts', 'src/__tests__/signOutSilentDatabase.app.test.tsx'];
jest.setTimeout(900000);
const node = (args, heap = 2048) => spawnSync(process.execPath, [`--max-old-space-size=${heap}`, ...args], { encoding: 'utf8', maxBuffer: 1e9, env: { ...process.env, JEST_WORKER_ID: undefined } });
const say = (s) => process.stderr.write(`\n● ${s}\n`);
function run(label) {
  const out = `/tmp/o${Math.random()}.json`;
  node(['node_modules/jest/bin/jest.js', '--ci', '--json', `--outputFile=${out}`, ...T]);
  const r = JSON.parse(fs.readFileSync(out, 'utf8'));
  const red = r.testResults.flatMap((f) => f.assertionResults.filter((a) => a.status === 'failed').map((a) => a.title));
  say(`BREAK ${label}: ${red.length} of ${r.numTotalTests} red`); red.forEach((t) => say(`  [${label}] ${t}`));
  return red.length;
}
afterEach(() => fs.writeFileSync(F, whole));
const count = "withStartupTimeout(countQueuedWorkouts(userId, { includeParked: true }), 'unsent workouts', countMs)";
const removal = "withStartupTimeout(deleteWorkoutLogsForUser(signingOutUserId), 'removal of the workouts', WORKOUT_REMOVE_MS)";
test('nothing undone', () => { expect(run('nothing')).toBe(0); });
test('all as on main', () => {
  fs.writeFileSync(F, fs.readFileSync('.main-authActions.txt', 'utf8'));
  expect(run('main')).toBeGreaterThan(0);
});
