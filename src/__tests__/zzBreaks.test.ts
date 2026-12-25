// Lane only, never committed: runs the suites unbroken, then with each change undone, and names what turns red.
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
import * as path from 'path';

jest.setTimeout(1500000);
const root = path.join(__dirname, '..', '..');
const REACH = 'src/__tests__/crisisLineReach.test.tsx';
const CALL = 'src/__tests__/crisisLineCall.test.tsx';
const PATH_PAGE = 'src/screens/client/ClientPathCopilotScreen.tsx';
type Edit = [file: string, from: string, to: string];
function run(edits: Edit[], files: string[]): string[] {
  const was = edits.map(([file]) => [file, readFileSync(path.join(root, file), 'utf8')] as const);
  try {
    for (const [file, from, to] of edits) {
      const code = readFileSync(path.join(root, file), 'utf8');
      if (code.split(from).length !== 2) throw new Error(`${file}: "${from}" stands ${code.split(from).length - 1} times`);
      writeFileSync(path.join(root, file), code.replace(from, () => to));
    }
    const out = path.join(root, `zz-${edits.length}-${Date.now()}.json`);
    const ran = spawnSync('npx', ['jest', '--ci', '--json', `--outputFile=${out}`, ...files], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, JEST_WORKER_ID: undefined } });
    const told = JSON.parse(readFileSync(out, 'utf8')) as { numTotalTests: number; numPassedTests: number; testResults: { message: string; assertionResults: { status: string; fullName: string }[] }[] };
    process.stderr.write(`\nZZ ran ${told.numTotalTests}, green ${told.numPassedTests}, exit ${ran.status}\n`);
    const red = told.testResults.flatMap((r) => r.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName));
    for (const name of red) process.stderr.write(`ZZ red: ${name}\n`);
    for (const r of told.testResults) if (!r.assertionResults.length) red.push(`did not run: ${r.message.slice(0, 400)}`);
    return red.sort();
  } finally {
    for (const [file, code] of was) writeFileSync(path.join(root, file), code);
  }
}
const beside = (place: string) => `${place} nothing beside the line reaches over the words: what stands after it keeps to its own box, or is measured`;
const measured = (place: string) => [
  `${place} a finger on the lower part of 988, a phone 390 points wide, normal text: Call 988 or Text 988, not another page`,
  `${place} nothing beside the line reaches over the words for 988`,
];

it('unbroken: all green, with the suites of the page', () => {
  expect(run([], [REACH, CALL, 'src/__tests__/crisisLineTapOnPhone.test.tsx', 'src/screens/client/copilot/__tests__/copilotFixRound4.test.tsx', 'src/screens/client/copilot/__tests__/copilotGoal.test.tsx', 'src/screens/client/copilot/__tests__/copilot.test.tsx'])).toEqual([]);
});
it('break 1, the style not on the link', () => {
  expect(run([[PATH_PAGE, ' style={s.lockSupport}', '']], [REACH])).toEqual(measured('Your path without a coach'));
});
it('break 2, 4 points in place of 8', () => {
  expect(run([[PATH_PAGE, 'lockSupport: { marginTop: 8 }', 'lockSupport: { marginTop: 4 }']], [REACH])).toContain(measured('Your path without a coach')[1]);
});
it('break 3, 7 points in place of 8', () => {
  expect(run([[PATH_PAGE, 'lockSupport: { marginTop: 8 }', 'lockSupport: { marginTop: 7 }']], [REACH])).toContain(measured('Your path without a coach')[1]);
});
it('break 4, in each of the other ten places something under the line reaches over it: a hitSlop, a margin below zero or a place of its own', () => {
  expect(run([
    ['src/components/coachless/JoinCoachState.tsx', '{ marginTop: spacing.sm - gap }', '{ marginTop: -gap }'],
    ['src/screens/client/MessagesInboxScreen.tsx', 'testID="inbox-chats" style', 'testID="inbox-chats" hitSlop={8} style'],
    ['src/components/messaging/ReportMessageSheet.tsx', 'onPress={handleSubmit}', 'hitSlop={8} onPress={handleSubmit}'],
    ['src/screens/consultation/QuestionScreen.tsx', '{ marginTop: 12 }]}>{P8_COPY.disclaimer}', '{ marginTop: -12 }]}>{P8_COPY.disclaimer}'],
    ['src/components/community/CommunityTermsGate.tsx', 'testID="community-terms-agree"', 'testID="community-terms-agree" hitSlop={8}'],
    ['src/components/community/FormerCoach.tsx', 'cancel: { minHeight: 52', 'cancel: { marginTop: -8, minHeight: 52'],
    ['src/components/community/SafetyMenu.tsx', 'cancel: { minHeight: 44', 'cancel: { top: -8, minHeight: 44'],
    ['src/screens/community/CommunitySafetyScreen.tsx', 'linkRow: {', "linkRow: { position: 'absolute',"],
    ['src/screens/community/CommunityChallengeDetailScreen.tsx', 'testID="community-challenge-comments"', 'testID="community-challenge-comments" style={{ marginTop: -8 }}'],
    ['src/screens/client/CommunityScreen.tsx', 'testID="wins-submit"', 'testID="wins-submit" hitSlop={8}'],
  ], [REACH, CALL])).toEqual([
    ...['Community safety', 'Messages without a coach', 'the challenge\'s banner', 'the community report sheet', 'the community terms', 'the former coach\'s sheet', 'the health question', 'the report sheet of a chat', 'the wins sheet'].map(beside),
    ...measured('Roman without a coach'),
  ].sort());
});
