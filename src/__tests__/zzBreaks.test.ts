import { readFileSync, writeFileSync } from 'fs';
import { spawnSync } from 'child_process';
const PAGE = 'src/screens/coach/ClientMessagesScreen.tsx';
const BAR = 'src/components/messaging/ChatBar.tsx';
const PARTS = 'src/components/messaging/ThreadV2Parts.tsx';
const NEW = 'src/screens/coach/__tests__/clientMessagesStyleC.test.tsx';
const V2 = 'src/screens/coach/__tests__/ClientMessagesScreenV2.test.tsx';
const breaks: [string, string, [string, string][], string][] = [
  ['the bar in another green', BAR, [['backgroundColor: sc.surface.masthead', 'backgroundColor: sc.surface.forestBand']], NEW],
  ['the clock stays dark', BAR, [['      {CLOCK}\n', '']], NEW],
  ['square lower corners', BAR, [['borderBottomLeftRadius: radius.sheet, ', '']], NEW],
  ['the letters grow out of the ring', BAR, [[' maxFontSizeMultiplier={1}', '']], NEW],
  ['the small line is cut', BAR, [['<Text style={s.line}>', '<Text style={s.line} numberOfLines={1}>']], NEW],
  ['the name turns', BAR, [['style={s.name} numberOfLines={1}', 'style={s.name}']], NEW],
  ['the words do not shrink', BAR, [['words: { flex: 1, minWidth: 0 }', 'words: {}']], NEW],
  ['no place without a bell', BAR, [['<View style={[s.place, s.last]}>{sign}</View>', '{sign ? <View style={[s.place, s.last]}>{sign}</View> : null}']], NEW],
  ['Back stands at the margin', BAR, [['const REACH = -16', 'const REACH = 0']], NEW],
  ['Back opens the contact page', BAR, [['onPress={onBack}', 'onPress={onOpen}']], NEW],
  ['the bar asks for the clock at every drawing', BAR, [['      {CLOCK}\n', '      <ForestStatusBar />\n']], V2],
  ['a bell while it loads', PAGE, [['thread.enabled && !waiting ?', 'thread.enabled ?']], NEW],
  ['messages before the blocked list', PAGE, [['const waiting = loading || !serverHydrationComplete', 'const waiting = loading']], NEW],
  ['the bar under the clock', PAGE, [['style={[styles.chatHeader, headerTop]}', 'style={styles.chatHeader}']], NEW],
  ['all the letters of a name', PAGE, [['letters={initialsOf(clientName)}', "letters={clientName.split(' ').map((n) => n[0]).join('')}"]], NEW],
  ['the contact page as a coach', PAGE, [["            role: 'client',", "            role: 'coach',"]], NEW],
  ['no time', PAGE, [['groupEnd // every message keeps its time', 'groupEnd={false}']], NEW],
  ['a Read line', PAGE, [['                animateIn={false}\n', '                animateIn={false}\n                readAt={item.read_at}\n']], NEW],
  ['a Sent line', PAGE, [['                animateIn={false}\n', '                animateIn={false}\n                showSent={isCoach}\n']], NEW],
  ['no mark of Roman', PAGE, [['draftContext={isCoach ? {', 'draftContext={!isCoach ? {']], NEW],
  ['the day over every message', PAGE, [['{showDateSep && <StyleB', '{(showDateSep || true) && <StyleB']], NEW],
  ['empty before the answer', PAGE, [['!open ? null : <View style={styles.chatEmpty}>', 'closed ? null : <View style={styles.chatEmpty}>']], NEW],
  ['empty at the top', PAGE, [['chatListEmpty: { flexGrow: 1 }', 'chatListEmpty: {}']], NEW],
  ['the card is no button', PAGE, [['style={styles.errorCard} onPress={loadInitial}', 'style={styles.errorCard}']], NEW],
  ['a closed chat shows messages', PAGE, [['data={closed ? [] : visibleMessages', 'data={visibleMessages']], NEW],
  ['forest with nothing to send', PAGE, [['sendBtnDisabled: { backgroundColor: sc.disabledBg }', 'sendBtnDisabled: {}']], NEW],
  ['the box does not shrink', PAGE, [['  chatInput: {\n    flex: 1,\n    minWidth: 0,', '  chatInput: {\n    width: 218,']], NEW],
  ['the box grows on', PAGE, [['    maxHeight: 100,\n', '']], NEW],
  ['Load older is low', PAGE, [['loadOlder: { minHeight: layout.touchMin,', 'loadOlder: {']], NEW],
  ['the bar outside the keyboard view', PAGE, [
    ['    <KeyboardAvoidingView\n      style={styles.container}\n      keyboardVerticalOffset={keyboardOffset}\n    >\n      <ChatBar', '    <View style={styles.container}>\n      <ChatBar'],
    ['      />\n\n      {waiting ?', '      />\n      <View style={{ flex: 1 }}><KeyboardAvoidingView style={styles.container} keyboardVerticalOffset={keyboardOffset}>\n      {waiting ?'],
    ['    </KeyboardAvoidingView>\n', '    </KeyboardAvoidingView></View></View>\n']], NEW],
  ['the bell keeps its dark ink', PARTS, [['color ?? colors.textPrimary', 'colors.textPrimary']], NEW],
  ['a light bell for the client', PARTS, [['color ?? colors.textPrimary', 'color ?? colors.textOnPrimary']], NEW],
];
it('nothing broken: green', () => {
  const r = spawnSync('npx', ['jest', '--ci', '--watchman=false', NEW, V2], { encoding: 'utf8' });
  process.stderr.write(`\nWHOLE: ${r.status} ${(r.stderr.match(/^Tests:.*$/m) ?? [])[0]}\n`);
  expect(r.status).toBe(0);
}, 120000);
it.each(breaks)('BREAK %s', (name, file, changes, test) => {
  const was = readFileSync(file, 'utf8');
  try {
    let now = was;
    for (const [from, to] of changes) { expect([from, was.split(from).length]).toEqual([from, 2]); now = now.replace(from, () => to); }
    writeFileSync(file, now);
    const r = spawnSync('npx', ['jest', '--ci', '--watchman=false', test], { encoding: 'utf8' });
    const red = [...new Set((r.stderr + r.stdout).split('\n').filter((l) => /^\s+● /.test(l) && !/● Console/.test(l)).map((l) => l.trim()))];
    process.stderr.write(`\nBROKE ${name}: ${red.length} red: ${red.slice(0, 3).map((l) => l.slice(0, 150)).join(' | ')}\n`);
    expect(red.length).toBeGreaterThan(0);
  } finally { writeFileSync(file, was); }
}, 120000);
