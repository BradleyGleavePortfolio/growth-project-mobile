// throwaway, never merged: each limit undone once, and the type check and lint with room enough
const { spawnSync } = require('child_process');
const fs = require('fs');
const F = 'src/offline/sync/sync-engine.ts';
const whole = fs.readFileSync(F, 'utf8');
const T = ['src/__tests__/workoutOwnerAtSend.engine.test.ts', 'src/__tests__/signOutSecondPerson.app.test.tsx', 'src/__tests__/signOutLateSend.app.test.tsx', 'src/__tests__/signOutSilentDatabase.app.test.tsx'];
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
test('nothing undone', () => { expect(run('nothing')).toBe(0); });
test.each([
  ['before each row of the queue', ' || !(await isSignedIn(currentUserId))', ''],
  ['before the first request of a row', "    if (!(await isSignedIn(row.user_id))) return 'kept';\n    if (!serverId) {", '    if (!serverId) {'],
  ['before the update that follows', "        if (!(await isSignedIn(row.user_id))) return 'kept';\n", ''],
  ['before done for the coach', '    if (!(await isSignedIn(owner))) return false;\n', ''],
  ['the owner of the row in the query', 'WHERE sync_status = \'pending\'\n        AND user_id = ?`,\n    [currentUserId]', "WHERE sync_status = 'pending'`,\n    []"],
])('%s', (label, from, to) => {
  expect(whole.split(from)).toHaveLength(2);
  fs.writeFileSync(F, whole.split(from).join(to));
  expect(run(label)).toBeGreaterThan(0);
});
test('types', () => { const r = node(['node_modules/typescript/bin/tsc', '--noEmit'], 9000); say(`TSC exit ${r.status} ${r.stdout.slice(0, 3000)}${r.stderr.slice(-300)}`); expect(r.status).toBe(0); });
test('lint', () => { const r = node(['node_modules/eslint/bin/eslint.js', F, 'src/services/authActions.ts', ...T]); say(`LINT exit ${r.status} ${r.stdout.slice(0, 3000)}`); expect(r.status).toBe(0); });
