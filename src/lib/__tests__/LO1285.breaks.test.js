/** LO lens: undo one part at a time and run the pull request's own suites; each break has to turn a named case red. */
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ROOT = path.resolve(__dirname, '../../..');
const SUITES = [
  'src/lib/__tests__/romanQuiet.test.tsx',
  'src/lib/__tests__/romanCrisisSentence.test.tsx',
  'src/lib/ai/__tests__/consentHealthSettings164.test.tsx',
];
const RCS = 'src/lib/romanCrisisSentence.ts';
const AIC = 'src/lib/consultation/aiConsent.ts';
const COPY = 'src/lib/consultation/copy.ts';
const SET = 'src/screens/settings/RomanAiConsentScreen.tsx';
const INBOX = 'src/screens/client/MessagesInboxScreen.tsx';
const BREAKS = [
  ['01 no key in the answer read as key there', RCS, "return 'off';", "return 'on';"],
  ['02 no answer read as nobody alerted', RCS, "return 'unknown';", "return 'off';"],
  ['03 no answer read as today', RCS, "return 'unknown';", "return 'on';"],
  ['04 the crisis sentence stays after a failed read', RCS, 'return flags.roman_crisis_alert && user', 'return data.flags.roman_crisis_alert && user'],
  ['05 a coach account reads the crisis sentence', RCS, ' && !isCoachLikeRole(user.role)', ''],
  ['06 the crisis sentence is left in an old agreement once nobody is alerted', RCS, ' || s === ROMAN_CRISIS_TOLD_SENTENCE', ''],
  ['07 before an answer the promise stays', RCS, " || (alert === 'unknown' && COACH_DOES_NOT_SEE.test(s))", ''],
  ['08 the exception put twice into a text that has it', RCS, ' || text.includes(ROMAN_SAFETY_EXCEPTION)', ''],
  ['09 the exception behind the text, not behind the promise', RCS, '[...parts.slice(0, i), promise, ...added, ...parts.slice(i + 1)]', '[...parts.slice(0, i), promise, ...parts.slice(i + 1), ...added]'],
  ['10 the line on Messages read sentence by sentence', RCS, 'if (MESSAGES_LINE.test(text)) {', 'if (false) {'],
  ['11 the Trust Center does not ask the function', 'src/screens/TrustCenterScreen.tsx', 'romanPrivacyText(trustRomanLine(coachView), coachAlert)', 'trustRomanLine(coachView)'],
  ['12 Your conversations does not ask the function', 'src/screens/settings/RomanConversationsScreen.tsx', 'romanPrivacyText(ROMAN_CHATS_COPY.intro, coachAlert)', 'ROMAN_CHATS_COPY.intro'],
  ['13 Messages always says there is an exception', INBOX, 'never sees this chat.`, coachAlert)', "never sees this chat.`, 'on')"],
  ['14 Messages draws an empty line before an answer', INBOX, ' || ROMAN_CHATS_COPY.entryLabel;', ';'],
  ['15 Settings always adds the exception', SET, '                    coachAlert,\n', "                    'on',\n"],
  ['16 a new choice goes through the function', SET, '(allowCopyOf(view.status, asked)?.paragraph.text ?? asked.paragraph)', 'romanPrivacyText(allowCopyOf(view.status, asked)?.paragraph.text ?? asked.paragraph, coachAlert)'],
  ['17 v5 on file, memory off after the day: v6 offered', SET, "shownAsk, coachAlert === 'off')", 'shownAsk)'],
  ['18 v14 / v15 not known by version', AIC, 'return HEALTH_QUIET_FAMILY;', 'return COACHED_FAMILY;'],
  ['19 a live grant of v14 / v15 does not count', AIC, 'HEALTH_CRISIS_FAMILY, HEALTH_QUIET_FAMILY, PRE57C_FAMILY', 'HEALTH_CRISIS_FAMILY, PRE57C_FAMILY'],
  ['20 v14 / v15 not among the Health-notes copies', AIC, '[HEALTH_QUIET_FAMILY, HEALTH_CRISIS_FAMILY, HEALTH_FAMILY]', '[HEALTH_CRISIS_FAMILY, HEALTH_FAMILY]'],
  ['21 the pin of v14', COPY, "'bb2afc9a4b", "'bb2afc9a4c"],
  ['22 the pin of v15', COPY, "'8159853f15", "'8159853f16"],
  ['23 v14 built from the text with the exception', COPY, 'withHealthNotes(AI_CONSENT_PARAGRAPH_PRE57C)', 'withHealthNotes(AI_CONSENT_PARAGRAPH)'],
  ['24 the exception back in the literal of Your conversations', 'src/screens/settings/romanChatsCopy.ts', 'Your coach never sees them. Deleting', 'Your coach never sees them. One exception: if Roman sends you an urgent medical safety reply or an eating-disorder safety reply, your coach sees the message that prompted it, so they can check in with you. Deleting'],
];
const out = path.join(os.tmpdir(), 'lo1285.json');
function run(files) {
  const env = { ...process.env };
  delete env.JEST_WORKER_ID;
  fs.rmSync(out, { force: true });
  const r = spawnSync('npx', ['jest', '--ci', '--json', `--outputFile=${out}`, ...files], { cwd: ROOT, env, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (!fs.existsSync(out)) return { total: 0, failed: [`NO RESULT ${String(r.stderr).slice(-1500)}`] };
  const j = JSON.parse(fs.readFileSync(out, 'utf8'));
  const cases = j.testResults.flatMap((t) => (t.assertionResults.length ? t.assertionResults : [{ status: 'failed', title: `SUITE DID NOT RUN ${t.name} ${String(t.message).slice(0, 600)}`, failureMessages: [] }]));
  return { total: cases.length, failed: cases.filter((c) => c.status === 'failed').map((c) => c.title), why: cases.filter((c) => c.status === 'failed').map((c) => `${c.title}\n${(c.failureMessages || []).join('\n').slice(0, 1800)}`) };
}
const say = (line) => process.stderr.write(`LO1285 ${line}\n`);

it('nothing undone: the suites and the lens file', () => {
  const pr = run([...SUITES, 'src/screens/client/__tests__/MessagesInboxScreen.test.tsx', 'src/hooks/__tests__/useFeatureFlags.test.tsx']);
  say(`nothing undone, the pull request's suites: ${pr.total - pr.failed.length} of ${pr.total}`);
  const lens = run(['src/lib/__tests__/LO1285.lens.test.tsx']);
  say(`nothing undone, the lens file: ${lens.total - lens.failed.length} of ${lens.total}`);
  for (const w of [...(pr.why || pr.failed), ...(lens.why || lens.failed)]) say(`RED ${w}`);
  expect([...pr.failed, ...lens.failed]).toEqual([]);
}, 600000);

it.each(BREAKS)('break %s', (name, file, from, to) => {
  const full = path.join(ROOT, file);
  const before = fs.readFileSync(full, 'utf8');
  expect(before.split(from).length - 1).toBeGreaterThan(0);
  fs.writeFileSync(full, before.replace(from, to));
  let r;
  try { r = run(SUITES); } finally { fs.writeFileSync(full, before); }
  say(`break ${name}: ${r.failed.length} red of ${r.total}: ${r.failed.slice(0, 3).join(' | ').slice(0, 500)}`);
  expect(r.failed.length).toBeGreaterThan(0);
  expect(r.failed[0]).not.toMatch(/NO RESULT|SUITE DID NOT RUN/);
}, 300000);
