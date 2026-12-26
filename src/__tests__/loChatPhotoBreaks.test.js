/** LO: lines that guard the heart, undone one at a time; each must turn a named case red. Lane only. */
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '../..');
const LINE = 'src/services/__tests__/chatPhotoLine.test.ts';
const PAGE = 'src/__tests__/chatPhotoSend.test.tsx';
const box = 'src/services/messageOutbox.ts';
const pics = 'src/services/chatPhotos.ts';
const add = 'src/components/messaging/ChatPhotoAdd.tsx';
const page = 'src/screens/client/MessagesScreen.tsx';
const hook = 'src/hooks/useMessageOutbox.ts';
const BREAKS = [
  ['mend1 a send broken in the back is a failure again', box, "wasBack && error.kind === 'network'", "false && wasBack && error.kind === 'network'", LINE],
  ['mend2 a read that settles does not send the next', box, '  commit(uid, next);\n  void drainOutbox(uid);\n}', '  commit(uid, next);\n}', LINE],
  ['mend3 a stop during the link is forgotten', pics, '|| over || !still()', '|| !still()', LINE],
  ['mend4 the guard of the sweep', box, 'ready !== read || names(items)', 'names(items)', LINE],
  ['1 the original file is kept, with its place, not the one written anew', pics, 'return await keep(account, made, width, height);', 'return await keep(account, from, width, height);', PAGE],
  ["2 the picker's file stays", pics, '    await erase(from);\n', '', PAGE],
  ['3 a tray survives the sign-out', add, "  authEvents.on('logout', forgetAll);\n", '', PAGE],
  ['4 what comes late from the library is not let go', add, 'else discard(account, photos);', '', PAGE],
  ['5 the second of two taps sends', page, 'if (tray.photos.length && !photos.length) return;', '', PAGE],
  ['6 Delete also on its way', page, "(actionTarget.outbox === 'failed' || actionTarget.outbox === 'waiting')", '!!actionTarget.outbox', PAGE],
  ['7 Send while a picture is still made', page, '!sending && !tray.making &&', '!sending &&', PAGE],
  ["8 the phone's own file is not held", hook, '      hold(uid, names);\n', '', PAGE],
  ['9 a closed chat keeps the tray', add, 'if (shut) forget(key);', '', PAGE],
  ['10 a refused photo stays silent', page, "if (back?.photos) Alert.alert(", 'if (false) Alert.alert(', PAGE],
];
test.each(BREAKS)('%s', (name, file, from, to, suite) => {
  const at = path.join(ROOT, file);
  const was = fs.readFileSync(at, 'utf8');
  expect(was.split(from)).toHaveLength(2);
  const out = `/tmp/lo-${process.pid}.json`;
  try {
    fs.writeFileSync(at, was.replace(from, () => to));
    const env = { ...process.env };
    delete env.JEST_WORKER_ID; delete env.NODE_ENV;
    spawnSync('npx', ['jest', '--ci', '--silent', '--json', `--outputFile=${out}`, '--runTestsByPath', suite], { cwd: ROOT, env, stdio: 'ignore', timeout: 400_000 });
    const res = JSON.parse(fs.readFileSync(out, 'utf8'));
    const red = res.testResults.flatMap((t) => t.assertionResults.filter((a) => a.status === 'failed').map((a) => a.title.slice(0, 110)));
    process.stdout.write(`LO-BREAK ${name}: ${res.numFailedTests} red of ${res.numTotalTests}${red.length ? ` | ${red.slice(0, 3).join(' | ')}` : ''}\n`);
    expect(res.numTotalTests).toBeGreaterThan(20);
    expect(res.numFailedTests).toBeGreaterThan(0);
  } finally {
    fs.writeFileSync(at, was);
    fs.rmSync(out, { force: true });
  }
}, 420_000);

test('LO the finished frameworks a new package brings hold their own privacy file (Apple asks it of SDWebImage)', () => {
  const root = path.join(ROOT, 'node_modules/expo-image-manipulator/prebuilds/spm-deps');
  const all = fs.readdirSync(root, { recursive: true }).map(String);
  const brought = fs.readdirSync(root);
  process.stdout.write(`LO-OBS frameworks: ${JSON.stringify(brought)} privacy files: ${JSON.stringify(all.filter((f) => f.endsWith('PrivacyInfo.xcprivacy')))} autolinking: ${require(path.join(ROOT, 'node_modules/expo-modules-autolinking/package.json')).version}\n`);
  expect(brought.filter((name) => !all.some((f) => f.startsWith(`${name}/release`) && f.endsWith('PrivacyInfo.xcprivacy')))).toEqual([]);
});
