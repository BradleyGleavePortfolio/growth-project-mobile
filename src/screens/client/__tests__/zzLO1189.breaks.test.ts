/** Throwaway, lane only: the LO seat's own breaks, one at a time, and which cases turn red; then the day rule in two time zones. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
const T = 'src/screens/client/__tests__/', U = 'src/utils/workout/__tests__/';
const SPECS = [T + 'clientSeesChange.test.tsx', U + 'coachChanges.test.ts', U + 'startedWorkout.test.ts', T + 'workoutTour.test.tsx', T + 'TrainToday.trainTab2160.test.tsx', T + 'WorkoutScreen.trainV2159.test.tsx'];
const CC = 'src/utils/workout/coachChanges.ts';
const TT = 'src/screens/client/train/TrainToday.tsx', WS = 'src/screens/client/train/useWorkoutStart.ts', PG = 'src/screens/client/WorkoutAssignmentDetailScreen.tsx';
type Edit = [string, string, string];
const M: Array<[string, Edit[]]> = [
  ['1 the rounds line also when the rounds stay', [[TT, '!other && before !== now.sets', '!other']]],
  ['2 a swap named although another row changed too', [[TT, 'changed.length === 1 && exercise_external_id', 'exercise_external_id']]],
  ['3 a new weight counts as other exercises', [[CC, " && f !== 'weight_lbs'", '']]],
  ['4 the page names what still stands', [[PG, 'known, plan.exercises.map((e) => e.exercise_external_id)', 'known, []']]],
  ['5 the page keeps the note in the middle of a workout', [[PG, 'coachless || changedSince || pointsHere', 'coachless || pointsHere']]],
  ['6 the change signed by who set the workout', [[CC, 'by: text(told?.by) ?? ', 'by: ']]],
  ['7 a rest of 0 is not read', [[CC, 'rest_seconds: (x) => x === null || amount(x)', 'rest_seconds: (x) => x === null || (amount(x) && x !== 0)']]],
  ['8 adjusted today on every day', [[TT, 'dayOf(workout) === today && (changes', '(changes']]],
  ['9 names of what was taken out never read', [[WS, ', ...plan.changes.removed]', ']']]],
  ['10 a row note signed by who set the workout', [[TT, 'edited?.added || edited?.was?.notes !== undefined ? changes.by : ', '']]],
  ['11 the page: the note stands while the tour points', [[PG, 'coachless || changedSince || pointsHere', 'coachless || changedSince']]],
  ['12 the page: the mark has no spoken form', [[PG, 'accessibilityLabel={changed.spoken}', '']]],
  ['13 a superset with a count saved without the one before', [[TT, 'if (bare >= 0) return rowChange(changed[bare], changes, coach, nameOf);', '']]],
  ['14 a row nobody has counts', [[CC, 'if (standing.has(order)) marks', 'marks']]],
  ['15 no names of the rows that stand beside the old ones', [[WS, '[...old, ...plan.exercises.map((e) => e.exercise_external_id)]', 'old']]],
  ['16 the reason is lost', [[CC, "mark(r?.order, { was }, text(r?.reason))", 'mark(r?.order, { was })']]],
  ['17 the page: a client without a coach sees the note', [[PG, 'coachless || changedSince || pointsHere', 'changedSince || pointsHere']]],
];
jest.setTimeout(23 * 60_000);
it('breaks', () => {
  const run = (tz?: string) => {
    const r = spawnSync('npx', ['jest', '--ci', '--silent', '--json', '-t', '^(?!on a phone|the edges 200)', ...SPECS], { encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, ...(tz ? { TZ: tz } : {}) } });
    try {
      const j = JSON.parse(r.stdout.slice(r.stdout.indexOf('{')));
      return { n: j.numPassedTests + j.numFailedTests, red: j.testResults.flatMap((f: { message: string; assertionResults: Array<{ status: string; fullName: string }> }) => (f.assertionResults.length ? f.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName) : ['SUITE ' + f.message.slice(0, 200)])) as string[] };
    } catch { return { n: 0, red: ['NO RESULT ' + r.stderr.slice(-300)] }; }
  };
  const tell = (name: string, { n, red }: { n: number; red: string[] }) => process.stdout.write(`\n\u25CF LO ${name}: ${red.length} of ${n} red ${JSON.stringify(red.slice(0, 2).map((x) => x.slice(0, 110)))}\n`);
  tell('0 as it is', run());
  for (const tz of ['Pacific/Auckland', 'Pacific/Honolulu']) tell(`0 in ${tz}`, run(tz));
  for (const [name, edits] of M) {
    const kept = new Map<string, string>(); let ok = true;
    for (const [file, from, to] of edits) {
      const now = readFileSync(file, 'utf8');
      if (!kept.has(file)) kept.set(file, now);
      if (now.split(from).length !== 2) ok = false;
      writeFileSync(file, now.replace(from, () => to));
    }
    const got = run();
    kept.forEach((text, file) => writeFileSync(file, text));
    tell(`${name}${ok ? '' : ' (NOT APPLIED)'}`, got);
  }
});
