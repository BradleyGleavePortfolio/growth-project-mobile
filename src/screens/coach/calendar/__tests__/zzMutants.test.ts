import { execFileSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
jest.setTimeout(1_800_000);
const C = 'src/screens/coach/calendar/';
const page = `${C}DayPage.tsx`, week = `${C}WeekPage.tsx`, real = 'dayPage.test.tsx', phone = 'dayOnPhone.test.tsx';
const LIST: [string, string, string, string, string][] = [
  ['the place where a day opens waits for an answer', week, 'if (answer !== true || news.current)', 'if (!answer || news.current)', phone],
  ['a session that left stays next and counted on Day', week, 'day, now, out);', 'day, now, null);', real],
  ['its block stands as before', week, 'forest={forest} out={out}', 'forest={forest} out={null}', real],
  ['the first refusal wins', page, 'if (rank > (under?.rank ?? 0))', 'if (rank && !under)', real],
  ['a refusal stands for good', page, 'refused && !read.includes(refusal(p, act)) ? refused : 0', 'refused ? refused : 0', real],
  ['a tap takes away a refusal nobody saw', page, 'if (under?.act.refused) setRead([...read, refusal(under.p, under.act)]);', 'setRead([...read, ...blocks.map((o) => refusal(o.p, acts(o.p)))]);', real],
  ['the block does not say its answer', page, 'answer ? spoken(words.label, answer) : words.label', 'words.label', real],
  ['the answer is heard twice', page, '<WhiteCard><Text {...drawn}', '<WhiteCard><Text', real],
  ['a card goes under the refusal of another', page, 'answer || press.expanded ? Infinity :', 'answer ? Infinity : press.expanded ? 1 :', real],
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
