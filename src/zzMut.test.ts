/** @jest-environment node */
// Throwaway: each part undone once. Never committed to the job's branch.
import { spawn, execSync } from 'child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
const C = 'src/screens/coach/calendar/', PAGE = `${C}MonthPage.tsx`, WEEK = `${C}WeekPage.tsx`, FN = `${C}calendarMonth.ts`, LINE = `${C}CalendarTimeline.tsx`, HOOK = 'src/hooks/useCoachMonth.ts', API = 'src/api/schedulingApi.ts';
const page = `${C}__tests__/monthPage.test.tsx`, phone = `${C}__tests__/monthOnPhone.test.tsx`, la = `${C}__tests__/calendarMonth.losAngeles.test.ts`, ko = `${C}__tests__/calendarMonth.kolkata.test.ts`, api = 'src/api/__tests__/schedulingApi.test.ts';
type M = [string, string, string, string, string[]];
const LIST: M[] = [
  ['1a the tab stays after a 404', WEEK, '...(month.gone ? [] : ', '...(false ? [] : ', [page]],
  ['1b the page stands on a tab that is gone', WEEK, "if (month.gone && tab === 'month') setTab('week');", '', [page]],
  ['1c a 404 is a failed read', HOOK, 'if (!gone && calendarUnavailable(error)) setGone(true);', '', [page]],
  ['1d a 404 is asked three times', HOOK, '!calendarUnavailable(err) && failures < 2', 'failures < 2', [page]],
  ['1e Month stands after Requests', WEEK, "...(month.gone ? [] : [['month', 'Month'] as [Tab, string]]), ['requests', known && waiting.length ? `Requests ${waiting.length}${more ? '+' : ''}` : 'Requests']]", "['requests', known && waiting.length ? `Requests ${waiting.length}${more ? '+' : ''}` : 'Requests'], ...(month.gone ? [] : [['month', 'Month'] as [Tab, string]])]", [page]],
  ['2a read while another tab stands', WEEK, "useShownMonth(now, tab === 'month')", 'useShownMonth(now, true)', [page]],
  ['2b a key of its own', HOOK, "[...KEY, 'month', from, to]", "['coachMonth', from, to]", [page]],
  ['2c nothing is read ahead', HOOK, 'if (!on || !there) return;', 'return;', [page]],
  ['2d read ahead before the shown one is there', HOOK, 'if (!on || !there) return;', 'if (!on) return;', [page]],
  ['2e the last day of the grid is not asked for', HOOK, 'dayAt(grid[grid.length - 1], 1)', 'grid[grid.length - 1]', [page]],
  ['2f thirteen months', FN, 'FURTHEST = 12', 'FURTHEST = 13', [page]],
  ['2g the arrow at the end turns', PAGE, 'Math.abs(far) > FURTHEST ? was :', 'false ? was :', [page]],
  ['2h the arrow at the end does not say so', WEEK, ' disabled={by === end || undefined}', '', [page]],
  ['2i read ahead beyond the end', HOOK, '<= FURTHEST) void', '<= 99) void', [page]],
  ['2j weeks from Sunday', FN, '(first.getDay() + 6) % 7', 'first.getDay()', [la, ko]],
  ['2k days of 24 hours', FN, 'dayAt(first, i - before))', 'new Date(+first + (i - before) * 864e5))', [la]],
  ['2l always five weeks', FN, 'Math.ceil((before + dayAt(monthAt(first, 1), -1).getDate()) / 7)', '5', [la, ko]],
  ['2m an answer without sessions is an empty month', API, "if (!Array.isArray(res.data?.sessions)) throw new Error('The month answer held no sessions.');", '', [api]],
  ['2n one key for all months', HOOK, "[...KEY, 'month', from, to]", "[...KEY, 'month']", [page]],
  ['2o the grey days beyond the end can be tapped', PAGE, 'disabled={beyond || undefined} ', '', [page]],
  ['3a the grey days count at the top', FN, '(d.own ? d.list : [])', '(d.list)', [la, ko]],
  ['3b an empty month says nothing', FN, "|| 'No sessions'", "|| ''", [la, ko]],
  ['3c no year', FN, 'first.getFullYear() === now.getFullYear() ?', 'true ?', [page]],
  ['3d Today is absent for another day', PAGE, 'isThis: !away && !!day && sameDay(day, now)', 'isThis: !away', [page]],
  ['3e the arrows turn the week', WEEK, 'month: turn,', 'month: travel,', [page]],
  ['3f Today brings back the month only', PAGE, ': far ? { first: to, day: null } : null;', ': { first: to, day: null };', [page]],
  ['4a the third step from 7', PAGE, 'many > 5 ?', 'many > 6 ?', [page]],
  ['4b the second step from 4', PAGE, 'many > 2 ?', 'many > 3 ?', [page]],
  ['4c light ink on a pill', PAGE, '{ color: colors.ink }', '{ color: sc.textOnAccent }', [page]],
  ['4d a request counts', FN, 'sessions: list.length - requests', 'sessions: list.length', [la, page]],
  ['4e Off beside a count of the day', PAGE, 'd.sessions ? <Pill many={d.sessions} /> : d.off ?', 'd.sessions && !d.off ? <Pill many={d.sessions} /> : d.off ?', [page]],
  ['4f a grey day has a pill', PAGE, '{!d.own ? null : d.sessions', '{d.sessions', [page]],
  ['4g no dot', PAGE, '{d.own && d.requests ?', '{false ?', [page]],
  ['5a today has no line', PAGE, 'today && !chosen && styles.today', 'false && styles.today', [page]],
  ['5b the chosen day is not filled', PAGE, 'chosen && { backgroundColor: sc.accent }', 'null', [page]],
  ['5c always the 1st', FN, 'own.find((d) => d.sessions) ?? own[0]', 'own[0]', [la, page]],
  ['5d a request makes the first day', FN, 'own.find((d) => d.sessions)', 'own.find((d) => d.list.length)', [la]],
  ['5e no haptic', PAGE, 'void HapticService.selection(); choose(to);', 'choose(to);', [page]],
  ['5f a tap brings nothing into sight', PAGE, 'if (taps && sight.current) show(sight.current);', '', [page, phone]],
  ['5g the day chosen for the coach moves when its session goes', PAGE, 'const day = at ? at.day : dayAt(now);\n  if (at && !day && data) setAt({ first, day: firstDay(days) });', 'const day = at ? at.day ?? (data ? firstDay(days) : null) : dayAt(now);', [page]],
  ['5h today is pinned over midnight', PAGE, 'setAt(sameDay(to, new Date()) ? null : { first: monthAt(to), day: to })', 'setAt({ first: monthAt(to), day: to })', [page]],
  ['5i a grey day does not turn the month', PAGE, '{ first: monthAt(to), day: to })', '{ first: monthAt(new Date()), day: to })', [page]],
  ['6 the dot is not explained', PAGE, "<Text style={[typography.bodySmall, styles.small, cardStyles.grey]}>Request</Text>", '', [page]],
  ['7a a request in plain ink', LINE, 'inked ? sc.data.peakInk : sc.textPrimary', 'sc.textPrimary', [page]],
  ['7b a request opens the week', PAGE, "p.is === 'request' ? onRequest : () => onSession(p)", '() => onSession(p)', [page]],
  ['7c the tab Week stays on its own week', WEEK, 'week.open(p.start);', '', [page]],
  ['7d a day of this week that is over is not chosen', WEEK, 'if (before) setChosen(dayAt(p.start));', '', [page]],
  ['7e a day that is over leads to the tab Week', WEEK, "change(before ? 'day' : 'week');", "change('week');", [page]],
  ['7f the row is not opened', WEEK, "if (p.is === 'coming' || p.is === 'now' || (p.is === 'mark' && p.s.status === 'scheduled')) setOpen({ p, at: Date.now() });", '', [page]],
  ['7g no way back from a week beyond the edge', WEEK, 'Math.max(+dayAt(today, FURTHEST * 7 + 1) - +today, Math.abs(+from - +today))', '+dayAt(today, FURTHEST * 7 + 1) - +today', [page]],
  ['7h two with one first name look the same', PAGE, 'nameOf(p.s)', "(p.s.client_name ?? 'Client').split(' ')[0]", [page]],
  ['7i a second line that says nothing new', FN, "['coming', 'now', 'request'].includes(p.is) ? weekWords(p, name, now) : todayWords(p, name, false, now)", 'todayWords(p, name, false, now)', [page]],
  ['8a the note of a day off is dropped', FN, 'off.note ? `Day off${DOT}${off.note}` :', 'false ? `` :', [page]],
  ['8b a day off says nothing over its rows', PAGE, '{d.off ? <Text style={[typography.bodySmall, styles.strong, { color: sc.textPrimary }]}>{offWords(d.off)}</Text> : null}', '', [page]],
  ['8c the day off in the zone of the phone', FN, 'answer!.timezone) :', "Intl.DateTimeFormat().resolvedOptions().timeZone) :", [la, ko]],
  ['8d an empty day says nothing', PAGE, '{`No sessions on ${dayName(d.date)}.`}', '', [page]],
  ['9a the chosen day is not said', PAGE, 'accessibilityState={{ selected: chosen }} ', '', [page]],
  ['9b the head letters are read', PAGE, '<View {...drawn} style={styles.week}>', '<View style={styles.week}>', [page]],
  ['9c today is not said', FN, "sameDay(d.date, now) ? 'today' : null", 'null', [page]],
  ['9d the day off is not said', FN, "held && d.off ? 'day off' : null", 'null', [la, page]],
  ['10a the grid stays above 130 percent', PAGE, 'const LARGE = 1.3;', 'const LARGE = 9;', [phone]],
  ['10b the list at 130 percent', PAGE, 'fontScale > LARGE', 'fontScale >= LARGE', [phone]],
  ['10c the grid keeps the side margins at 320', PAGE, 'marginHorizontal: -edge', 'marginHorizontal: 0', [phone]],
  ['10d a row does not close', PAGE, ' && shut !== +day;', ';', [phone]],
  ['10e every day of the month in the list', PAGE, "d.own && (d.list.length || d.off || (day && sameDay(d.date, day)))", 'd.own', [phone]],
  ['11a offline reads as a failure', WEEK, 'isConnectionFailure(month.error) ? (', 'false ? (', [page]],
  ['11b the card goes while it is tried again', HOOK, 'failure: !data && failed?.month === month ? failed.error : null', 'failure: !data && isError ? error : null', [page]],
  ['11c pulling down leaves the month', WEEK, "tab === 'month' ? month.refetch() : null]", 'null]', [page]],
  ['11d the failed card stays under the edge', PAGE, 'if (failed && card.current) show(card.current);', '', [page, phone]],
  ['11e No sessions while it loads', WEEK, "month.data ? monthLine(month.days) : ' '", 'monthLine(month.days)', [page]],
  ['11f no sessions is said while it loads', FN, 'const held = known && d.own;', 'const held = d.own;', [page]],
  ['11g the card of the week', WEEK, 'title="Your month did not load." ', '', [page]],
  ['12a a day is as high as what it holds', PAGE, '{ minHeight: number + Math.ceil(18 * fontScale) + styles.held.paddingBottom }', '{ minHeight: 44 }', [phone]],
  ['12b the title takes the room it likes', WEEK, ' letter={252 / name.length}', '', [phone]],
  ['12c no line at the top while it loads', WEEK, "month.data ? monthLine(month.days) : ' '", 'month.data ? monthLine(month.days) : null', [phone]],
];
const BASE: M[] = [page, phone, la, ko, api].map((s) => [`00 nothing undone ${s.split('/').pop()}`, FN, '', '', [s]]);
const ONLY = '^(10|12|11[abd]|2[gio]|5[fgh]|6 )';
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
    return done(`${cases.length ? '' : `DID NOT RUN ${all.map((r) => r.message.slice(0, 300)).join(' ')} `}ran ${cases.length} red ${red.length} ${JSON.stringify(red.slice(0, 4))}`);
  });
});
it('undoes each part once', async () => {
  for (const dir of dirs) { mkdirSync(dir, { recursive: true }); execSync(`tar --exclude=./node_modules --exclude=./.git -cf - . | tar -xf - -C ${dir} && ln -s ${process.cwd()}/node_modules ${dir}/node_modules`, { shell: '/bin/bash' }); }
  const lines: string[] = [];
  const queue: M[] = [...BASE, ...LIST.filter(([name]) => new RegExp(ONLY).test(name))];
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
