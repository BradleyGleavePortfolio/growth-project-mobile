import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
jest.setTimeout(1_300_000);
const QC = 'src/services/queryClient.ts', OPTS = 'src/screens/coach/CoachBookingOptionsScreen.tsx', CAL = 'src/hooks/useCalendar.ts';
const L = 'src/screens/coach/__tests__/LS1200R2.saveAfterRestart.btest.test.tsx', N = 'src/services/__tests__/queryCacheSaves.test.ts', E = 'src/services/__tests__/queryCacheErrors.test.ts', B = 'src/screens/coach/__tests__/coachBookingOptions.test.tsx', P = 'src/screens/coach/__tests__/coachHoursPage.test.tsx';
const DEHY = 'dehydrateOptions: { shouldDehydrateQuery, shouldDehydrateMutation: () => false }', HYD = 'hydrate(client, { ...persisted.clientState, mutations: [] })', HYD0 = 'hydrate(client, persisted.clientState)';
const FORGET = 'filled.current = { ...filled.current, [field.field]: undefined };';
type Change = [file: string, from: string, to: string];
const MUT: [string, Change[], string[]][] = [
  ['1a a waiting save is written', [[QC, DEHY, 'dehydrateOptions: { shouldDehydrateQuery }']], [N, E]],
  ['1b a waiting save of an older cache comes back', [[QC, HYD, HYD0]], [N]],
  ['1c both, as at 64752f8a', [[QC, DEHY, 'dehydrateOptions: { shouldDehydrateQuery }'], [QC, HYD, HYD0]], [L]],
  ['1d no read is written either', [[QC, 'shouldDehydrateQuery, shouldDehydrateMutation', 'shouldDehydrateQuery: () => false, shouldDehydrateMutation']], [N]],
  ['1e the library decides which reads are written', [[QC, 'shouldDehydrateQuery, shouldDehydrateMutation', 'shouldDehydrateMutation']], [N]],
  ['1f the start brings no read back', [[QC, HYD, 'hydrate(client, { mutations: [], queries: [] })']], [N]],
  ['1g kept for 26 hours', [[QC, 'QUERY_CACHE_MAX_AGE = 24 *', 'QUERY_CACHE_MAX_AGE = 26 *']], [N]],
  ['2a nothing is forgotten', [[OPTS, FORGET, '']], [B]],
  ['2b all is forgotten', [[OPTS, FORGET, 'filled.current = {};']], [B]],
  ['2c the two saves wait for nothing', [[CAL, "    scope: { id: 'bookingOptions' },\n", '']], [P]],
];
const run = (files: string[]) => {
  const r = spawnSync('npx', ['jest', '--ci', '--silent=false', ...files], { encoding: 'utf8', env: { ...process.env, CI: '1' }, maxBuffer: 1e9 });
  const out = `${r.stdout}${r.stderr}`.replace(/\u001b\[[0-9;]*m/g, '');
  return { ok: r.status === 0, red: [...new Set(out.split('\n').filter((l) => /^\s+● (?!Console)/.test(l)).map((l) => l.trim().slice(2)))], sum: out.match(/Tests: .*/)?.[0] ?? out.slice(-300) };
};
it('mutations', () => {
  const lines: string[] = [];
  const control = run([L, N, E, B, P]);
  lines.push(`CONTROL ok=${control.ok} ${control.sum} ${control.red.join(' ; ')}`);
  let green = 0;
  for (const [name, changes, tests] of MUT) {
    const before = new Map([...new Set(changes.map(([f]) => f))].map((f) => [f, readFileSync(f, 'utf8')]));
    try {
      let applied = true;
      for (const [file, from, to] of changes) {
        const now = readFileSync(file, 'utf8');
        if (now.split(from).length !== 2) applied = false;
        else writeFileSync(file, now.replace(from, () => to));
      }
      if (!applied) { lines.push(`${name}: NOT APPLIED`); green += 1; continue; }
      const r = run(tests);
      if (r.ok || !r.red.length) green += 1;
      lines.push(`${name}: ${r.ok ? 'STAYED GREEN' : 'red'} ${r.sum} | ${r.red.slice(0, 5).map((l) => l.slice(0, 170)).join(' ; ')}`);
    } finally { before.forEach((text, file) => writeFileSync(file, text)); }
  }
  process.stderr.write(`\n${lines.map((l) => `● MUT ${l}`).join('\n')}\n`);
  expect([control.ok, green]).toEqual([true, 0]);
});
