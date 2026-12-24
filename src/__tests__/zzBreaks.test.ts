/** Throwaway, never committed: each changed line is undone once, and the named suite must turn red. */
import { spawnSync } from 'child_process';
import { readFileSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';

const ROOT = join(__dirname, '..', '..');
const CALL = 'src/__tests__/crisisLineCall.test.tsx';
const TEXT = 'src/__tests__/crisisTextM.table.test.tsx';
const DIAL = 'src/lib/crisisDial.tsx';
const RN = "require('react-native').Alert.alert(";
type Break = [name: string, file: string, from: string, to: string, suite: string];
const place = (name: string, file: string, arg: string): Break => [`place: ${name}`, file, `{...crisisWords(${arg})}`, `{...{ children: ${arg} }}`, CALL];
const alarm = (name: string, file: string, suite: string, more = ''): Break => [`alert: ${name}`, file, `crisisAlert(${more}`, `${RN}${more}`, suite];
const BREAKS: Break[] = [
  ['911 opens another number', DIAL, "'tel:911'", "'tel:112'", CALL],
  ['Call 988 opens 911', DIAL, "'tel:988'", "'tel:911'", CALL],
  ['Text 988 calls', DIAL, "'sms:988'", "'tel:988'", CALL],
  ['the action says 911 as one number', DIAL, "'Call 9 1 1'", "'Call 911'", CALL],
  ['a refused open is not caught', DIAL, ".catch(() => logger.warn('roman.crisis_action_open_failed', url.split(':')[0]))", '.catch(() => undefined)', CALL],
  ['the log names the number', DIAL, "url.split(':')[0]", 'url', CALL],
  ['no guard on a double tap', DIAL, 'if (last.what === what &&', 'if (false &&', CALL],
  ['a clock set back holds a call up', DIAL, 'at >= last.at && ', '', CALL],
  ['the guard lasts too long', DIAL, 'DOUBLE_TAP_MS = 700', 'DOUBLE_TAP_MS = 5000', CALL],
  ['the guard holds another number up', DIAL, 'last.what === what && ', '', CALL],
  ['a part of a word is a link', DIAL, '/\\b(call 911|call or text 988)\\b/i', '/(call 911|call or text 988)/i', CALL],
  ['a capital letter is no link', DIAL, '\\b/i;', '\\b/;', CALL],
  ['the link is not underlined', DIAL, " style={{ textDecorationLine: 'underline' }}", '', CALL],
  ['the link is no link to a screen reader', DIAL, ' accessibilityRole="link"', '', CALL],
  ['no spoken label', DIAL, "accessibilityLabel: text.replace(/\\b911\\b/g, '9 1 1'),", '', CALL],
  ['the 988 choice has no Cancel', DIAL, ", { text: 'Cancel', style: 'cancel' }", '', CALL],
  ['the 988 choice has a title', DIAL, "Alert.alert('', undefined", "Alert.alert('988', undefined", CALL],
  ['988 calls at once', DIAL, "phrase.endsWith('911')", 'phrase', CALL],
  ['every alert gets the numbers', DIAL, 'if (!PHRASE.test(message)) return Alert.alert(title, message);', '', CALL],
  ['Android gets four buttons', DIAL, "Platform.OS === 'android'", 'false', CALL],
  ['988 stands before 911 on iPhone', DIAL, ": ['call_911', 'call_988', 'text_988'];", ": ['call_988', 'call_911', 'text_988'];", CALL],
  ['OK is no cancel', DIAL, "{ text: 'OK', style: 'cancel' }", "{ text: 'OK' }", CALL],
  ['an unknown action dials', DIAL, 'if (actionName in DIAL) dial', 'dial', CALL],
  ["Roman's buttons open nothing", 'src/components/roman/RomanCrisisActions.tsx', 'openDial(dial.url)', 'undefined', 'src/components/roman/__tests__/romanCrisisActions154.test.tsx'],
  ['Lede drops the label', 'src/ui/text/Headline.tsx', '      accessibilityLabel={accessibilityLabel}\n', '', CALL],
  place('Roman without a coach', 'src/components/coachless/JoinCoachState.tsx', 'COMMUNITY_REPORT_CRISIS_LINE'),
  place('Your path', 'src/screens/client/ClientPathCopilotScreen.tsx', 'COMMUNITY_REPORT_CRISIS_LINE'),
  place('Messages', 'src/screens/client/MessagesInboxScreen.tsx', 'COMMUNITY_REPORT_CRISIS_LINE'),
  place('chat report sheet', 'src/components/messaging/ReportMessageSheet.tsx', 'REPORT_EMERGENCY_NOTE'),
  place('health question', 'src/screens/consultation/QuestionScreen.tsx', 'P8_COPY.emergency'),
  place('community terms', 'src/components/community/CommunityTermsGate.tsx', '`\\u2022 ${line}`'),
  place('former coach', 'src/components/community/FormerCoach.tsx', 'EMERGENCY_LINE'),
  place('community report sheet', 'src/components/community/SafetyMenu.tsx', 'EMERGENCY_LINE'),
  place('Community safety', 'src/screens/community/CommunitySafetyScreen.tsx', 'g'),
  place('challenge banner', 'src/screens/community/CommunityChallengeDetailScreen.tsx', 'actionError'),
  place('wins sheet', 'src/screens/client/CommunityScreen.tsx', 'postError'),
  alarm('the line by itself', 'src/lib/communityCrisisLine.ts', TEXT),
  alarm('Report sent', 'src/components/community/SafetyMenu.tsx', 'src/components/community/__tests__/SafetyMenu.test.tsx', 'COMMUNITY'),
  alarm('Report sent, former coach', 'src/components/community/FormerCoach.tsx', 'src/components/community/__tests__/formerCoachSheet.words.test.tsx', 'COMMUNITY'),
  alarm('space chat text refused', 'src/components/community/space-chat/spaceChatOutbox.ts', 'src/__tests__/crisisTextSpaceM.table.test.tsx'),
  alarm('space chat photo refused', 'src/components/community/space-chat/spaceChatPhotos.ts', 'src/components/community/space-chat/__tests__/SCM4PhotoSend.test.tsx'),
  alarm('new post refused', 'src/screens/community/CommunityComposerScreen.tsx', TEXT),
  alarm('DM refused', 'src/screens/community/CommunityDmThreadScreen.tsx', TEXT),
  alarm('reply refused', 'src/screens/community/CommunityThreadScreen.tsx', TEXT),
  alarm('coach DM refused', 'src/screens/community/coach-dm/CoachDmThreadScreen.tsx', 'src/screens/community/coach-dm/__tests__/coachDmCrisisLine.test.tsx'),
  alarm('note refused after Back', 'src/screens/community/CommunityChallengeDetailScreen.tsx', CALL),
  ['banner without actions', 'src/screens/community/CommunityChallengeDetailScreen.tsx', '{...(leadsWithCrisisLine(actionError) ? DIAL_ACTIONS : null)}', '', CALL],
  ['every banner has the actions', 'src/screens/community/CommunityChallengeDetailScreen.tsx', '{...(leadsWithCrisisLine(actionError) ? DIAL_ACTIONS : null)}', '{...DIAL_ACTIONS}', CALL],
  ['the layout helper drops the words in a link', 'src/testSupport/phoneLayout.ts', "part.children.some((c) => typeof c === 'string') ? drawnText(part) : ''", "part.children.filter((c) => typeof c === 'string').join('')", 'src/components/coachless/__tests__/crisisLineInSight.test.tsx'],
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
const AGAIN = BREAKS.filter(([name]) => /guard|clock|layout helper/.test(name));
it('unbroken: every suite is green', () => { expect(run([...new Set(AGAIN.map((b) => b[4]))])).toEqual([]); });
it.each(AGAIN)('%s', (name, file, from, to, suite) => {
  const at = join(ROOT, file);
  const whole = readFileSync(at, 'utf8');
  expect(whole.split(from)).toHaveLength(2);
  writeFileSync(at, whole.replace(from, () => to));
  let red: string[] = [];
  try { red = run([suite]); } finally { writeFileSync(at, whole); }
  report.push(`BREAK ${name} | ${red.length} red | ${red[0] ?? 'NOTHING'}`);
  expect(red.length).toBeGreaterThan(0);
  expect(red[0]).not.toMatch(/^NO TEST RAN/);
});
