/** @jest-environment node */
// Throwaway: the head of the box is not bold. Never committed.
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
const SPEC = 'src/screens/client/calendar/__tests__/coachMovedSession.test.tsx', C = 'src/screens/client/calendar/calendarStyleC.tsx';
const run = () => {
  const out = `/tmp/mut-${Date.now()}.json`;
  spawnSync('npx', ['jest', SPEC, '--runInBand', '--silent', '--json', `--outputFile=${out}`], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const all = JSON.parse(readFileSync(out, 'utf8')).testResults[0];
  return `ran ${all.assertionResults.length} red ${JSON.stringify(all.assertionResults.filter((a: { status: string }) => a.status === 'failed').map((a: { title: string }) => a.title.slice(0, 90)))}`;
};
it('undoes it once', () => {
  const base = run(), old = readFileSync(C, 'utf8'), from = 'strong && [s.strong, { color: sc.textPrimary }]';
  expect(old.split(from)).toHaveLength(2);
  writeFileSync(C, old.replace(from, 'null'));
  const broken = run();
  writeFileSync(C, old);
  throw new Error(`\nBASE ${base}\nA9 ${broken}\nEND`);
}, 600_000);
