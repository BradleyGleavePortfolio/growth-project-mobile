/** LO: breaks of my own, one at a time, each against the two new files of growth-project-mobile#1245. Never merge. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
const C = 'src/components/messaging/ChatPhotos.tsx'; const B = 'src/components/messaging/StyleBThread.tsx'; const P = 'src/components/messaging/threadPage.ts'; const V = 'src/components/messaging/threadV2.ts';
const BREAKS: [string, string, string, string][] = [
  ['no light clock', C, '<StatusBar style="light" />', ''],
  ['no zoom', C, 'maximumZoomScale={3}', 'maximumZoomScale={1}'],
  ['photos lie on each other (no gap)', C, "flexDirection: 'row', gap: 4 }", "flexDirection: 'row', gap: 0 }"],
  ['three as narrow as one', C, 'three: { width: 288 }', 'three: { width: 240 }'],
  ['words over the photos', B, "{photos.words ? bubble : null}\n        </View>", '</View>'],
  ['own photos on the wrong side', B, '[s.withPhotos, isMe && s.right]', '[s.withPhotos]'],
  ['a tap on the image sign opens a dark page', C, 'onPress={url ? () => {', 'onPress={true ? () => {'],
  ['Close is small', C, 'width: layout.touchMin, height: layout.touchMin, borderRadius: radius.chip', 'width: 32, height: 32, borderRadius: radius.chip'],
  ['the count is one off', C, '`${at + 1} of', '`${at} of'],
  ['the life of the link is forgotten', P, 'old.items.some((p) => p.url) ? old.expiresAt : fresh.expiresAt', 'fresh.expiresAt'],
  ['words: false is not read', V, 'words: said.words !== false', 'words: true'],
  ['photos stretch', C, 'resizeMode="contain"', 'resizeMode="stretch"'],
  ['the failed link is not remembered', C, 'setLost((was) => [...was, url].slice(-3));', ''],
  ['a deleted answer is ignored', P, 'if (answer.v2?.deleted) return answer;', ''],
  ['Back on Android does nothing', C, 'onRequestClose={() => full.close()}', 'onRequestClose={() => undefined}'],
];
jest.setTimeout(900000);
it.each(BREAKS)('BREAK %s', (name, file, from, to) => {
  const was = readFileSync(file, 'utf8');
  expect(was.split(from).length).toBe(2);
  try {
    writeFileSync(file, was.replace(from, to));
    const r = spawnSync(process.execPath, ['node_modules/jest/bin/jest.js', '--ci', '--runInBand', 'src/__tests__/chatPhotosPage.test.tsx', 'src/components/messaging/__tests__/chatPhotos.test.tsx'], { encoding: 'utf8', maxBuffer: 1 << 28 });
    const red = [...new Set((r.stdout + r.stderr).split('\n').filter((l) => /^\s+● /.test(l) && !/Console/.test(l)).map((l) => l.trim()))];
    process.stdout.write(`LOBREAK ${name}: exit ${r.status} ${red.length} red: ${red.slice(0, 2).join(' | ')}\n`);
    expect([name, red.length > 0]).toEqual([name, true]);
  } finally { writeFileSync(file, was); }
});
