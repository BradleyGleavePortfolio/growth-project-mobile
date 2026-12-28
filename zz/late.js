// experiment only. LATE: every answer of the query library is told so many ms late. BURN: each turn of the clock costs so many ms (a full machine).
const real = global.setTimeout; const every = global.setInterval;
const ms = Number(process.env.LATE ?? 0);
if (ms) require('@tanstack/react-query').notifyManager.setScheduler((cb) => real(cb, ms));
const burn = Number(process.env.BURN ?? 0);
if (burn) { let t; beforeEach(() => { t = every(() => { const end = process.hrtime.bigint() + BigInt(burn) * 1000000n; while (process.hrtime.bigint() < end); }, 1); }); afterEach(() => clearInterval(t)); }
// NIGHT: the cases begin a second and a half before midnight.
if (process.env.NIGHT) {
  const keep = ['nextTick', 'setImmediate', 'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'queueMicrotask', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame'];
  jest.useFakeTimers({ now: new Date('2027-02-10T23:00:00'), advanceTimers: true, doNotFake: keep });
  beforeAll(() => { if (new Date().getFullYear() === 2027) jest.setSystemTime(new Date('2027-02-10T23:59:58.500')); });
}
