// Throwaway: breaks the two workflows one way at a time; the guard test must go red each time.
const fs = require('fs'); const { spawnSync } = require('child_process');
const D = '.github/workflows/'; const CI = D + 'ci.yml', ALL = D + 'all-switches-on.yml', NEW = D + 'zz-new.yml';
const ENV = "        env:\n          NODE_OPTIONS: --max-old-space-size=8192\n"; const RUN = '        run: npx tsc --noEmit\n';
const cut = (a, b) => (s) => { if (!s.includes(a)) throw new Error('not found: ' + a); return s.replace(a, b); };
const B = [
  ['ci: limit gone', CI, cut(ENV, '')], ['all: limit gone', ALL, cut(ENV, '')],
  ['ci: 4096', CI, cut('=8192', '=4096')], ['all: 6144', ALL, cut('=8192', '=6144')],
  ['ci: other flag', CI, cut('--max-old-space-size', '--max-semi-space-size')],
  ['ci: moved to the job', CI, (s) => cut('    runs-on: ubuntu-latest\n', '    runs-on: ubuntu-latest\n    env:\n      NODE_OPTIONS: --max-old-space-size=8192\n')(cut(ENV, '')(s))],
  ['all: also on the job', ALL, cut('    runs-on: ubuntu-latest\n', '    runs-on: ubuntu-latest\n    env:\n      NODE_OPTIONS: --max-old-space-size=8192\n')],
  ['ci: also on the workflow', CI, cut('jobs:\n', 'env:\n  NODE_OPTIONS: --max-old-space-size=8192\njobs:\n')],
  ['ci: or true', CI, cut(RUN, '        run: npx tsc --noEmit || true\n')], ['all: pipe', ALL, cut(RUN, '        run: npx tsc --noEmit | tee out.txt\n')],
  ['all: continue-on-error', ALL, cut(RUN, '        continue-on-error: true\n' + RUN)],
  ['ci: step gone', CI, cut(RUN, '        run: echo ok\n')], ['all: step gone', ALL, cut(RUN, '        run: echo ok\n')],
  ['a new workflow without the limit', NEW, () => 'name: x\non: workflow_dispatch\njobs:\n  x:\n    runs-on: ubuntu-latest\n    steps:\n      - run: npm run typecheck\n'],
];
const jest = () => { const r = spawnSync('npx', ['jest', '--ci', 'scripts/__tests__/typecheckRoom.test.js'], { encoding: 'utf8' }); return { ok: r.status === 0, out: r.stdout + r.stderr }; };
let bad = 0; const c = jest(); console.log('control', c.ok ? 'green' : 'RED\n' + c.out); if (!c.ok) bad++;
for (const [name, f, change] of B) {
  const old = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null; fs.writeFileSync(f, change(old));
  const r = jest(); const why = (r.out.match(/● .*/g) || []).filter((x, i, a) => a.indexOf(x) === i).map((x) => x.split('›').pop().trim());
  console.log(r.ok ? 'STAYED GREEN' : 'red', '|', name, '|', why.join(' / ') || r.out.slice(0, 300)); if (r.ok || !why.length) bad++;
  old === null ? fs.unlinkSync(f) : fs.writeFileSync(f, old);
}
console.log(B.length, 'breaks,', bad, 'not as wanted'); process.exit(bad ? 1 : 0);
