import { readFileSync, writeFileSync } from 'fs';
import { spawnSync } from 'child_process';
const M = 'src/components/messaging/';
const P = `${M}ChatPhotos.tsx`, T = `${M}threadPage.ts`, B = `${M}StyleBThread.tsx`, V = `${M}threadV2.ts`;
const OLD = [`${M}__tests__/chatPhotos.test.tsx`, 'src/__tests__/chatPhotosPage.test.tsx'];
const SEEN = `${M}__tests__/chatPhotosCloseSeen.test.tsx`;
const run = (...files: string[]) => { const r = spawnSync('npx', ['jest', '--ci', '--watchman=false', ...files], { encoding: 'utf8', maxBuffer: 1e9 }); return r.stderr + r.stdout; };
const red = (o: string) => [...new Set(o.split('\n').filter((l) => /^\s+● /.test(l)).map((l) => l.trim()))];
const say = (s: string) => process.stderr.write(`${s}\n`);
it('the attack on the tree as it is', () => {
  const o = run(`${M}__tests__/ls1245Part.test.tsx`, 'src/__tests__/ls1245Page.test.tsx', SEEN);
  o.split('\n').filter((l) => /^LS |^\s*(✓|✕)|^Tests:|^(PASS|FAIL)|^\s+● /.test(l)).forEach((l) => say(`A> ${l}`));
  const at = o.indexOf('●'); if (at > 0) say(o.slice(at, at + 6000).split('\n').map((l) => `A| ${l.slice(0, 220)}`).join('\n'));
}, 600000);
const breaks: [string, string, string, string][] = [
  ['the kept link gets the new end', T, 'expiresAt: old.items.some((p) => p.url) ? old.expiresAt : fresh.expiresAt', 'expiresAt: fresh.expiresAt'],
  ['the newest page takes every new link', T, 'page.map((m) => withLinks(had.get(m.id), m))', 'page'],
  ['a deleted row keeps its photo', T, '  if (answer.v2?.deleted) return answer;\n', ''],
  ['whatever row answers is taken', P, '.find((m) => m.id === id);\n      if (now)', '[0];\n      if (now)'],
  ['the minute is never noted', P, '    asked.set(id, Date.now());\n', ''],
  ['Close does nothing', P, '          onClose();\n', ''],
  ['the count stays', P, '`${at + 1} of', '`${first + 1} of'],
  ['no zoom', P, 'maximumZoomScale={3}', 'maximumZoomScale={1}'],
  ['full size is cut', P, 'resizeMode="contain"', 'resizeMode="cover"'],
  ['the hint without a picture', P, "accessibilityHint={url ? 'Opens the photo full size' : undefined}", "accessibilityHint={'Opens the photo full size'}"],
  ['own photos on the wrong side', B, 'style={[s.withPhotos, isMe && s.right]}', 'style={s.withPhotos}'],
  ['the quote twice', B, '{!photos.words && quoted !== undefined ? (', '{quoted !== undefined ? ('],
  ['no words said reads as none written', V, 'words: said.words !== false', 'words: said.words === true'],
  ['a link of nothing', V, '(p.url === null || str(p.url))', 'true'],
  ['a dark clock at full size', P, '      <StatusBar style="light" />\n', ''],
  ['two open windows', P, '<Modal key={full.opening} visible={full.visible}', '<Modal visible'],
];
it.each(breaks)('BREAK %s', (name, file, a, b) => {
  const was = readFileSync(file, 'utf8');
  if (was.split(a).length !== 2) { say(`B> ${name}: the line is not there once`); return; }
  try { writeFileSync(file, was.replace(a, b)); const r = red(run(...OLD)); say(`B> ${name}: ${r.length} red: ${r.slice(0, 3).join(' | ')}`); } finally { writeFileSync(file, was); }
}, 200000);
it('the smallest mend turns the new test green and leaves the others green', () => {
  const was = readFileSync(P, 'utf8');
  const [a, a2] = ['<Ionicons name="close" size={24} color={palette.bone} />', "backgroundColor: withAlpha(palette.bone, 0.16) }"];
  const [c, c2] = ["<Text style={s.countText}>", 'countText: { ...typography.bodyMd, color: palette.bone }'];
  say(`M> found ${[a, a2, c, c2].map((x) => was.split(x).length - 1)}`);
  try {
    writeFileSync(P, was.replace(a2, "backgroundColor: palette.ink, borderWidth: 1, borderColor: withAlpha(palette.bone, 0.4) }").replace(c2, "countText: { ...typography.bodyMd, color: palette.bone, backgroundColor: palette.ink, borderRadius: radius.chip, overflow: 'hidden', paddingHorizontal: 12 }"));
    const o = run(...OLD, SEEN); say(`M> ${o.split('\n').filter((l) => /^(PASS|FAIL|Tests:)/.test(l)).join(' | ')} ${red(o).join(' | ')}`);
  } finally { writeFileSync(P, was); }
}, 200000);
