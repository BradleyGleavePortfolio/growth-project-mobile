/** LS lens, round 1: parts of the change undone one at a time in a copy of the tree, each with the two test files of the change. */
import { execFileSync, spawnSync } from 'child_process';
import { mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

jest.setTimeout(20 * 60 * 1000);
const HERE = join(__dirname, '..', '..');
const AT = 'src/screens/coach/payments/';
const FORM = `${AT}contents/ContentAttachForm.tsx`;
const LIST = `${AT}CoachPackageContentsScreen.tsx`;
const PLAN = `${AT}contents/planWords.ts`;
const UNDONE: [string, string, string, string][] = [
  ['nothing undone', FORM, '', ''],
  ['N saved, not N - 1', FORM, 'offset_days: day - 1', 'offset_days: day'],
  ['the shown order for the piece before', LIST, 'goesOut(contents, at - 1) ? contents[at - 1]', 'goesOut(shown, at - 1) ? shown[at - 1]'],
  ['the night line at 8 AM', PLAN, 'minutes < 8 * 60', 'minutes <= 8 * 60'],
  ['the unknown word let through', FORM, '? words.wrong', '? null'],
  ['the switch shown for a text', LIST, 'textLine={pushTarget && isText(pushTarget) ?', 'textLine={pushTarget && !pushTarget ?'],
  ['unknown keys dropped on a date', FORM, '{ ...saved, release_at', '{ release_at'],
  ['own: the cursor of the last piece kept', FORM, 'cursor.current = null;\n    setMessage(words);', 'setMessage(words);'],
  ['own: the phone is not given the cursor', FORM, 'setForced(cursor.current);', ''],
  ['own: the wheel opens on the hour now', FORM, 'new Date(2001, 0, 1, 0, minutesOf(at))', 'new Date()'],
  ['own: a picked date in the hour of the wheel', FORM, 'onPick(nineOn(day).toISOString());\n  }, [inline', 'onPick(day.toISOString());\n  }, [inline'],
];
it('undone', () => {
  const copy = join(mkdtempSync(join(tmpdir(), 'undone-')), 'tree');
  execFileSync('git', ['worktree', 'add', '--detach', copy, 'HEAD'], { cwd: HERE });
  symlinkSync(join(HERE, 'node_modules'), join(copy, 'node_modules'));
  const said: string[] = [];
  for (const [name, file, from, to] of UNDONE) {
    const was = readFileSync(join(copy, file), 'utf8');
    if (from && was.split(from).length !== 2) { said.push(`UNDONE ${name}: the place is not there once`); continue; }
    if (from) writeFileSync(join(copy, file), was.replace(from, () => to));
    const env = { ...process.env, CI: '1' } as NodeJS.ProcessEnv;
    delete env.JEST_WORKER_ID;
    const run = spawnSync('npx', ['jest', '--ci', '-t', '^(?!on the phone)', 'src/__tests__/packageDays.words.test.ts', 'src/screens/coach/__tests__/packageDays.test.tsx'], { cwd: copy, env, encoding: 'utf8' });
    const out = `${run.stdout}${run.stderr}`;
    const red = [...new Set(out.match(/● .*/g) ?? [])];
    said.push(`UNDONE ${name}: ${out.match(/Tests:.*/)?.[0] ?? out.slice(-600)} | ${red.slice(0, 3).join(' | ')}`);
    writeFileSync(join(copy, file), was);
  }
  process.stdout.write(`\n${said.map((l) => `##[error]${l}`).join('\n')}\n`);
  expect(said).toHaveLength(UNDONE.length);
});
