import { execFileSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
jest.setTimeout(1_800_000);
const C = 'src/screens/coach/calendar/', D = 'src/screens/coach/CoachBookingInboxScreen.tsx';
const day = `${C}calendarDay.ts`, page = `${C}DayPage.tsx`, top = `${C}CalendarTop.tsx`, week = `${C}WeekPage.tsx`;
const plain = 'calendarDay.test.ts', real = 'dayPage.test.tsx', phone = 'dayOnPhone.test.tsx';
const LIST: [string, string, string, string, string][] = [
  ['1 the tabs grow without end', top, 'const cap = Math.max(1, Math.min(GROWTH, (room - gaps * NEAR) / words));', 'const cap = GROWTH;', phone],
  ['8 two blocks in forest', page, 'const dark = id === forest && !gone;', "const dark = (id === forest || id === next || p.is === 'now') && !gone;", real],
  ['8 the words are not measured', day, "return { title: fits(whole, right ? beside : 0) ? whole : short,", 'return { title: whole,', phone],
  ['10 it opens again at each layout', page, 'if (!opened.current && start.current)', 'if (start.current)', phone],
];
it('each part undone once', () => {
  const said: string[] = [];
  for (const [name, file, from, to, suite] of LIST) {
    const code = readFileSync(file, 'utf8');
    if (code.split(from).length !== 2) { said.push(`NOT FOUND ${name}`); continue; }
    writeFileSync(file, code.replace(from, () => to));
    let out = '';
    try { out = execFileSync('npx', ['jest', `${C}__tests__/${suite}`, '--silent'], { encoding: 'utf8', stdio: 'pipe', env: { ...process.env, JEST_WORKER_ID: undefined } }); } catch (e) { out = String((e as { stdout?: string }).stdout) + String((e as { stderr?: string }).stderr); }
    writeFileSync(file, code);
    const red = [...new Set(out.split('\n').filter((l) => /^\s+● /.test(l)).map((l) => l.trim().slice(2, 130)))];
    said.push(`${red.length ? 'RED' : 'SURVIVED'} ${name}: ${red.length} | ${red[0] ?? out.split('\n').filter((l) => /^Tests:/.test(l))[0] ?? out.slice(-200)}`);
  }
  console.log(`MUTANTS\n${said.join('\n')}`);
});
