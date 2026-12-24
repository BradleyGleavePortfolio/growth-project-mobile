// scratch, never merged: a quarter of all suites under several settings, one after another, on one machine
const { spawnSync, spawn, execSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
jest.setTimeout(23 * 60 * 1000);
const root = path.resolve(__dirname, '../..');
const jestBin = path.join(root, 'node_modules/jest/bin/jest.js');
const cfg = JSON.parse(fs.readFileSync(path.join(root, 'zzab.json'), 'utf8'));
const env = (extra = {}) => { const e = { ...process.env, ...extra }; delete e.JEST_WORKER_ID; delete e.NODE_ENV; return e; };
const out = (s) => fs.writeSync(1, `AB ${s}\n`.replace(/\n(?=.)/g, '\nAB '));
const cpuNow = () => os.cpus().reduce((a, x) => a + x.times.user + x.times.sys + x.times.nice, 0);
const all = execSync(`${process.execPath} ${jestBin} --listTests --json`, { cwd: root, env: env(), encoding: 'utf8', maxBuffer: 1 << 26 });
const files = JSON.parse(all.slice(all.indexOf('['))).sort().filter((f) => !/zzAB/.test(f)).filter((f, i) => i % cfg.every === cfg.at || new RegExp(cfg.also || '^$').test(f));
it('machine', () => out(`cpus ${os.cpus().length} ${os.cpus()[0].model} mem ${(os.totalmem() / 1e9).toFixed(1)} sample ${files.length} suites`));
for (const c of cfg.configs) it(c.name, () => {
  if (c.clear) execSync('rm -rf /tmp/zzcache');
  execSync('rm -f /tmp/zzheap-*');
  const f = '/tmp/zzr.json';
  const mem = spawn('bash', ['-c', 'm=0; while :; do u=$(free -m | awk \'/Mem:/{print $3}\'); [ "$u" -gt "$m" ] && { m=$u; echo $m; }; sleep 1; done'], { stdio: ['ignore', fs.openSync('/tmp/zzmem', 'w'), 'ignore'] });
  const t0 = Date.now(); const cpu0 = cpuNow();
  const r = spawnSync(process.execPath, [...(c.node || []), jestBin, '--ci', '--silent', '--json', `--outputFile=${f}`, '--cacheDirectory=/tmp/zzcache', ...c.args,
    '--setupFilesAfterEnv', './jest.setup.js', './zzPid.setup.js', './zzStack.setup.js', ...(c.setup || []), '--runTestsByPath', ...files], { cwd: root, env: env(c.env), encoding: 'utf8', maxBuffer: 1 << 28 });
  const wall = (Date.now() - t0) / 1000; const cpu = (cpuNow() - cpu0) / 1000;
  mem.kill('SIGKILL');
  const j = JSON.parse(fs.readFileSync(f, 'utf8'));
  const sum = j.testResults.reduce((a, t) => a + (t.endTime - t.startTime), 0) / 1000;
  const heaps = fs.readdirSync('/tmp').filter((x) => /^zzheap-/.test(x)).map((x) => fs.readFileSync(`/tmp/${x}`, 'utf8').trim().split('\n').map(Number));
  out(`CONFIG ${c.name}: wall ${wall.toFixed(1)}s suites ${j.numTotalTestSuites} tests ${j.numTotalTests} failed ${j.numFailedTests} suite-seconds ${sum.toFixed(0)} cpu-seconds ${cpu.toFixed(0)} peak MB ${fs.readFileSync('/tmp/zzmem', 'utf8').trim().split('\n').pop()} exit ${r.status}`);
  out(`  processes ${heaps.length}, heap MB at suite starts, each 12th: ${heaps.map((h) => `${h.length}[${h.filter((_, i) => i % 12 === 0).join(' ')} max ${Math.max(...h)}]`).join(' ')}`);
  const bad = j.testResults.filter((t) => t.status !== 'passed');
  if (bad.length) out(bad.map((t) => `failed ${t.name.replace(root + '/', '')}: ${(t.message || '').replace(/\x1b\[[0-9;]*m/g, '').slice(0, 700)}`).join('\n'));
});
