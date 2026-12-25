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
  ['3c the page below is not looked at', AW, "return below?.name === 'WorkoutAssignmentDetail' &&", 'return !below &&', LOGGER, 'L9'],
  ['3d any page of a workout below counts as another', AW, " && (below.params as { assignmentId?: string }).assignmentId !== askedForRef.current;", ';', LOGGER, 'L7|L9'],
  ['3g the workout here counts, not the one Start was tapped for', AW, 'assignmentId !== askedForRef.current;', 'assignmentId !== assignmentId;', LOGGER, 'L7|L9'],
  ['3h a Start that takes over the logger is not remembered', AW, '    askedForRef.current = workout.assignmentId;\n', '', LOGGER, 'L7|L9'],
];
const say = (line: string) => process.stdout.write(`\n● MUT ${line}\n`);

it('the head', () => {
  const env = { ...process.env }; delete env.JEST_WORKER_ID;
  const run = spawnSync('npx', ['jest', '--ci', ...LOGGER, ...ROMAN, 'src/__tests__/workoutRefusalM.finish.screen.test.tsx', 'src/__tests__/loggerWeekOneM.screen.test.tsx', 'src/entitlements/dunning/__tests__/dunningOwnLogging135.test.tsx', NAV + 'trainOneStart.nav.test.tsx'], { env, encoding: 'utf8', maxBuffer: 1 << 28 });
  const all = `${run.stdout}\n${run.stderr}`;
  say(`HEAD ${run.status} ${all.match(/^Tests: .*$/m)?.[0] ?? all.slice(-400)}`);
  [...new Set(all.match(/^\s+● .+$/gm) ?? [])].slice(0, 12).forEach((x) => say(`   HEAD ${x.trim().slice(2, 230)}`));
}, 600_000);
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
