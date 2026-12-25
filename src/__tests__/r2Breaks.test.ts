/** Seat LS round 2: breaks of its own, one at a time, against the three files of growth-project-mobile#1245. Never merge. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
const C = 'src/components/messaging/ChatPhotos.tsx'; const B = 'src/components/messaging/StyleBThread.tsx'; const P = 'src/components/messaging/threadPage.ts';
const BREAKS: [string, string, [string, string][]][] = [
  ['1a the ink under the count lets half of the picture through', C, [['borderRadius: radius.chip, backgroundColor: palette.ink },\n  countText', 'borderRadius: radius.chip, backgroundColor: withAlpha(palette.ink, 0.5) },\n  countText']]],
  ['1b the ground of the count is higher than its words', C, [['countGround: { paddingHorizontal: spacing.sm', 'countGround: { paddingVertical: 8, paddingHorizontal: spacing.sm']]],
  ['2a a full size that failed is not told to the page', C, [['    onGone?.(id, url);', '    if (small) onGone?.(id, url);']]],
  ['2b the full size tries the lost link again and again', C, [['links={items.map((p) => p.full)}', 'links={items.map((p) => p.url)}']]],
  ['2c on an older page the lost full size is never asked for again', C, [['!p.url || !p.full', '!p.url']]],
  ['2d every photo shares one place for its lost link', C, [['({ ...was, [i]: {', '({ ...was, [0]: {']]],
  ['3a the row still says kept after a read has answered', P, [['{ ...fresh, items: kept, expiresAt', '{ ...fresh, kept: old.kept, items: kept, expiresAt']]],
  ['3b a picture that failed shows the plain place', P, [['...(url ? {} : { kept: true })', 'kept: true']]],
  ['3c a kept photo of an older page never asks', C, [['const waits = items.some(', 'const waits = !photos.kept && items.some(']]],
  ['5a photos over words as wide as they like', B, [["overWords: { maxWidth: '80%'", "overWords: { maxWidth: '100%'"]]],
  ['5b no room between photos and words', B, [["maxWidth: '80%', marginBottom: 4 }", "maxWidth: '80%', marginBottom: 0 }"]]],
  ['6a the spinner stands in the corner', C, [['color={palette.bone} style={StyleSheet.absoluteFill} testID={`chat-photo-loading', 'color={palette.bone} testID={`chat-photo-loading']]],
];
jest.setTimeout(1500000);
it.each(BREAKS)('BREAK %s', (name, file, changes) => {
  const was = readFileSync(file, 'utf8');
  try {
    writeFileSync(file, changes.reduce((text, [from, to]) => { expect([from, text.split(from).length]).toEqual([from, 2]); return text.split(from).join(to); }, was));
    const r = spawnSync(process.execPath, ['node_modules/jest/bin/jest.js', '--ci', 'src/__tests__/chatPhotosPage.test.tsx', 'src/components/messaging/__tests__/chatPhotos.test.tsx', 'src/components/messaging/__tests__/chatPhotosCloseSeen.test.tsx'], { encoding: 'utf8', maxBuffer: 1 << 28 });
    const red = [...new Set((r.stdout + r.stderr).split('\n').filter((l) => /^\s+● /.test(l) && !/Console/.test(l)).map((l) => l.trim()))];
    process.stdout.write(`R2BREAK ${name}: exit ${r.status}, ${red.length} red: ${red.slice(0, 2).join(' ;; ')}\n`);
  } finally { writeFileSync(file, was); }
});
