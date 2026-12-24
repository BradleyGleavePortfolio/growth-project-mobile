/** @jest-environment node */
const { spawnSync } = require('child_process'); const fs = require('fs'); const os = require('os'); const path = require('path');
jest.setTimeout(900000);
it('every switch on', () => {
  const f = path.join(os.tmpdir(), 'on.env'); fs.writeFileSync(f, '');
  spawnSync('node', ['.github/all-switches-on/switches.js', 'find'], { env: { ...process.env, GITHUB_ENV: f, GITHUB_OUTPUT: f + '.o', GITHUB_STEP_SUMMARY: f + '.s' }, encoding: 'utf8' });
  const on = Object.fromEntries(fs.readFileSync(f, 'utf8').split('\n').filter((l) => /^[A-Z_0-9]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
  const r = spawnSync('npx', ['jest', '--ci', ...'src/__tests__/inviteStripeStop.table.test.tsx src/screens/coach/consultation/__tests__/stoppedTalk.test.tsx src/screens/coach/consultation/steps/__tests__/practiceCopy.test.ts src/screens/coach/consultation/steps/__tests__/practiceSteps.test.tsx'.split(' '), '--setupFilesAfterEnv', '<rootDir>/jest.setup.js', '<rootDir>/.github/all-switches-on/switchesOn.setup.js'], { env: { ...process.env, ...on }, encoding: 'utf8', maxBuffer: 1e9 });
  const out = (r.stdout + r.stderr).replace(/\x1b\[[0-9;]*m/g, '');
  throw new Error('\nPASS switches ' + Object.keys(on).length + '\n' + (out.match(/^(PASS|FAIL|Tests:|Test Suites:| {2}● (?!Console)).*$/gm) || []).map((l) => 'PASS on| ' + l).join('\n'));
});
