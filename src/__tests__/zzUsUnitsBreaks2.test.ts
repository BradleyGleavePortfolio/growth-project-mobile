/** @jest-environment node */
// Throwaway: each new condition undone once. Never committed to the job's branch.
import { spawn, execSync } from 'child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
const THEME = 'src/screens/client/wearables/wearablesTheme.ts', DETAIL = 'src/screens/client/wearables/MetricDetailScreen.tsx', BARS = 'src/screens/client/wearables/cards/ActivityBars.tsx';
const PROFILE = 'src/screens/client/profileDisplay.ts', Q = 'src/screens/consultation/QuestionScreen.tsx', DATE = 'src/utils/date.ts', ASK = 'src/screens/client/copilot/askWords.ts', PATHW = 'src/screens/client/copilot/pathChangeWords.ts';
const CARD = 'src/screens/coach/copilot/PathChangeDraftCard.tsx', REF = 'src/components/workout/RefusedWorkoutCard.tsx', NEEDS = 'src/utils/coach/needsYou.ts', INBOX = 'src/screens/community/CoachCommunityInboxScreen.tsx';
const ROW = 'src/components/NotificationRow.tsx', CENTER = 'src/screens/notifications/NotificationCenterScreen.tsx', DATA = 'src/screens/settings/DataExportScreen.tsx', TL = 'src/screens/client/TimelineScreen.tsx', PLAN = 'src/screens/client/ClientDailyMealPlanScreen.tsx', FOOD = 'src/components/log/FoodDayView.tsx';
const ASSIGN = 'src/screens/coach/programs/ProgramAssignScreen.tsx', ERR = 'src/utils/programErrors.ts';
const units = 'src/__tests__/usUnits.test.tsx', la = 'src/__tests__/usDates.test.tsx', ny = 'src/__tests__/usDates.newYork.test.tsx', utc = 'src/__tests__/usDates.utc.test.tsx';
const typed = 'src/utils/__tests__/typedDate.test.ts', assign = 'src/screens/coach/programs/__tests__/ProgramAssign.typedDate.test.tsx', bell = 'src/screens/notifications/__tests__/notificationsStyleC.test.tsx', data = 'src/screens/settings/__tests__/DataExportScreen.test.tsx', timeline = 'src/__tests__/TimelineScreen.test.tsx';
type M = [string, string, string, string, string[]];
const LIST: M[] = [
  ['01a not always one digit', THEME, "one(toLbs(v, 'kg'))", "round(toLbs(v, 'kg'), 1)", [units]],
  ['01b the unit kg', THEME, "one(toLbs(v, 'kg')) : '—'} lb`", "one(toLbs(v, 'kg')) : '—'} kg`", [units]],
  ['02a kilograms rounded first', THEME, "one(toLbs(v, 'kg'))", "one(toLbs(round(v, 1), 'kg'))", [units]],
  ['03a the chart in kilograms', DETAIL, "y: toLbs(p.y, 'kg')", 'y: p.y', [units]],
  ['03b the chart told kg', DETAIL, 'through={through} testID="metric-weight-chart"', 'through={through} unit="kg" testID="metric-weight-chart"', [units]],
  ['04a 30 m reads 0.0', THEME, 'Math.max(v / METERS_PER_MILE, 0.1)', 'v / METERS_PER_MILE', [units]],
  ['04b 0 m reads 0.1', THEME, 'v > 0 ? Math.max(v / METERS_PER_MILE, 0.1) : 0', 'Math.max(v / METERS_PER_MILE, 0.1)', [units]],
  ['04c kilometers', THEME, '= 1609.344', '= 1000', [units]],
  ['04d no number is drawn as a distance', THEME, 'Number.isFinite(v) ? one(v > 0', 'true ? one(v > 0', [units]],
  ['04e no number is drawn as a weight', THEME, "Number.isFinite(v) ? one(toLbs", 'true ? one(toLbs', [units]],
  ['05 height in cm', PROFILE, "formatHeight(height, 'imperial')", '`${Math.round(height)} cm`', [units]],
  ['06a opens metric', Q, "existing?.unit ?? 'imperial'", "existing?.unit ?? 'metric'", [units]],
  ['06b a saved unit is not kept', Q, "existing?.unit ?? 'imperial'", "'imperial'", [units]],
  ['07a day before month', DATE, "toLocaleDateString('en-US', { ...DATE_FORMS", "toLocaleDateString('en-AU', { ...DATE_FORMS", [la, ny, utc]],
  ['07b the narrow space', DATE, ".replace(/\\u202f/g, ' ')", '', [la]],
  ['07c a 24 hour clock', DATE, "toLocaleTimeString('en-US', {", "toLocaleTimeString('en-US', { hour12: false,", [la]],
  ['07d the plain day short', DATE, "'T00:00:00'), 'longDay')", "'T00:00:00'), 'shortDay')", [la]],
  ['07e the refused workout, short', REF, "dateText(d, 'shortDay')", "dateText(d, 'short')", [la]],
  ['07f the refused workout, spoken', REF, "dateText(d, 'longDay')", "dateText(d, 'shortDay')", [la]],
  ['07g needs you', NEEDS, "dateText(d, 'shortDay')", "dateText(d, 'short')", [la]],
  ['07h the message list, today', INBOX, "dateText(now, 'longDay')", "dateText(now, 'shortDay')", [la]],
  ['07i the message list, spoken', INBOX, "spoken ? 'long' : 'short'", "'short'", [la]],
  ['07j the old row', ROW, "dateText(new Date(iso), 'short')", "dateText(new Date(iso), 'long')", [la]],
  ['07k notifications', CENTER, "dateText(new Date(iso), 'short')", "dateText(new Date(iso), 'long')", [bell]],
  ['07l my data, until', DATA, 'dateText(new Date(state.record.expires_at), "full")', 'dateText(new Date(state.record.expires_at), "long")', [data]],
  ['07m my data, requested', DATA, 'dateText(new Date(state.record.created_at), "full")', 'dateText(new Date(state.record.created_at), "long")', [data]],
  ['07n my data, the next one', DATA, 'dateTimeText(new Date(state.record.next_request_at))', 'dateText(new Date(state.record.next_request_at), "long")', [data]],
  ['07o the timeline, spoken', TL, "${event.title}. ${dateText(new Date(event.at), 'full')}", "${event.title}. ${dateText(new Date(event.at), 'short')}", [timeline]],
  ['08a a plain day read as UTC', DATE, "new Date(dateStr + 'T00:00:00'), 'longDay'", "new Date(dateStr), 'longDay'", [la, ny]],
  ['08b Health in the zone of the phone', DETAIL, "withWeekday ? 'shortDay' : 'short', 'UTC')", "withWeekday ? 'shortDay' : 'short')", [la, ny]],
  ['08c the bars in the zone of the phone', BARS, "dateText(latest.x, 'shortDay', 'UTC')", "dateText(latest.x, 'shortDay')", [la, ny]],
  ['08d the Copilot in UTC', PATHW, "dateText(new Date(at), 'shortDay', tz())", "dateText(new Date(at), 'shortDay', 'UTC')", [la, ny]],
  ['08e the Copilot month in UTC', ASK, 'timeZone: tz(), ...o', "timeZone: 'UTC', ...o", [la, ny]],
  ['09a the client, planned day from', PATHW, 'from: plannedDay(c.from_at)', 'from: shortDay(c.from_at)', [la, ny]],
  ['09b the client, planned day to', PATHW, 'const to = plannedDay(c.to_at)', 'const to = shortDay(c.to_at)', [la, ny]],
  ['09c the coach, after Later day', CARD, 'plannedDay(new Date(movedAt).toISOString())', 'dateText(new Date(movedAt), \'shortDay\')', [la, ny]],
  ['09d a moment read as a UTC day', PATHW, '`${assignmentDay(at)}T00:00:00Z`', '`${at.slice(0, 10)}T00:00:00Z`', [la]],
  ['10a the food day, a copy of its own', FOOD, 'formatDate(p.selectedDate)}`', "new Date(p.selectedDate).toLocaleDateString('en-US')}`", [la]],
  ['10b the day plan, a copy of its own', PLAN, '`Today, ${formatDate(shownDay)}`', "`Today, ${new Date(shownDay).toLocaleDateString('en-US')}`", [la]],
  ['11 en-GB comes back', ASK, "Intl.DateTimeFormat('en-US', { timeZone: tz()", "Intl.DateTimeFormat('en-GB', { timeZone: tz()", [la]],
  ['12a no slash by itself', DATE, 'box += `${part}/`', 'box += part', [typed]],
  ['12b no 0 before a slash', DATE, 'part = `0${part}`', 'part = part', [typed]],
  ['12c the slash cannot be taken away', DATE, 'if (prev === `${next}/`) return next.slice(0, -1);', '', [typed]],
  ['12d a digit taken from the middle moves the others', DATE, 'if (prev.endsWith(next.slice(same))) return next;', '', [typed]],
  ['12e a year of five digits', DATE, "(parts[2] ?? '').slice(0, 4)", "(parts[2] ?? '')", [typed]],
  ['12f the digits after two are lost', DATE, "parts[i + 1] = part.slice(2) + (parts[i + 1] ?? '');", '', [typed]],
  ['12g the box does not write the slashes', ASSIGN, 'setTyped((prev) => typeDate(text, prev))', 'setTyped(text)', [assign]],
  ['12h the quick choice fills the ISO form', ASSIGN, 'setTyped(isoToTypedDate(d.value))', 'setTyped(d.value)', [assign]],
  ['12i another keyboard', ASSIGN, 'keyboardType="number-pad"', 'keyboardType="default"', [assign]],
  ['12j the old placeholder', ASSIGN, 'placeholder="MM/DD/YYYY"', 'placeholder="YYYY-MM-DD"', [assign]],
  ['12k the old spoken name', ASSIGN, 'accessibilityLabel="Start date, month, day, year"', 'accessibilityLabel="Start date, year month day"', [assign]],
  ['12l the first date in the ISO form', ASSIGN, 'isoToTypedDate(toIsoDate(nextMonday(new Date())))', 'toIsoDate(nextMonday(new Date()))', [assign]],
  ['13a February 30 passes', DATE, 'return at.toISOString().slice(0, 10) === iso ? iso : null;', 'return at && iso;', [typed]],
  ['13b a refused date is sent as today', ASSIGN, 'typedDateToIso(typed) ?? ""', 'typedDateToIso(typed) ?? toIsoDate(new Date())', [assign]],
  ['13c the old words under the box', ASSIGN, 'Enter a real date as month, day, year, for example{" "}', 'Enter a real date as YYYY-MM-DD, for example{" "}', [assign]],
  ['13d the example in the ISO form', ASSIGN, 'isoToTypedDate(quickDates[2].value)', 'quickDates[2].value', [assign]],
  ['13e the old words for the server', ERR, 'Enter the start date as month, day, year, for example 10/05/2026.', 'Enter the start date as YYYY-MM-DD, for example 2026-10-05.', [assign]],
  ['14a day before month sent', DATE, 'const [, m, d, y] = /^(\\d{2})', 'const [, d, m, y] = /^(\\d{2})', [typed]],
  ['14b a time after the day is refused', DATE, '-(\\d{2})/.exec(iso)', '-(\\d{2})$/.exec(iso)', [typed]],
];
const BASE: M[] = [units, la, ny, utc, typed, assign, bell, data, timeline].map((s) => [`00 nothing undone ${s.split('/').pop()}`, DATE, '', '', [s]]);
const dirs = [0, 1, 2, 3].map((i) => `/tmp/zz${i}`);
const LAST = Date.now() + 17 * 60_000;
const run = (dir: string, specs: string[]) => new Promise<string>((done) => {
  const out = `${dir}/zz-${Date.now()}-${Math.random()}.json`;
  const child = spawn('npx', ['jest', ...specs, '--runInBand', '--silent', '--json', `--outputFile=${out}`], { cwd: dir, stdio: 'ignore' });
  child.on('exit', () => {
    if (!existsSync(out)) return done('NO RESULT');
    const all = JSON.parse(readFileSync(out, 'utf8')).testResults as { message: string; assertionResults: { status: string; title: string }[] }[];
    const cases = all.flatMap((r) => r.assertionResults);
    const red = cases.filter((a) => a.status === 'failed').map((a) => a.title.slice(0, 90));
    return done(`${cases.length ? '' : `DID NOT RUN ${all.map((r) => r.message.slice(0, 300)).join(' ')} `}ran ${cases.length} red ${red.length} ${JSON.stringify([...new Set(red)].slice(0, 4))}`);
  });
});
it('undoes each part once', async () => {
  for (const dir of dirs) { mkdirSync(dir, { recursive: true }); execSync(`tar --exclude=./node_modules --exclude=./.git -cf - . | tar -xf - -C ${dir} && ln -s ${process.cwd()}/node_modules ${dir}/node_modules`, { shell: '/bin/bash' }); }
  const lines: string[] = [];
  const queue: M[] = [...BASE.filter(([n]) => /usDates/.test(n)), ...LIST.filter(([n]) => /^(07[abc]|08|09)/.test(n))];
  await Promise.all(dirs.map(async (dir) => {
    for (let m = queue.shift(); m; m = queue.shift()) {
      const [name, file, from, to, specs] = m;
      if (Date.now() > LAST) { lines.push(`${name}: NO TIME`); continue; }
      const old = readFileSync(`${dir}/${file}`, 'utf8');
      if (from && old.split(from).length !== 2) { lines.push(`${name}: NOT FOUND ${old.split(from).length - 1}`); continue; }
      if (from) writeFileSync(`${dir}/${file}`, old.split(from).join(to));
      lines.push(`${name}: ${await run(dir, specs)}`);
      writeFileSync(`${dir}/${file}`, old);
    }
  }));
  throw new Error(`\nZZBEGIN\n${lines.sort().join('\n')}\nZZEND`);
}, 1_300_000);
