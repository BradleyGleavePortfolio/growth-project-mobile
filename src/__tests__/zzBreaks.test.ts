import { readFileSync, writeFileSync } from 'fs';
import { spawnSync } from 'child_process';
const M = 'src/components/messaging/';
const BUBBLE = `${M}__tests__/chatPhotos.test.tsx`;
const PAGE = 'src/__tests__/chatPhotosPage.test.tsx';
const breaks: [string, string, string, string, string][] = [
  ['a new link at every read', `${M}threadPage.ts`, '  if (!old || !fresh ||', '  if (old || !old || !fresh ||', PAGE],
  ['a link kept to its last second', `${M}threadPage.ts`, 'const LINK_ENDS_MS = 60_000', 'const LINK_ENDS_MS = 0', PAGE],
  ['a link kept on the phone', `${M}threadPage.ts`, '.map((m) => withoutLink(m));', ';', PAGE],
  ['all links dropped when one failed', `${M}threadPage.ts`, '(url && p.url !== url ? p :', '(url === "" ? p :', PAGE],
  ['a late answer replaces the row', `${M}threadPage.ts`, 'withLinks(m, withPhotos(m, answer.v2.photos)) : m', 'withLinks(m, answer) : answer', PAGE],
  ['asked at every failure', `${M}ChatPhotos.tsx`, '    if (Date.now() - (asked.get(id) ?? 0) < MINUTE) return;\n', '', PAGE],
  ['a waiting picture asks beside the page', `${M}ChatPhotos.tsx`, '    else if (there.current.slice(-THREAD_PAGE).includes(row)) return;\n', '', PAGE],
  ['no second try', `${M}ChatPhotos.tsx`, '    if (!waits) return undefined;', '    if (waits || !waits) return undefined;', PAGE],
  ['the row before is read', `${M}ChatPhotos.tsx`, 'Date.parse(row.created_at) + 1)', 'Date.parse(row.created_at))', PAGE],
  ['the short menu copies Photo', 'src/screens/client/MessagesScreen.tsx', "canCopy={actionTarget?.v2?.photos?.words !== false}", 'canCopy', PAGE],
  ['an empty menu', 'src/screens/client/MessagesScreen.tsx', 'const nothing = shortMenu &&', 'const nothing = false && shortMenu &&', PAGE],
  ['the page hands in no call', 'src/screens/client/MessagesScreen.tsx', '                  onPhotoGone={photoGone}\n', '', PAGE],
  ['four photos are taken', `${M}threadV2.ts`, 'list.length > 3', 'list.length > 4', BUBBLE],
  ['a damaged photo is left out', `${M}threadV2.ts`, ' || items.length < list.length', '', BUBBLE],
  ['any card counts', `${M}threadV2.ts`, "c?.card_type === 'photo' ?", 'c ?', BUBBLE],
  ['Copy and Edit of Photo', `${M}ThreadV2Parts.tsx`, " && t.v2?.photos?.words !== false", '', BUBBLE],
  ['a deleted message shows its photo', `${M}StyleBThread.tsx`, 'const photos = message.deleted ? undefined : message.photos', 'const photos = message.photos', BUBBLE],
  ['the word Photo is drawn', `${M}StyleBThread.tsx`, '{photos.words ? bubble : null}', '{bubble}', BUBBLE],
  ['no quote over the photos', `${M}StyleBThread.tsx`, '!photos.words && quoted !== undefined', 'false && quoted !== undefined', BUBBLE],
  ['nothing said of the photos', `${M}StyleBThread.tsx`, '${photosSaid && `${photosSaid} `}', '', BUBBLE],
  ['any shape', `${M}ChatPhotos.tsx`, 'Math.min(2, Math.max(0.75, width / height))', 'width / height', BUBBLE],
  ['wider than the frame', `${M}ChatPhotos.tsx`, "width: 240, maxWidth: '100%'", 'width: 240', BUBBLE],
  ['a failed picture leaves a hole', `${M}ChatPhotos.tsx`, 'lost.includes(p.url)', 'lost.includes(p.url) && false', BUBBLE],
  ['the first photo opens', `${M}ChatPhotos.tsx`, 'first={full.of ?? 0}', 'first={0}', BUBBLE],
  ['the page is pulled from under the finger', `${M}ChatPhotos.tsx`, '({ x: at * width, y: 0 }), [width]', '({ x: at * width, y: 0 }), [width, at]', BUBBLE],
  ['the keyboard stays', `${M}ChatPhotos.tsx`, '            Keyboard.dismiss();\n', '', BUBBLE],
  ['the chat behind is read out', `${M}ChatPhotos.tsx`, ' accessibilityViewIsModal', '', BUBBLE],
  ['a hold does nothing', `${M}ChatPhotos.tsx`, '          onLongPress={onLongPress}\n', '', BUBBLE],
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
