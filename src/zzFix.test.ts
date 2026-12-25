/** Never merged: the time of a letter over 900 foods, before, now and with the change; the new case red without it. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
jest.setTimeout(1400000);
const Q = 'src/utils/log/quickLog.ts'; const now = readFileSync(Q, 'utf8');
const L = 'src/utils/log/__tests__/', C = 'src/screens/coach/meals/__tests__/';
const SEARCH = [`${L}quickLog.test.ts`, `${L}ls1241.client.test.ts`, `${C}ls1241.bank.test.tsx`, `${C}useFoodBank.test.tsx`, `${C}useFoodBank.stale.lo1241.test.tsx`];
afterEach(() => writeFileSync(Q, now));
it.each([['round 1 head', readFileSync('src/zzOld.txt', 'utf8'), ['src/zzTime.probe.test.ts']], ['fix head aa6af030', readFileSync('src/zzHead.txt', 'utf8'), ['src/zzTime.probe.test.ts', ...SEARCH]], ['with the change', now, ['src/zzTime.probe.test.ts', ...SEARCH]],
  ['six', now.replace('matches.length === 5', 'matches.length === 6'), SEARCH], ['four', now.replace('matches.length === 5', 'matches.length === 4'), SEARCH]])('%s', (name, text, specs) => {
  writeFileSync(Q, text as string);
  const env = { ...process.env }; delete env.JEST_WORKER_ID;
  const run = spawnSync('npx', ['jest', '--ci', '--maxWorkers=3', ...(specs as string[])], { encoding: 'utf8', env, maxBuffer: 1 << 28 });
  const out = `${run.stdout}${run.stderr}`;
  const red = [...new Set(out.split('\n').filter((l) => /^\s+● (?!Console)/.test(l)).map((l) => l.trim().slice(0, 190)))];
  process.stderr.write(`\nBREAK ${name} | ${/TIME.*/.exec(out)?.[0] ?? ''} | ${/Tests:.*/.exec(out)?.[0] ?? 'no count'}\n${red.map((r) => `BREAK      ${r}\n`).join('')}`);
  expect(out).not.toMatch(/Test suite failed to run|worker process was terminated|heap out of memory/);
});
