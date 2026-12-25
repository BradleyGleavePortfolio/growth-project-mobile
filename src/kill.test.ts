/** Throwaway, lane only: each new condition of FIX-1256-1 undone once; the named cases must turn red. */
import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.join(__dirname, '..');
const TIP = 'src/components/tour/__tests__/tourTip.test.tsx', HOST = 'src/components/tour/__tests__/tourHost.test.tsx', NAV = 'src/navigation/__tests__/tourTips.nav.test.tsx';
const CARD = 'src/components/tour/TourTip.tsx', AROUND = 'src/components/tour/TourHost.tsx', WORDS = 'src/tour/tourTips.ts';
const GO = "    if (line !== null) page.current?.scrollTo({ y: 0, animated: false }); // null while the page itself is new: it is at its top\n";
const MEET = "(coached || id !== 'community') && tourTips[id]({ coached, coachFirst: YOUR_COACH }) !== null;";
const SCROLLED = 'a page that was left scrolled down';
type Break = [name: string, file: string, from: string, to: string, spec: string, only: string];
const BREAKS: Break[] = [
  ['nothing undone', CARD, GO, GO, TIP, ''],
  ['nothing undone, the host', CARD, GO, GO, HOST, ''],
  ['the page is not told', CARD, GO, '', TIP, ''],
  ['told on a visit without a tip too', CARD, GO, GO.replace('if (line !== null) ', ''), TIP, ''],
  ['told again when it is open already', CARD, "    if (!inFront || useTourStore.getState().visit === id) return;\n", "    if (inFront && line !== null) page.current?.scrollTo({ y: 0, animated: false });\n    if (!inFront || useTourStore.getState().visit === id) return;\n", TIP, ''],
  ['told when it closes', CARD, 'onPress={() => closeTip(id)}', 'onPress={() => { closeTip(id); area?.current?.scrollTo({ y: 0, animated: false }); }}', TIP, ''],
  ['with an animation', CARD, 'animated: false }); // null', 'animated: true }); // null', TIP, ''],
  ['a moment later', CARD, GO, "    if (line !== null) setTimeout(() => page.current?.scrollTo({ y: 0, animated: false }), 0);\n", TIP, ''],
  ['every tip counts as left', AROUND, ' && canMeet(id, coached)', '', HOST, ''],
  ['Community counts without a coach', WORDS, MEET, "tourTips[id]({ coached, coachFirst: YOUR_COACH }) !== null;", HOST, ''],
  ['Home counts without a sentence', WORDS, MEET, "coached || id !== 'community';", HOST, ''],
  ['a coach who comes later changes nothing', WORDS, MEET, "id !== 'community' && tourTips[id]({ coached: false, coachFirst: YOUR_COACH }) !== null;", HOST, ''],
  ['the return to the front keeps the first answer', AROUND, '  }, [userId, coached]);', '  }, [userId]);', HOST, ''],
  ['not asked when the coach comes', AROUND, '    ask();\n    const sub', '    void hydrateTour(userId);\n    const sub', HOST, ''],
  ['nothing undone, the app', CARD, GO, GO, NAV, SCROLLED],
  ['told again when it is open already, the app', CARD, "    if (!inFront || useTourStore.getState().visit === id) return;\n", "    if (inFront && line !== null) page.current?.scrollTo({ y: 0, animated: false });\n    if (!inFront || useTourStore.getState().visit === id) return;\n", NAV, SCROLLED],
  ['Train does not say what it scrolls in', 'src/screens/client/WorkoutScreen.tsx', "      scrollRef={pageArea}\n      testID=\"workout\"\n", "      testID=\"workout\"\n", NAV, SCROLLED],
  ['Train says it only once it has loaded', 'src/screens/client/WorkoutScreen.tsx', '<Screen edges={[]} scrollRef={pageArea} testID="workout"', '<Screen edges={[]} testID="workout"', NAV, SCROLLED],
  ['Food does not', 'src/screens/client/LogScreen.tsx', "        scrollRef={pageArea}\n", '', NAV, SCROLLED],
  ['Calendar does not', 'src/screens/client/calendar/CalendarWeekScreen.tsx', 'scrollRef={pageArea} testID="calendar-week"', 'testID="calendar-week"', NAV, SCROLLED],
  ['You does not', 'src/screens/client/YouScreen.tsx', 'scrollRef={pageArea} testID="you-screen"', 'testID="you-screen"', NAV, SCROLLED],
  ['Community does not', 'src/screens/community/CommunityHomeScreen.tsx', '<ScrollView ref={pageArea} ', '<ScrollView ', NAV, SCROLLED],
  ['Home does not', 'src/screens/client/home/RingsHomeScreen.tsx', "        ref={pageArea}\n", '', NAV, SCROLLED],
];

jest.setTimeout(20 * 60 * 1000);
it.each(BREAKS)('%s', (name, file, from, to, spec, only) => {
  const at = path.join(ROOT, file), whole = fs.readFileSync(at, 'utf8');
  expect(whole.split(from).length).toBe(2);
  const out = path.join(ROOT, 'kill-out.json');
  fs.rmSync(out, { force: true });
  let broken = whole.replace(from, () => to);
  if (name === 'told when it closes') {
    broken = broken.replace('<Card id={id} line={line} style={style} />', '<Card id={id} line={line} style={style} area={page} />')
      .replace('function Card({ id, line, style }: { id: TipId;', 'function Card({ id, line, style, area }: { area?: Props["page"]; id: TipId;');
  }
  let red: string[] = [], ran = 0;
  try {
    fs.writeFileSync(at, broken);
    spawnSync(process.execPath, ['node_modules/jest/bin/jest.js', '--ci', '--runInBand', '--json', `--outputFile=${out}`, spec, ...(only ? ['-t', only] : [])],
      { cwd: ROOT, stdio: 'ignore', timeout: 240000, env: { ...process.env, JEST_WORKER_ID: undefined } as NodeJS.ProcessEnv });
    const said = JSON.parse(fs.readFileSync(out, 'utf8'));
    const cases = said.testResults[0].assertionResults.filter((c: { status: string }) => c.status !== 'pending' && c.status !== 'skipped');
    ran = cases.length;
    red = cases.filter((c: { status: string }) => c.status === 'failed').map((c: { fullName: string }) => c.fullName);
    if (!ran) red = [`no case ran: ${String(said.testResults[0].message).slice(0, 400)}`];
  } finally { fs.writeFileSync(at, whole); }
  process.stdout.write(`KILL | ${name} | ${red.length} of ${ran} | ${red.join(' ;; ')}\n`);
  expect(ran).toBeGreaterThan(0);
  if (name.startsWith('nothing undone')) expect(red).toEqual([]);
  else expect(red.length).toBeGreaterThan(0);
});
