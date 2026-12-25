/** @jest-environment node */
// A throwaway check of review seat LS for a test lane; never part of a pull request.
import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

const ROOT = path.join(__dirname, '../../../..');
const TIP = 'src/components/tour/__tests__/tourTip.test.tsx';
const HOST = 'src/components/tour/__tests__/tourHost.test.tsx';
const NAV = 'src/navigation/__tests__/tourTips.nav.test.tsx';
const ATTACK = 'src/navigation/__tests__/lsAttack.nav.test.tsx';
const FLOW = 'src/screens/consultation/__tests__/ConsultationFlow.test.tsx';
const PARITY = 'src/screens/client/settings/__tests__/SettingsScreen.parity.test.tsx';
const STORE = 'src/tour/__tests__/tourStore.test.ts';
const tipFile = 'src/components/tour/TourTip.tsx';
const storeFile = 'src/tour/tourStore.ts';

function jestRun(specs: string[]): { failed: string[]; total: number } {
  const out = path.join(os.tmpdir(), `ls-${Date.now()}.json`);
  const env = { ...process.env };
  delete env.JEST_WORKER_ID;
  const run = spawnSync('npx', ['jest', '--ci', '--silent', '--json', `--outputFile=${out}`, ...specs], { cwd: ROOT, env, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (!fs.existsSync(out)) return { failed: [`NO RESULT ${run.stderr.slice(-300)}`], total: 0 };
  const res = JSON.parse(fs.readFileSync(out, 'utf8'));
  const failed: string[] = [];
  for (const file of res.testResults) {
    if (file.assertionResults.length === 0) failed.push(`SUITE ${path.basename(file.name)}: ${String(file.message).slice(0, 200).replace(/\s+/g, ' ')}`);
    for (const a of file.assertionResults) if (a.status === 'failed') failed.push(`${path.basename(file.name).split('.')[0]}: ${a.title}${specs[0] === ATTACK ? ` >>> ${String(a.failureMessages[0]).replace(/\x1b\[[0-9;]*m/g, '').replace(/\s+/g, ' ').slice(0, 500)}` : ''}`);
  }
  return { failed, total: res.numTotalTests };
}
const say = (text: string) => process.stdout.write(`\u25cf ${text.replace(/\n/g, ' ')}\n`);

const MUTANTS: [string, string, string, string, string[]][] = [
  ['M1 a late answer may bring the card up in the same visit', tipFile, 's.visit === id || ', '', [TIP, NAV]],
  ['M2 a seen tip is not left out', tipFile, ' || s.seen.includes(id)) return null;', ') return null;', [TIP, NAV]],
  ['M3 the copy on the phone counts before the account answered', tipFile, 'if (!s.answered && !s.unsent.restart) return null;', '', [TIP]],
  ['M4 leaving the page does not close the card', tipFile, '      leaveTip(id);\n', '', [TIP, NAV]],
  ['M5 shown is not counted as seen', storeFile, '  if (line !== null) markSeen(id);\n', '', [TIP, NAV]],
  ['M6 Skip only closes this card', tipFile, 'skipTour(); closeTip(id);', 'closeTip(id);', [TIP, NAV]],
  ['M7 the sentence follows a name that comes later', tipFile, 'if (s.open === id) return s.line;', 'if (s.open === id) return who ? tourTips[id](who) : s.line;', [TIP]],
  ['M8 Home does not wait for another tip', tipFile, "if (id === 'home' && !TIP_IDS", "if (id === 'story' as never && !TIP_IDS", [TIP, NAV]],
  ['M9 the host no longer hands on how the numbers are shown', 'src/components/tour/TourHost.tsx', 'if (macros !== undefined) reportMacroDisplay(macros);', '', [HOST, NAV]],
  ['M10 the setup answer no longer hands it on', 'src/screens/consultation/ConsultationFlow.tsx', '      reportMacroDisplay(result);\n', '', [FLOW]],
  ['M11 the Settings row only goes Home', 'src/screens/client/settings/ClientTutorialSetting.tsx', '    restartTour();\n', '', [PARITY]],
  ['M12 a new person starts without the page that is in front', storeFile, ', userId, visit: state().visit }', ', userId }', [TIP, STORE]],
  ['M13 the card takes no tap', tipFile, '      testID={`tour-tip-${id}`}\n', '      testID={`tour-tip-${id}`}\n      pointerEvents="none"\n', [TIP]],
  ['M14 the host never asks again when the app comes to the front', 'src/components/tour/TourHost.tsx', "state === 'active' && now.userId", "state === 'inactive' && now.userId", [HOST]],
];

jest.setTimeout(24 * 60_000);
it('LS red proof', () => {
  const first = jestRun([ATTACK]);
  say(`ATTACK cases ${first.total}, failed ${first.failed.length}: ${first.failed.join(' || ')}`);
  for (const [name, file, from, to, specs] of MUTANTS) {
    const at = path.join(ROOT, file);
    const was = fs.readFileSync(at, 'utf8');
    if (was.split(from).length !== 2) { say(`${name}: NOT APPLIED (${was.split(from).length - 1})`); continue; }
    fs.writeFileSync(at, was.replace(from, () => to));
    try {
      const r = jestRun(specs);
      say(`${name}: ${r.failed.length ? 'RED' : 'SURVIVES'} ${r.failed.length}/${r.total}: ${r.failed.map((f) => f.slice(0, 130)).slice(0, 7).join(' | ')}`);
    } finally { fs.writeFileSync(at, was); }
  }
});
