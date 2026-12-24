/** Review seat, throwaway, lane only: the day in other time zones. */
import { spawnSync } from 'child_process';
jest.setTimeout(20 * 60_000);
it('zones', () => {
  const out: string[] = [];
  for (const TZ of ['America/Los_Angeles', 'Pacific/Auckland', 'Asia/Kolkata']) {
    const r = spawnSync('npx', ['jest', '--ci', '--silent', '--json', '-t', 'the day', 'src/screens/client/__tests__/clientSeesChange.test.tsx', 'src/screens/client/__tests__/LS1189r1.attack.test.tsx'], { encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, TZ } });
    const j = JSON.parse(r.stdout.slice(r.stdout.indexOf('{"numFailed'))) as { numPassedTests: number; numFailedTests: number; testResults: Array<{ assertionResults: Array<{ status: string; fullName: string }> }> };
    out.push(`LSOUT ZONE ${TZ}: ${j.numPassedTests} passed ${j.numFailedTests} failed ${JSON.stringify(j.testResults.flatMap((f) => f.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName)))}`);
  }
  process.stdout.write(`\n${out.join('\n')}\n`);
});
