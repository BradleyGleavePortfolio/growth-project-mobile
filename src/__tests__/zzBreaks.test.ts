/** Breaks of SMALL-TRUTHS-M: each one is put into the code by itself; its suite has to notice. Never committed. */
import { spawnSync } from 'child_process';
import * as fs from 'fs';
const EP = 'src/screens/client/EditProfileScreen.tsx', EPT = 'src/screens/client/__tests__/EditProfileScreen.test.tsx';
const EV = 'src/screens/community/CoachCommunityEventsScreen.tsx', EVT = 'src/screens/community/__tests__/communityEventsScreens.test.tsx', EVW = 'src/screens/community/__tests__/coachWindowsClose.test.tsx';
const SU = 'src/screens/support/SupportInboxScreen.tsx', SUT = 'src/screens/support/__tests__/SupportInboxUnavailable.test.tsx';
const ST = 'src/screens/client/SettingsScreen.tsx', STT = 'src/screens/client/settings/__tests__/SettingsScreen.parity.test.tsx';
const CC = 'src/lib/coachSetup/connectCopy.ts', CCT = 'src/components/coach/setup/__tests__/connectCopyStates.test.ts';
const MO = 'src/screens/coach/money/MoneyScreen.tsx', MOT = 'src/screens/coach/money/__tests__/money.test.tsx';
const BP = 'src/screens/coach/CoachTeamProfileScreen.tsx', BPT = 'src/screens/coach/__tests__/TeamProfileAfterGetPaid.test.tsx';
const BREAKS: Array<[string, string, string, string, string]> = [
  ['1 the old number', EP, 'Up to 500 calories', 'Up to 750 calories', EPT],
  ['1 the other number', EP, 'Up to 300 calories', 'Up to 350 calories', EPT],
  ['1 an answer without a row marks none', EP, "{ lose_fast: 'lose_moderate', gain_fast: 'gain', mobility: 'maintain' }", '{}', EPT],
  ['2 Profile has a name of its own', 'src/screens/client/profileDisplay.ts', "gain_fast: 'Build muscle'", "gain_fast: 'Gain mass'", 'src/screens/client/__tests__/profileDisplay.test.ts'],
  ['3 13 is taken again', EP, 'confirmsMinClientAge(value, now)', 'yearsAgo >= 13', 'src/screens/client/__tests__/EditProfile.birthDay.test.tsx'],
  ['3 the upper end is gone', EP, ' && yearsAgo <= 110', '', 'src/screens/client/__tests__/EditProfile.birthDay.test.tsx'],
  ['4 no way to start for a client with a coach', 'src/screens/client/habits/ring/HabitsRing.tsx', '<Text style={[typography.body, s.light]}>{C.onePart}</Text>', '{first ? <Text style={[typography.body, s.light]}>{C.onePart}</Text> : null}', 'src/screens/client/habits/__tests__/HabitsRing.test.tsx'],
  ['5 the head says chat', SU, "{unavailable ? 'Support by email' : 'Live Support'}", 'Live Support', SUT],
  ['5 the sentence says chat', SU, '            Email {SUPPORT_EMAIL} and', '            Live chat is not available in this version of the app. Email {SUPPORT_EMAIL} and', SUT],
  ['5 the head is e-mail in every state', SU, "{unavailable ? 'Support by email' : 'Live Support'}", 'Support by email', 'src/screens/settings/__tests__/privacyPagesStyleC182.test.tsx'],
  ['5 the client row', ST, 'Write to the support team.', 'Chat with the support team.', STT],
  ['5 the coach row', 'src/screens/coach/SettingsScreen.tsx', 'Write to the support team.', 'Live chat with the support team', 'src/screens/coach/__tests__/SettingsScreen.coachSettings131.test.tsx'],
  ['6 a row for a choice is back', ST, '            <StyleCSwitchRow label="Haptics enabled"', '            <StyleCRow label="Light" checked onPress={() => undefined} />\n            <StyleCSwitchRow label="Haptics enabled"', STT],
  ['7 Build week is back', 'src/screens/notifications/NotificationPreferencesScreen.tsx', "'message', 'milestone',", "'message', 'build_week', 'milestone',", 'src/__tests__/notificationCenter.test.tsx'],
  ['8 the button is back', 'src/screens/coach/programs/ProgramEditorScreen.tsx', '        {data.can_edit ? (\n          <SmallButton\n            icon={archived', '        <SmallButton icon="ribbon" label="Promote to regime" onPress={() => undefined} />\n        {data.can_edit ? (\n          <SmallButton\n            icon={archived', 'src/screens/coach/programs/__tests__/programsScreens.test.tsx'],
  ['10 Move to from live', EV, "  if (state === 'live') return null;\n", '', EVT],
  ['10 Reflect on every event', EV, "{event.state === 'replay' ? <HapticPressable", '{true ? <HapticPressable', EVT],
  ['10 the empty page promises a list', EV, 'and keep its link in one place.', 'and your members can RSVP.', EVT],
  ['C2 what waited outlives the event', EV, '  useEffect(() => { if (!event) onGone(); }, [event, onGone]);\n', '', EVW],
  ['C3 Done does not wait', EV, '(there && !asked && performance.now() - closedAt.current < 1000 ? closeReflect(onClose) : onClose())', 'onClose()', EVW],
  ['C3 Done waits for ever', EV, 'closedAt.current < 1000', 'closedAt.current < Infinity', EVW],
  ['b the law is back', 'src/screens/settings/DataExportScreen.tsx', '        You can request a copy', '        Under GDPR you can request a copy', 'src/screens/settings/__tests__/DataExportScreen.test.tsx'],
  ['b the sheet names no row', 'src/components/ai/AiConsentSheet.tsx', 'You can turn it off at any time in Settings > Roman and AI.', 'You can turn it off at any time in Settings > Privacy.', 'src/lib/consultation/__tests__/consentOneBox185.test.ts'],
  ['last: a day that is over is said', CC, 'd.getTime() >= new Date().setHours(0, 0, 0, 0)', 'd.getTime() >= 0', CCT],
  ['last: today is no day', CC, 'new Date().setHours(0, 0, 0, 0)', 'Date.now()', CCT],
  ['last: paused is not held', CC, 'view.state === "pending_verification" || view.state === "restricted"', 'view.state === "pending_verification"', CCT],
  ['last: Home does not ask', 'src/components/coach/setup/CoachSetupChecklist.tsx', 'stripeHolds: s.connect ? stripeHolds(s.connect) : null,', 'stripeHolds: null,', CCT],
  ['last: the button names what it is not', MO, '{connectCopy(c).action ?? "Get paid"}\n              </Text>', '{connectCopy(c).action ?? "Set up payouts"}\n              </Text>', MOT],
  ['last: the line under no sales', MO, '`No sales yet. ${held}.`', '"No sales yet. Connect Stripe so clients can pay you."', MOT],
  ['last: the row does not know of the pause', MO, 'c?.state === "restricted" && !c.payoutsEnabled', 'false', MOT],
  ['last: Business profile guesses before it knows', BP, "held === null ? ", "!held ? ", BPT],
  ['last: Business profile forgets', BP, 'setHeld((last) => last ?? null)', 'setHeld(null)', BPT],
  ['last: Business profile asks once', BP, '  }, [team]);', '  }, [team?.ok]);', BPT],
];
jest.setTimeout(1200000);
it.each(BREAKS)('%s', (_name, file, from, to, suite) => {
  const was = fs.readFileSync(file, 'utf8');
  expect(was.split(from).length).toBe(2);
  try {
    fs.writeFileSync(file, was.replace(from, () => to));
    const r = spawnSync('npx', ['jest', '--ci', suite], { encoding: 'utf8', env: { ...process.env, CI: '1' } });
    const said = (r.stderr + r.stdout).split('\n').filter((l) => /●.*›|^Tests:|● /.test(l)).slice(0, 3).join(' | ');
    console.log(`BREAK ${_name}: exit ${r.status} ${said}`);
    expect(r.status).not.toBe(0);
    expect(r.stderr + r.stdout).toMatch(/Tests: +\d+ failed/);
  } finally { fs.writeFileSync(file, was); }
});
