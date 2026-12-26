// AUDIT LS: undoes one part of the change at a time and runs the tests of the pull request itself.
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
const at = (f: string) => path.resolve(__dirname, '../..', f);
const [QUIET, HEALTH, OLD, FLAGS] = ['src/lib/__tests__/romanQuiet.test.tsx', 'src/lib/ai/__tests__/consentHealthSettings164.test.tsx', 'src/lib/__tests__/romanCrisisSentence.test.tsx', 'src/hooks/__tests__/useFeatureFlags.test.tsx'];
const [LIB, CONSENT, COPY, VERSION, SETTINGS, TRUST, CHATS, INBOX, HOOK] = ['src/lib/romanCrisisSentence.ts', 'src/lib/consultation/aiConsent.ts', 'src/lib/consultation/copy.ts', 'src/lib/consultation/consentVersion.ts', 'src/screens/settings/RomanAiConsentScreen.tsx', 'src/screens/TrustCenterScreen.tsx', 'src/screens/settings/RomanConversationsScreen.tsx', 'src/screens/client/MessagesInboxScreen.tsx', 'src/hooks/useFeatureFlags.ts'];
type Break = [name: string, tests: string[], edits: [file: string, from: string, to: string][]];
const BREAKS: Break[] = [
  ['0 nothing undone', [QUIET, HEALTH, OLD, FLAGS], []],
  ['1 the crisis sentence of an old agreement stays when the key is gone', [QUIET], [[LIB, "s === ROMAN_SAFETY_EXCEPTION || s === ROMAN_CRISIS_TOLD_SENTENCE ||", 's === ROMAN_SAFETY_EXCEPTION ||']]],
  ['2 the promise stays before any answer', [QUIET], [[LIB, "(alert === 'unknown' && COACH_DOES_NOT_SEE.test(s))", 'false']]],
  ['3 the crisis sentence for every account', [OLD, QUIET], [[LIB, 'flags.roman_crisis_alert && user?.coach_id && !isCoachLikeRole(user.role)', 'flags.roman_crisis_alert']]],
  ['4 key false read as no key', [QUIET], [[LIB, "!('roman_crisis_alert' in data.flags)", '!data.flags.roman_crisis_alert']]],
  ['5 no full stop before the exception', [QUIET], [[LIB, '/[.!?]$/.test(parts[i]) ? parts[i] : `${parts[i]}.`', 'parts[i]']]],
  ['6 the crisis sentence before the exception', [QUIET], [[LIB, '[ROMAN_SAFETY_EXCEPTION, ROMAN_CRISIS_TOLD_SENTENCE] :', '[ROMAN_CRISIS_TOLD_SENTENCE, ROMAN_SAFETY_EXCEPTION] :']]],
  ['7 the exception twice in an agreement that has it', [QUIET], [[LIB, ' || text.includes(ROMAN_SAFETY_EXCEPTION)', '']]],
  ['8 Trust Center past the function', [QUIET, OLD], [[TRUST, 'romanPrivacyText(trustRomanLine(coachView), coachAlert)', 'trustRomanLine(coachView)']]],
  ['9 Your conversations past the function', [QUIET, OLD], [[CHATS, 'romanPrivacyText(ROMAN_CHATS_COPY.intro, coachAlert)', 'ROMAN_CHATS_COPY.intro']]],
  ['10 Messages with an empty line before any answer', [QUIET], [[INBOX, ' || ROMAN_CHATS_COPY.entryLabel', '']]],
  ['11 the live agreement past the function', [QUIET], [[SETTINGS, "                : romanPrivacyText(\n                    (view.phase === 'ready' && isMemoryAllowed(view.status) && memoryParagraphOf(view.status)) ||\n                      family.paragraph,\n                    coachAlert,\n                  )", "                : ((view.phase === 'ready' && isMemoryAllowed(view.status) && memoryParagraphOf(view.status)) || family.paragraph)"]]],
  ['12 no new read when the app comes back to the front', [QUIET, FLAGS], [[HOOK, "if (next === 'active') {", "if ((next as string) === 'never') {"]]],
  ['13 v14 / v15 read as unknown', [HEALTH], [[CONSENT, '  if (v === AI_CONSENT_HEALTH_QUIET_VERSION || v === AI_CONSENT_HEALTH_QUIET_MEMORY_VERSION) return HEALTH_QUIET_FAMILY;\n', '']]],
  ['14 the text of v14 without the sentence about health notes', [HEALTH], [[COPY, 'withHealthNotes(AI_CONSENT_PARAGRAPH_PRE57C)', 'AI_CONSENT_PARAGRAPH_PRE57C']]],
  ['15 the names of v14 and v15 the other way round', [HEALTH], [[VERSION, "VERSION = 'client-ai-v14' as const", "VERSION = 'client-ai-vX' as const"], [VERSION, "VERSION = 'client-ai-v15' as const", "VERSION = 'client-ai-v14' as const"], [VERSION, "'client-ai-vX'", "'client-ai-v15'"]]],
  ['16 memory off sends the copy on file, not the one shown', [HEALTH], [[SETTINGS, "act('allow', null, ROMAN_AI_COPY.memoryOffDone, asked)", "act('allow', null, ROMAN_AI_COPY.memoryOffDone)"]]],
  ['17 before any answer the plain copies are offered as if the key were gone', [HEALTH], [[SETTINGS, "coachAlert === 'off')", "coachAlert === 'off' || coachAlert === 'unknown')"]]],
];
jest.setTimeout(1_200_000);
it('LS each part undone once', () => {
  const said: string[] = [];
  const green: string[] = [];
  for (const [name, tests, edits] of BREAKS) {
    const kept = new Map(edits.map(([f]) => [f, fs.readFileSync(at(f), 'utf8')]));
    let missed = '';
    for (const [f, from, to] of edits) {
      const now = fs.readFileSync(at(f), 'utf8');
      if (now.split(from).length !== 2) { missed = `${f}: ${now.split(from).length - 1} places`; break; }
      fs.writeFileSync(at(f), now.replace(from, () => to));
    }
    if (!missed) {
      const out = at(`.lsbreaks-${process.pid}.json`);
      try { execFileSync('npx', ['jest', '--ci', '--json', `--outputFile=${out}`, ...tests], { cwd: at('.'), stdio: 'ignore', env: { ...process.env, JEST_WORKER_ID: undefined as never } }); } catch { /* red is what is asked for */ }
      const got = JSON.parse(fs.readFileSync(out, 'utf8')) as { numPassedTests: number; testResults: { message: string; assertionResults: { status: string; fullName: string }[] }[] };
      const red = got.testResults.flatMap((r) => r.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName));
      said.push(`LSBREAK ${name}: ${red.length} red, ${got.numPassedTests} green`, ...red.slice(0, 3).map((r) => `    ${r.slice(0, 220)}`));
      if (!red.length && !name.startsWith('0')) { green.push(name); said.push(`    NOTHING RED ${got.testResults.map((r) => r.message.slice(0, 300)).join(' ')}`); }
      if (red.length && name.startsWith('0')) green.push(name);
      fs.unlinkSync(out);
    } else { green.push(`${name} NOT APPLIED`); said.push(`LSBREAK ${name}: NOT APPLIED ${missed}`); }
    for (const [f, was] of kept) fs.writeFileSync(at(f), was);
  }
  process.stdout.write(`\n${said.join('\n')}\n`);
  expect(green).toEqual([]);
});
