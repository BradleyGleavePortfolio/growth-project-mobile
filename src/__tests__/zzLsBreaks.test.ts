/** LS round 2, only for a lane run: one change to the app at a time, then the tests that ought to notice it. Never merged. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';

const CALL = 'src/__tests__/crisisLineCall.test.tsx';
const PHONE = 'src/__tests__/crisisLineTapOnPhone.test.tsx';
const REACH = 'src/__tests__/crisisLineReach.test.tsx';
const DIALS = 'src/lib/crisisDial.tsx';
const LOCK = 'src/screens/client/ClientPathCopilotScreen.tsx';
const MENU = 'src/components/community/SafetyMenu.tsx';
type Break = [name: string, file: string, from: string, to: string, spec: string, want: 'red' | 'green'];
const BREAKS: Break[] = [
  ['FIX CONTROL: 8 points between the line and Contact support', LOCK, 'size="small" align="start" tone="accent"', 'size="small" align="start" tone="accent" style={{ marginTop: 8 }}', REACH, 'green'],
  ['HALF A FIX: 4 points', LOCK, 'size="small" align="start" tone="accent"', 'size="small" align="start" tone="accent" style={{ marginTop: 4 }}', REACH, 'red'],
  ['no guard against a double tap', DIALS, 'if (last.what === what && at >= last.at && at - last.at < DOUBLE_TAP_MS) return;', '', CALL, 'red'],
  ['a wrong address for 911', DIALS, "url: 'tel:911'", "url: 'tel:912'", CALL, 'red'],
  ['988 calls at once, no choice', DIALS, ": once('988', () => Alert.alert('', undefined, [button('call_988'), button('text_988'), { text: 'Cancel', style: 'cancel' }])));", ": dial('call_988'));", CALL, 'red'],
  ['OK first in the alert', DIALS, "[...codes.map(button), { text: 'OK', style: 'cancel' }]", "[{ text: 'OK', style: 'cancel' }, ...codes.map(button)]", CALL, 'red'],
  ['four buttons on Android', DIALS, "Platform.OS === 'android' ? ['call_911', 'call_988'] : ", '', CALL, 'red'],
  ['an alert without the line gets a button', DIALS, 'return Alert.alert(title, message);', "return Alert.alert(title, message, [{ text: 'OK' }]);", CALL, 'red'],
  ['the held line is a plain alert', 'src/lib/communityCrisisLine.ts', "crisisAlert('', CRISIS_LINE_911_988);", "require('react-native').Alert.alert('', CRISIS_LINE_911_988);", CALL, 'red'],
  ['another account is told too', 'src/lib/communityCrisisLine.ts', 'if (!crisisLineReaches(owner)) return;', '', CALL, 'red'],
  ['a report sheet draws plain words', MENU, '{...crisisWords(EMERGENCY_LINE)}', 'children={EMERGENCY_LINE}', CALL, 'red'],
  ['room on the Text itself', MENU, 'style={[styles.emergency, {', 'style={[styles.emergency, { paddingHorizontal: 14, paddingVertical: 12,', PHONE, 'red'],
];

it.each(BREAKS)('%s', (_name, file, from, to, spec, want) => {
  const before = readFileSync(file, 'utf8');
  expect(before.split(from)).toHaveLength(2);
  let run;
  try {
    writeFileSync(file, before.replace(from, () => to));
    const env = { ...process.env };
    delete env.JEST_WORKER_ID;
    run = spawnSync('npx', ['jest', '--ci', '--silent', spec], { encoding: 'utf8', env, maxBuffer: 1e9 });
  } finally {
    writeFileSync(file, before);
  }
  const said = `${run.stdout}\n${run.stderr}`;
  const names = [...new Set(said.split('\n').filter((l) => /^\s+●|^Tests:/.test(l)))];
  process.stderr.write(`\nLS-BREAK ${_name} (exit ${run.status})\n${names.join('\n')}\n`);
  expect(said).toMatch(/^Tests: /m); // it ran: a file that does not load is no answer
  expect(run.status === 0 ? 'green' : 'red').toBe(want);
}, 180000);
