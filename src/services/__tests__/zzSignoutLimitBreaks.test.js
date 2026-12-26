// throwaway, never merged: each limit undone once, and the type check and lint with room enough
const { spawnSync } = require('child_process');
const fs = require('fs');
const F = process.env.BF || 'src/screens/client/ActiveWorkoutScreen.tsx';
const whole = fs.readFileSync(F, 'utf8');
const T = ['src/__tests__/finishOwner.screen.test.tsx', 'src/__tests__/signOutFinishWaits.app.test.tsx', 'src/__tests__/workoutOwnerAtSend.engine.test.ts'];
jest.setTimeout(900000);
const node = (args, heap = 2048) => spawnSync(process.execPath, [`--max-old-space-size=${heap}`, ...args], { encoding: 'utf8', maxBuffer: 1e9, env: { ...process.env, JEST_WORKER_ID: undefined } });
const say = (s) => process.stderr.write(`\n● ${s}\n`);
function run(label) {
  const out = `/tmp/o${Math.random()}.json`;
  node(['node_modules/jest/bin/jest.js', '--ci', '--json', `--outputFile=${out}`, ...T]);
  const r = JSON.parse(fs.readFileSync(out, 'utf8'));
  const red = r.testResults.flatMap((f) => f.assertionResults.filter((a) => a.status === 'failed').map((a) => a.title));
  say(`BREAK ${label}: ${red.length} of ${r.numTotalTests} red`); r.testResults.filter((f)=>f.assertionResults.length===0).forEach((f)=>say('NOT RUN '+f.name+' '+f.message.slice(0,1500))); if (label==='nothing') r.testResults.flatMap((f)=>f.assertionResults).filter((a)=>a.status==='failed').forEach((a)=>say('WHY '+a.title+' '+a.failureMessages.join(' ').slice(0,900))); red.forEach((t) => say(`  [${label}] ${t}`));
  return red.length;
}
afterEach(() => fs.writeFileSync(F, whole));
test('nothing undone', () => { expect(run('nothing')).toBe(0); });
const L1 = 'if (!stillSignedIn()) {', L2 = ' && !queued && stillSignedIn()) {';
test.each([
  ['the look before the workout', [[L1, 'if (false) {']]],
  ['the look before done', [[L2, ' && !queued) {']]],
  ['both, as without the change', [[L1, 'if (false) {'], [L2, ' && !queued) {']]],
  ['a name that cannot be read is somebody else', [['(now ? now === userId : authEpoch() === tappedIn)', 'now === userId']]],
  ['a name that cannot be read is never somebody else', [['(now ? now === userId : authEpoch() === tappedIn)', '!now || now === userId']]],
  ['the key is not let go', [['if (queued) releaseQueuedWorkout(queueKey, new Error(', 'if (false) releaseQueuedWorkout(queueKey, new Error(']]],
])('%s', (label, swaps) => {
  let t = whole;
  for (const [from, to] of swaps) { expect(t.split(from)).toHaveLength(2); t = t.split(from).join(to); }
  fs.writeFileSync(F, t);
  expect(run(label)).toBeGreaterThan(0);
});
test.each([['the person of the row', 'row.user_id ?? finishedAs', 'finishedAs'], ['the person who finished', 'row.user_id ?? finishedAs', 'row.user_id']])('engine: %s', (label, from, to) => {
  const E = 'src/offline/sync/sync-engine.ts'; const e = fs.readFileSync(E, 'utf8');
  expect(e.split(from)).toHaveLength(2);
  try { fs.writeFileSync(E, e.split(from).join(to)); expect(run(label)).toBeGreaterThan(0); } finally { fs.writeFileSync(E, e); }
});
test('types', () => { const r = node(['node_modules/typescript/bin/tsc', '--noEmit'], 9000); say(`TSC exit ${r.status} ${r.stdout.slice(0, 3000)}${r.stderr.slice(-300)}`); expect(r.status).toBe(0); });
test('lint', () => { const r = node(['node_modules/eslint/bin/eslint.js', F, ...T]); say(`LINT exit ${r.status} ${r.stdout.slice(0, 3000)}`); expect(r.status).toBe(0); });
