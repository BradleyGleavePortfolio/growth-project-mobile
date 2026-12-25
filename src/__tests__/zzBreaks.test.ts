// Sent through the lane only, never committed: undoes each part of the change once and runs the tests that hold it.
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
const at = (f: string) => path.resolve(__dirname, '../..', f);
const [QUIET, HEALTH] = ['src/lib/__tests__/romanQuiet.test.tsx', 'src/lib/ai/__tests__/consentHealthSettings164.test.tsx'];
const [LIB, CHATS, TRUST, COPY, CONSENT, SETTINGS] = ['src/lib/romanCrisisSentence.ts', 'src/screens/settings/romanChatsCopy.ts', 'src/screens/trustCenterSharing.ts', 'src/lib/consultation/copy.ts', 'src/lib/consultation/aiConsent.ts', 'src/screens/settings/RomanAiConsentScreen.tsx'];
const EXCEPTION = 'One exception: if Roman sends you an urgent medical safety reply or an eating-disorder safety reply, your coach sees the message that prompted it, so they can check in with you.';
type Break = [name: string, tests: string[], edits: [file: string, from: string, to: string][]];
const BREAKS: Break[] = [
  ['0 nothing undone', [QUIET, HEALTH, 'src/screens/__tests__/trustCenterTruth.test.tsx', 'src/screens/settings/__tests__/RomanConversationsScreen.test.tsx', 'src/hooks/__tests__/useFeatureFlags.test.tsx'], []],
  ['1 key not there read as key there', [QUIET], [[LIB, "in data.flags)) return 'off';", "in data.flags)) return 'on';"]]],
  ['2 no answer read as key not there', [QUIET], [[LIB, "if (!data?.flags) return 'unknown';", "if (!data?.flags) return 'off';"]]],
  ['3a the exception left in the intro of Your conversations with Roman', [QUIET], [[CHATS, 'Your coach never sees them. Deleting', `Your coach never sees them. ${EXCEPTION} Deleting`]]],
  ['3b the exception left in the line of the Trust Center', [QUIET], [[TRUST, "which are kept until you delete them or your account'\n", `which are kept until you delete them or your account. ${EXCEPTION}'\n`]]],
  ['3c the exception left in the line of Messages', [QUIET], [['src/screens/client/MessagesInboxScreen.tsx', "'} never sees this chat.`", "'} never sees this chat, with one safety exception.`"]]],
  ['4a the pin of v14 changed', [HEALTH], [[COPY, 'bb2afc9a4bcecd76', 'bb2afc9a4bcecd77']]],
  ['4b the pin of v15 changed', [HEALTH], [[COPY, '8159853f155221ad', '8159853f155221ae']]],
  ['5 a failed read forgets the answer', [QUIET], [[LIB, 'const { flags, data } = useFeatureFlags();\n  if (!data?.flags)', 'const { flags, data, isError } = useFeatureFlags();\n  if (isError || !data?.flags)']]],
  ['6 a failed read keeps the crisis sentence', [QUIET], [[LIB, 'return flags.roman_crisis_alert &&', 'return data.flags.roman_crisis_alert &&']]],
  ['7 a new choice goes through the function too', [HEALTH], [[SETTINGS, '(allowCopyOf(view.status, asked)?.paragraph.text ?? asked.paragraph)', 'romanPrivacyText(allowCopyOf(view.status, asked)?.paragraph.text ?? asked.paragraph, coachAlert)']]],
  ['8 v5 on file, memory off: the copy with the exception', [HEALTH], [[SETTINGS, "shownAsk, coachAlert === 'off')", 'shownAsk)']]],
  ['9 v14 / v15 not among the health copies', [HEALTH], [[CONSENT, '[HEALTH_QUIET_FAMILY, HEALTH_CRISIS_FAMILY, HEALTH_FAMILY]', '[HEALTH_CRISIS_FAMILY, HEALTH_FAMILY]']]],
  ['10 a live v14 / v15 does not count', [HEALTH], [[CONSENT, 'HEALTH_CRISIS_FAMILY, HEALTH_QUIET_FAMILY, PRE57C_FAMILY', 'HEALTH_CRISIS_FAMILY, PRE57C_FAMILY']]],
];
jest.setTimeout(1_300_000);
it('each part undone once', () => {
  const said: string[] = [];
  for (const [name, tests, edits] of BREAKS) {
    const kept = new Map(edits.map(([f]) => [f, fs.readFileSync(at(f), 'utf8')]));
    let missed = '';
    for (const [f, from, to] of edits) {
      const now = fs.readFileSync(at(f), 'utf8');
      if (now.split(from).length !== 2) { missed = `${f}: ${now.split(from).length - 1} places`; break; }
      fs.writeFileSync(at(f), now.replace(from, () => to));
    }
    let red: string[] = [];
    if (!missed) {
      const out = at(`.breaks-${process.pid}.json`);
      try { execFileSync('npx', ['jest', '--ci', '--json', `--outputFile=${out}`, ...tests], { cwd: at('.'), stdio: 'ignore', env: { ...process.env, JEST_WORKER_ID: undefined as never } }); } catch { /* red is what is asked for */ }
      const got = JSON.parse(fs.readFileSync(out, 'utf8')) as { numPassedTests: number; numFailedTests: number; testResults: { message: string; assertionResults: { status: string; fullName: string; failureMessages: string[] }[] }[] };
      red = got.testResults.flatMap((r) => r.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName));
      said.push(`BREAK ${name}: ${red.length} red, ${got.numPassedTests} green`, ...red.slice(0, 4).map((r) => `    ${r}`), ...(name.startsWith('0') ? got.testResults.flatMap((r) => r.assertionResults.flatMap((a) => a.failureMessages.map((m) => `    ${a.fullName}: ${m.slice(0, 900)}`))) : []), ...(red.length ? [] : [`    NOTHING RED ${got.testResults.map((r) => r.message.slice(0, 300)).join(' ')}`]));
      fs.unlinkSync(out);
    } else said.push(`BREAK ${name}: NOT APPLIED ${missed}`);
    for (const [f, was] of kept) fs.writeFileSync(at(f), was);
  }
  process.stdout.write(`\n${said.join('\n')}\n`);
});
