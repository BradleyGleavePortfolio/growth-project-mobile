// @ts-nocheck
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
jest.setTimeout(1400000);
const D = 'src/components/tour/__tests__/', TIP = D + 'tourTip.test.tsx', HOST = D + 'tourHost.test.tsx', NAV = 'src/navigation/__tests__/tourTips.nav.test.tsx', LEAVE = 'src/tour/__tests__/tourLeaving.test.tsx', FLOW = 'src/screens/consultation/__tests__/ConsultationFlow.test.tsx';
const T = 'src/components/tour/TourTip.tsx', H = 'src/components/tour/TourHost.tsx', S = 'src/tour/tourStore.ts', W = 'src/tour/tourTips.ts';
const SIX = 'meets one tip on each';
const BREAKS: [string, string, string, string, string, string?][] = [
  ['1 a copy of the phone is enough', T, '    if (!s.answered && !s.unsent.restart) return null;\n', '', TIP],
  ['2 a late answer brings it up in the visit', T, 's.visit === id || ', '', TIP],
  ['3 skipped and still shown', T, 's.skipped || ', '', TIP],
  ['4 before it is settled how 0.5 ended', T, 's.fresh || ', '', TIP],
  ['5 shown twice', T, ' || s.seen.includes(id)', '', TIP],
  ['6 a page that is not in front', T, 'if (!inFront || s.visit', 'if (s.visit', TIP],
  ['7 Home first', T, /    if \(id === 'home'[^\n]*\n/.source, '', TIP],
  ['8 a late name changes the sentence', T, 'if (s.open === id) return s.line;', 'if (s.open === id) return who && tourTips[id](who);', TIP],
  ['9 leaving does not end it', T, '      leaveTip(id);\n', '', NAV, 'a tip leaves on'],
  ['10 the listener goes with the card', T, '      leaveTip(id);\n    });\n', '      leaveTip(id);\n    });\n    return off;\n', TIP],
  ['11 a haptic of its own', T, ' haptic={false}', '', TIP],
  ['12 Skip does not skip', T, 'skipTour(); closeTip(id);', 'closeTip(id);', TIP],
  ['13 Skip leaves the card', T, 'skipTour(); closeTip(id);', 'skipTour();', TIP],
  ['14 Skip without the question', T, 'onPress={() => setAsking(true)}', 'onPress={skipTour}', TIP],
  ['15 Reduce Motion fades too', T, 'if (reduced) fade.setValue(1);\n    else Animated', 'if (reduced) fade.setValue(0);\n    else Animated', TIP],
  ['16 the second frame', T, 'return line === null ? null : <Card', 'const open = useTourStore((s) => s.open);\n  return line === null || open !== id ? null : <Card', TIP],
  ['17 the foot does not wrap', T, " flexWrap: 'wrap',", '', TIP],
  ['18 Got it of 36', T, 'gotIt: { minHeight: layout.touchMin }', 'gotIt: { minHeight: 36, height: 36 }', TIP],
  ['19 seen only when closed', S, '  if (line !== null) markSeen(id);\n', '', TIP],
  ['20 the visit forgotten when the person is read', S, ', visit: state().visit }, true);', ' }, true);', TIP],
  ['21 a restart, then the old Skip of 0.5', S, '  useTourStore.setState({ fresh: false }); // how a tour of version 0.5 ended no longer counts\n', '', HOST],
  ['22 the Skip of 0.5 is not told', H, "  if (old === 'paused') skipTour();\n", '', HOST],
  ['23 the end of 0.5 is not told', H, "  if (old === 'completed') markSeen('story');\n", '', HOST],
  ['24 asked while the account leaves', H, " && now.userId === userId", '', LEAVE],
  ['25 not asked at the front', H, ', tipsLeft(now))', ')', HOST],
  ['26 the display mode is not handed on', H, 'if (macros !== undefined) reportMacroDisplay(macros);', '', HOST],
  ['27 the name read for nobody', H, 'left ? user?.coach_id : null', 'user?.coach_id', HOST],
  ['28 the setup answer is not handed on', 'src/screens/consultation/ConsultationFlow.tsx', '      reportMacroDisplay(result);\n', '', FLOW],
  ['29 an id the account drops', W, '} satisfies Record', "  '9lives': () => null,\n} satisfies Record", TIP],
  ['30 Home without the chat', W, ' && featureFlags.romanChat', '', TIP],
  ['31 the switch does nothing', H, 'featureFlags.clientTutorial ?', 'TIP_IDS ?', HOST],
  ['32 Settings brings nothing back', 'src/screens/client/settings/ClientTutorialSetting.tsx', '    restartTour();\n', '', NAV, 'Show the tips again'],
  ['33 no tip on Train', 'src/screens/client/WorkoutScreen.tsx', '<TourTip id="train" style', '<View style', NAV, SIX],
  ['34 no tip on Food', 'src/screens/client/LogScreen.tsx', '<TourTip id="food" style', '<View style', NAV, SIX],
  ['35 no tip on Calendar', 'src/screens/client/calendar/CalendarWeekScreen.tsx', '<TourTip id="calendar" style', '<View style', NAV, SIX],
  ['36 no tip on You', 'src/screens/client/YouScreen.tsx', '<TourTip id="you" style', '<View style', NAV, SIX],
  ['37 no tip on Community', 'src/screens/community/CommunityHomeScreen.tsx', '<TourTip id="community" style', '<View style', NAV, SIX],
  ['38 no tip on Home', 'src/screens/client/home/RingsHomeScreen.tsx', '<TourTip id="home" style', '<View style', NAV, SIX],
  ['39 no host around the tabs', 'src/navigation/ClientNavigator.tsx', "import TourHost from '../components/tour/TourHost';", 'const TourHost = ({ children }: { children: React.ReactElement }) => children;', NAV, SIX],
];
const run = (args: string[]) => {
  const r = spawnSync('npx', ['jest', '--ci', '--silent', '--json', ...args], { encoding: 'utf8', maxBuffer: 1e9 });
  return JSON.parse(r.stdout.slice(r.stdout.indexOf('{"')));
};
it('nothing undone', () => {
  const out = run([TIP, HOST, NAV, LEAVE, FLOW, 'src/navigation/__tests__/trainRootReturn.test.tsx', 'src/navigation/__tests__/backToOrigin.test.tsx']);
  process.stdout.write(`BREAK 0 nothing undone: ${out.numPassedTests} green, ${out.numFailedTests} red, ${out.numPassedTestSuites} files green, ${out.numFailedTestSuites} red\n`);
  for (const t of out.testResults) for (const a of t.assertionResults) if (a.status === 'failed') process.stdout.write(`BREAK 0 RED ${a.fullName}: ${String(a.failureMessages[0]).slice(0, 900)}\n`);
});
const only = '';
it.each(BREAKS.filter(([n]) => !only || only.split(',').includes(n.split(' ')[0])))('%s', (name, file, from, to, suite, part) => {
  const was = readFileSync(file, 'utf8');
  const now = was.includes(from) ? was.replace(from, () => to) : name.startsWith('7 ') ? was.replace(new RegExp(from), () => to) : was;
  if (now === was) { process.stdout.write(`BREAK ${name}: NOT FOUND in ${file}\n`); return; }
  writeFileSync(file, now);
  const r = spawnSync('npx', ['jest', '--ci', '--silent', '--json', suite, ...(part ? ['-t', part] : [])], { encoding: 'utf8', maxBuffer: 1e9 });
  writeFileSync(file, was);
  try {
    const out = JSON.parse(r.stdout.slice(r.stdout.indexOf('{"')));
    const red = out.testResults.flatMap((t: any) => t.assertionResults.filter((a: any) => a.status === 'failed').map((a: any) => a.fullName));
    process.stdout.write(`BREAK ${name}: ${red.length} red${out.testResults.some((t: any) => !t.assertionResults.length) ? ` (suite did not run: ${out.testResults.map((t: any) => t.message).join(' ').slice(0, 900)})` : ''}: ${red.slice(0, 2).join(' || ')}\n`);
  } catch (e) { process.stdout.write(`BREAK ${name}: no answer ${String(e)} ${r.stdout.slice(0, 200)} ${r.stderr.slice(-300)}\n`); }
});
