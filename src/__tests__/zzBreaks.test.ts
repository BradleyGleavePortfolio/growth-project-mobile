import { readFileSync, writeFileSync } from 'fs';
import { spawnSync } from 'child_process';
const M = 'src/components/messaging/';
const BUBBLE = `${M}__tests__/chatPhotos.test.tsx`;
const PAGE = 'src/__tests__/chatPhotosPage.test.tsx';
const breaks: [string, string, string, string, string][] = [
  ['a new link at every read', `${M}threadPage.ts`, '  if (!old || !fresh ||', '  if (old || !old || !fresh ||', PAGE],
  ['a link kept to its last second', `${M}threadPage.ts`, 'const LINK_ENDS_MS = 60_000', 'const LINK_ENDS_MS = 0', PAGE],
  ['a late answer replaces the row', `${M}threadPage.ts`, 'withLinks(m, withPhotos(m, answer.v2.photos)) : m', 'withLinks(m, answer) : answer', PAGE],
  ['the page hands in no call', 'src/screens/client/MessagesScreen.tsx', '                  onPhotoGone={photoGone}\n', '', PAGE],
  ['any card counts', `${M}threadV2.ts`, "c?.card_type === 'photo' ?", 'c ?', BUBBLE],
  ['a deleted message shows its photo', `${M}StyleBThread.tsx`, 'const photos = message.deleted ? undefined : message.photos', 'const photos = message.photos', BUBBLE],
  ['the word Photo is drawn', `${M}StyleBThread.tsx`, '{photos.words ? bubble : null}', '{bubble}', BUBBLE],
];
it.each(breaks)('BREAK %s', (name, file, from, to, test) => {
  const was = readFileSync(file, 'utf8');
  expect(was.split(from)).toHaveLength(2);
  try {
    writeFileSync(file, was.replace(from, to));
    const r = spawnSync('npx', ['jest', '--ci', '--watchman=false', test], { encoding: 'utf8' });
    const red = [...new Set((r.stderr + r.stdout).split('\n').filter((l) => /^\s+● /.test(l)).map((l) => l.trim()))];
    process.stderr.write(`\nBROKE ${name}: ${red.length} red: ${red.slice(0, 3).join(' | ')}\n`);
    expect(red.length).toBeGreaterThan(0);
  } finally { writeFileSync(file, was); }
}, 120000);
