// scratch, never merged: heap of the worker at the start of every suite
const fs = require('fs');
const v8 = require('v8');
const vm = require('vm');
v8.setFlagsFromString('--expose-gc');
const f = `/tmp/zzheap-${process.pid}.txt`;
let n = 0;
try { n = fs.readFileSync(f, 'utf8').split('\n').length - 1; } catch { /* first */ }
const m = process.memoryUsage();
let live = -1;
const t0 = Date.now();
if (m.heapUsed < 1.1e9 || n % 12 === 0) {
  vm.runInNewContext('gc')();
  live = process.memoryUsage().heapUsed;
}
const timers = process.getActiveResourcesInfo().filter((r) => r === 'Timeout').length;
fs.appendFileSync(f, `${process.pid} ${n} ${t0} ${Math.round(m.heapUsed / 1e6)} ${Math.round(live / 1e6)} ${Math.round(m.rss / 1e6)} ${timers} ${Date.now() - t0} ${expect.getState().testPath.replace(process.cwd() + '/', '')}\n`);
