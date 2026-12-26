/**
 * TYPECHECK-ROOM-M (agent alm): the type check of the whole app has more memory than Node gives itself (about 4 GB).
 * On 2026-12-26 the required check "Typecheck, lint, test" ended with "JavaScript heap out of memory" for three small
 * changes without a type error. So every workflow step that runs tsc sets a limit of its own. The job does not: every
 * jest worker would inherit it.
 *
 * js-yaml is jest's own dependency, as prRunSupersede.test.js explains.
 */
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');

const DIR = path.resolve(__dirname, '..', '..', '.github', 'workflows');
// In MB, chosen on 2026-12-26: at least half as much again as tsc needed that day. Raise it here and there together.
const LEAST_MB = 8192;
const TYPECHECK = /\btsc\b|\bnpm run typecheck\b/;
const heapMb = (env) => Number((/--max[-_]old[-_]space[-_]size=(\d+)/.exec((env || {}).NODE_OPTIONS) || [])[1] || 0);

// ci-lane.yml is no file of main: a throwaway test branch adds it to the tree it tests.
const FILES = fs.readdirSync(DIR).filter((f) => /\.ya?ml$/.test(f) && f !== 'ci-lane.yml');
const docs = FILES.map((file) => ({ file, doc: yaml.safeLoad(fs.readFileSync(path.join(DIR, file), 'utf8')) }));
const checks = docs.flatMap(({ file, doc }) =>
  Object.entries(doc.jobs).flatMap(([job, { steps = [] }]) =>
    steps.filter((s) => TYPECHECK.test(s.run || '')).map((step) => ({ file, where: `${file}, job ${job}`, step })),
  ),
);

describe('the type check of the whole app has room', () => {
  it('both required workflows run it, so the rules below look at something', () => {
    expect(checks.map((c) => c.file)).toEqual(expect.arrayContaining(['ci.yml', 'all-switches-on.yml']));
  });

  it.each(checks.map((c) => [c.where, c.step]))('%s: the step itself sets the limit', (_where, step) => {
    expect(heapMb(step.env)).toBeGreaterThanOrEqual(LEAST_MB);
  });

  it.each(checks.map((c) => [c.where, c.step]))('%s: a wrong type fails the step', (_where, step) => {
    // Alone in its step: a pipe or "|| true" behind it would hide its answer.
    expect(step.run.trim()).toMatch(/^(npx tsc --noEmit|npm run typecheck)$/);
    expect(step['continue-on-error']).toBeUndefined();
  });

  it('no workflow and no job sets the limit for all of its steps', () => {
    const wide = docs.flatMap(({ file, doc }) => [doc, ...Object.values(doc.jobs)].filter((x) => heapMb(x.env)).map(() => file));
    expect(wide).toEqual([]);
  });
});
