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
const K = 'src/services/pickedPhotos.ts';
const O = 'src/components/community/space-chat/spaceChatPhotos.ts';
const M = 'src/utils/log/mealPhoto.ts';
const X = 'App.tsx';
const J = 'package.json';
const A = 'src/services/authActions.ts';
const LO = 'src/services/__tests__/LO1260R1.pickedFilesStay.btest.test.ts';
const breaks: Array<[string, string, string, string]> = [
  ['A the sign-out does not bring the eraser', A, "import './pickedPhotos'; // hears the 'logout' at the end and erases what the photo library left\n", ''],
  ['K a sign-out leaves them, the real sign-out', K, "  authEvents.on('logout', () => { void clearPicked(true); }); // what the doors held is let go by then: this waits first\n", ''],
  ['K an error of the phone is thrown on, the real sign-out', K, "['ImagePicker/', 'ImageManipulator/']", "['ImageManipulator/']"],
];
const [LINE, PAGE, FILES] = ['src/services/__tests__/chatPhotoLine.test.ts', 'src/__tests__/chatPhotoSend.test.tsx', 'src/services/__tests__/pickedPhotos.test.tsx'];
const APP = 'src/__tests__/appOpensSlowPhone.app.test.tsx';
const PRIVACY = ['src/config/__tests__/iosPrivacyManifest.test.js', 'src/config/__tests__/LS1238.precompiledPrivacy.test.js'];
const OF = { [A]: [LO], [K]: [LO] };
const SUITES = [LO];
const run = (cwd: string, ms: number, suites = SUITES) => new Promise<{ status: number | null; err: string }>((done) => {
  const p = spawn('npx', ['jest', '--ci', '--silent', '--maxWorkers=1', ...suites], { cwd });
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
      const { status, err } = await run(dir, 480_000, OF[short as keyof typeof OF]);
      fs.writeFileSync(file, was);
      const n = /Tests:\s+(\d+) failed/.exec(err);
      lines.push(status === 0 ? `SURVIVED ${name}` : n ? `red ${n[1]} ${name}` : `NO COUNT ${name}`);
    }
  }));
  process.stderr.write(`\n${lines.map((l) => `● ${l}`).join('\n')}\n`);
  expect(lines.filter((l) => !l.startsWith('red'))).toEqual([]);
}, 24 * 60_000);
