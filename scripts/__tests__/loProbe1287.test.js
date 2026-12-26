// Throwaway probe of review seat LO for the pull request 1287. Never merged.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const FIX = path.join(__dirname, 'fixtures', 'lo1287');
const wf = path.join(ROOT, '.github', 'workflows');
const base = Object.fromEntries(
  fs.readdirSync(wf).filter((f) => f !== 'ci-lane.yml').map((f) => [f, fs.readFileSync(path.join(wf, f), 'utf8')]),
);
const fix = (f) => fs.readFileSync(path.join(FIX, f), 'utf8');
const RUN = '        run: npx tsc --noEmit\n';
const ENV = '        env:\n          NODE_OPTIONS: --max-old-space-size=8192\n';
const swap = (file, from, to) => (t) => {
  if (t[file].split(from).length !== 2) throw new Error(`not once in ${file}: ${from}`);
  return { ...t, [file]: t[file].replace(from, () => to) };
};
const add = (run, extra = '') => (t) => ({
  ...t,
  'zz-lo.yml': `name: zz\non: workflow_dispatch\njobs:\n  x:\n    runs-on: ubuntu-latest\n${extra}    steps:\n      - run: ${run}\n`,
});

function guard(tree) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lo1287-'));
  fs.mkdirSync(path.join(dir, '.github', 'workflows'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'scripts', '__tests__'), { recursive: true });
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(dir, 'node_modules'));
  fs.writeFileSync(path.join(dir, 'package.json'), '{"name":"lo1287"}');
  fs.copyFileSync(path.join(__dirname, 'typecheckRoom.test.js'), path.join(dir, 'scripts', '__tests__', 'typecheckRoom.test.js'));
  for (const [f, s] of Object.entries(tree)) fs.writeFileSync(path.join(dir, '.github', 'workflows', f), s);
  const out = path.join(dir, 'out.json');
  spawnSync(process.execPath, [path.join(ROOT, 'node_modules', 'jest', 'bin', 'jest.js'), '--rootDir', dir, '--ci', '--json',
    `--outputFile=${out}`, '--config', JSON.stringify({ testEnvironment: 'node', transform: {} })], { cwd: dir, env: { ...process.env, JEST_WORKER_ID: undefined } });
  const r = JSON.parse(fs.readFileSync(out, 'utf8'));
  const all = r.testResults.flatMap((x) => x.assertionResults);
  return { total: all.length, red: all.filter((x) => x.status === 'failed').map((x) => x.title), fileRed: r.success === false && all.length === 0 };
}

const CI = 'ci.yml, job verify';
const ALL = 'all-switches-on.yml, job all-switches-on';
const LIMIT = ': the step itself sets the limit';
const SAYS_NO = ': a wrong type fails the step';
const WIDE = 'no workflow and no job sets the limit for all of its steps';
const table = [];
const see = (name, tree) => {
  const g = guard(tree);
  table.push(`LO1287 | ${name} | cases ${g.total} | ${g.fileRed ? 'the file itself is red' : g.red.length ? 'RED ' + g.red.join(' / ') : 'green'}`);
  return g;
};
afterAll(() => process.stdout.write(`\n${table.join('\n')}\n`));
jest.setTimeout(60000);

test('control: the head is green, six cases', () => {
  const g = see('control', base);
  expect(g).toEqual({ total: 6, red: [], fileRed: false });
});

const all = 'all-switches-on.yml';
test.each([
  ['1 ci.yml without the limit', swap('ci.yml', ENV, ''), [CI + LIMIT]],
  ['2 all-switches-on.yml without the limit', swap(all, ENV, ''), [ALL + LIMIT]],
  ['3 ci.yml one MB short', swap('ci.yml', '=8192', '=8191'), [CI + LIMIT]],
  ['4 all-switches-on.yml: moved to the job', (t) => swap(all, '    timeout-minutes: 60\n', '    timeout-minutes: 60\n    env:\n      NODE_OPTIONS: --max-old-space-size=8192\n')(swap(all, ENV, '')(t)), [ALL + LIMIT, WIDE]],
  ['5 ci.yml: a word after tsc that ends well', swap('ci.yml', RUN, '        run: npx tsc --noEmit; echo done\n'), [CI + SAYS_NO]],
  ['6 all-switches-on.yml: continue-on-error', swap(all, RUN, '        continue-on-error: true\n' + RUN), [ALL + SAYS_NO]],
  ['7 a new workflow, npm run tsc, no limit', add('npm run tsc'), ['zz-lo.yml, job x' + LIMIT, 'zz-lo.yml, job x' + SAYS_NO]],
  ['8 1262 taken whole, both files', (t) => ({ ...t, 'ci.yml': fix('ci.1262.yml'), [all]: fix('all.1262.yml') }), ['ci.yml, job checks' + LIMIT, 'all-switches-on.yml, job typecheck' + LIMIT]],
  ['9 1262: ci.yml joined, the lines lost in all-switches-on.yml', (t) => ({ ...t, 'ci.yml': fix('ci.joined.yml'), [all]: fix('all.1262.yml') }), ['all-switches-on.yml, job typecheck' + LIMIT]],
  ['10 1262 joined as the body says', (t) => ({ ...t, 'ci.yml': fix('ci.joined.yml'), [all]: fix('all.joined.yml') }), []],
])('%s', (name, change, red) => {
  expect(see(name, change({ ...base })).red.sort()).toEqual([...red].sort());
});

test('11 both steps gone: the file is red', () => {
  const step = (t, f) => t[f].slice(t[f].indexOf('      - name: Typecheck\n'), t[f].indexOf(RUN) + RUN.length);
  const g = see('11 both steps gone', { ...base, 'ci.yml': base['ci.yml'].replace(step(base, 'ci.yml'), ''), [all]: base[all].replace(step(base, all), '') });
  expect(g.fileRed || g.red.length > 0).toBe(true);
});

// What the guard does not see; written down, not judged here.
test.each([
  ['a new workflow, npm run -s typecheck', add('npm run -s typecheck')],
  ['a new workflow, yarn typecheck', add('yarn typecheck')],
  ['ci.yml: the job may fail (continue-on-error on the job)', swap('ci.yml', '    name: Typecheck, lint, test\n', '    name: Typecheck, lint, test\n    continue-on-error: true\n')],
  ['ci.yml: the step never runs (if: false)', swap('ci.yml', RUN, '        if: false\n' + RUN)],
  ['ci.yml: the limit for later steps through GITHUB_ENV', swap('ci.yml', '      - name: Lint\n', '      - run: echo "NODE_OPTIONS=--max-old-space-size=8192" >> "$GITHUB_ENV"\n      - name: Lint\n')],
  ['a step that only names tsc in an echo', add('echo "tsc is next"')],
])('look: %s', (name, change) => {
  expect(see('look: ' + name, change({ ...base })).total).toBeGreaterThan(0);
});
