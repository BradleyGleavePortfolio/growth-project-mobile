// Sent through the lane only, never committed: undoes each part of the change once and runs the tests that hold it.
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
const at = (f: string) => path.resolve(__dirname, '../..', f);
const [BUBBLE, PAGE, NAV, LINK] = ['src/components/messaging/__tests__/checkInButton.test.tsx', 'src/__tests__/checkInButtonPage.test.tsx', 'src/navigation/__tests__/backToOrigin.test.tsx', 'src/navigation/__tests__/incomingLinks.test.ts'];
const [V2, OLD, B, SCREEN, CLIENT, COMMUNITY, INCOMING, COACH] = ['src/components/messaging/threadV2.ts', 'src/components/messaging/MessageBubble.tsx', 'src/components/messaging/StyleBThread.tsx', 'src/screens/client/MessagesScreen.tsx', 'src/navigation/ClientNavigator.tsx', 'src/navigation/CommunityNavigator.tsx', 'src/navigation/incomingLinks.ts', 'src/screens/coach/ClientMessagesScreen.tsx'];
type Break = [name: string, tests: string[], edits: [file: string, from: string, to: string][]];
const GATE = 'message.checkIn && !message.deleted && onCheckIn ? () => onCheckIn(message) : undefined';
const BREAKS: Break[] = [
  ['1 the card read behind shareSendV1', [BUBBLE, PAGE], [[V2, 'checkIn: readCheckIn(r.card),', 'checkIn: featureFlags.shareSendV1 ? readCheckIn(r.card) : undefined,']]],
  ['2a drawn without an action from the page, Style B', [BUBBLE, PAGE], [[B, GATE, 'message.checkIn && !message.deleted ? () => onCheckIn?.(message) : undefined']]],
  ['2b drawn without an action from the page, the older bubble', [BUBBLE], [[OLD, GATE, 'message.checkIn && !message.deleted ? () => onCheckIn?.(message) : undefined']]],
  ['3a on a deleted message, Style B', [BUBBLE, PAGE], [[B, GATE, 'message.checkIn && onCheckIn ? () => onCheckIn(message) : undefined']]],
  ['3b on a deleted message, the older bubble', [BUBBLE, PAGE], [[OLD, GATE, 'message.checkIn && onCheckIn ? () => onCheckIn(message) : undefined']]],
  ['4 initialTab left out', [PAGE], [[SCREEN, "{ initialTab: 'checkin', ...(m.checkIn?.ref ? { ask: m.id } : {}) }", '{ ...(m.checkIn?.ref ? { ask: m.id } : {}) }']]],
  ['5a ask handed along without ref_id', [PAGE], [[SCREEN, '...(m.checkIn?.ref ? { ask: m.id } : {})', 'ask: m.id']]],
  ['5b ask never handed along', [PAGE], [[SCREEN, ", ...(m.checkIn?.ref ? { ask: m.id } : {}) }", ' }']]],
  ['6a the button inside the part that is one button, Style B', [BUBBLE], [
    [B, '<CheckInGround color={c.theirs} inset={16} marked={marked} onCheckIn={checkIn}>{bubble}</CheckInGround>', 'bubble'],
    [B, "<Text style={[s.body, { color: text }]}>{message.body}</Text>}\n", "<Text style={[s.body, { color: text }]}>{message.body}</Text>}\n      {checkIn ? <CheckInGround color={c.theirs} inset={0} marked={marked} onCheckIn={checkIn}>{null}</CheckInGround> : null}\n"]]],
  ['6b the button inside the part that is one button, the older bubble', [BUBBLE], [
    [OLD, '      <CheckInGround color={colors.background} inset={14} marked={marked} onCheckIn={checkIn}>\n', ''],
    [OLD, '      </Pressable>\n      </CheckInGround>\n', '      <CheckInGround color={colors.background} inset={0} marked={marked} onCheckIn={checkIn}>{null}</CheckInGround>\n      </Pressable>\n']]],
  ['7 the kept chat forgets it', [PAGE], [[SCREEN, 'JSON.stringify(forNextStart(rows))', 'JSON.stringify(forNextStart(rows).map((m) => ({ ...m, v2: m.v2 && { ...m.v2, checkIn: undefined } })))']]],
  ['8 the link without the form', [LINK], [[INCOMING, ", { initialTab: 'checkin' })", ')']]],
  ['9a no page Habits over Train', [NAV], [[CLIENT, '      <WorkoutStackNav.Screen name="Habits" options={backOnlyHeader()}>{habitsPage()}</WorkoutStackNav.Screen>\n', '']]],
  ['9b no page Habits over Calendar', [NAV], [[CLIENT, '      <CalendarStackNav.Screen name="Habits" options={backOnlyHeader()}>{habitsPage()}</CalendarStackNav.Screen>\n', '']]],
  ['9c no page Habits over Community', [NAV], [[COMMUNITY, '<CommunityStack.Screen name="Habits"', '<CommunityStack.Screen name="CommunityHabits"']]],
  ['9d another bar over Community', [NAV], [[COMMUNITY, 'options={HABITS_BAR}', 'options={{ headerShown: true }}']]],
  ['10 the coach\'s page hands an action over', [PAGE], [[COACH, '                onRetry={NO_RETRY}\n', '                onRetry={NO_RETRY}\n                onCheckIn={NO_RETRY}\n']]],
  ['11 the room for Roman\'s mark under the words, not under the button', [BUBBLE], [[B, 'marked && !checkIn && romanMarkedBubble', 'marked && romanMarkedBubble'], [OLD, "marked && romanMarkedBubble]}>\n      {children}", "]}>\n      {children}"]]],
  ['12 the button as wide as the ground', [BUBBLE], [[OLD, '[ground.button, { marginHorizontal: inset }]', 'ground.button']]],
  ['13 the button lower than 44', [BUBBLE], [[OLD, 'button: { minHeight: layout.touchMin, marginTop: 4 }', 'button: { minHeight: 36, marginTop: 4 }']]],
];
jest.setTimeout(1_300_000);
it('each part undone once', () => {
  const said: string[] = [];
  for (const [name, tests, edits] of BREAKS) {
    const kept = new Map(edits.map(([f]) => [f, fs.readFileSync(at(f), 'utf8')]));
    let missed = '';
    for (const [f, from, to] of edits) {
      const now = fs.readFileSync(at(f), 'utf8');
      if (now.split(from).length !== 2) { missed = `${f}: ${now.split(from).length - 1} places`; break; }
      fs.writeFileSync(at(f), now.replace(from, () => to));
    }
    let red: string[] = [];
    if (!missed) {
      const out = at(`.breaks-${process.pid}.json`);
      try { execFileSync('npx', ['jest', '--ci', '--json', `--outputFile=${out}`, ...tests], { cwd: at('.'), stdio: 'ignore', env: { ...process.env, JEST_WORKER_ID: undefined as never } }); } catch { /* red is what is asked for */ }
      const got = JSON.parse(fs.readFileSync(out, 'utf8')) as { numPassedTests: number; numFailedTests: number; testResults: { message: string; assertionResults: { status: string; fullName: string }[] }[] };
      red = got.testResults.flatMap((r) => r.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName));
      said.push(`BREAK ${name}: ${red.length} red, ${got.numPassedTests} green`, ...red.slice(0, 4).map((r) => `    ${r}`), ...(red.length ? [] : [`    NOTHING RED ${got.testResults.map((r) => r.message.slice(0, 300)).join(' ')}`]));
      fs.unlinkSync(out);
    } else said.push(`BREAK ${name}: NOT APPLIED ${missed}`);
    for (const [f, was] of kept) fs.writeFileSync(at(f), was);
  }
  process.stdout.write(`\n${said.join('\n')}\n`);
});
