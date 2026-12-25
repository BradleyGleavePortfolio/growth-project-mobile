/** Each point of the fix round taken back, one at a time, against the three files of growth-project-mobile#1245. Never merge. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
const C = 'src/components/messaging/ChatPhotos.tsx'; const B = 'src/components/messaging/StyleBThread.tsx'; const P = 'src/components/messaging/threadPage.ts'; const V = 'src/components/messaging/threadV2.ts';
const SEEN = 'a white screenshot at full size'; const LOOK = 'ink of their own'; const FULL = 'sign there alone'; const START = 'at the next start a photo'; const ROUND = 'three photos that fail together'; const MARK = "Roman's mark stands at the bubble"; const TURN = 'a small spinner turns';
const BREAKS: [string, string, string, [string, string][]][] = [
  ['1 no ink under Close', SEEN, C, [["close: { position: 'absolute', right: spacing.lg, borderRadius: radius.chip, backgroundColor: palette.ink }", "close: { position: 'absolute', right: spacing.lg, borderRadius: radius.chip }"]]],
  ['1 no ink under the count', SEEN, C, [['borderRadius: radius.chip, backgroundColor: palette.ink },\n  countText', 'borderRadius: radius.chip },\n  countText']]],
  ['1 the disc of the drawing is gone', LOOK, C, [["justifyContent: 'center', backgroundColor: withAlpha(palette.bone, 0.16) }", "justifyContent: 'center' }"]]],
  ['2 a full size that fails takes the small one too', FULL, C, [['small: small ? url : was[i]?.small', 'small: url']]],
  ['2 the small one goes when the row lets go of the link', 'at full size alone (a gym', C, [['p.url ?? lost[i]?.full ?? null', 'p.url']]],
  ['2 an older link comes back when the small one fails', FULL, C, [['full: url } }));', 'full: small ? was[i]?.full : url } }));']]],
  ['3 the kept copy does not say so', START, P, [['...(url ? {} : { kept: true }), ', '']]],
  ['3 the sign at once', START, C, [['photos.kept ? null : ', '']]],
  ['3 never a sign', START, C, [['photos.kept ? null : ', 'photos ? null : ']]],
  ['4 the list of three, each link added again', ROUND, C, [
    ['useState<Record<number, { small?: string; full?: string }>>({})', 'useState<string[]>([])'],
    ['const url = p.url ?? lost[i]?.full ?? null;', 'const url = p.url && lost.includes(p.url) ? null : p.url;'],
    ['return { ...p, url: url === lost[i]?.small ? null : url, full: p.url === lost[i]?.full ? null : p.url };', 'return { ...p, url, full: url };'],
    ['setLost((was) => ({ ...was, [i]: { small: small ? url : was[i]?.small, full: url } }));', 'setLost((was) => [...was, url].slice(-3));']]],
  ['5 the frame around the photos and the words', MARK, B, [
    ['{photos?.words ? <View style={s.overWords}>{pictures}</View> : null}', ''],
    ['{!photos || photos.words ? bubble : (', '{!photos ? bubble : ('],
    ['          {pictures}\n        </View>', '          {pictures}\n          {photos.words ? bubble : null}\n        </View>']]],
  ['6 no spinner', TURN, C, [['{there ? null : <Act', '{url ? null : <Act']]],
  ['6 the spinner never stops', TURN, C, [['onLoad={() => setThere(true)} ', '']]],
  ['6 it turns again over a photo that is there', TURN, C, [['<FullPhoto url={url}', '<FullPhoto key={url} url={url}']]],
  ['7 no light clock', 'the clock is light', C, [['<StatusBar style="light" />', '']]],
  ['7 a tap on the sign opens a dark page', 'a tap on a photo without a picture', C, [['onPress={url ? () => {', 'onPress={i >= 0 ? () => {']]],
  ['7 Back on Android does nothing', 'Back on Android closes it', C, [['onRequestClose={() => full.close()}', 'onRequestClose={() => undefined}']]],
  ['7 the first row that answers is taken', 'another message of the same moment', C, [['.toISOString())).find((m) => m.id === id);', '.toISOString()))[0];']]],
  ['7 a card that does not say it reads as no words', 'does not say whether there were words', V, [['said.words !== false', 'said.words === true']]],
];
jest.setTimeout(1500000);
it.each(BREAKS)('BREAK %s', (name, named, file, changes) => {
  const was = readFileSync(file, 'utf8');
  try {
    writeFileSync(file, changes.reduce((text, [from, to]) => {
      expect([from, text.split(from).length]).toEqual([from, 2]);
      return text.split(from).join(to);
    }, was));
    const r = spawnSync(process.execPath, ['node_modules/jest/bin/jest.js', '--ci', 'src/__tests__/chatPhotosPage.test.tsx', 'src/components/messaging/__tests__/chatPhotos.test.tsx', 'src/components/messaging/__tests__/chatPhotosCloseSeen.test.tsx'], { encoding: 'utf8', maxBuffer: 1 << 28 });
    const red = [...new Set((r.stdout + r.stderr).split('\n').filter((l) => /^\s+● /.test(l) && !/Console/.test(l)).map((l) => l.trim()))];
    process.stdout.write(`FIXBREAK ${name}: exit ${r.status}, ${red.length} red: ${red.filter((l) => l.includes(named)).slice(0, 1).join('')}\n`);
    expect([name, red.some((l) => l.includes(named))]).toEqual([name, true]);
  } finally { writeFileSync(file, was); }
});
