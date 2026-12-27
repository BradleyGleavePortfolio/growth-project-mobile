process.env.NOTIFY_MS = '10';
// Outside the repo. Slow conditions for one jest file, by environment:
// NOTIFY_MS: the query library tells the page of an answer this much later (order kept). NOTIFY_RAND=1: 0..NOTIFY_MS.
// READ_MS: each read takes 0..READ_MS (READ_FIX=1: exactly).
const real = global.setTimeout;
let seed = Number(process.env.SEED || Date.now() % 2147483647) || 1;
const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
const N = Number(process.env.NOTIFY_MS || 0), R = Number(process.env.READ_MS || 0);
const { notifyManager, QueryClient } = require('@tanstack/react-query');
if (N) {
  let last = 0; const queue = [];
  notifyManager.setScheduler((cb) => {
    const due = Math.max(last, Date.now() + (process.env.NOTIFY_RAND ? rnd() * N : N)); last = due;
    queue.push(cb); real(() => queue.shift()(), Math.max(0, due - Date.now()));
  });
}
if (R) {
  const own = QueryClient.prototype.defaultQueryOptions;
  QueryClient.prototype.defaultQueryOptions = function slow(options) {
    const out = own.call(this, options);
    if (typeof out.queryFn === 'function' && !out.queryFn.slowed) {
      const read = out.queryFn;
      out.queryFn = async (...a) => { await new Promise((r) => real(r, process.env.READ_FIX ? R : rnd() * R)); return read(...a); };
      out.queryFn.slowed = true;
    }
    return out;
  };
}
// PAUSE_MS: this long between the first render and the case's first look. BLOCK_MS: the processor is busy this long right after an
// answer is on its way to the page, as on a slow machine (no wait is added anywhere).
const P = Number(process.env.PAUSE_MS || 0), B = Number(process.env.BLOCK_MS || 0);
if (P) jest.doMock('@testing-library/react-native', () => {
  const lib = jest.requireActual('@testing-library/react-native');
  return { ...lib, renderHook: async (...a) => { const r = await lib.renderHook(...a); await lib.act(async () => { await new Promise((ok) => real(ok, P)); }); return r; } };
});
if (B) notifyManager.setScheduler((cb) => { real(cb, 0); const t = performance.now(); while (performance.now() - t < B); });
// REPEAT: each `it` runs this many times, in one process.
const RP = Number(process.env.REPEAT || 1);
if (RP > 1) { const own = global.it; const many = (name, fn, t) => { for (let i = 1; i <= RP; i++) own(`${name} #${i}`, fn, t); }; Object.assign(many, own, { each: (...table) => (name, fn, t) => { for (let i = 1; i <= RP; i++) own.each(...table)(`${name} #${i}`, fn, t); }, skip: own.skip, only: own.only }); global.it = global.test = many; }
// TRACE: the order of what happens, with the milliseconds, in the file TRACE names.
if (process.env.TRACE) {
  const { appendFileSync } = require('fs'); const t0 = performance.now(); const say = (w) => appendFileSync(process.env.TRACE, `${(performance.now() - t0).toFixed(1)} ${w}\n`);
  const own = QueryClient.prototype.defaultQueryOptions;
  QueryClient.prototype.defaultQueryOptions = function traced(o) { const out = own.call(this, o); if (typeof out.queryFn === 'function' && !out.queryFn.traced) { const q = out.queryFn; out.queryFn = (...a) => { say(`read starts ${JSON.stringify(out.queryKey)}`); return q(...a); }; out.queryFn.traced = true; } return out; };
  let n = 0; const d = N; notifyManager.setScheduler((cb) => { const i = ++n; say(`answer ${i} on its way to the page`); real(() => { say(`answer ${i} told to the page`); cb(); }, d); });
  jest.doMock('@testing-library/react-native', () => { const lib = jest.requireActual('@testing-library/react-native'); let k = 0;
    return { ...lib, act: async (f) => { const i = ++k; say(`act ${i} opens`); const r = await lib.act(f); say(`act ${i} is over`); return r; }, waitFor: async (...a) => { const r = await lib.waitFor(...a); say('waitFor is content'); return r; }, fireEvent: Object.assign((...a) => lib.fireEvent(...a), lib.fireEvent, { press: async (...a) => { say('TAP'); const r = await lib.fireEvent.press(...a); say('tap is over'); return r; } }) }; });
}
