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
const L = 'src/services/messageOutbox.ts';
const breaks: Array<[string, string, string, string]> = [
  ['L a send in the back fails', L, "throw wasBack && error.kind === 'network' ?", 'throw (false as boolean) ?'],
  ['L in the back from the start is not seen', L, "let wasBack = AppState.currentState === 'background';", 'let wasBack = false as boolean;'],
  ['L going to the back is not seen', L, "wasBack = wasBack || state === 'background';", ''],
  ['L coming back forgets it', L, "wasBack = wasBack || state === 'background';", "wasBack = state === 'background';"],
  ['L a no in the back waits', L, "wasBack && error.kind === 'network'", 'wasBack'],
  ['L it goes on listening', L, '    app.remove();\n', ''],
  ['L the pause is for photos only', L, 'if (error.code === UPLOAD_PAUSED) {', 'if (head.photos && error.code === UPLOAD_PAUSED) {'],
  ['L the pause asks for a tap', L, '{ ...i, failed: false } : i)));\n        return;', '{ ...i, failed: true } : i)));\n        return;'],
  ['L a read leaves the rest', L, '  commit(uid, next);\n  void drainOutbox(uid);\n', '  commit(uid, next);\n'],
  ['L a late read takes the line over', L, 'if (next.length === before.length) return;', 'if (next.length === items.length) return;'],
  ['L a line let go names nothing', L, 'ready !== read || names(items)', 'names(items)'],
  ['P a stop during the link is not kept', P, '|| over || !still()', '|| !still()'],
  ['P the rest stays in the tray', P, 'files.splice(most).map(erase)', 'files.slice(most).map(erase)'],
  ['P the rest keeps its files', P, 'files.splice(most).map(erase)', 'files.splice(most).map(() => undefined)'],
  ['P one too few', P, 'files.splice(most).map(erase)', 'files.splice(most - 1).map(erase)'],
  ['B check-in ground gone', B, '<CheckInGround color={c.theirs} inset={16} marked={marked} onCheckIn={checkIn}>{bubble}</CheckInGround>', 'bubble'],
  ['B a failed photo opens', B, 'onSendAgain={failed ? onRetry : undefined} ', ''],
];
const SUITES = ['src/services/__tests__/chatPhotoLine.test.ts', 'src/__tests__/chatPhotoSend.test.tsx', 'src/__tests__/chatPhotosPage.test.tsx', 'src/components/messaging/__tests__/checkInButton.test.tsx'];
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
      const { status, err } = await run(dir, 480_000);
      fs.writeFileSync(file, was);
      const n = /Tests:\s+(\d+) failed/.exec(err);
      lines.push(status === 0 ? `SURVIVED ${name}` : n ? `red ${n[1]} ${name}` : `NO COUNT ${name}`);
    }
  }));
  process.stderr.write(`\n${lines.map((l) => `● ${l}`).join('\n')}\n`);
  expect(lines.filter((l) => !l.startsWith('red'))).toEqual([]);
}, 24 * 60_000);
