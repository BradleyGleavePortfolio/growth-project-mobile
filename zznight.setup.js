// Experiment of TESTS-STEADY-3-M, never committed. The machine's own clock is moved, for the test's Date and for jest's (a played clock that
// is given no time begins at jest's Date.now()). ZZ_MODE each: every case begins at 23:59:00. ZZ_MODE load: the clock stands at
// 1.5 seconds before midnight while the file loads and goes on by itself from the first case. ZZ_MODE noon: every case begins at 12:00:00.
const host = require('os').cpus.constructor('return globalThis')();
host.zzRealNow = host.zzRealNow || host.Date.now.bind(host.Date);
const real = host.zzRealNow;
const mode = require('fs').readFileSync(__dirname + '/zznight.mode', 'utf8').trim();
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
to(how === 'noon' ? 12 : 23, 0, 0, 0);
if (how === 'load') { still = new Own(y, m - 1, d, 23, 59, 58, 500).getTime(); beforeAll(() => { still = 0; to(23, 59, 58, 500); }); }
if (how === 'each') beforeEach(() => to(23, 59, 0, 0));
if (how === 'noon') beforeEach(() => to(12, 0, 0, 0));
