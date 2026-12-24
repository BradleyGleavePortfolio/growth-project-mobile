const { spawnSync } = require('child_process');
const fs = require('fs');
const P = 'src/screens/community/', T = P + '__tests__/';
const [C, E, L, H] = ['CommunityComposerScreen', 'CommunityEventDetailScreen', 'CommunityDmListScreen', 'CommunityThreadScreen'].map((f) => `${P}${f}.tsx`);
const [SIGHT, PAGES, LIST, REPLY] = ['communityAnswersInSight', 'communityPagesStyleC', 'COMMUNITYCM.unsent', 'sentReplyInView'].map((f) => `${T}${f}.test.tsx`);
const M = [
  ['1a the large state stands over an open field again', C, '{!open && (me.isError || gateRead.isError) ?', '{me.isError || (gateRead.isError && !open) ?', [SIGHT, PAGES], 'without a signal|no signal'],
  ['1b the quiet line under the count is not drawn', C, '{me.isError ? <View>', '{false ? <View>', [SIGHT, PAGES], 'without a signal|no signal'],
  ['1c Try again under the count asks for the chat', C, 'onPress={() => void me.refetch()}', 'onPress={() => void gateRead.refetch()}', [PAGES], 'New message with no signal'],
  ['1d the large Try again asks for the chat only', C, '(me.isError ? me.refetch() : gateRead.refetch())', 'gateRead.refetch()', [PAGES], 'New message with no signal'],
  ['1e the large Try again asks who the person is only', C, '(me.isError ? me.refetch() : gateRead.refetch())', 'me.refetch()', [PAGES], 'New message with no signal'],
  ['2a the event goes when the read again finds no signal or a fault', E, "eventQuery.isError && !(event && (kind === 'network' || kind === 'server'))", 'eventQuery.isError', [PAGES], 'one event'],
  ['2b the event stays for no signal alone', E, "(kind === 'network' || kind === 'server')", "kind === 'network'", [PAGES], 'one event'],
  ['2c the event stays when the server refuses it', E, "(event && (kind === 'network' || kind === 'server'))", 'event', [PAGES], 'one event'],
  ['3a the list goes when /community/me fails again', L, ' && (!me.data || isRefused(me.error))', '', [LIST], 'COMMUNITY-C-3-M'],
  ['3b a refusal does not close it', L, '(!me.data || isRefused(me.error))', '!me.data', [LIST], 'COMMUNITY-C-3-M'],
  ['3c a request too many closes it', L, ' && status !== 429', '', [LIST], 'COMMUNITY-C-3-M'],
  ['3d a first read that fails says nothing', L, '(!me.data || isRefused(me.error))', 'isRefused(me.error)', [LIST], 'COMMUNITY-C-3-M'],
  ['3e the part of the tab closes as before', L, '(usingOwnMe ? me.isError : (prerequisiteErrorProp ?? false)) && (!me.data || isRefused(me.error))', '(usingOwnMe ? me.isError && (!me.data || isRefused(me.error)) : (prerequisiteErrorProp ?? false))', [LIST], 'COMMUNITY-C-3-M'],
  ['4a a link that did not open is not brought into view', E, '<View ref={linkFailure} onLayout={() => showFailure(linkFailure.current)}>', '<View ref={linkFailure}>', [SIGHT], 'one event'],
  ['4b the two buttons stay a row', E, 'fontScale >= 1.6 ? styles.rsvpStack', 'fontScale >= 99 ? styles.rsvpStack', [SIGHT], 'one event'],
  ['4c they turn at 130 percent already', E, 'const row = useWindowDimensions().fontScale >= 1.6', 'const row = useWindowDimensions().fontScale >= 1.3', [SIGHT], 'one event'],
  ['4d the wait is no element for a reader', E, "          accessible\n          accessibilityRole=\"progressbar\"", "          accessibilityRole=\"progressbar\"", [PAGES], 'one event'],
  ['4e a refused answer is not said on an iPhone', E, "if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(info.message);", '', [PAGES], 'one event'],
  ['5a no sentence after a refused Withdraw', E, "        {failed}\n        <View style={row}>", "        <View style={row}>", [PAGES], 'one event'],
  ['5b no way back up to a sentence over the view', E, 'Math.min(at.top - spacing.md, Math.max(y, end - height))', 'Math.max(y, end - height)', [SIGHT], 'one event'],
  ['5c the page does not know its own scroll', E, 'onScroll={(e) => { seen.current.y = e.nativeEvent.contentOffset.y; }}', '', [SIGHT], 'one event'],
  ['5d the card of a link with no words is gone', E, '{event.description || link ? (', '{event.description ? (', [PAGES], 'one event'],
  ['5e Try again stays on while the event is read', E, 'busy={eventQuery.isRefetching} ', '', [PAGES], 'one event'],
  ['5f the field in use has no forest line', C, "inUse === which && { borderWidth: 2, padding: spacing.lg - 1, borderColor: semanticColors.accent }", 'null', [PAGES], 'New post'],
  ['5g Post published. is not said on an iPhone', C, "if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility('Post published.');", '', [PAGES], 'New post'],
  ['5h three seconds in place of the ten', H, 'const LONGEST = 10_000;', 'const LONGEST = 3_000;', [REPLY], 'and a read of the list after it'],
  ['6a the line being typed goes behind the foot', C, '          {...fieldInView}\n', '', [SIGHT], 'New message'],
];
jest.setTimeout(1_300_000);
it('each part undone alone', () => {
  const say = [];
  for (const [name, file, from, to, specs, t] of M) {
    const was = fs.readFileSync(file, 'utf8');
    if (was.split(from).length !== 2) { say.push(`MUT ${name} | NOT APPLIED ${was.split(from).length - 1}`); continue; }
    fs.writeFileSync(file, was.replace(from, () => to));
    const r = spawnSync('npx', ['jest', '--ci', ...specs, '-t', t], { encoding: 'utf8', maxBuffer: 1e9, env: { ...process.env, JEST_WORKER_ID: undefined } });
    fs.writeFileSync(file, was);
    const all = `${r.stdout}\n${r.stderr}`.replace(/\x1b\[[0-9;]*m/g, '');
    const red = [...new Set(all.split('\n').filter((l) => /^  ● /.test(l) && !/● Console/.test(l)).map((l) => l.slice(4)))];
    say.push(`MUT ${name} | ${red.length ? 'RED' : 'GREEN'} | ${(all.match(/^Tests:.*$/m) || ['no count'])[0]}`, ...red.map((x) => `MUT    red: ${x}`));
  }
  fs.writeSync(1, `${say.join('\n')}\n`);
});
