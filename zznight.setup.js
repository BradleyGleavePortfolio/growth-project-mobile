// Experiment of TESTS-STEADY-3-M, never committed. The machine's own clock is moved, for the test's Date and for jest's (a played clock that
// is given no time begins at jest's Date.now()). ZZ_MODE each: every case begins at 23:59:00. ZZ_MODE load: the clock stands at
// 1.5 seconds before midnight while the file loads and goes on by itself from the first case. ZZ_MODE noon: every case begins at 12:00:00.
const host = require('os').cpus.constructor('return globalThis')();
host.zzRealNow = host.zzRealNow || host.Date.now.bind(host.Date);
const real = host.zzRealNow;
let mode = require('fs').readFileSync(__dirname + '/zznight.mode', 'utf8').trim();
// `copy`: the number of a copy says how it runs. 01 to 10 with the real clock, 11 to 20 at 23:59, 21 to 30 over midnight; every other file with the real clock.
const copy = Number((/\/zz(\d\d)\./.exec(expect.getState().testPath) || [])[1] || 0);
if (mode === 'copy') mode = copy > 20 ? 'load 2026-12-30' : copy > 10 ? 'each 2026-12-30' : '';
if (mode) {
const [how, day] = mode.split(' ');
const [y, m, d] = day.split('-').map(Number);
let off = 0;
let still = 0;
const now = () => still || real() + off;
const Own = global.Date;
const to = (h, min, s, ms) => { off = new Own(y, m - 1, d, h, min, s, ms).getTime() - real(); };
host.Date.now = now;
Own.now = now;
global.Date = new Proxy(Own, {
  construct: (T, a, N) => (a.length ? Reflect.construct(T, a, N) : Reflect.construct(T, [now()], N)),
  apply: (T) => new T(now()).toString(),
});
// The clock stands while the file loads, so that no time passes between what a file works out as it loads and its first case.
const at = { load: [23, 59, 58, 500], each: [23, 59, 0, 0], noon: [12, 0, 0, 0] }[how];
still = new Own(y, m - 1, d, ...at).getTime();
beforeAll(() => { still = 0; to(...at); });
if (how !== 'load') beforeEach(() => to(...at));
}
