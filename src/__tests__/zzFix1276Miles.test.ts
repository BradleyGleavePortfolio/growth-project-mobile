/** @jest-environment node */
// Throwaway: each new condition of fix round 1 undone once. Never committed to the job's branch.
import { spawn, execSync } from 'child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
const DATE = 'src/utils/date.ts', ASSIGN = 'src/screens/coach/programs/ProgramAssignScreen.tsx', THEME = 'src/screens/client/wearables/wearablesTheme.ts';
const REPORT = 'src/screens/client/ReportScreen.tsx', FILE = 'src/screens/coach/client-detail/ProgressTab.tsx', RUNS = 'src/screens/coach/programs/ProgramHistoryScreen.tsx';
const typed = 'src/utils/__tests__/typedDate.test.ts', P = 'src/screens/coach/programs/__tests__/', assign = P + 'ProgramAssign.typedDate.test.tsx', lo = P + 'ProgramAssign.editInPlace.test.tsx', ls = P + 'ProgramAssign.middleOfDate.test.tsx';
const units = 'src/__tests__/usUnits.test.tsx', la = 'src/__tests__/usDates.test.tsx', ny = 'src/__tests__/usDates.newYork.test.tsx', report = 'src/__tests__/reportScreen133.test.tsx', file = 'src/screens/coach/client-detail/__tests__/ProgressTab.test.tsx', runs = P + 'programHistoryRemove.test.tsx';
type M = [string, string, string, string, string[]];
const LIST: M[] = [
  ['42 a mile of 1,600 m', THEME, '= 1609.344', '= 1600', [units]],
  ['43 a mile of 1,609 m', THEME, '= 1609.344', '= 1609', [units]],
  ['44 a mile of 1,609.34 m', THEME, '= 1609.344', '= 1609.34', [units]],
  ['45 a mile of 1,609.35 m', THEME, '= 1609.344', '= 1609.35', [units]],
];
const BASE: M[] = [[`00 nothing undone`, DATE, '', '', [units]]];
const dirs = [0, 1, 2, 3].map((i) => `/tmp/zz${i}`);
const LAST = Date.now() + 17 * 60_000;
const run = (dir: string, specs: string[]) => new Promise<string>((done) => {
  const out = `${dir}/zz-${Date.now()}-${Math.random()}.json`;
  const child = spawn('npx', ['jest', ...specs, '--runInBand', '--silent', '--json', `--outputFile=${out}`], { cwd: dir, stdio: 'ignore' });
  child.on('exit', () => {
    if (!existsSync(out)) return done('NO RESULT');
    const all = JSON.parse(readFileSync(out, 'utf8')).testResults as { message: string; assertionResults: { status: string; title: string }[] }[];
    const cases = all.flatMap((r) => r.assertionResults);
    const red = cases.filter((a) => a.status === 'failed').map((a) => a.title.slice(0, 90));
    return done(`${cases.length ? '' : `DID NOT RUN ${all.map((r) => r.message.slice(0, 300)).join(' ')} `}ran ${cases.length} red ${red.length} ${JSON.stringify([...new Set(red)].slice(0, 4))}`);
  });
});
it('undoes each part once', async () => {
  for (const dir of dirs) { mkdirSync(dir, { recursive: true }); execSync(`tar --exclude=./node_modules --exclude=./.git -cf - . | tar -xf - -C ${dir} && ln -s ${process.cwd()}/node_modules ${dir}/node_modules`, { shell: '/bin/bash' }); }
  const lines: string[] = [];
  const queue: M[] = [...BASE, ...LIST];
  await Promise.all(dirs.map(async (dir) => {
    for (let m = queue.shift(); m; m = queue.shift()) {
      const [name, file, from, to, specs] = m;
      if (Date.now() > LAST) { lines.push(`${name}: NO TIME`); continue; }
      const old = readFileSync(`${dir}/${file}`, 'utf8');
      if (from && old.split(from).length !== 2) { lines.push(`${name}: NOT FOUND ${old.split(from).length - 1}`); continue; }
      if (from) writeFileSync(`${dir}/${file}`, old.split(from).join(to));
      lines.push(`${name}: ${await run(dir, specs)}`);
      writeFileSync(`${dir}/${file}`, old);
    }
  }));
  throw new Error(`\nZZBEGIN\n${lines.sort().join('\n')}\nZZEND`);
}, 1_300_000);
