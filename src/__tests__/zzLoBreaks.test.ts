// LO, lane only: my own breaks of the change, each with the tests that should hold it.
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
const at = (f: string) => path.resolve(__dirname, '../..', f);
const [BUBBLE, PAGE, NAV, LINK] = ['src/components/messaging/__tests__/checkInButton.test.tsx', 'src/__tests__/checkInButtonPage.test.tsx', 'src/navigation/__tests__/backToOrigin.test.tsx', 'src/navigation/__tests__/incomingLinks.test.ts'];
const [V2, OLD, B, SCREEN, CLIENT, COMMUNITY, INCOMING] = ['src/components/messaging/threadV2.ts', 'src/components/messaging/MessageBubble.tsx', 'src/components/messaging/StyleBThread.tsx', 'src/screens/client/MessagesScreen.tsx', 'src/navigation/ClientNavigator.tsx', 'src/navigation/CommunityNavigator.tsx', 'src/navigation/incomingLinks.ts'];
const BREAKS: [string, string[], [string, string, string][]][] = [
  ['A the card only behind shareSendV1', [BUBBLE, PAGE], [[V2, 'checkIn: readCheckIn(r.card),', 'checkIn: featureFlags.shareSendV1 ? readCheckIn(r.card) : undefined,']]],
  ['B initialTab left out', [PAGE, NAV], [[SCREEN, "{ initialTab: 'checkin', ...", '{ ...']]],
  ['C ask is the piece and not the message', [PAGE, NAV], [[SCREEN, '{ ask: m.id }', '{ ask: m.checkIn.ref }']]],
  ['D the ground is one stop for VoiceOver', [BUBBLE, PAGE], [[OLD, '<View style={[ground.box,', '<View accessible style={[ground.box,']]],
  ['E deleted keeps the button, Style B', [BUBBLE, PAGE], [[B, 'message.checkIn && !message.deleted && onCheckIn', 'message.checkIn && onCheckIn']]],
  ['F the long press on a check-in is lost, Style B', [BUBBLE, PAGE], [[B, "      onLongPress={longPress}\n      delayLongPress={350}\n      accessibilityRole=\"button\"\n      accessibilityLabel={message.deleted", "      onLongPress={checkIn ? undefined : longPress}\n      delayLongPress={350}\n      accessibilityRole=\"button\"\n      accessibilityLabel={message.deleted"]]],
  ['G Train sends the button to Home', [NAV], [[CLIENT, '      <WorkoutStackNav.Screen name="Habits" options={backOnlyHeader()}>{habitsPage()}</WorkoutStackNav.Screen>\n', '']]],
  ['H the lock of Community forgets clients without a plan', [NAV], [[COMMUNITY, 'withProtectedScreen(HabitsScreen, { openToCoachless: true })', 'withProtectedScreen(HabitsScreen)']]],
  ['I the link opens the list', [LINK], [[INCOMING, ", { initialTab: 'checkin' })", ')']]],
  ['J a card of any type is a check-in', [BUBBLE, PAGE], [[V2, "c?.card_type === 'check_in' ?", 'c?.card_type ?']]],
  ['K the page forgets the older bubble', [PAGE], [[SCREEN, '                onCheckIn={openCheckIn}\n              />\n            </View>\n          );\n        }}', '              />\n            </View>\n          );\n        }}']]],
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
    if (missed) said.push(`BREAK ${name}: NOT APPLIED ${missed}`);
    else {
      const out = at(`.lo-breaks-${process.pid}.json`);
      try { execFileSync('npx', ['jest', '--ci', '--json', `--outputFile=${out}`, ...tests], { cwd: at('.'), stdio: 'ignore', env: { ...process.env, JEST_WORKER_ID: undefined as never } }); } catch { /* red is what is asked for */ }
      const got = JSON.parse(fs.readFileSync(out, 'utf8')) as { numPassedTests: number; testResults: { message: string; assertionResults: { status: string; fullName: string }[] }[] };
      const red = got.testResults.flatMap((r) => r.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName));
      said.push(`BREAK ${name}: ${red.length} red, ${got.numPassedTests} green`, ...red.slice(0, 3).map((r) => `    ${r}`), ...(red.length ? [] : [`    NOTHING RED ${got.testResults.map((r) => r.message.slice(0, 200)).join(' ')}`]));
      fs.unlinkSync(out);
    }
    for (const [f, was] of kept) fs.writeFileSync(at(f), was);
  }
  process.stdout.write(`\n${said.join('\n')}\n`);
  expect(said.filter((s) => /NOT APPLIED/.test(s))).toEqual([]);
});
