// throwaway: files named zzmid begin at 23:59:58.5; the clock stands while the file loads and goes on from the first case
if (/\/zzmid/.test(expect.getState().testPath)) {
  const Own = global.Date; const real = Own.now.bind(Own); const at = new Own(2026, 11, 30, 23, 59, 58, 500).getTime();
  let began = 0; const now = () => (began ? at + real() - began : at);
  Own.now = now;
  global.Date = new Proxy(Own, { construct: (T, a, N) => Reflect.construct(T, a.length ? a : [now()], N), apply: () => new Own(now()).toString() });
  beforeAll(() => { began = real(); });
}
