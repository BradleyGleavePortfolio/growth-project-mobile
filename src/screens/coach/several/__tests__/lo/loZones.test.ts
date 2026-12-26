import { execFileSync } from 'child_process';
it.each(['Pacific/Kiritimati', 'Pacific/Pago_Pago', 'America/Los_Angeles'])('LO r2: until when, on a phone in %s', (TZ) => {
  let out = '';
  try { out = execFileSync('npx', ['jest', '--json', '--silent', '--testTimeout=20000', 'src/screens/coach/several/__tests__/lo/loUntil.test.tsx'], { encoding: 'utf8', maxBuffer: 1e9, stdio: ['ignore', 'pipe', 'ignore'], timeout: 200000, env: { ...process.env, TZ } }); } catch (e) { out = String((e as { stdout: string }).stdout ?? ''); }
  const r = JSON.parse(out.slice(out.indexOf('{')));
  const names = (r.testResults as { assertionResults: { status: string; fullName: string }[] }[]).flatMap((t) => t.assertionResults);
  process.stdout.write(`##[error]Z ${TZ}: ${r.numPassedTests} of ${r.numTotalTests} green, "${names[0]?.fullName.slice(0, 60)}"\n`);
  expect(names.filter((a) => a.status !== 'passed').map((a) => a.fullName)).toEqual([]);
}, 240000);
