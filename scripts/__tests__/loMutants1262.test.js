// LO round 1 of #1262, throwaway, never merged: breaks one line at a time and asks the three guard files.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

jest.setTimeout(20 * 60 * 1000);
const ROOT = path.resolve(__dirname, '..', '..');
const CI = '.github/workflows/ci.yml';
const ON = '.github/workflows/all-switches-on.yml';
const CO = '.github/ci-parts/collect.js';
const SW = '.github/all-switches-on/switches.js';
const GUARDS = ['ciParts', 'prRunSupersede', 'allSwitchesOnRequired'].map((n) => `scripts/__tests__/${n}.test.js`);
const guards = () => spawnSync('npx', ['jest', '--ci', ...GUARDS], { cwd: ROOT, encoding: 'utf8' });
const sub = (a, b) => (t) => t.replace(a, () => b);
const ASK = `jq -e 'all(.[]; .result == "success")' <<< "$NEEDS"`;
const COLLECT = '      - name: Every test file ran in exactly one part\n        if: ${{ !cancelled() }}\n';
const M = [];
for (const f of [CI, ON]) {
  M.push([`the result of the parts is not asked, ${f}`, f, sub(ASK, 'true')]);
  M.push([`failure counts as good, ${f}`, f, sub('.result == "success"', '(.result == "success" or .result == "failure")')]);
  M.push([`the first step gone, ${f}`, f, (t) => t.replace(/ {6}- name: Every part ended with success\n[\s\S]*?<<< "\$NEEDS"\n[\s\S]*?<<< "\$NEEDS"\n/, '')]);
  M.push([`collecting job if: !cancelled(), ${f}`, f, sub('if: ${{ always() }}\n    runs-on', 'if: ${{ !cancelled() }}\n    runs-on')]);
  M.push([`first part left out of needs, ${f}`, f, (t) => t.replace(/needs: \[\w+, tests\]/, 'needs: [tests]')]);
  M.push([`first step may fail, ${f}`, f, sub('- name: Every part ended with success\n', '- name: Every part ended with success\n        continue-on-error: true\n')]);
  M.push([`the counting step switched off by an if, ${f}`, f, sub(COLLECT, COLLECT.replace('${{ !cancelled() }}', '${{ false }}'))]);
  M.push([`the tests end with || true, ${f}`, f, (t) => t.replace(/(run: npm test --if-present .*)\n/, '$1 || true\n')]);
  M.push([`a part run again cannot hand over its new result (no overwrite), ${f}`, f, (t) => t.replace(/ {10}# A part that is run again.*\n {10}overwrite: true\n/, '')]);
  M.push([`one test left out by a path rule in the parts, ${f}`, f, sub('--passWithNoTests', '--passWithNoTests --testPathIgnorePatterns analytics')]);
}
M.push(['lint only on push, ci.yml', CI, sub('run: npm run lint --if-present', "if: github.event_name == 'push'\n        run: npm run lint --if-present")]);
M.push(['type check only on push, ci.yml', CI, sub('run: npx tsc --noEmit', "if: github.event_name == 'push'\n        run: npx tsc --noEmit")]);
M.push(['release step without its if, ci.yml', CI, (t) => t.replace(/ {8}if: startsWith\(github\.ref.*\n/, '')]);
M.push(['a missing file passes, collect.js', CO, sub('for (const f of listed) if (!ran.has(f)) problems.push(`ran in no part: ${f}`);\n', '')]);
M.push(['a double file passes, collect.js', CO, sub('if (n > 1)', 'if (n > 2)')]);
M.push(['a red part passes by r.success, collect.js', CO, sub('if (!r.success) problems', 'if (false) problems')]);
M.push(['a red file passes, collect.js', CO, sub("if (s.status === 'failed') problems", 'if (false) problems')]);
M.push(['neither red part nor red file seen, collect.js', CO, (t) => t.replace('if (!r.success) problems', 'if (false) problems').replace("if (s.status === 'failed') problems", 'if (false) problems')]);
M.push(['ends 0 with problems, collect.js', CO, sub('problems.length ? 1 : 0', '0')]);
M.push(['reads only the first part, collect.js', CO, sub('.sort();', '.sort().slice(0, 1);')]);
M.push(['report counts the last part only, switches.js', SW, sub('files.map(readJson)', 'files.slice(-1).map(readJson)')]);

const rows = [];
afterAll(() => {
  process.stdout.write(`\nLO-TABLE\n${rows.map((r) => `LO| ${r.join(' | ')}`).join('\n')}\nLO-END\n`);
});

it('control: nothing broken is green', () => {
  const r = guards();
  rows.push(['control', r.status]);
  expect(r.status).toBe(0);
});

it.each(M)('%s', (name, file, fn) => {
  const p = path.join(ROOT, file);
  const was = fs.readFileSync(p, 'utf8');
  const now = fn(was);
  expect(now).not.toBe(was);
  try {
    fs.writeFileSync(p, now);
    const r = guards();
    const first = (r.stderr.match(/● .*/g) || []).slice(0, 1).join('');
    rows.push([r.status ? 'RED' : 'STAYS GREEN', name, first.slice(0, 150)]);
  } finally {
    fs.writeFileSync(p, was);
  }
});

describe('collect.js on results a runner could hand over', () => {
  const run = (list, parts) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lo-'));
    if (list !== null) fs.writeFileSync(path.join(dir, 'test-files.txt'), list);
    Object.entries(parts).forEach(([n, v]) => fs.writeFileSync(path.join(dir, n), typeof v === 'string' ? v : JSON.stringify(v)));
    const r = spawnSync(process.execPath, [CO, dir], { cwd: ROOT, encoding: 'utf8' });
    return [r.status, `${r.stdout}${r.stderr}`.split('\n').filter((l) => /error/i.test(l)).slice(0, 2).join(' // ').slice(0, 160)];
  };
  const part = (names, o = {}) => ({ success: true, numTotalTestSuites: names.length, numTotalTests: names.length, numPassedTests: names.length, numPendingTests: 0, numTodoTests: 0, numFailedTests: 0, testResults: names.map((name) => ({ name, status: 'passed' })), ...o });
  it.each([
    ['good', '/a\n/b\n', { 'tests-1.json': part(['/a']), 'tests-2.json': part(['/b']) }, 0],
    ['jest stopped half way: success false, no red file', '/a\n/b\n', { 'tests-1.json': part(['/a'], { success: false }), 'tests-2.json': part(['/b']) }, 1],
    ['half a result file', '/a\n', { 'tests-1.json': '{"success":true,"testRes' }, 1],
    ['an empty result file', '/a\n', { 'tests-1.json': '' }, 1],
    ['no list', null, { 'tests-1.json': part(['/a']) }, 1],
    ['no result at all', '/a\n', {}, 1],
    ['the same part twice under two names', '/a\n', { 'tests-1.json': part(['/a']), 'tests-3.json': part(['/a']) }, 1],
    ['a suite that could not start', '/a\n', { 'tests-1.json': part([], { success: false, testResults: [{ name: '/a', status: 'failed' }] }) }, 1],
  ])('%s', (name, list, parts, want) => {
    const [status, says] = run(list, parts);
    rows.push([status === want ? 'as wanted' : 'WRONG', `collect.js: ${name}`, `exit ${status}`, says]);
    expect(status).toBe(want);
  });
});
