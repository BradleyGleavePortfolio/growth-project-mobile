/** Undoes one part at a time and runs the suites that must turn red. Review only. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';

const BUBBLE = 'src/components/messaging/__tests__/checkInButton.test.tsx';
const PAGE = 'src/__tests__/checkInButtonPage.test.tsx';
const BACK = 'src/navigation/__tests__/backToOrigin.test.tsx';
const LINK = 'src/navigation/__tests__/incomingLinks.test.ts';
const PUSH = 'src/services/__tests__/pushRepeatTap.test.ts';
const M = 'src/components/messaging/';
const CASES: [string, string, string, string, string[]][] = [
  ['the card behind shareSendV1', `${M}threadV2.ts`, 'checkIn: readCheckIn(r.card),', 'checkIn: featureFlags.shareSendV1 ? readCheckIn(r.card) : undefined,', [BUBBLE, PAGE]],
  ['on a deleted message, Style B', `${M}StyleBThread.tsx`, 'message.checkIn && !message.deleted && onCheckIn', 'message.checkIn && onCheckIn', [BUBBLE, PAGE]],
  ['on a deleted message, older', `${M}MessageBubble.tsx`, 'message.checkIn && !message.deleted && onCheckIn', 'message.checkIn && onCheckIn', [BUBBLE, PAGE]],
  ['ask without a ref_id', 'src/screens/client/MessagesScreen.tsx', '...(m.checkIn?.ref ? { ask: m.id } : {})', 'ask: m.id', [PAGE]],
  ['initialTab left out', 'src/screens/client/MessagesScreen.tsx', "{ initialTab: 'checkin', ...(m.checkIn", '{ ...(m.checkIn', [PAGE, BACK]],
  ['the link opens the list', 'src/navigation/incomingLinks.ts', "nested('Home', 'Habits', { initialTab: 'checkin' })", "nested('Home', 'Habits')", [LINK, PUSH]],
  ['the button in the words, Style B', `${M}StyleBThread.tsx`, "{message.body}</Text>}\n    </Pressable>", "{message.body}</Text>}\n      {checkIn ? <CheckInGround color={c.theirs} inset={0} marked={false} onCheckIn={checkIn}>{null}</CheckInGround> : null}\n    </Pressable>", [BUBBLE]],
  ['no Habits over Community', 'src/navigation/CommunityNavigator.tsx', '<CommunityStack.Screen name="Habits" options={HABITS_BAR}>', '<CommunityStack.Screen name={"Habitz" as "Habits"} options={HABITS_BAR}>', [BACK]],
  ['another bar over Community', 'src/navigation/CommunityNavigator.tsx', "headerBackTitle: 'Back', headerShadowVisible: false,", "headerBackTitle: 'Back',", [BACK]],
  ['the coach page hands an action over', 'src/screens/coach/ClientMessagesScreen.tsx', 'onRetry={NO_RETRY}', 'onRetry={NO_RETRY} onCheckIn={NO_RETRY}', [PAGE]],
  ['the button 40 high', `${M}MessageBubble.tsx`, 'button: { minHeight: layout.touchMin }', 'button: { minHeight: 40 }', [BUBBLE]],
];
it.each(CASES)('undone: %s', (name, file, from, to, specs) => {
  const was = readFileSync(file, 'utf8');
  expect(was.split(from).length).toBe(2);
  let now = was.replace(from, to);
  // the button only inside the words: the ground around them gets none
  if (name.startsWith('the button in the words')) now = now.replace('marked={marked} onCheckIn={checkIn}>{bubble}', 'marked={marked} onCheckIn={undefined}>{bubble}');
  writeFileSync(file, now);
  let out = '';
  try {
    const r = spawnSync('npx', ['jest', '--ci', ...specs], { encoding: 'utf8', maxBuffer: 1 << 28 });
    out = `${r.stdout}\n${r.stderr}`;
  } finally { writeFileSync(file, was); }
  const red = [...new Set(out.split('\n').filter((l) => /^\s+● /.test(l)).map((l) => l.trim().slice(0, 170)))];
  const sum = out.split('\n').find((l) => l.startsWith('Tests:')) ?? 'no sum';
  process.stderr.write(`\nLS-BREAK ${name} | ${sum}\n${red.slice(0, 4).map((l) => `LS-RED ${l}`).join('\n')}\n`);
  expect(red.length).toBeGreaterThan(0);
}, 900_000);
