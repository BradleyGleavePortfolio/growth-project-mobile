// scratch, never merged: where the time of ordinary suites goes, with a full transform cache
const { spawnSync, execSync } = require('child_process');
const fs = require('fs'); const os = require('os'); const path = require('path');
jest.setTimeout(20 * 60 * 1000);
const root = path.resolve(__dirname, '../..');
const jestBin = path.join(root, 'node_modules/jest/bin/jest.js');
const env = () => { const e = { ...process.env }; delete e.JEST_WORKER_ID; delete e.NODE_ENV; return e; };
const out = (s) => fs.writeSync(1, `PROF ${s}\n`.replace(/\n(?=.)/g, '\nPROF '));
const all = execSync(`${process.execPath} ${jestBin} --listTests --json`, { cwd: root, env: env(), encoding: 'utf8', maxBuffer: 1 << 26 });
const files = JSON.parse(all.slice(all.indexOf('['))).sort().filter((f) => !/zz/.test(f)).filter((_, i) => i % 20 === 3);
const short = (u) => u.replace(/^file:\/\//, '').replace(root + '/', '').replace(/^.*node_modules\//, 'nm/');
it('profile', () => {
  const run = (node) => { const t0 = Date.now(); const r = spawnSync(process.execPath, [...node, jestBin, '--ci', '-i', '--forceExit', '--cacheDirectory=/tmp/zzp', '--runTestsByPath', ...files], { cwd: root, env: env(), encoding: 'utf8', maxBuffer: 1 << 28 }); out(`${files.length} suites ${((Date.now() - t0) / 1000).toFixed(1)}s ${r.stderr.split('\n').filter((l) => /^(Tests|Time|Test Suites):/.test(l)).join(' ')}`); };
  run([]);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prof-'));
  run(['--cpu-prof', '--cpu-prof-interval', '1000', '--cpu-prof-dir', dir]);
  for (const f of fs.readdirSync(dir)) {
    const p = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    const byId = new Map(p.nodes.map((n) => [n.id, n])); const parent = new Map(); p.nodes.forEach((n) => (n.children || []).forEach((c) => parent.set(c, n.id)));
    const selfId = new Map(); p.samples.forEach((id, i) => selfId.set(id, (selfId.get(id) || 0) + p.timeDeltas[i]));
    const self = new Map(); const byFile = new Map(); const incl = new Map(); let total = 0;
    for (const [id, d] of selfId) {
      total += d; const n = byId.get(id); const k = `${n.callFrame.functionName || '(anon)'} ${short(n.callFrame.url)}:${n.callFrame.lineNumber + 1}`;
      self.set(k, (self.get(k) || 0) + d); const u = short(n.callFrame.url).split('/').slice(0, n.callFrame.url.includes('/@') ? 3 : 2).join('/') || n.callFrame.functionName; byFile.set(u, (byFile.get(u) || 0) + d);
      const seen = new Set();
      for (let x = id; x !== undefined; x = parent.get(x)) { const m = byId.get(x); const q = `${m.callFrame.functionName || '(anon)'} ${short(m.callFrame.url)}:${m.callFrame.lineNumber + 1}`; if (!seen.has(q)) { seen.add(q); incl.set(q, (incl.get(q) || 0) + d); } }
    }
    const top = (m, c) => [...m].sort((a, b) => b[1] - a[1]).slice(0, c).map(([k, d]) => `${(d / 1e6).toFixed(1)}s ${k}`).join('\n  ');
    out(`total ${(total / 1e6).toFixed(1)}s\n self:\n  ${top(self, 45)}\n packages:\n  ${top(byFile, 30)}\n inclusive:\n  ${top(incl, 110)}`);
  }
});
