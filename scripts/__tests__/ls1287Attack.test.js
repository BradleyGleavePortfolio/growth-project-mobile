/** Throwaway attack test of review seat LS for #1287. It changes the checkout of the throwaway runner; never merge. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

jest.setTimeout(900000);
const ROOT = path.resolve(__dirname, '..', '..');
const at = (f) => path.join(ROOT, f);
const CI = '.github/workflows/ci.yml';
const ALL = '.github/workflows/all-switches-on.yml';
const PKG = 'package.json';
const fx = (n) => fs.readFileSync(path.join(__dirname, 'fixtures', 'ls1287', n), 'utf8');
const ENV = '        env:\n          NODE_OPTIONS: --max-old-space-size=8192\n';
const RUN = '        run: npx tsc --noEmit\n';
const JOB = '    runs-on: ubuntu-latest\n';
const cut = (a, b) => (s) => {
  if (!s.includes(a)) throw new Error('not found: ' + a);
  return s.replace(a, () => b);
};
const wf = (steps) => () => `name: x\non: workflow_dispatch\njobs:\n  x:\n    runs-on: ubuntu-latest\n    steps:\n${steps}`;
const GUARD = 'scripts/__tests__/typecheckRoom.test.js';
const NEAR = ['scripts/__tests__/prRunSupersede.test.js', 'scripts/__tests__/allSwitchesOnRequired.test.js'];

function jestOn(files) {
  const r = spawnSync('npx', ['jest', '--ci', ...files], { cwd: ROOT, encoding: 'utf8' });
  const out = r.stdout + r.stderr;
  const why = [...new Set((out.match(/● .*/g) || []).map((x) => x.split('›').pop().trim()))];
  return { red: r.status !== 0, why };
}
const lines = [];
function run(name, change, near) {
  const old = {};
  try {
    for (const [f, fn] of Object.entries(change)) {
      old[f] = fs.existsSync(at(f)) ? fs.readFileSync(at(f), 'utf8') : null;
      fs.writeFileSync(at(f), fn(old[f]));
    }
    const g = jestOn([GUARD]);
    const n = near ? jestOn(NEAR) : null;
    lines.push(`LS1287 ${g.red ? 'RED  ' : 'GREEN'} | ${name} | ${g.why.join(' / ')}${n ? ` || neighbours ${n.red ? 'RED' : 'GREEN'}: ${n.why.join(' / ').slice(0, 300)}` : ''}`);
    return g;
  } finally {
    for (const [f, s] of Object.entries(old)) s === null ? fs.unlinkSync(at(f)) : fs.writeFileSync(at(f), s);
  }
}
afterAll(() => process.stdout.write('\n' + lines.join('\n') + '\n'));

const LIMIT = 'the step itself sets the limit';
const WRONG = 'a wrong type fails the step';
const BOTH = 'both required workflows run it, so the rules below look at something';
const WIDE = 'no workflow and no job sets the limit for all of its steps';

it('control: green as it stands', () => expect(run('control', {}, true).red).toBe(false));

// Parts undone: the named case must turn red.
it.each([
  ['1 ci: limit gone, comment stays', { [CI]: cut(ENV, '') }, LIMIT],
  ['2 all: limit gone, comment stays', { [ALL]: cut(ENV, '') }, LIMIT],
  ['3 ci: 8191', { [CI]: cut('=8192', '=8191') }, LIMIT],
  ['4 all: semicolon true', { [ALL]: cut(RUN, '        run: npx tsc --noEmit; true\n') }, WRONG],
  ['5 ci: exit 0 behind it', { [CI]: cut(RUN, '        run: npx tsc --noEmit || exit 0\n') }, WRONG],
  ['6 ci: set +e, more lines', { [CI]: cut(RUN, '        run: |\n          set +e\n          npx tsc --noEmit\n          echo done\n') }, WRONG],
  ['7 ci: env -u NODE_OPTIONS, a limit nobody reads', { [CI]: cut(RUN, '        run: env -u NODE_OPTIONS npx tsc --noEmit\n') }, WRONG],
  ['8 all: limit on the workflow', { [ALL]: cut('jobs:\n', 'env:\n  NODE_OPTIONS: --max-old-space-size=8192\njobs:\n') }, WIDE],
  ['9 all: tsc now inside a script', { [ALL]: cut(RUN, '        run: bash scripts/check-types.sh\n') }, BOTH],
  ['10 new file x.yaml, node node_modules/typescript/bin/tsc', { '.github/workflows/zz.yaml': wf('      - run: node node_modules/typescript/bin/tsc --noEmit\n') }, LIMIT],
  ['11 new file, npm run tsc, no limit', { '.github/workflows/zz.yml': wf('      - run: npm run tsc\n') }, LIMIT],
  ['12 second tsc in a job of its own without a limit', { [CI]: (s) => `${s}\n  types:\n    runs-on: ubuntu-latest\n    steps:\n      - run: npx tsc --noEmit\n` }, LIMIT],
])('undone %s', (name, change, want) => {
  const g = run(name, change);
  expect(g.why.join(' / ')).toContain(want);
});

// The join with #1262.
const allGood = () => cut(RUN, ENV + RUN)(fx('all.lost.txt'));
const conflict = fx('all.conflict.txt');
const ours = conflict.replace(/<<<<<<< .*\n([\s\S]*?)=======\n([\s\S]*?)>>>>>>> .*\n/g, (_m, a) => a);
const theirs = conflict.replace(/<<<<<<< .*\n([\s\S]*?)=======\n([\s\S]*?)>>>>>>> .*\n/g, (_m, _a, b) => b);
it.each([
  ['J1 both carried over', fx('ci.joined.txt'), allGood(), false],
  ['J2 lost in ci.yml', fx('ci.lost.txt'), allGood(), true],
  ['J3 lost in all-switches-on.yml', fx('ci.joined.txt'), fx('all.lost.txt'), true],
  ['J4 conflict solved with the side of #1262 only', fx('ci.joined.txt'), theirs, true],
  ['J5 conflict solved with the side of #1287 only', fx('ci.joined.txt'), ours, true],
])('join %s', (name, ci, all, red) => {
  expect(run(name, { [CI]: () => ci, [ALL]: () => all }).red).toBe(red);
});

// Looking for blind spots: only the table counts, whatever comes out.
it.each([
  ['B1 ci: if false on the step', { [CI]: cut('      - name: Typecheck\n', '      - name: Typecheck\n        if: false\n') }, true],
  ['B2 all: if false on the step', { [ALL]: cut("      - name: Typecheck\n        if: ${{ !cancelled() && steps.find.outcome == 'success' }}\n", '      - name: Typecheck\n        if: false\n') }, true],
  ['B3 ci: continue-on-error on the job', { [CI]: cut(JOB, JOB + '    continue-on-error: true\n') }, true],
  ['B4 all: continue-on-error on the job', { [ALL]: cut(JOB, JOB + '    continue-on-error: true\n') }, true],
  ['B5 ci: a shell that hides the answer', { [CI]: cut(RUN, '        shell: bash -c "bash {0} || true"\n' + RUN) }, true],
  ['B6 ci: 819200, more than the machine', { [CI]: cut('=8192', '=819200') }, false],
  ['B7 ci: a second, smaller limit behind it', { [CI]: cut('=8192', '=8192 --max-old-space-size=2048') }, false],
  ['B8 ci: limit for all later steps through GITHUB_ENV', { [CI]: cut('      - name: Typecheck\n', '      - run: echo "NODE_OPTIONS=--max-old-space-size=8192" >> "$GITHUB_ENV"\n\n      - name: Typecheck\n') }, false],
  ['B9 ci: limit on the step Test', { [CI]: cut('        run: npm test', ENV + '        run: npm test') }, false],
  ['B10 new file: npm run -s typecheck', { '.github/workflows/zz.yml': wf('      - run: npm run -s typecheck\n') }, false],
  ['B11 new file: a script that calls it', { '.github/workflows/zz.yml': wf('      - run: bash scripts/check-types.sh\n') }, false],
  ['B12 ci: npm run typecheck, and the script hides the answer', { [CI]: cut(RUN, '        run: npm run typecheck\n'), [PKG]: cut('"typecheck": "tsc --noEmit"', '"typecheck": "tsc --noEmit || true"') }, false],
  ['B13 ci: the step moved to a job that is not required', { [CI]: (s) => `${cut(RUN, '        run: echo ok\n')(s)}\n  types:\n    name: Types\n    runs-on: ubuntu-latest\n    steps:\n      - name: Typecheck\n${ENV}${RUN}` }, true],
  ['B14 all: the step moved to a job that is not required', { [ALL]: (s) => `${cut(RUN, '        run: echo ok\n')(s)}\n  types:\n    name: Types\n    runs-on: ubuntu-latest\n    steps:\n      - name: Typecheck\n${ENV}${RUN}` }, true],
])('blind %s', (name, change, near) => {
  run(name, change, near);
});

// A tsc that dies: what the step says, through the same words the step runs, in the shell GitHub uses.
describe('a tsc that is killed', () => {
  let dir;
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ls1287-'));
    fs.mkdirSync(path.join(dir, 'node_modules', '.bin'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'package.json'), '{"name":"x","version":"1.0.0"}');
    fs.writeFileSync(
      path.join(dir, 'node_modules', '.bin', 'tsc'),
      '#!/usr/bin/env node\nconst w = process.env.LS_END;\nconsole.log("limit", Math.round(require("v8").getHeapStatistics().heap_size_limit / 1048576));\n' +
        'if (/^SIG/.test(w)) { process.kill(process.pid, w); setTimeout(() => {}, 5000); } else process.exit(Number(w));\n',
      { mode: 0o755 },
    );
    fs.writeFileSync(path.join(dir, 'step.sh'), 'npx tsc --noEmit');
  });
  it.each(['0', '2', '134', 'SIGKILL', 'SIGABRT', 'SIGSEGV', 'SIGTERM'])('ends with %s', (end) => {
    const { NODE_OPTIONS: _n, ...env } = process.env;
    const bare = spawnSync('bash', ['-e', 'step.sh'], { cwd: dir, encoding: 'utf8', env: { ...env, LS_END: end } });
    const r = spawnSync('bash', ['-e', 'step.sh'], { cwd: dir, encoding: 'utf8', env: { ...env, LS_END: end, NODE_OPTIONS: '--max-old-space-size=8192' } });
    lines.push(`LS1287 tsc ends ${end}: step status ${r.status} signal ${r.signal}; tsc read ${r.stdout.trim()}; without NODE_OPTIONS ${bare.stdout.trim()} status ${bare.status}`);
    expect(r.status === 0 && r.signal === null).toBe(end === '0');
    expect(Number(/limit (\d+)/.exec(r.stdout)[1])).toBeGreaterThanOrEqual(8192);
  });
});
