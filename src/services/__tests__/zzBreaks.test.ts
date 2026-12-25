/** Throwaway: undoes one line at a time and runs the suites of the line. Never committed. */
import { spawnSync } from 'child_process';
import * as fs from 'fs';
const L = 'src/services/messageOutbox.ts';
const P = 'src/services/chatPhotos.ts';
const M = 'src/api/messagingV2Api.ts';
const X = 'src/services/authActions.ts';
const breaks: Array<[string, string, string, string]> = [
  ['L gone files not dropped', L, '.then(() => drop(uid, gone), () => undefined)', '.then(() => undefined, () => undefined)'],
  ['L sendingKey of any account', L, '(owner === uid ? sending : null)', 'sending'],
  ['L no sweep', L, 'void sweep(uid, (name) => ready !== read || names(items).includes(name));', ''],
  ['L sweep ignores the line', L, '(name) => ready !== read || names(items).includes(name)', '() => false'],
  ['L another owner keeps old state', L, "    releaseOutbox();\n    owner = uid;", '    items = [];\n    ready = null;\n    owner = uid;'],
  ['L release keeps rerun', L, '  rerun = null;\n  sending = null;\n  stopUploads();', '  sending = null;\n  stopUploads();'],
  ['L release keeps sending', L, '  rerun = null;\n  sending = null;\n  stopUploads();', '  rerun = null;\n  stopUploads();'],
  ['L release leaves the upload', L, '  sending = null;\n  stopUploads();', '  sending = null;'],
  ['L whole photo saved as given', L, 'message.photos.map(({ name, width, height, size }) => ({ name, width, height, size }))', '[...message.photos]'],
  ['L no hold until named', L, '  hold(uid, files); // until the line names them\n', ''],
  ['L tray hold never ends', L, '  letGo(uid, files);\n  return drainOutbox(uid);', '  return drainOutbox(uid);'],
  ['L photo message without quote', L, 'body: message.body, photos, replyToId: message.replyToId', 'body: message.body, photos, replyToId: null'],
  ['L photo message at the head', L, '[...items, { key: newClientMessageId(), body: message.body, photos', '[...[] as OutboxItem[], { key: newClientMessageId(), body: message.body, photos'],
  ['L remove also on its way', L, 'if (!item || sending === key) return false;', 'if (!item) return false;'],
  ['L remove says yes for none', L, 'if (!item || sending === key) return false;', 'if (sending === key) return false;\n  if (!item) return true;'],
  ['L remove does not go on', L, 'if (item.failed && !item.refused) void drainOutbox(uid);', ''],
  ['L rerun keeps the old account', L, 'next = rerun;', 'next = { ...rerun, uid };'],
  ['L still ignores the account', L, 'const still = () => mine() && items.some', 'const still = () => items.some'],
  ['L still ignores the line', L, 'const still = () => mine() && items.some((i) => i.key === head.key);', 'const still = () => mine();'],
  ['L mine ignores the owner', L, 'owner === uid && readUserCacheSync()?.id === uid;', 'readUserCacheSync()?.id === uid;'],
  ['L mine ignores the user', L, 'const mine = () => owner === uid && readUserCacheSync()?.id === uid;', 'const mine = () => owner === uid;'],
  ['L sending not told', L, '    items = [...items];\n    listeners.forEach((l) => l(items));\n    try {', '    try {'],
  ['L same list told', L, '    items = [...items];\n    listeners.forEach((l) => l(items));\n    try {', '    listeners.forEach((l) => l(items));\n    try {'],
  ['L sending not set', L, 'sending = head.key;', ''],
  ['L sending stays after the send', L, '      sending = null;\n      commit(uid, items.filter((i) => i.key !== head.key), { type: \'sent\'', '      commit(uid, items.filter((i) => i.key !== head.key), { type: \'sent\''],
  ['L sending stays after a no', L, '      const error = toMessagingError(err);\n      sending = null;', '      const error = toMessagingError(err);'],
  ['L only the first photo', L, 'for (const photo of head.photos ?? [])', 'for (const photo of (head.photos ?? []).slice(0, 1))'],
  ['L photos not sent', L, 'card: head.card, photos, clientMessageId', 'card: head.card, clientMessageId'],
  ['L upload asks nobody', L, "uid, photo, still)", "uid, photo, () => true)"],
  ['L new key each try', L, 'photos, clientMessageId: head.key', 'photos, clientMessageId: head.photos ? newClientMessageId() : head.key'],
  ['L goes on for a gone item', L, '        if (!still()) continue;\n', ''],
  ['L pause is a failure', L, 'if (error.code === UPLOAD_PAUSED) {', "if (error.code === 'x') {"],
  ['L pause leaves failed', L, '? { ...i, failed: false } : i)));', '? { ...i, failed: true } : i)));'],
  ['L pause spins in the back', L, "          if (AppState.currentState === 'background') return; // useMessageOutboxDrain sends on return\n", ''],
  ['L pause waits in front', L, "if (AppState.currentState === 'background') return;", 'return;'],
  ['L old links kept after a no', L, "if (error.code?.startsWith('messaging.photo.')) forgetUploads(uid, names([head]));", ''],
  ['L links forgotten after any no', L, "if (error.code?.startsWith('messaging.photo.')) forgetUploads", 'forgetUploads'],
  ['L never once more', L, "if (NEW_LINKS.includes(error.code ?? '') && renewed !== head.key) {", 'if (renewed === head.key) {'],
  ['L once more without end', L, "&& renewed !== head.key) {", '&& renewed !== null + head.key) {'],
  ['L key_invalid refused', L, "'messaging.photo.key_invalid', ", ''],
  ['L key_used refused', L, "'messaging.photo.key_used', ", ''],
  ['L missing refused', L, ", 'messaging.photo.missing'", ''],
  ['L second no is final', L, "|| e.code === 'NO_COACH_ASSIGNED' || NEW_LINKS.includes(e.code ?? '')", "|| e.code === 'NO_COACH_ASSIGNED'"],
  ['P keep leaves half a file', P, "  held.delete(to);\n  await erase(to);\n  throw", '  held.delete(to);\n  throw'],
  ['P keep during sign-out', P, 'if (size && held.has(to)) return', 'if (size) return'],
  ['P keep takes an empty copy', P, 'if (size && held.has(to)) return', 'if (held.has(to)) return'],
  ['P keep makes no folder', P, '    await makeDirectoryAsync(folder(account), { intermediates: true });\n', ''],
  ['P keep does not hold', P, "  held.add(to);\n  try {", '  try {'],
  ['P one folder for all', P, 'chat-photos/${account}/', 'chat-photos/all/'],
  ['P letGo deletes nothing', P, 'if (dropped.delete(file)) void erase(file);', 'dropped.delete(file);'],
  ['P letGo deletes all', P, 'if (dropped.delete(file)) void erase(file);', 'void erase(file);'],
  ['P drop takes held files', P, 'if (held.has(file)) dropped.add(file);\n    else void erase(file);', 'void erase(file);'],
  ['P sweep takes held files', P, '!named(name) && !held.has(uri(account, name))', '!named(name)'],
  ['P wipe keeps uploads', P, "export async function wipe(account: string): Promise<void> {\n  stopUploads();", 'export async function wipe(account: string): Promise<void> {'],
  ['P wipe keeps holds', P, 'files.forEach((file) => file.startsWith(folder(account)) && files.delete(file));', 'void files;'],
  ['P wipe keeps the folder', P, '  await erase(folder(account));\n', ''],
  ['P upload again each time', P, 'if (before?.chat === chat && ', 'if (!before && '],
  ['P a key of another chat', P, 'before?.chat === chat && Math.abs', 'before && Math.abs'],
  ['P key kept too long', P, 'const KEY_KEPT_MS = 8 * 60_000;', 'const KEY_KEPT_MS = 11 * 60_000;'],
  ['P key kept too short', P, 'const KEY_KEPT_MS = 8 * 60_000;', 'const KEY_KEPT_MS = 5 * 60_000;'],
  ['P clock back', P, 'Math.abs(asked - before.asked)', '(asked - before.asked)'],
  ['P gone file is no answer', P, "if (!size) throw cannotGo('messaging.photo.gone');", 'if (!size) throw noAnswer();'],
  ['P no limit of size', P, "  if (size > MAX_BYTES) throw cannotGo('messaging.photo.too_large');\n", ''],
  ['P limit one byte up', P, 'MAX_BYTES = 10_485_760', 'MAX_BYTES = 10_485_761'],
  ['P back at the start unseen', P, "let wasBack = AppState.currentState === 'background';", 'let wasBack = false;'],
  ['P back unseen', P, "      wasBack = true;\n", ''],
  ['P count goes on in the back', P, "      wasBack = true;\n      clearTimeout(timer);", '      wasBack = true;'],
  ['P no count on return', P, "else if (state === 'active' && wasBack) count();", ''],
  ['P no count', P, '  if (!wasBack) count();\n', ''],
  ['P count of 30 s', P, 'UPLOAD_MS = 60_000', 'UPLOAD_MS = 30_000'],
  ['P stop does not cancel', P, "      void task?.cancelAsync().catch(() => undefined);\n", ''],
  ['P upload cannot be stopped', P, '  inAir.add(stop);\n', ''],
  ['P put from a gone file', P, '!(await sizeOf(file)) || over || !still()', 'over || !still()'],
  ['P put after the stop', P, '!(await sizeOf(file)) || over || !still()', '!(await sizeOf(file)) || !still()'],
  ['P put for another account', P, '!(await sizeOf(file)) || over || !still()', '!(await sizeOf(file)) || over'],
  ['P any status is good', P, '!answer || answer.status < 200 || answer.status > 299 || !still()', '!answer || !still()'],
  ['P nobody asked after the put', P, 'answer.status > 299 || !still()) throw', 'answer.status > 299) throw'],
  ['P the link time is the put time', P, 'up.set(file, { chat, key: link.key, asked });', 'up.set(file, { chat, key: link.key, asked: Date.now() });'],
  ['P unreadable link is taken', P, "if (error.kind === 'http') throw error;", "if (error.kind !== 'network') throw error;"],
  ['P a no of the link is no answer', P, "if (error.kind === 'http') throw error;", ''],
  ['P listener left', P, '    app.remove();\n', ''],
  ['P timer left', P, "    clearTimeout(timer);\n    app.remove();", '    app.remove();'],
  ['M 15 s for photos', M, 'PHOTO_SEND_TIMEOUT_MS = 30_000', 'PHOTO_SEND_TIMEOUT_MS = 15_000'],
  ['M 30 s for texts', M, 'payload.photos ? PHOTO_SEND_TIMEOUT_MS : MESSAGING_V2_TIMEOUT_MS', 'PHOTO_SEND_TIMEOUT_MS'],
  ['M empty words sent', M, '((payload.body || !payload.photos) && { body: payload.body })', '{ body: payload.body }'],
  ['X the folder stays', X, 'signingOutUserId ? wipeChatPhotos(signingOutUserId) : undefined', 'undefined'],
];
it('every break is seen', () => {
  const lines: string[] = [];
  const whole = spawnSync('npx', ['jest', '--ci', '--silent', 'src/services/__tests__/chatPhotoLine.test.ts'], { encoding: 'utf8', timeout: 180_000 });
  process.stderr.write(`\n● WHOLE ${whole.status}\n${whole.status ? whole.stderr.split('\n').filter((l) => /●|Expected|Received|^\s+[-+] /.test(l)).slice(0, 60).map((l) => `● ${l}`).join('\n') : ''}\n`);
  if (whole.status !== 0) throw new Error('not green before a break');
  for (const [name, file, from, to] of breaks) {
    const was = fs.readFileSync(file, 'utf8');
    if (was.split(from).length !== 2) { lines.push(`NOT ONCE ${name}`); continue; }
    fs.writeFileSync(file, was.replace(from, () => to));
    const run = spawnSync('npx', ['jest', '--ci', '--silent', 'src/services/__tests__/chatPhotoLine.test.ts'], { encoding: 'utf8', timeout: 45_000 });
    fs.writeFileSync(file, was);
    const n = /Tests:\s+(\d+) failed/.exec(run.stderr ?? '');
    lines.push(run.status === 0 ? `SURVIVED ${name}` : `red ${n ? n[1] : 'all or stopped'} ${name}`);
  }
  process.stderr.write(`\n${lines.map((l) => `● ${l}`).join('\n')}\n`);
  expect(lines.filter((l) => !l.startsWith('red'))).toEqual([]);
}, 24 * 60_000);
