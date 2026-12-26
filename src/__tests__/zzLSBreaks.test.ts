/** THROWAWAY of review seat LS round 1, never merged: undoes one line at a time and names the cases that see it. */
import { execSync, spawn } from 'child_process';
import * as fs from 'fs';
const T = 'src/components/messaging/ChatPhotoAdd.tsx';
const P = 'src/services/chatPhotos.ts';
const H = 'src/hooks/useMessageOutbox.ts';
const L = 'src/services/messageOutbox.ts';
const S = 'src/screens/client/MessagesScreen.tsx';
const PAGE = 'src/__tests__/chatPhotoSend.test.tsx';
const LINE = 'src/services/__tests__/chatPhotoLine.test.ts';
const breaks: Array<[string, string, string, string, string]> = [
  ['1 a picture that cannot be made small goes as it is, place and all', P, PAGE, '    } catch {\n      return null;\n    }', '    } catch {\n      return await keep(account, from, 100, 100);\n    }'],
  ["2 the picker's original stays on the phone", P, PAGE, '    await erase(from);\n', ''],
  ['3 a second tap takes the photos again', T, PAGE, 'if (trays.delete(key)) pages.forEach', 'if (trays.has(key)) pages.forEach'],
  ['4 a sign-out leaves the tray', T, PAGE, "  authEvents.on('logout', forgetAll);\n", ''],
  ['5 a photo that comes after the tray was let go stays', T, PAGE, 'else discard(account, photos);', ''],
  ['6 a page that is left keeps the files', H, PAGE, '  useEffect(() => () => [...own.keys()].forEach(release), [own, release]);\n', ''],
  ['7 one that is on its way can be taken away', L, LINE, 'if (!item || sending === key) return false;', 'if (!item) return false;'],
  ['8 a tray for every account', T, PAGE, '`${account ?? \'\'}:${chat}`', '`${chat}`'],
  ['9 a closed chat keeps the tray', T, PAGE, 'if (shut) forget(key);', ''],
  ['10 the small copy in the cache stays', P, PAGE, '    if (made) await erase(made);\n', ''],
  ['11 the line goes on for another account', L, LINE, 'const mine = () => owner === uid && readUserCacheSync()?.id === uid;', 'const mine = () => owner === uid;'],
  ['12 photos given back to nobody: a refused one says nothing', S, PAGE, "if (back?.photos) Alert.alert('Message not sent', \"This photo can't be sent. Choose another one.\");", ''],
  ['mend 1 the send in the back is a failure', L, LINE, "throw wasBack && error.kind === 'network' ?", 'throw (false as boolean) ?'],
  ['mend 2 a read leaves the next one', L, LINE, '  commit(uid, next);\n  void drainOutbox(uid);\n', '  commit(uid, next);\n'],
  ['mend 3 a stop during the link is forgotten', P, LINE, '|| over || !still()', '|| !still()'],
  ['mend 4 a line let go names nothing', L, LINE, 'ready !== read || names(items)', 'names(items)'],
];
const run = (cwd: string, suite: string, ms: number) => new Promise<{ status: number | null; err: string }>((done) => {
  const p = spawn('npx', ['jest', '--ci', '--silent', '--maxWorkers=1', suite], { cwd });
  let err = '';
  p.stderr.on('data', (d) => { err += String(d); });
  p.stdout.on('data', () => undefined);
  const timer = setTimeout(() => p.kill('SIGKILL'), ms);
  p.on('close', (status) => { clearTimeout(timer); done({ status, err }); });
});
it('every line undone is seen by a named case', async () => {
  const lines: string[] = [];
  const dirs = [0, 1, 2].map((i) => `/tmp/ls-breaks-${i}`);
  dirs.forEach((d) => execSync(`mkdir -p ${d} && tar cf - --exclude=./node_modules --exclude=./.git . | tar xf - -C ${d} && ln -s "$PWD/node_modules" ${d}/node_modules`, { shell: '/bin/bash' }));
  const until = Date.now() + 17 * 60_000;
  const left = [...breaks];
  await Promise.all(dirs.map(async (dir) => {
    for (let next = left.shift(); next; next = left.shift()) {
      const [name, short, suite, from, to] = next;
      const file = `${dir}/${short}`;
      if (Date.now() > until) { lines.push(`NOT TRIED ${name}`); continue; }
      const was = fs.readFileSync(file, 'utf8');
      if (was.split(from).length !== 2) { lines.push(`NOT ONCE ${name}`); continue; }
      fs.writeFileSync(file, was.replace(from, () => to));
      const { status, err } = await run(dir, suite, 300_000);
      fs.writeFileSync(file, was);
      const n = /Tests:\s+(\d+) failed/.exec(err);
      const cases = [...new Set(err.replace(/\x1b\[[0-9;]*m/g, '').split('\n').filter((l) => /^\s+\u25CF .* \u203A /.test(l)).map((l) => l.replace(/^\s+\u25CF /, '').trim().slice(0, 170)))];
      lines.push(status === 0 ? `SURVIVED ${name}` : n ? `red ${n[1]} | ${name} | ${cases[0]}` : `NO COUNT ${name}`);
    }
  }));
  process.stderr.write(`\n${lines.map((l) => `\u25CF BREAK ${l}`).join('\n')}\n`);
  expect(lines.filter((l) => !l.startsWith('red'))).toEqual([]);
}, 24 * 60_000);
