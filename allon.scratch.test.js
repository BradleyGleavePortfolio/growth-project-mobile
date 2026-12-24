const { spawnSync } = require('child_process'); const fs = require('fs'); const os = require('os'); const path = require('path');
jest.setTimeout(1_200_000);
it('the changed files with every switch on, as the workflow turns them on', () => {
  const file = path.join(os.tmpdir(), 'allon.env'); fs.writeFileSync(file, '');
  const env = { ...process.env, GITHUB_ENV: file, GITHUB_STEP_SUMMARY: path.join(os.tmpdir(), 'sum'), JEST_WORKER_ID: undefined };
  const found = spawnSync('node', ['.github/all-switches-on/switches.js', 'find'], { encoding: 'utf8', env });
  const set = Object.fromEntries(fs.readFileSync(file, 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
  const T = 'src/screens/community/__tests__/';
  const r = spawnSync('npx', ['jest', '--ci', ...['communityAnswersInSight', 'communityPagesStyleC', 'COMMUNITYCM.unsent', 'sentReplyInView', 'FIX1085.dmListRouted', 'CommunityDmListScreen', 'communityScreens', 'communityEventsScreens'].map((f) => `${T}${f}.test.tsx`), '--setupFilesAfterEnv', '<rootDir>/jest.setup.js', '<rootDir>/.github/all-switches-on/switchesOn.setup.js'], { encoding: 'utf8', maxBuffer: 1e9, env: { ...env, ...set } });
  const all = `${r.stdout}\n${r.stderr}`.replace(/\x1b\[[0-9;]*m/g, '');
  fs.writeSync(1, `ALLON switches set ${Object.keys(set).length}, find ${found.status}\n${all.split('\n').filter((l) => /^(PASS|FAIL|Tests:|Test Suites:)|^  ● (?!Console)/.test(l)).map((l) => `ALLON ${l}`).join('\n')}\n`);
  expect(r.status).toBe(0);
});
