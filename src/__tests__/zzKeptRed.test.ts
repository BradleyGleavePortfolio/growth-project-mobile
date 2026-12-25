// Sent through the lane only, never committed: the job's cases on the code as it was before the job.
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
const at = (f: string) => path.resolve(__dirname, '../..', f);
const BASE = JSON.parse(fs.readFileSync(path.join(__dirname, 'zzKeptBase.json'), 'utf8')) as Record<string, string>;
const TESTS = ['src/screens/client/__tests__/checkInKept.test.tsx', 'src/screens/coach/client-detail/__tests__/checkInKept.test.tsx', 'src/navigation/__tests__/backToOrigin.test.tsx', 'src/services/__tests__/apiClients.test.ts', 'src/screens/client/habits/__tests__/CheckInPage.test.tsx'];
jest.setTimeout(900_000);
it('the cases on the code as it was', () => {
  const now = new Map(Object.keys(BASE).map((f) => [f, fs.readFileSync(at(f), 'utf8')]));
  const out = at(`.red-${process.pid}.json`);
  try {
    for (const [f, was] of Object.entries(BASE)) fs.writeFileSync(at(f), was);
    try { execFileSync('npx', ['jest', '--ci', '-i', '--json', `--outputFile=${out}`, ...TESTS], { cwd: at('.'), stdio: 'ignore', env: { ...process.env, JEST_WORKER_ID: undefined as never } }); } catch { /* red is what is asked for */ }
  } finally { for (const [f, is] of now) fs.writeFileSync(at(f), is); }
  type A = { status: string; fullName: string; failureMessages: string[] };
  const got = JSON.parse(fs.readFileSync(out, 'utf8')) as { numPassedTests: number; numFailedTests: number; testResults: { name: string; message: string; assertionResults: A[] }[] };
  fs.unlinkSync(out);
  const lines = [`ONBASE ${got.numFailedTests} red, ${got.numPassedTests} green`];
  for (const r of got.testResults) {
    const f = r.name.split('/src/')[1];
    lines.push(`ONBASE FILE ${f}: ${r.assertionResults.filter((a) => a.status === 'failed').length} red, ${r.assertionResults.filter((a) => a.status === 'passed').length} green${r.assertionResults.length ? '' : ` DID NOT RUN ${r.message.slice(0, 300)}`}`);
    for (const a of r.assertionResults) {
      if (a.status === 'failed') lines.push(`ONBASE RED ${a.fullName} || ${a.failureMessages[0]?.replace(/\u001b\[[0-9;]*m/g, '').split('\n').filter((l) => l.trim()).slice(0, 2).join(' / ').slice(0, 160)}`);
      else if (/checkInKept/.test(f) || /check-in page gets the message|box of a question|10 and 11/.test(a.fullName)) lines.push(`ONBASE PIN ${a.fullName}`);
    }
  }
  process.stdout.write(`\n${lines.join('\n')}\n`);
});
