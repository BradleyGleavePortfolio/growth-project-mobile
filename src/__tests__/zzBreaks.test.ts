/** Throwaway: undoes one line at a time and runs the suites of the page. Never committed. */
import { execSync, spawn } from 'child_process';
import * as fs from 'fs';
const T = 'src/components/messaging/ChatPhotoAdd.tsx';
const P = 'src/services/chatPhotos.ts';
const C = 'src/components/messaging/ChatPhotos.tsx';
const B = 'src/components/messaging/StyleBThread.tsx';
const V = 'src/components/messaging/threadV2.ts';
const H = 'src/hooks/useMessageOutbox.ts';
const S = 'src/screens/client/MessagesScreen.tsx';
const breaks: Array<[string, string, string, string]> = [
  ['T late ones are kept', T, '    else discard(account, photos);\n', ''],
  ['T making is not told', T, '    change([], files.length);\n', ''],
  ['T told for a tray that is gone', T, 'if (trouble && trays.has(key))', 'if (trouble)'],
  ['T one tray for all', T, "const key = `${account ?? ''}:${chat}`;", 'const key = chat;'],
  ['T any move closes', T, 'if (g.dy > 40) close();', 'close();'],
  ['P by the width alone', P, 'width > height ? { width: LONGEST_SIDE } : { height: LONGEST_SIDE }', '{ width: LONGEST_SIDE }'],
  ['S no coach is not told', S, "'client:coach', closed || noCoach);", "'client:coach', closed);"],
  ['S texts say Sending', S, "item.outbox && (item.outbox !== 'sending' || item.v2?.photos) ? item.outbox", 'item.outbox ? item.outbox'],
  ['T tray of 80', T, 'small: { width: 72, height: 72', 'small: { width: 80, height: 80'],
  ['T remove takes another', T, 'tray.photos.filter((p) => p !== photo)', 'tray.photos.slice(0, -1)'],
];
const SUITES = ['src/__tests__/chatPhotoSend.test.tsx', 'src/__tests__/chatPhotosPage.test.tsx'];
const run = (cwd: string, ms: number) => new Promise<{ status: number | null; err: string }>((done) => {
  const p = spawn('npx', ['jest', '--ci', '--silent', '--maxWorkers=1', ...SUITES], { cwd });
  let err = '';
  p.stderr.on('data', (d) => { err += String(d); });
  p.stdout.on('data', () => undefined);
  const timer = setTimeout(() => p.kill('SIGKILL'), ms);
  p.on('close', (status) => { clearTimeout(timer); done({ status, err }); });
});
it('every break is seen', async () => {
  const lines: string[] = [];
  const dirs = [0, 1, 2, 3].map((i) => `/tmp/breaks-${i}`);
  dirs.forEach((d) => execSync(`mkdir -p ${d} && tar cf - --exclude=./node_modules --exclude=./.git . | tar xf - -C ${d} && ln -s "$PWD/node_modules" ${d}/node_modules`, { shell: '/bin/bash' }));
  const whole = await run(dirs[0], 240_000);
  if (whole.status !== 0) throw new Error(`not green before a break ${whole.err.split('\n').filter((l) => /●|rror/.test(l)).slice(0, 30).join(' | ')}`);
  const until = Date.now() + 18 * 60_000;
  const left = [...breaks];
  await Promise.all(dirs.map(async (dir) => {
    for (let next = left.shift(); next; next = left.shift()) {
      const [name, short, from, to] = next;
      const file = `${dir}/${short}`;
      if (Date.now() > until) { lines.push(`NOT TRIED ${name}`); continue; }
      const was = fs.readFileSync(file, 'utf8');
      if (was.split(from).length !== 2) { lines.push(`NOT ONCE ${name}`); continue; }
      fs.writeFileSync(file, was.replace(from, () => to));
      const { status, err } = await run(dir, 150_000);
      fs.writeFileSync(file, was);
      const n = /Tests:\s+(\d+) failed/.exec(err);
      lines.push(status === 0 ? `SURVIVED ${name}` : `red ${n ? n[1] : 'all or stopped'} ${name}`);
    }
  }));
  process.stderr.write(`\n${lines.map((l) => `● ${l}`).join('\n')}\n`);
  expect(lines.filter((l) => !l.startsWith('red'))).toEqual([]);
}, 24 * 60_000);
