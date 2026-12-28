import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
const BREAKS: [string, string, string, string][] = [["00 nothing", "src/screens/coach/client-plan/MoveDay.tsx", "const move = async", "const move = async"], ["10 Back leaves the page", "src/screens/coach/client-plan/MoveDay.tsx", "usePreventRemove(true,", "usePreventRemove(false,"], ["29 a client who is gone keeps the choosing", "src/screens/coach/client-plan/MoveDay.tsx", "if (visit.current !== now || read === 'refused') return;\n      const stands", "if (visit.current !== now) return;\n      const stands"], ["36 a lost answer is not told", "src/screens/coach/client-plan/MoveDay.tsx", "      setLost(true);\n", ""], ["42 a page that comes over ends the move too", "src/screens/coach/client-plan/ClientPlanScreen.tsx", "if (!busy.current) setOver(null);", "setOver(null);"], ["45 the change goes along", "src/screens/coach/client-plan/ClientPlanScreen.tsx", "    drop();\n    setEdit(fresh);", "    setEdit(draft);"]];
const T = 'src/screens/coach/client-plan/__tests__/';
it('each part of the change undone once', () => {
  const told: string[] = [];
  for (const [name, file, from, to] of BREAKS) {
    const was = readFileSync(file, 'utf8');
    if (was.split(from).length !== 2) { told.push(`NOT FOUND ${name}`); continue; }
    writeFileSync(file, was.replace(from, () => to));
    try {
      const run = spawnSync('npx', ['jest', '--ci', '--json', '--silent', ...['clientPlanMove.test.tsx', 'planMove.test.ts', 'planSend.test.ts'].map((f) => T + f)], { encoding: 'utf8', maxBuffer: 1e9 });
      const out = JSON.parse(run.stdout.slice(run.stdout.indexOf('{"')));
      const red = out.testResults.flatMap((r: { assertionResults: { status: string; title: string }[] }) => r.assertionResults.filter((a) => a.status === 'failed').map((a) => a.title));
      told.push(`BREAK ${name}: ${red.length || out.numRuntimeErrorTestSuites ? `${red.length} red` : 'NOTHING RED'} | ${red.slice(0, 2).join(' | ').slice(0, 170)}`);
    } catch (e) { told.push(`BREAK ${name}: no report ${String(e).slice(0, 80)}`); }
    writeFileSync(file, was);
  }
  throw new Error('\n' + told.map((t) => `● ${t}`).join('\n'));
}, 1_400_000);
