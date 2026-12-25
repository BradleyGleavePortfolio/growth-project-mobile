/** @jest-environment node */
// Throwaway of the LO lens: four parts undone, one at a time.
import { spawn, execSync } from 'child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
const P = 'src/screens/coach/session/', PAGE = `${P}CoachBookScreen.tsx`, HOOK = 'src/hooks/useCoachBooking.ts', T = `${P}__tests__/coachBook.test.tsx`;
const LIST: [string, string, string, string][] = [
  ['M1 a new id for every press', PAGE, "if (sent.current.of !== of) sent.current = { of, id: randomUUID() };", 'sent.current = { of, id: randomUUID() };'],
  ['M2 an old answer counts for the new choice', HOOK, 'const answered = read.isSuccess && !read.isPlaceholderData;', 'const answered = read.isSuccess;'],
  ['M3 a taken time can be pressed', PAGE, 'look.fresh && answer.starts.length > 0', 'look.fresh'],
  ['M4 the week is not read again when nobody knows', HOOK, '...(err && !bookingOutcomeUncertain(err) ? []', '...(err ? []'],
];
const run = (dir: string) => new Promise<string>((done) => {
  const out = `${dir}/zz.json`;
  const child = spawn('npx', ['jest', T, '--runInBand', '--silent', '--json', `--outputFile=${out}`], { cwd: dir, stdio: 'ignore' });
  child.on('exit', () => {
    if (!existsSync(out)) return done('NO RESULT');
    const cases = (JSON.parse(readFileSync(out, 'utf8')).testResults as { assertionResults: { status: string; title: string }[] }[]).flatMap((r) => r.assertionResults);
    const red = cases.filter((a) => a.status === 'failed').map((a) => a.title.slice(0, 90));
    return done(`ran ${cases.length} red ${red.length} ${JSON.stringify(red.slice(0, 5))}`);
  });
});
it('undoes each part once', async () => {
  const lines = await Promise.all(LIST.map(async ([name, file, from, to], i) => {
    const dir = `/tmp/zzlo${i}`;
    mkdirSync(dir, { recursive: true });
    execSync(`tar --exclude=./node_modules --exclude=./.git -cf - . | tar -xf - -C ${dir} && ln -s ${process.cwd()}/node_modules ${dir}/node_modules`, { shell: '/bin/bash' });
    const old = readFileSync(`${dir}/${file}`, 'utf8');
    if (old.split(from).length !== 2) return `${name}: NOT FOUND`;
    writeFileSync(`${dir}/${file}`, old.split(from).join(to));
    return `${name}: ${await run(dir)}`;
  }));
  throw new Error(`\n${lines.map((l) => `\u25CF SEEN ${l}`).join('\n')}\n`);
}, 1_200_000);
