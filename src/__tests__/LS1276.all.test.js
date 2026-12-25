/** @jest-environment node */
// LS round 1: runs everything one after the other in this one job. Never merge.
const { spawnSync, execSync } = require('child_process');
const fs = require('fs');
const say = (s) => fs.writeSync(2, `\nLSR ${s}\n`);
const NEW = ['src/__tests__/usUnits.test.tsx', 'src/__tests__/usDates.test.tsx', 'src/__tests__/usDates.newYork.test.tsx', 'src/utils/__tests__/typedDate.test.ts', 'src/screens/coach/programs/__tests__/ProgramAssign.typedDate.test.tsx'];
const ATT = 'src/__tests__/LS1276.attack.test.tsx';
const MID = 'src/screens/coach/programs/__tests__/ProgramAssign.middleOfDate.test.tsx';
let n = 0;
function run(name, specs, env = {}, more = []) {
  const out = `/tmp/ls1276-${(n += 1)}.json`;
  const e = { ...process.env, ...env };
  delete e.JEST_WORKER_ID;
  const r = spawnSync('npx', ['jest', '--ci', '--json', `--outputFile=${out}`, ...more, ...specs], { env: e, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (!fs.existsSync(out)) { say(`${name}: DID NOT RUN ${r.stderr.slice(-600)}`); return; }
  const j = JSON.parse(fs.readFileSync(out, 'utf8'));
  const red = j.testResults.flatMap((t) => (t.assertionResults.length ? t.assertionResults.filter((a) => a.status === 'failed').map((a) => ({ t: a.title, m: a.failureMessages.join(' ') })) : t.status === 'failed' ? [{ t: `SUITE ${t.name}`, m: t.message }] : []));
  say(`${name}: ${j.numPassedTests} green, ${red.length} red, ${j.testResults.length} files`);
  for (const x of red.slice(0, 60)) say(`   red: ${x.t.slice(0, 150)}`);
  return red;
}
const clean = (m) => m.replace(/\u001b\[[0-9;]*m/g, '').split('\n').slice(0, 28).join('\nLSR      ');

it('runs all', () => {
  for (const [TZ, L] of [['America/Los_Angeles', 'en_US'], ['America/New_York', 'th_TH'], ['Pacific/Honolulu', 'ar_EG'], ['Pacific/Auckland', 'en_GB'], ['Asia/Kolkata', 'fa_IR'], ['America/Santiago', 'es_CL'], ['UTC', 'de_DE']]) {
    const red = run(`attack ${TZ} ${L}`, [ATT], { TZ, LC_ALL: `${L}.UTF-8`, LANG: `${L}.UTF-8` });
    if (red && red.length) say(clean(red[0].m));
    const j = JSON.parse(fs.readFileSync(`/tmp/ls1276-${n}.json`, 'utf8'));
    say(`   ${j.testResults[0].assertionResults[0] && j.testResults[0].assertionResults[0].title}`);
  }
  for (const L of ['th_TH', 'ar_EG', 'en_GB']) run(`the builder's new files, phone language ${L}`, NEW, { LC_ALL: `${L}.UTF-8`, LANG: `${L}.UTF-8` });
  const mid = run('the middle of the date', [MID]);
  (mid || []).forEach((x) => say(clean(x.m)));

  const MUT = [
    ['M1 kilograms rounded before pounds', 'src/screens/client/wearables/wearablesTheme.ts', "one(toLbs(v, 'kg'))", "one(toLbs(Math.round(v * 10) / 10, 'kg'))"],
    ['M2 the chart gets kilograms', 'src/screens/client/wearables/MetricDetailScreen.tsx', "y: toLbs(p.y, 'kg')", 'y: p.y'],
    ['M3 pounds turned twice on the card', 'src/screens/client/wearables/cards/BodyCard.tsx', 'weightMeta.format(wValue,', 'weightMeta.format(wValue / 0.45359237,'],
    ['M4 a mile of 1,600 m', 'src/screens/client/wearables/wearablesTheme.ts', '1609.344', '1600'],
    ['M5 the height cut down instead of rounded', 'src/lib/consultation/copy.ts', 'const inches = Math.round(cm / 2.54);', 'const inches = Math.floor(cm / 2.54);'],
    ['M6 the saved unit is not asked', 'src/screens/consultation/QuestionScreen.tsx', "existing?.unit ?? 'imperial'", "'imperial'"],
    ['M7 the food day read as UTC', 'src/utils/date.ts', "dateStr + 'T00:00:00')", "dateStr + 'T00:00:00Z')"],
    ['M8 Health in the zone of the phone', 'src/screens/client/wearables/MetricDetailScreen.tsx', "withWeekday ? 'shortDay' : 'short', 'UTC')", "withWeekday ? 'shortDay' : 'short')"],
    ['M9 a real date is not asked for', 'src/utils/date.ts', 'at.toISOString().slice(0, 10) === iso ? iso : null', 'iso'],
    ['M10 day before month', 'src/utils/date.ts', 'const [, m, d, y] = /^(\\d{2})\\/(\\d{2})', 'const [, d, m, y] = /^(\\d{2})\\/(\\d{2})'],
    ['M11 the box text is sent', 'src/screens/coach/programs/ProgramAssignScreen.tsx', 'start_date: startDate,', 'start_date: typed,'],
    ['M12 the moved workout, only the new day in the zone of the phone', 'src/screens/client/copilot/pathChangeWords.ts', 'const to = plannedDay(c.to_at)', 'const to = shortDay(c.to_at)'],
    ['M13 the key of a run does not change with the date', 'src/screens/coach/programs/ProgramAssignScreen.tsx', '`${programId}|${startDate}|', '`${programId}|'],
    ['M14 the box keeps a finger that types while a run goes', 'src/screens/coach/programs/ProgramAssignScreen.tsx', 'editable={!running}\n                placeholder="MM/DD/YYYY"', 'placeholder="MM/DD/YYYY"'],
  ];
  const WIDE = [...NEW, 'src/screens/coach/programs/__tests__/programsFixRound.test.tsx', 'src/screens/coach/programs/__tests__/StyleLogging.assign.goal.test.tsx', 'src/screens/consultation/__tests__/consultationParity133.test.tsx', 'src/screens/client/wearables/__tests__/weightChartEndsToday.test.tsx'];
  for (const [name, file, a, b] of MUT) {
    const was = fs.readFileSync(file, 'utf8');
    if (was.split(a).length !== 2) { say(`${name}: NOT PUT IN, found ${was.split(a).length - 1} times`); continue; }
    fs.writeFileSync(file, was.replace(a, () => b));
    try { run(name, WIDE); } finally { fs.writeFileSync(file, was); }
  }
  execSync('git apply -R ls1276.src.patch');
  run('the code of main under the new files (red proof)', NEW);
  execSync('git apply ls1276.src.patch');
  run('the change put back', NEW);
}, 1400000);
