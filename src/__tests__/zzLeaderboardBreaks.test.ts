/** Throwaway, never committed: undoes one guard at a time and expects the page's own suite to go red. */
import * as fs from 'fs';
import { spawnSync } from 'child_process';
const PAGE = 'src/screens/client/LeaderboardScreen.tsx';
const WIRE = 'src/services/leaderboardApi.ts';
const run = () => spawnSync('npx', ['jest', 'src/__tests__/LeaderboardScreen.test.tsx', '--runInBand', '-t', 'LEADERBOARD-M'], { encoding: 'utf8', env: { ...process.env, CI: '1' } });
const CASES: Array<[string, string, string, string]> = [
  ['no second look after a lost answer', PAGE, 'if (!refused) void read();', ''],
  ['a second look for a refused name too', PAGE, 'if (!refused) void read();', 'void read();'],
  ['the second look is a full load', PAGE, 'if (!refused) void read();', 'if (!refused) void load();'],
  ['the second look may open the error page', PAGE, 'if (!refused) void read();', 'if (!refused) void load(true);'],
  ['an old failure stays', PAGE, '    setFailed(false);\n    setProblem(null);', '    setFailed(false);'],
  ['the old board stands on the way back', PAGE, 'setData((old) => (old?.viewer.is_opted_in ? null : old));', ''],
  ['a private card goes on the way back', PAGE, '(old?.viewer.is_opted_in ? null : old)', '(old ? null : old)'],
  ['every change of tab empties the board', PAGE, 'if (!inSettings.current) return;', ''],
  ['a swipe back uncovers the old board', PAGE, "navigation.addListener('transitionEnd' as 'blur', dropOld),", ''],
  ['only the swipe takes the old board, Back does not', PAGE, '        dropOld();\n', ''],
  ['the full board stays open on the way back', PAGE, '      setFull(false);\n', ''],
  ['the full board stays open after private', PAGE, 'if (answer && !answer.viewer.is_opted_in) setFull(false);', ''],
  ['the number of the server is not read', PAGE, 'data.sharing_count ?? ', ''],
  ['the header is not sent', WIRE, "'/me/leaderboard', BOARD_VIEW", "'/me/leaderboard'"],
];
jest.setTimeout(1_500_000);
it('unbroken: green', () => { expect(run().status).toBe(0); });
it.each(CASES)('%s: red', (_n, file, from, to) => {
  const was = fs.readFileSync(file, 'utf8');
  expect(was.split(from)).toHaveLength(2);
  try { fs.writeFileSync(file, was.replace(from, to)); const r = run(); expect(r.status).toBe(1); expect(r.stderr).toMatch(/Tests:\s+\d+ failed/); } finally { fs.writeFileSync(file, was); }
});
