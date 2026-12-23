// scratch, never merged: profiles of the slow suites and a sample of all suites under several settings, one after another
const { spawnSync, spawn, execSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
jest.setTimeout(23 * 60 * 1000);
const root = path.resolve(__dirname, '../..');
const jestBin = path.join(root, 'node_modules/jest/bin/jest.js');
const env = (extra = {}) => { const e = { ...process.env, ...extra }; delete e.JEST_WORKER_ID; delete e.NODE_ENV; return e; };
const out = (s) => fs.writeSync(1, `PROF ${s}\n`.replace(/\n(?=.)/g, '\nPROF '));

const short = (u) => u.replace(/^file:\/\//, '').replace(root + '/', '').replace(/^.*node_modules\//, 'nm/');
function digest(dir, name) {
  for (const f of fs.readdirSync(dir)) {
    const p = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    const self = new Map(); const byFile = new Map(); const byId = new Map(p.nodes.map((n) => [n.id, n]));
    let total = 0;
    p.samples.forEach((id, i) => {
      const n = byId.get(id); const d = p.timeDeltas[i]; total += d;
      const k = `${n.callFrame.functionName || '(anon)'} ${short(n.callFrame.url)}:${n.callFrame.lineNumber + 1}`;
      self.set(k, (self.get(k) || 0) + d);
      const u = short(n.callFrame.url) || n.callFrame.functionName;
      byFile.set(u, (byFile.get(u) || 0) + d);
    });
    // inclusive time by function name + file
    const parent = new Map(); p.nodes.forEach((n) => (n.children || []).forEach((c) => parent.set(c, n.id)));
    const incl = new Map(); const selfId = new Map();
    p.samples.forEach((id, i) => selfId.set(id, (selfId.get(id) || 0) + p.timeDeltas[i]));
    for (const [id, d] of selfId) {
      const seen = new Set();
      for (let x = id; x !== undefined; x = parent.get(x)) {
        const n = byId.get(x); const k = `${n.callFrame.functionName || '(anon)'} ${short(n.callFrame.url)}:${n.callFrame.lineNumber + 1}`;
        if (!seen.has(k)) { seen.add(k); incl.set(k, (incl.get(k) || 0) + d); }
      }
    }
    const top = (m, c) => [...m].sort((a, b) => b[1] - a[1]).slice(0, c).map(([k, d]) => `${(d / 1e6).toFixed(1)}s ${k}`).join('\n  ');
    out(`== ${name} total ${(total / 1e6).toFixed(1)}s\n self:\n  ${top(self, 22)}\n files:\n  ${top(byFile, 14)}\n inclusive:\n  ${top(incl, 45)}`);
  }
}
const list = fs.readFileSync(path.join(root, 'zzprof.json'), 'utf8');
const cfg = JSON.parse(list);

it('machine', () => {
  out(`cpus ${os.cpus().length} ${os.cpus()[0].model} mem ${(os.totalmem() / 1e9).toFixed(1)} node ${process.version}`);
});
if (cfg.profile) it('profiles', async () => {
  const queue = [...cfg.profile];
  const one = async () => {
    for (let s = queue.shift(); s; s = queue.shift()) {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prof-'));
      const t0 = Date.now(); let err = '';
      await new Promise((r) => {
        const c = spawn(process.execPath, ['--cpu-prof', '--cpu-prof-interval', '2000', '--cpu-prof-dir', dir, jestBin, '--ci', '-i', ...[].concat(s)], { cwd: root, env: env(), stdio: ['ignore', 'ignore', 'pipe'] });
        c.stderr.on('data', (d) => { err = (err + d).slice(-4000); }); c.on('close', r);
      });
      out(`${[].concat(s)[0]} wall ${((Date.now() - t0) / 1000).toFixed(1)}s ${err.split('\n').filter((l) => /^(Tests|Time):/.test(l)).join(' ')}`);
      digest(dir, [].concat(s)[0]); fs.rmSync(dir, { recursive: true });
    }
  };
  await Promise.all(Array.from({ length: cfg.par || 3 }, one));
});
for (const c of cfg.configs || []) it(`config ${c.name}`, () => {
  if (c.clear) execSync(`rm -rf ${c.cache}`);
  const f = path.join(os.tmpdir(), 'r.json');
  const cmd = [...(c.node || []), jestBin, '--ci', '--silent', '--json', `--outputFile=${f}`, `--cacheDirectory=${c.cache}`, ...c.args, '--runTestsByPath', ...cfg.sample];
  const t0 = Date.now();
  const mem = spawn('bash', ['-c', 'm=0; while :; do u=$(free -m | awk \'/Mem:/{print $3}\'); [ "$u" -gt "$m" ] && { m=$u; echo $m; }; sleep 1; done'], { stdio: ['ignore', fs.openSync('/tmp/mem', 'w'), 'ignore'] });
  const cpu0 = os.cpus().reduce((a, x) => a + x.times.user + x.times.sys + x.times.nice, 0);
  const r = spawnSync('/usr/bin/env', ['bash', '-c', `exec "$@"`, 'x', process.execPath, ...cmd], { cwd: root, env: env(c.env), encoding: 'utf8', maxBuffer: 1 << 28 });
  const cpu = os.cpus().reduce((a, x) => a + x.times.user + x.times.sys + x.times.nice, 0) - cpu0;
  mem.kill('SIGKILL');
  const j = JSON.parse(fs.readFileSync(f, 'utf8'));
  const sum = j.testResults.reduce((a, t) => a + (t.endTime - t.startTime), 0) / 1000;
  const du = execSync(`du -sm ${c.cache} | cut -f1; find ${c.cache} -type f | wc -l`, { encoding: 'utf8' }).trim().replace('\n', ' MB, files ');
  out(`CONFIG ${c.name}: wall ${((Date.now() - t0) / 1000).toFixed(1)}s suites ${j.numTotalTestSuites} tests ${j.numTotalTests} failed ${j.numFailedTests} suite-seconds ${sum.toFixed(0)} cpu-seconds ${(cpu / 1000).toFixed(0)} peak MB ${fs.readFileSync('/tmp/mem', 'utf8').trim().split('\n').pop()} cache ${du} exit ${r.status}`);
  if (j.numFailedTests) out(j.testResults.filter((t) => t.status !== 'passed').map((t) => `failed ${short(t.name)}`).join('\n'));
  if (c.slow) out(j.testResults.map((t) => [(t.endTime - t.startTime) / 1000, short(t.name)]).sort((a, b) => b[0] - a[0]).slice(0, 12).map(([s, n]) => `  ${s} ${n}`).join('\n'));
});
