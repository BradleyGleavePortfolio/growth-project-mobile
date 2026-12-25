/* BACK-TO-ORIGIN-M-2: each part undone, with the cases that must turn red. Runs jest inside jest. Never kept. */
import * as fs from 'fs';
import { spawnSync } from 'child_process';

const AW = 'src/screens/client/ActiveWorkoutScreen.tsx';
const CN = 'src/navigation/ClientNavigator.tsx';
const MS = 'src/screens/client/MessagesScreen.tsx';
const OT = 'src/navigation/openTrain.ts';
const WD = 'src/screens/client/WorkoutAssignmentDetailScreen.tsx';
const RO = 'src/screens/roman/RomanChatScreen.tsx';
const NAV = 'src/navigation/__tests__/';
const ORIGIN = [NAV + 'backToOrigin.test.tsx'];
const HOME = [NAV + 'homeWorkoutEntry130.test.tsx'];
const LOGGER = [NAV + 'loggerSaveForLater.nav.test.tsx'];
const CHATS = ['src/__tests__/twoOpenChats.test.tsx'];
const ROMAN = ['src/screens/roman/__tests__/RomanKeptText841.test.tsx'];
type Mutant = [name: string, file: string, from: string, to: string, specs: string[], only: string];
const M: Mutant[] = [
  ['1a Home keeps the request', CN, "<HomeStackNav.Screen name=\"Progress\" options={backOnlyHeader('', featureFlags.clientProgressV2)} listeners={logWeightOnce}>", "<HomeStackNav.Screen name=\"Progress\" options={backOnlyHeader('', featureFlags.clientProgressV2)}>", ORIGIN, 'Log weight'],
  ['1b You keeps the request', CN, "<MoreStackNav.Screen name=\"Progress\" options={backOnlyHeader('', featureFlags.clientProgressV2)} listeners={logWeightOnce}>", "<MoreStackNav.Screen name=\"Progress\" options={backOnlyHeader('', featureFlags.clientProgressV2)}>", ORIGIN, 'Log weight'],
  ['1c the request goes when the page comes to the front', CN, '({ blur: () => { if (route', '({ focus: () => { if (route', ORIGIN, 'Log weight'],
  ['2a the answer empties any box', RO, "setDraft((d) => (d.trim() === text.trim() ? '' : d));", "setDraft('');", ROMAN, 'answer'],
  ['2b a space more is another text', RO, "d.trim() === text.trim() ? '' : d", "d === text ? '' : d", ROMAN, 'answer'],
  ['3a Leave after a refusal goes back', AW, 'releaseEmptySession().then(close) }', 'releaseEmptySession().then(leave) }', LOGGER, 'L8'],
  ['3b a tab press leaves the logger open', AW, '      answered(toTrain);\n      if (fromTab) go();', '      if (fromTab) go();\n      else answered(toTrain);', LOGGER, 'L8|L1'],
  ['3c the page below is not looked at', AW, "return below?.name === 'WorkoutAssignmentDetail' &&", 'return !below &&', LOGGER, 'L9'],
  ['3d any page of a workout below counts as another', AW, ' && (below.params as { assignmentId?: string }).assignmentId !== assignmentId;', ';', LOGGER, 'L7|L9'],
  ['3e the way out asks again', AW, '      answered(toTrain);', '      toTrain();', LOGGER, 'L9'],
  ['3f no server id goes back to the page', AW, "const toTrain = () => navigation.dispatch(StackActions.popTo('WorkoutMain'));", 'const toTrain = () => navigation.goBack();', LOGGER, 'L6'],
  ['4a the reply stays', MS, 'if (hadText.current && !inputText && !me.onScreen) setReplyTarget(null);', '', CHATS, 'reply'],
  ['4b the chat in front loses it too', MS, 'hadText.current && !inputText && !me.onScreen', 'hadText.current && !inputText', CHATS, 'reply'],
  ['5a Open Train as it was', 'src/screens/client/HomeScreen.tsx', '      openTrain(navigation);', "      navigation.navigate('WorkoutTab');", HOME, 'Open Train'],
  ['5b the dial as it was', 'src/screens/client/home/RingsHomeScreen.tsx', 'onPress={() => openTrain(navigation)} />', "onPress={() => navigation.navigate('WorkoutTab')} />", ['src/screens/client/__tests__/RingsHomeScreen.test.tsx'], 'Train'],
  ['5c a live workout is closed', OT, "['ActiveWorkout', ", '[', HOME, 'Open Train'],
  ['5d a routine is closed', OT, "'RoutineBuilder', ", '', HOME, 'Open Train'],
  ['5e an edit is closed', OT, ", 'WorkoutHistoryEdit'", '', HOME, 'Open Train'],
  ['5f the first page over the open one', OT, "screen: 'WorkoutMain', pop: true", "screen: 'WorkoutMain'", HOME, 'Open Train'],
  ['6 any page on top closes', WD, 'here.routes[here.index].key === route.key && ', '', HOME, 'two taps'],
  ['7 the page closes in Train too', WD, " && !here.routeNames.includes('ActiveWorkout')", '', HOME, 'opened in Train'],
  ['8a Habits is not in You', CN, '      <MoreStackNav.Screen name="Habits" options={backOnlyHeader()}>{habitsPage(onDay1Saved)}</MoreStackNav.Screen>\n', '', ORIGIN, 'Habits'],
  ['8b the library is not in You', CN, '      <MoreStackNav.Screen name="ExerciseLibrary" component={ExerciseLibraryScreen} options={LIBRARY_BAR} />\n', '', ORIGIN, 'xercise'],
  ['8c another bar in You', CN, '<MoreStackNav.Screen name="ExerciseDetail" component={ExerciseDetailScreen} options={EXERCISE_BAR} />', '<MoreStackNav.Screen name="ExerciseDetail" component={ExerciseDetailScreen} options={LIBRARY_BAR} />', ORIGIN, 'holds them'],
  ['8d the first check-in is told once Habits is left', CN, "      if (navigation.isFocused()) onDay1Saved?.('first_checkin');", "      onDay1Saved?.('first_checkin');", ORIGIN, 'told once'],
  ['8e the first check-in over You is not told', CN, '{habitsPage(onDay1Saved)}</MoreStackNav.Screen>', '{habitsPage(undefined)}</MoreStackNav.Screen>', ORIGIN, 'told once'],
];
const say = (line: string) => process.stdout.write(`\n● MUT ${line}\n`);

it.each(M)('%s', (name, file, from, to, specs, only) => {
  const was = fs.readFileSync(file, 'utf8');
  if (was.split(from).length !== 2) { say(`${name}: NOT FOUND ONCE`); throw new Error('not found once'); }
  fs.writeFileSync(file, was.replace(from, () => to));
  try {
    const env = { ...process.env }; delete env.JEST_WORKER_ID;
    const run = spawnSync('npx', ['jest', '--ci', ...specs, '-t', only], { env, encoding: 'utf8', maxBuffer: 1 << 28 });
    const all = `${run.stdout}\n${run.stderr}`;
    say(`${name}: ${run.status === 0 ? 'SURVIVED' : 'CAUGHT'} ${all.match(/^Tests: .*$/m)?.[0] ?? all.slice(-400)}`);
    [...new Set(all.match(/^\s+● .+$/gm) ?? [])].slice(0, 3).forEach((x) => say(`   ${name.split(' ')[0]} ${x.trim().slice(2, 190)}`));
  } finally { fs.writeFileSync(file, was); }
}, 600_000);
