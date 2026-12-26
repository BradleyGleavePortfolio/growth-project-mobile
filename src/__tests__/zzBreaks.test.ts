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
const breaks: Array<[string, string, string, string]> = [
  ['T a pick does not count from the tap', T, 'photos: trays.get(key)?.photos ?? [], making: 1', 'photos: trays.get(key)?.photos ?? [], making: 0'],
  ['T a new pick empties the tray', T, 'photos: trays.get(key)?.photos ?? [], making: 1', 'photos: [], making: 1'],
  ['T a pick that failed is made for ever', T, '    change([], 0);\n  } finally', '  } finally'],
  ['T nothing is cleared after a pick', T, "  void clearPicked(); // a library that failed in the middle names none of the copies it made\n", ''],
  ['T the tray does not say that a pick is open', T, 'readsPicked(() => ({ picking, files: [] }));\n', ''],
  ['T the sign has no name', T, ' accessibilityLabel="Loading"', ''],
  ['K files still read go too', K, '.filter((name) => !read.has(name))', ''],
  ['K an open pick is not asked for', K, '      if (!signedOut && doors.some((door) => door.picking)) return;\n', ''],
  ['K an open pick holds up the sign-out', K, 'if (!signedOut && ', 'if ('],
  ['K the small pictures stay', K, "['ImagePicker/', 'ImageManipulator/']", "['ImagePicker/']"],
  ['K a sign-out leaves them', K, "  authEvents.on('logout', () => { void clearPicked(true); }); // what the doors held is let go by then: this waits first\n", ''],
  ['K a phone that says no is heard', K, '    } catch {\n      // No such folder, or a file the phone will not erase: it goes the next time.\n    }', '    } finally {\n      // nothing\n    }'],
  ['O says nothing', O, 'readsPicked(() => ({ picking: busy.size > 0, files: rows.map((r) => r.uri) }));\n', ''],
  ['O its open pick is not said', O, 'picking: busy.size > 0', 'picking: false'],
  ['O its rows are not said', O, 'files: rows.map((r) => r.uri) }', 'files: [] }'],
  ['M its open pick is not said', M, 'picking: busy, files', 'picking: false, files'],
  ['M its kept photo is not said', M, '...attaching, ...(kept ? [kept.uri] : [])', '...attaching'],
  ['M a photo taken by a save is not said', M, '...attaching, ...(kept', '...(kept'],
  ['L a message that is out can be deleted', L, '  out = head.key;\n', ''],
  ['L photos on their way cannot be deleted', L, 'if (!item || out === key) return false;', 'if (!item || sending === key) return false;'],
  ['L the upload goes on', L, "if (sending === key) stopUploads(); // sendInOrder sees that it has left, and goes on with the next one\n  else if", 'if'],
  ['L one that failed counts as out', L, '    out = null;\n', ''],
  ['X nothing at the start', X, '  useEffect(() => { void clearPicked(); }, []);\n', ''],
  ['J not from source', J, '"expo-image-manipulator"\n', '"expo-nothing"\n'],
];
const [LINE, PAGE, FILES] = ['src/services/__tests__/chatPhotoLine.test.ts', 'src/__tests__/chatPhotoSend.test.tsx', 'src/services/__tests__/pickedPhotos.test.tsx'];
const APP = 'src/__tests__/appOpensSlowPhone.app.test.tsx';
const PRIVACY = ['src/config/__tests__/iosPrivacyManifest.test.js', 'src/config/__tests__/LS1238.precompiledPrivacy.test.js'];
const OF = { [T]: [PAGE, FILES], [K]: [FILES], [O]: [FILES], [M]: [FILES], [L]: [LINE, PAGE], [X]: [APP], [J]: PRIVACY };
const SUITES = [LINE, PAGE, FILES, APP, ...PRIVACY];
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
