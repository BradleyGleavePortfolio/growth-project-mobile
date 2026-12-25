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
const breaks: Array<[string, string, string, string]> = [
  ['T discard does not drop', T, '  drop(account, names);\n', ''],
  ['T discard does not let go', T, '  letGo(account, names);\n', ''],
  ['T take leaves the tray', T, 'if (trays.delete(key)) pages.forEach((draw) => draw());', ''],
  ['T take is not drawn', T, 'if (trays.delete(key)) pages.forEach((draw) => draw());', 'trays.delete(key);'],
  ['T sign-out keeps the tray', T, "  authEvents.on('logout', forgetAll);\n", ''],
  ['T sign-in keeps the tray', T, "  authEvents.on('login', forgetAll);\n", ''],
  ['T always three free', T, 'const free = MAX_PHOTOS - (trays.get(key)?.photos.length ?? 0);', 'const free = MAX_PHOTOS;'],
  ['T late ones are kept', T, '    else discard(account, photos);\n', ''],
  ['T making is not told', T, '    change([], files.length);\n', ''],
  ['T a bad one stops the rest', T, 'makeSmall(account, file).catch(() => undefined);\n', "makeSmall(account, file).catch(() => undefined);\n      if (!photo) { change([], 0); trouble = 'x'; break; }\n"],
  ['T a full phone is a bad picture', T, 'if (!photo) trouble ||= photo === null ?', 'if (!photo) trouble ||= !photo ?'],
  ['T trouble is not told', T, "if (trouble && trays.has(key)) Alert.alert('Photo not added', trouble);", ''],
  ['T told for a tray that is gone', T, 'if (trouble && trays.has(key))', 'if (trouble)'],
  ['T picking never ends', T, '  } finally {\n    picking = false;\n  }', '  }'],
  ['T one tray for all', T, "const key = `${account ?? ''}:${chat}`;", 'const key = chat;'],
  ['T a closed chat keeps it', T, 'if (shut) forget(key);', ''],
  ['T remove takes the first', T, 'tray.photos.filter((p) => p !== photo)', 'tray.photos.slice(1)'],
  ['T remove leaves the file', T, '      discard(tray.account, [photo]);\n', ''],
  ['T plus on with three', T, 'const off = tray.making > 0 || tray.photos.length >= MAX_PHOTOS;', 'const off = tray.making > 0;'],
  ['T plus on while making', T, 'const off = tray.making > 0 || tray.photos.length >= MAX_PHOTOS;', 'const off = tray.photos.length >= MAX_PHOTOS;'],
  ['T keyboard stays', T, 'Keyboard.dismiss(); void HapticService.softImpact(); sheet.open(null);', 'sheet.open(null);'],
  ['T any move closes', T, 'if (g.dy > 40) close();', 'close();'],
  ['T no swipe', T, 'if (g.dy > 40) close();', ''],
  ['T picker with the sheet', T, 'sheet.close(tray.add);', 'tray.add(); sheet.close();'],
  ['T no escape', T, 'onAccessibilityEscape={close} ', ''],
  ['T x of 24', T, 'width: layout.touchMin, height: layout.touchMin, alignItems: \'center\', justifyContent: \'center\' },\n  disc', "width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },\n  disc"],
  ['T tray of 80', T, 'small: { width: 72, height: 72', 'small: { width: 80, height: 80'],
  ['P one at a time only', P, 'allowsMultipleSelection: most > 1', 'allowsMultipleSelection: false'],
  ['P no limit', P, 'selectionLimit: most', 'selectionLimit: 0'],
  ['P not in order', P, ', orderedSelection: true', ''],
  ['P exif asked', P, 'exif: false', 'exif: true'],
  ['P closed is an error', P, 'chosen.canceled ? [] : ', ''],
  ['P never smaller', P, 'if (Math.max(width, height) > LONGEST_SIDE)', 'if (false as boolean)'],
  ['P always 1600', P, 'if (Math.max(width, height) > LONGEST_SIDE)', 'if (true as boolean)'],
  ['P by the width alone', P, 'width > height ? { width: LONGEST_SIDE } : { height: LONGEST_SIDE }', '{ width: LONGEST_SIDE }'],
  ['P a PNG', P, 'format: SaveFormat.JPEG', "format: 'png' as never"],
  ['P whole quality', P, 'compress: 0.75', 'compress: 1'],
  ['P bad is a full phone', P, '    } catch {\n      return null;\n    }\n    const { width, height } = image;', '    } catch (err) {\n      throw err;\n    }\n    const { width, height } = image;'],
  ['P images stay open', P, '    open.forEach((it) => it.release());\n', ''],
  ["P the picker's file stays", P, '    await erase(from);\n', ''],
  ['P the made file stays', P, '    if (made) await erase(made);\n', ''],
  ['C own is not drawn', C, '{own ? <Image source={{ uri: own }}', '{false as boolean ? <Image source={{ uri: own }}'],
  ['C there at the first', C, 'if (loaded.add(i).size === n)', 'if (loaded.add(i).size)'],
  ['C never there', C, 'if (loaded.add(i).size === n) photos.own?.there();', 'loaded.add(i);'],
  ['C a failed one opens', C, 'onPress={onSendAgain ?? (', 'onPress={(onSendAgain && undefined) ?? ('],
  ['C own does not open', C, '(url || own ? () => {', '(url ? () => {'],
  ['C no edge', C, 'width / height)) }, edge, pressed', 'width / height)) }, pressed'],
  ['B no tap again on a photo', B, 'onSendAgain={failed ? onRetry : undefined}', 'onSendAgain={undefined}'],
  ['B a waiting one is no edge', B, ': waiting ? [s.edge, s.dashed, { borderColor: c.muted }] : undefined;', ': undefined;'],
  ['B sending is not said', B, "(meta || state === 'sending')", 'meta'],
  ['V remove for all', V, '...(m.removable ? [OPT.remove] : [])', 'OPT.remove'],
  ['V never remove', V, '...(m.removable ? [OPT.remove] : [])', ''],
  ['H not held', H, '      hold(uid, names);\n', ''],
  ['H never let go', H, 'else if (showing.delete(key)) letGo(uid ?? \'\', names);', 'else showing.delete(key);'],
  ['H first page lets go', H, 'if (others) showing.set(key, others);\n    else if (showing.delete(key)) letGo', 'letGo'],
  ['H a page that closes holds on', H, '  useEffect(() => () => [...own.keys()].forEach(release), [own, release]);\n', ''],
  ['H a message that left holds on', H, '    [...own.keys()].filter((key) => !here.has(key)).forEach(release);\n', ''],
  ['H own ends with the line', H, 'own.get(key) ?? line.find', 'line.find'],
  ['H own not from the first moment', H, "own.get(key) ?? line.find((i) => i.key === key)?.photos?.map((p) => p.name)", 'own.get(key)'],
  ['H let go is still drawn', H, 'const there = () => { release(key); draw((n) => n + 1); };', 'const there = () => release(key);'],
  ['S tray in the older look', S, 'useChatPhotoTray(styleB ? currentUser?.id : null', 'useChatPhotoTray(currentUser?.id'],
  ['S a closed chat is not told', S, "'client:coach', closed || noCoach);", "'client:coach', noCoach);"],
  ['S no coach is not told', S, "'client:coach', closed || noCoach);", "'client:coach', closed);"],
  ['S send while making', S, '!sending && !tray.making && ', '!sending && '],
  ['S send needs words', S, '(!!inputText.trim() || tray.photos.length > 0)', '!!inputText.trim()'],
  ['S second tap sends', S, '    if (tray.photos.length && !photos.length) return; // the second of two fast taps: the first one took them\n', ''],
  ['S photos not sent', S, 'if (photos.length) void sendPhotosViaOutbox', 'if (photos.length > 9) void sendPhotosViaOutbox'],
  ['S photos without the quote', S, 'photos, replyToId: reply?.id ?? null });', 'photos, replyToId: null });'],
  ['S refused is not told', S, "    if (back?.photos) Alert.alert('Message not sent', \"This photo can't be sent. Choose another one.\");\n", ''],
  ['S refused stays in the line', S, 'if (refusedPhotos) takeBack(uid, refusedPhotos.key);\n      else ', ''],
  ['S sending not shown', S, "const goes = n > 0 && sendingKey(currentUser?.id ?? '') === i.key;", 'const goes = false as boolean;'],
  ['S a photo row has no photos', S, "const card = i.photos ? { card_type: 'photo'", "const card = !i.photos && i.photos ? { card_type: 'photo'"],
  ['S own not put in', S, '(rows.length ? [...messages, ...rows] : messages).map(withOwn)', '(rows.length ? [...messages, ...rows] : messages)'],
  ['S sending as sent', S, "(item.outbox !== 'sending' || item.v2?.photos)", "item.outbox !== 'sending'"],
  ['S texts say Sending', S, "item.outbox && (item.outbox !== 'sending' || item.v2?.photos) ? item.outbox", 'item.outbox ? item.outbox'],
  ['S plus in the older look', S, "{styleB && thread.enabled && Platform.OS === 'ios'", "{thread.enabled && Platform.OS === 'ios'"],
  ['S plus with older messaging', S, "{styleB && thread.enabled && Platform.OS === 'ios'", "{styleB && Platform.OS === 'ios'"],
  ['S plus on Android', S, "{styleB && thread.enabled && Platform.OS === 'ios'", '{styleB && thread.enabled'],
  ['S Delete for texts too', S, 'onRemove={actionTarget?.v2?.photos && (', 'onRemove={actionTarget && ('],
  ['S Delete on its way', S, "(actionTarget.outbox === 'failed' || actionTarget.outbox === 'waiting')", 'actionTarget.outbox'],
  ['S Delete not while it waits', S, "(actionTarget.outbox === 'failed' || actionTarget.outbox === 'waiting')", "actionTarget.outbox === 'failed'"],
  ['S Delete does nothing', S, 'if (uid && key) removeFromOutbox(uid, key);', ''],
];
const SUITES = ['src/__tests__/chatPhotoSend.test.tsx', 'src/__tests__/chatPhotosPage.test.tsx'];
const run = (cwd: string, ms: number) => new Promise<{ status: number | null; err: string }>((done) => {
  const p = spawn('npx', ['jest', '--ci', '--silent', '--maxWorkers=1', ...SUITES], { cwd });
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
      const { status, err } = await run(dir, 150_000);
      fs.writeFileSync(file, was);
      const n = /Tests:\s+(\d+) failed/.exec(err);
      lines.push(status === 0 ? `SURVIVED ${name}` : `red ${n ? n[1] : 'all or stopped'} ${name}`);
    }
  }));
  process.stderr.write(`\n${lines.map((l) => `● ${l}`).join('\n')}\n`);
  expect(lines.filter((l) => !l.startsWith('red'))).toEqual([]);
}, 24 * 60_000);
