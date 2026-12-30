/**
 * FAST-TESTS-M: the two required checks "Typecheck, lint, test" and "All switches on" are the last job of their
 * workflow. It collects the parts, always runs, and is green only if every part ended with success and the parts
 * together ran each test file exactly once. This file holds that shape, runs the collecting job's own shell line
 * against every way a part can end, and runs collect.js and the report on made-up results.
 *
 * js-yaml: see prRunSupersede.test.js.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const yaml = require('js-yaml');

const ROOT = path.resolve(__dirname, '..', '..');
const load = (f) => yaml.safeLoad(fs.readFileSync(path.join(ROOT, '.github', 'workflows', f), 'utf8'));
const FIND = "${{ !cancelled() && steps.find.outcome == 'success' }}";
const CASES = [
  ['ci.yml', 'verify', 'checks', '${{ !cancelled() }}'],
  ['all-switches-on.yml', 'all-switches-on', 'typecheck', FIND],
];
const runs = (job) => job.steps.map((s) => s.run).filter(Boolean);

describe.each(CASES)('%s', (file, collector, first, guard) => {
  const { jobs, permissions } = load(file);
  const last = jobs[collector];

  it('the collecting job always runs and needs every other job; no part can be skipped or is allowed to fail', () => {
    expect(last.if).toBe('${{ always() }}');
    expect(last.needs).toEqual(Object.keys(jobs).filter((id) => id !== collector));
    for (const [id, job] of Object.entries(jobs)) {
      if (id !== collector) expect([job.if, job.needs]).toEqual([undefined, undefined]);
      expect(job['continue-on-error']).toBeUndefined();
      for (const s of job.steps) expect(s['continue-on-error']).toBeUndefined();
    }
  });

  it('its first step runs always and is red unless every part ended with success', () => {
    const [step] = last.steps;
    expect([step.if, step.env]).toEqual(['${{ always() }}', { NEEDS: '${{ toJSON(needs) }}' }]);
    const exit = (a, b) =>
      spawnSync('bash', ['-e', '-c', step.run], {
        env: { ...process.env, NEEDS: JSON.stringify({ [first]: { result: a, outputs: {} }, tests: { result: b, outputs: {} } }) },
      }).status;
    expect(exit('success', 'success')).toBe(0);
    for (const bad of ['failure', 'cancelled', 'skipped', '']) {
      expect([bad, exit(bad, 'success')]).not.toEqual([bad, 0]);
      expect([bad, exit('success', bad)]).not.toEqual([bad, 0]);
    }
  });

  it('the parts are cut by the length of the list, none stops another, each hands its result over', () => {
    const { strategy, steps } = jobs.tests;
    expect(strategy['fail-fast']).toBe(false);
    expect(strategy.matrix).toEqual({ part: strategy.matrix.part.map((_, i) => i + 1) });
    const test = steps.find((s) => /^npm test /.test(s.run || ''));
    expect(test.run).toContain('--shard=${{ matrix.part }}/${{ strategy.job-total }} --json --outputFile="$RUNNER_TEMP/tests-${{ matrix.part }}.json"');
    const up = steps.find((s) => /upload-artifact/.test(s.uses || ''));
    expect([up.if, up.with.path]).toEqual([guard, '${{ runner.temp }}/tests-${{ matrix.part }}.json']);
    expect(runs(jobs[first])).toContain('mkdir parts && npx jest --listTests > parts/test-files.txt');
    // Behind any other `if:` the count would be off and the check still green.
    const count = last.steps.filter((s) => s.run === 'node .github/ci-parts/collect.js parts').map((s) => s.if);
    expect(count).toEqual(['${{ !cancelled() }}']);
  });

  it('the token reads only', () => {
    expect(permissions).toEqual({ contents: 'read' });
    for (const job of Object.values(jobs)) expect(job.permissions).toBeUndefined();
  });
});

it('lint, the type check and every guard still run', () => {
  const { checks } = load('ci.yml').jobs;
  const RELEASE = "startsWith(github.ref, 'refs/heads/release/') || startsWith(github.base_ref, 'release/')";
  expect(checks.steps.filter((s) => s.run).map((s) => [s.run, s.if])).toEqual([
    ['npm ci', undefined],
    ['npm run guard:vendors', undefined],
    ['npm run guard:supabase-hermes', undefined],
    ['node scripts/check-expo-module-gradle.js', undefined],
    ['node scripts/check-expected-env.js', undefined],
    ['npm run validate:config', undefined],
    ['npm run lint --if-present', undefined],
    ['npx tsc --noEmit', undefined],
    ['npm run validate:release', RELEASE],
    ['mkdir parts && npx jest --listTests > parts/test-files.txt', '${{ !cancelled() }}'],
  ]);
  const on = load('all-switches-on.yml').jobs;
  expect(runs(on.typecheck)).toContain('npx tsc --noEmit');
  // Each part has an environment of its own, so each one finds the switches and proves that they read on.
  expect(runs(on.tests).slice(1, 3)).toEqual([
    'node .github/all-switches-on/switches.js find',
    expect.stringContaining('.github/all-switches-on/*.check.js'),
  ]);
  expect(runs(on['all-switches-on'])).toContain('node .github/all-switches-on/switches.js report parts/tests-*.json');
});

describe('the scripts of the collecting job', () => {
  let dir;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-parts-'));
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  const suite = (name, failed) => ({
    name: path.join(ROOT, name),
    status: failed ? 'failed' : 'passed',
    message: '',
    assertionResults: [{ status: failed ? 'failed' : 'passed', fullName: `${name} case`, failureMessages: failed ? ['Error: broken'] : [] }],
  });
  const put = (part, ...suites) => {
    const bad = suites.filter((s) => s.status === 'failed').length;
    const r = { success: !bad, numTotalTestSuites: suites.length, numFailedTestSuites: bad, numTotalTests: suites.length };
    Object.assign(r, { numPassedTests: suites.length - bad, numFailedTests: bad, numPendingTests: 0, numTodoTests: 0, testResults: suites });
    fs.writeFileSync(path.join(dir, `tests-${part}.json`), JSON.stringify(r));
  };
  const run = (...args) => {
    const { GITHUB_STEP_SUMMARY: _summary, ...env } = process.env;
    const r = spawnSync(process.execPath, args, { cwd: ROOT, env, encoding: 'utf8' });
    return [r.status, r.stdout];
  };
  const collect = (...listed) => {
    fs.writeFileSync(path.join(dir, 'test-files.txt'), listed.map((f) => `${path.join(ROOT, f)}\n`).join(''));
    return run('.github/ci-parts/collect.js', dir);
  };

  it('green when every listed file ran in exactly one part', () => {
    put(1, suite('a.test.js'));
    put(2, suite('b.test.js'), suite('c.test.js'));
    expect(collect('a.test.js', 'b.test.js', 'c.test.js')).toEqual([0, expect.stringContaining('2 parts: 3 suites, 3 tests (3 passed')]);
  });

  it.each([
    ['a file ran in no part', ['a.test.js', 'b.test.js', 'c.test.js'], ['a.test.js'], ['b.test.js'], 'ran in no part: '],
    ['a file ran in two parts', ['a.test.js', 'b.test.js'], ['a.test.js'], ['b.test.js', 'a.test.js'], 'ran 2 times: '],
    ['a file is not in the list', ['a.test.js'], ['a.test.js'], ['b.test.js'], 'not in the list: '],
    ['the list is empty', [], [], [], 'jest listed no test file'],
  ])('red when %s', (_, listed, one, two, says) => {
    put(1, ...one.map((f) => suite(f)));
    put(2, ...two.map((f) => suite(f)));
    expect(collect(...listed)).toEqual([1, expect.stringContaining(says)]);
  });

  it('red, with the file named, when a part is not green', () => {
    put(1, suite('a.test.js'));
    put(2, suite('b.test.js', true));
    expect(collect('a.test.js', 'b.test.js')).toEqual([1, expect.stringContaining('failed: b.test.js')]);
  });

  it('the all-on list of failing tests goes over all parts together', () => {
    put(1, suite('a.test.js', true));
    put(2, suite('b.test.js'), suite('c.test.js', true));
    const [status, out] = run('.github/all-switches-on/switches.js', 'report', ...[1, 2].map((n) => path.join(dir, `tests-${n}.json`)));
    expect(status).toBe(0);
    expect(out).toContain('2 failed tests in 2 failed suites (of 3 tests in 3 suites)');
    expect(out).toContain('a.test.js :: a.test.js case');
    expect(out).toContain('c.test.js :: c.test.js case');
  });
});
