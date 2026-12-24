/* seat LO: undone parts of #1193, each with the specs that should turn red. Runs jest inside jest, one after the other. */
import * as fs from 'fs';
import { spawnSync } from 'child_process';

const AW = 'src/screens/client/ActiveWorkoutScreen.tsx';
const CN = 'src/navigation/ClientNavigator.tsx';
const MS = 'src/screens/client/MessagesScreen.tsx';
const NAV = 'src/navigation/__tests__/';
type Mutant = [name: string, file: string, from: string | RegExp, to: string, specs: string[]];
const M: Mutant[] = [
  ['M1 already sent: goBack', AW, 'setSaving(false);\n              toTrain();', 'setSaving(false);\n              navigation.goBack();', [NAV + 'loggerSaveForLater.nav.test.tsx']],
  ['M2 sent by the phone while not sent stands: goBack', AW, "navigation.dispatch(StackActions.popTo('WorkoutMain')); // as toTrain", 'navigation.goBack();', ['src/__tests__/workoutSummaryC5.screen.test.tsx', 'src/__tests__/fix974r1Summary.screen.test.tsx', NAV + 'loggerSaveForLater.nav.test.tsx', 'src/__tests__/workoutSync124.screen.test.tsx']],
  ['M3 Back on the not sent page: goBack', AW, 'if (notSent) toTrain();', 'if (notSent) navigation.goBack();', ['src/__tests__/workoutSummaryC5.screen.test.tsx']],
  ['M4 saved on this phone: goBack', AW, "HapticService.success();\n                  toTrain();", "HapticService.success();\n                  navigation.goBack();", [NAV + 'loggerSaveForLater.nav.test.tsx', 'src/__tests__/workoutSync124.screen.test.tsx']],
  ['M5 the page closes in Train too', 'src/screens/client/WorkoutAssignmentDetailScreen.tsx', " && !here.routeNames.includes('ActiveWorkout')", '', [NAV + 'loggerSaveForLater.nav.test.tsx', NAV + 'homeWorkoutEntry130.test.tsx']],
  ['M6 a twin does not know who was in front when it opens', 'src/navigation/PageInTwoTabs.tsx', 'useRef(inFront.get(route.name))', 'useRef<string | undefined>(undefined)', [NAV + 'backToOrigin.test.tsx']],
  ['M7 a closed chat keeps its place in the list of open ones', MS, 'useEffect(() => () => { openChats = openChats.filter((chat) => chat !== me); }, [me]);', '', ['src/__tests__/twoOpenChats.test.tsx']],
  ['M8 a closed box still tells the others', 'src/lib/chatDrafts.ts', 'boxes.delete(hear); own.current = undefined;', 'boxes.delete(hear);', ['src/lib/__tests__/chatDrafts.test.tsx', 'src/__tests__/twoOpenChats.test.tsx']],
  ['M9 the chat in Calendar with the stack bar over its own', CN, '<CalendarStackNav.Screen name="Messages" component={MessagesScreen} options={{ headerShown: false }} />', '<CalendarStackNav.Screen name="Messages" component={MessagesScreen} />', [NAV + 'backToOrigin.test.tsx']],
  ['M10 the first page of Calendar without its name', CN, "options={{ headerShown: false, title: 'Calendar' }}", 'options={{ headerShown: false }}', [NAV + 'backToOrigin.test.tsx']],
  ['M11 the frame of twins off Home', CN, '<HomeStackNav.Group screenLayout={inTwoTabs}>', '<HomeStackNav.Group>', [NAV + 'backToOrigin.test.tsx']],
  ['M12 Home tells nobody of the first weigh-in', CN, "<HomeStackNav.Screen name=\"Progress\" options={backOnlyHeader('', featureFlags.clientProgressV2)}>{progressPage(onDay1Saved)}", "<HomeStackNav.Screen name=\"Progress\" options={backOnlyHeader('', featureFlags.clientProgressV2)}>{progressPage(undefined)}", [NAV + 'backToOrigin.test.tsx']],
  ['M13 Share a win does not wrap', 'src/screens/client/CommunityScreen.tsx', "      flexWrap: 'wrap', // on a narrow phone with larger text Share a win stands under the title, whole\n", '', ['src/screens/client/__tests__/CommunityWinsScreen.test.tsx', NAV + 'communitySafetyFromWins.test.tsx']],
  ['M14 the wins page under the clock', 'src/screens/client/CommunityScreen.tsx', '{ paddingTop: insets.top + layout.statusBarGap }', '{ paddingTop: 0 }', ['src/__tests__/screenAreaCensus.test.ts']],
  ['M15 a page for the wrong day row: the calendar opens You', 'src/screens/client/calendar/CalendarWeekScreen.tsx', "nav.navigate('WorkoutAssignmentDetail', { assignmentId: w.id })", "nav.navigate('MoreTab', { screen: 'WorkoutAssignmentDetail', params: { assignmentId: w.id }, initial: false })", [NAV + 'backToOrigin.test.tsx']],
];
const say = (line: string) => process.stdout.write(`\n● LO ${line}\n`);
function jest(specs: string[]) {
  const env = { ...process.env }; delete env.JEST_WORKER_ID;
  const run = spawnSync('npx', ['jest', '--ci', ...specs], { env, encoding: 'utf8', maxBuffer: 1 << 28 });
  const all = `${run.stdout}\n${run.stderr}`;
  return { ok: run.status === 0, red: [...new Set(all.match(/^\s+● .+$/gm) ?? [])].map((s) => s.trim()), sum: all.match(/^Tests: .*$/m)?.[0] ?? all.slice(-600), all };
}

it('attack cases on the head', () => {
  const r = jest([NAV + 'LO1193.start.test.tsx', NAV + 'LO1193.twin.test.tsx']);
  say(`ATTACK ${r.sum}`); r.red.forEach((x) => say(`ATTACK red ${x}`));
  (r.all.match(/LO-A3 .*/g) ?? []).forEach((x) => say(x));
  r.red.length && say(r.all.slice(0, 9000).split('\n').filter((x) => /Expected|Received|^\s+[-+] |Error/.test(x)).slice(0, 40).join(' || '));
}, 600_000);

it.each(M)('%s', (name, file, from, to, specs) => {
  const was = fs.readFileSync(file, 'utf8');
  const now = was.replace(from, () => to);
  if (now === was) { say(`${name}: NOT FOUND`); throw new Error('not found'); }
  fs.writeFileSync(file, now);
  try {
    const r = jest(specs);
    say(`${name}: ${r.ok ? 'SURVIVED' : 'CAUGHT'} ${r.sum}`); r.red.slice(0, 5).forEach((x) => say(`   ${name.split(' ')[0]} ${x.slice(0, 200)}`));
  } finally { fs.writeFileSync(file, was); }
}, 600_000);
