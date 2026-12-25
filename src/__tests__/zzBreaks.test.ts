/** Throwaway, never committed: each changed line is undone once, and the named suite must turn red. */
import { spawnSync } from 'child_process';
import { readFileSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';

const ROOT = join(__dirname, '..', '..');
const TAP = 'src/__tests__/crisisLineTapOnPhone.test.tsx';
const MENU = 'src/components/community/__tests__/SafetyMenu.test.tsx';
const LOOK = 'src/screens/roman/__tests__/RomanRefine950.test.tsx';
const JOIN = 'src/components/coachless/JoinCoachState.tsx';
const INBOX = 'src/screens/client/MessagesInboxScreen.tsx';
const SHEET = 'src/components/messaging/ReportMessageSheet.tsx';
const FORMER = 'src/components/community/FormerCoach.tsx';
const SAFETY = 'src/components/community/SafetyMenu.tsx';
const NEW = 'export function AccentRule';
type Break = [name: string, file: string, from: string, to: string, suite: string];
const BREAKS: Break[] = [
  ['Roman: the edge is on the Text again', JOIN, 'style={{ marginTop: 0, color: edgeInk(sc) }} {...crisis', 'style={[styles.crisis, { marginTop: 0, color: edgeInk(sc) }]} {...crisis', TAP],
  ['Roman: the View has no edge', JOIN, '<View {...mark} style={[styles.crisis, { borderLeftColor: sc.textPrimary }]}>', '<View {...mark}>', TAP],
  ['Roman: the edge has another colour', JOIN, '{ borderLeftColor: sc.textPrimary }', '{ borderLeftColor: sc.textMuted }', TAP],
  ['Roman: the line has its own space above', JOIN, 'style={{ marginTop: 0, color: edgeInk(sc) }} {...crisis', 'style={{ color: edgeInk(sc) }} {...crisis', TAP],
  ['Messages: the edge is on the Text again', INBOX, 'style={[s.small, { color: sc.textMuted }]} testID="inbox-crisis"', 'style={[s.small, s.crisis, { color: sc.textMuted }]} testID="inbox-crisis"', TAP],
  ['Messages: the View has no edge', INBOX, '<View style={[s.crisis, { borderLeftColor: sc.textPrimary }]}>', '<View>', TAP],
  ['chat report: the room is on the Text again', SHEET, 'emergency: { fontSize: 14,', 'emergency: { borderWidth: 1, paddingVertical: 12, paddingHorizontal: 14, fontSize: 14,', TAP],
  ['chat report: the View has no box', SHEET, '<View style={goal?.emergencyBox}>', '<View>', TAP],
  ['chat report: the View has no box, the older test', SHEET, '<View style={goal?.emergencyBox}>', '<View>', LOOK],
  ['chat report, dark: a light ground', SHEET, 'backgroundColor: light ? voiceShades.leafWash : sc.bgSurface, borderColor', 'backgroundColor: voiceShades.leafWash, borderColor', TAP],
  ['former coach: the room is on the Text again', FORMER, '<Text style={s.emergency}', '<Text style={[s.emergencyBox, s.emergency]}', TAP],
  ['former coach: the View has no box', FORMER, '<View style={s.emergencyBox}>', '<View>', TAP],
  ['former coach: no space under the box', FORMER, 'marginTop: 10, marginBottom: 4,\n    backgroundColor', 'marginTop: 10,\n    backgroundColor', TAP],
  ['community report: the room is on the Text again', SAFETY, 'style={[styles.emergency, {', 'style={[styles.emergencyBox, styles.emergency, {', TAP],
  ['community report: the View has no box', SAFETY, '                    styles.emergencyBox,\n', '', TAP],
  ['community report: the View has no corners, the older test', SAFETY, '                    styles.emergencyBox,\n', '', MENU],
  ['community report, dark: no edge', SAFETY, ': { borderColor: semanticColors.border },\n                  ]}\n                >\n                  <Text', ': {},\n                  ]}\n                >\n                  <Text', TAP],
  ['community report, dark: dark ink on dark', SAFETY, 'style={[styles.emergency, { color: light ? fp.ink : semanticColors.textPrimary }]}', 'style={[styles.emergency, { color: fp.ink }]}', TAP],
  ['the box is a part of its own to a screen reader', FORMER, '<View style={s.emergencyBox}>', '<View accessible style={s.emergencyBox}>', TAP],
  ['search: the health question gets room in the line', 'src/screens/consultation/QuestionScreen.tsx', '{ marginTop: tiles ? 16 : 12 }]} {...crisis', '{ marginTop: tiles ? 16 : 12, paddingLeft: 8 }]} {...crisis', TAP],
  ['search: a style from another file gets room', 'src/screens/consultation/components.tsx', 'mutedSmall: { ', 'mutedSmall: { paddingTop: 2, ', TAP],
  ['search: the wins sheet gets an edge', 'src/screens/client/CommunityScreen.tsx', '    modalError: {\n', '    modalError: {\n      borderLeftWidth: 2,\n', TAP],
  ['search: the community terms get room', 'src/components/community/CommunityTermsGate.tsx', '  bullet: { ', '  bullet: { paddingLeft: 8, ', TAP],
  ['search: the challenge banner gets room', 'src/screens/community/CommunityChallengeDetailScreen.tsx', '  bannerText: { ', '  bannerText: { padding: 4, ', TAP],
  ['search: Community safety, by a name', 'src/screens/community/CommunitySafetyScreen.tsx', 'const body = [styles.body, { ', 'const body = [styles.body, { paddingTop: 2, ', TAP],
  ['search: Your path, only on one branch', 'src/screens/client/ClientPathCopilotScreen.tsx', 'style={[s.lockHelp, { color: ledger.muted }]} testID={`${id}-crisis`}', 'style={[s.lockHelp, { color: ledger.muted }, id === "x" && { paddingLeft: 8 }]} testID={`${id}-crisis`}', TAP],
  ['search: a new place with room of its own', 'src/ui/text/Headline.tsx', NEW, `export const Another = () => <Text style={{ paddingLeft: 8 }} {...crisisWords('call 911')} />;\n${NEW}`, TAP],
  ['search: a new place whose style cannot be read', 'src/ui/text/Headline.tsx', NEW, `export const Another = () => <Text style={made()} {...crisisWords('call 911')} />;\n${NEW}`, TAP],
  ['search: a new place that is no Text', 'src/ui/text/Headline.tsx', NEW, `export const Another = () => <View>{crisisWords('call 911').children}</View>;\n${NEW}`, TAP],
];
const run = (suites: string[]): string[] => {
  const out = join(ROOT, 'zz-out.json');
  rmSync(out, { force: true });
  const env = { ...process.env, JEST_WORKER_ID: undefined } as unknown as NodeJS.ProcessEnv;
  spawnSync('npx', ['jest', '--ci', '--json', `--outputFile=${out}`, ...suites], { cwd: ROOT, env, encoding: 'utf8', maxBuffer: 1 << 28 });
  const got = JSON.parse(readFileSync(out, 'utf8')) as { numTotalTests: number; testResults: { message: string; assertionResults: { status: string; fullName: string }[] }[] };
  if (!got.numTotalTests) return [`NO TEST RAN ${got.testResults[0]?.message.slice(0, 300)}`];
  return got.testResults.flatMap((r) => r.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName));
};
const report: string[] = [];
afterAll(() => { process.stderr.write(`\nBREAKS\n${report.join('\n')}\nEND BREAKS\n`); });
jest.setTimeout(400_000);
it('unbroken: every suite is green', () => { expect(run([...new Set(BREAKS.map((b) => b[4]))])).toEqual([]); });
it.each(BREAKS)('%s', (name, file, from, to, suite) => {
  const at = join(ROOT, file);
  const whole = readFileSync(at, 'utf8');
  expect(whole.split(from)).toHaveLength(2);
  writeFileSync(at, whole.replace(from, () => to));
  let red: string[] = [];
  try { red = run([suite]); } finally { writeFileSync(at, whole); }
  report.push(`BREAK ${name} | ${red.length} red | ${red.slice(0, 3).join(' // ') || 'NOTHING'}`);
  expect(red.length).toBeGreaterThan(0);
  expect(red[0]).not.toMatch(/^NO TEST RAN/);
});
