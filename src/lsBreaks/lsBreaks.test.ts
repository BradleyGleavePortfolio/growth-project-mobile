import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
jest.setTimeout(20 * 60 * 1000);
const root = join(__dirname, '../..');
const PAGE = 'src/screens/coach/ClientMessagesScreen.tsx';
const BAR = 'src/components/messaging/ChatBar.tsx';
const PARTS = 'src/components/messaging/ThreadV2Parts.tsx';
const NEW = 'src/screens/coach/__tests__/clientMessagesStyleC.test.tsx';
const OLD = ['src/screens/coach/__tests__/ClientMessagesScreen.integration.test.tsx', 'src/screens/coach/__tests__/ClientMessagesScreenV2.test.tsx',
  'src/screens/coach/__tests__/ClientMessagesScreen.iosMenu.fix950r2.test.tsx', 'src/__tests__/chatKeepsPlace.test.tsx', 'src/__tests__/chatOnePerson.test.tsx',
  'src/screens/client/__tests__/MessagesScreenStyleB.test.tsx', 'src/screens/coach/__tests__/coachBackGutter134.test.tsx', 'src/screens/coach/__tests__/coachInsetsA134.test.tsx'];
const run = (files: string[]) => {
  const r = spawnSync('npx', ['jest', '--ci', ...files], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
  return `${r.stdout}\n${r.stderr}`.replace(/\u001b\[[0-9;]*m/g, '');
};
const say = (l: string) => process.stdout.write(`\nLSBREAK ${l}\n`);
const main = readFileSync(join(root, 'src/screens/coach/MainClientMessagesScreen.tsx'), 'utf8');
type Break = [string, string, (s: string) => string];
const swap = (from: string, to: string) => (s: string) => { if (s.split(from).length !== 2) throw new Error(`not once: ${from}`); return s.replace(from, () => to); };
const BREAKS: Break[] = [
  ['RED PROOF: the page of main', PAGE, () => main],
  ['nothing broken', PAGE, (s) => s],
  ['messages before the blocked list', PAGE, swap('const waiting = loading || !serverHydrationComplete;', 'const waiting = loading;')],
  ['a closed chat keeps its messages', PAGE, swap('data={closed ? [] : visibleMessages', 'data={visibleMessages')],
  ['sides swapped', PAGE, swap('isMe={isCoach}', 'isMe={!isCoach}')],
  ['a long press does nothing', PAGE, swap('onLongPress={handleLongPress}', 'onLongPress={NO_RETRY}')],
  ['the reader\'s place is not kept', PAGE, swap('{...keepPlace}', '')],
  ['the quote is lost', PAGE, swap('...bubbleV2Fields(item.v2, clientId, parent),', '...bubbleV2Fields(item.v2, clientId, parent), parent: null,')],
  ['the failed card only without messages', PAGE, swap('{error ? (', '{error && messages.length === 0 ? (')],
  ['the failed card does not load again', PAGE, swap('onPress={loadInitial}', 'onPress={NO_RETRY}')],
  ['Load older does nothing', PAGE, swap('onPress={loadOlder}', 'onPress={NO_RETRY}')],
  ['send can be pressed with nothing', PAGE, swap('disabled={!inputText.trim() || sending}', 'disabled={sending}')],
  ['a teammate\'s draft says You', PAGE, swap('isSender: !!currentUser?.id && item.sender_id === currentUser.id,', 'isSender: true,')],
  ['the bell opens nothing', PAGE, swap('onPress={() => setMuteMenu(true)}', 'onPress={NO_RETRY}')],
  ['no clock', BAR, swap('      {CLOCK}\n', '')],
  ['no spoken label on the name', BAR, swap('accessibilityLabel={openLabel} ', '')],
  ['the small line in page ink', BAR, swap('color: sc.textOnMastheadMuted', 'color: sc.textMuted')],
  ['the bar\'s areas 30 pt', BAR, swap('place: { width: layout.touchMin, height: layout.touchMin,', 'place: { width: 30, height: 30,')],
  ['the bell dark on the coach side', PARTS, swap('color={color ?? colors.textPrimary}', 'color={colors.textPrimary}')],
  ['the client\'s bell light', PARTS, swap('color={color ?? colors.textPrimary}', 'color={color ?? colors.textOnPrimary}')],
];
it('attack, then every break alone', () => {
  const attack = run(['src/screens/coach/__tests__/lsAttack.test.tsx']);
  process.stdout.write(`\nATTACK\n${attack.split('\n').filter((l) => /LSNOTE|●|✓|✕|^Tests:/.test(l)).join('\n')}\n`);
  for (const [name, file, change] of BREAKS) {
    const path = join(root, file);
    const before = readFileSync(path, 'utf8');
    try {
      writeFileSync(path, change(before));
      const out = run([NEW, ...OLD]);
      const cases = [...new Set(out.split('\n').filter((l) => /^\s+● /.test(l)).map((l) => l.trim()))];
      const failed = (out.match(/^FAIL .*/gm) ?? []).map((l) => l.replace(/ \(.*/, '').split('/').pop());
      say(`${name} | ${(out.match(/^Tests:.*/m) ?? ['no result'])[0]} | ${failed.join(', ')} | ${cases.slice(0, 3).join(' || ')}`);
    } catch (e) { say(`${name} | NOT RUN ${(e as Error).message}`); } finally { writeFileSync(path, before); }
  }
});
