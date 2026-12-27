// Throwaway, never committed: each guard undone alone must turn a test red.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
const FILES = ['src/__tests__/LeaderboardScreen.test.tsx', 'src/__tests__/leaderboardNameRejected.test.tsx', 'src/__tests__/leaderboardRedo.test.tsx'];
const run = () => {
  const env = { ...process.env }; delete env.JEST_WORKER_ID;
  const r = spawnSync('npx', ['jest', ...FILES, '--runInBand', '--forceExit'], { env, encoding: 'utf8', timeout: 400000 });
  return /Tests:.*/.exec(r.stdout + r.stderr)?.[0] ?? 'NO RESULT';
};
jest.setTimeout(450000);
it('unbroken: all green', () => { const t = run(); expect(t).toMatch(/passed/); expect(t).not.toMatch(/failed/); });
it.each([
 [
  "private person sees the rows",
  "src/screens/client/LeaderboardScreen.tsx",
  "const rows = !shares || alone ? []",
  "const rows = alone ? []"
 ],
 [
  "the own row counts among those who share",
  "src/screens/client/LeaderboardScreen.tsx",
  "count={board.filter((e) => !e.isRequester).length}",
  "count={board.length}"
 ],
 [
  "a blocked person stays",
  "src/screens/client/LeaderboardScreen.tsx",
  "  if (!gone.length) return entries;",
  "  return entries;"
 ],
 [
  "places are not counted again",
  "src/screens/client/LeaderboardScreen.tsx",
  "rank: e.rank - gone.filter((g) => g.combinedScore > e.combinedScore).length",
  "rank: e.rank"
 ],
 [
  "the board does not wait for the block list",
  "src/screens/client/LeaderboardScreen.tsx",
  " || !blockList.serverHydrationComplete",
  ""
 ],
 [
  "the rows beside start at the own one",
  "src/screens/client/LeaderboardScreen.tsx",
  "Math.max(at - 1, 0)",
  "Math.max(at, 0)"
 ],
 [
  "a late answer wins",
  "src/screens/client/LeaderboardScreen.tsx",
  "    if (mine !== asked.current) return;",
  "    if (false) return;"
 ],
 [
  "the own row decides who shares",
  "src/screens/client/LeaderboardScreen.tsx",
  "const shares = data.viewer.is_opted_in;",
  "const shares = board.some((e) => e.isRequester);"
 ],
 [
  "a font the app does not load",
  "src/components/community/leaderboard/BoardParts.tsx",
  "fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 21",
  "fontFamily: 'Inter-SemiBold', fontSize: 16, lineHeight: 21"
 ],
 [
  "sharing sends a name of its own",
  "src/screens/client/LeaderboardScreen.tsx",
  "setLeaderboardOptIn({ enabled: true })",
  "setLeaderboardOptIn({ enabled: true, displayName: nameOthersSee(client) })"
 ],
 [
  "the own row offers Block",
  "src/components/community/leaderboard/BoardParts.tsx",
  "{own || !onBlock ? (",
  "{!onBlock ? ("
 ],
 [
  "11th reads 11st",
  "src/components/community/leaderboard/BoardParts.tsx",
  "const teen = rank % 100 >= 11 && rank % 100 <= 13;",
  "const teen = false;"
 ],
 [
  "the link opens the page at its top",
  "src/screens/client/LeaderboardScreen.tsx",
  ", { at: 'what-counts' })",
  ")"
 ],
 [
  "a fall reads up",
  "src/components/community/leaderboard/BoardParts.tsx",
  "change > 0 ? 'up' : 'down'",
  "change ? 'up' : 'down'"
 ],
 [
  "a refused save takes the page away",
  "src/screens/client/LeaderboardScreen.tsx",
  "      setProblem(contentRejectedMessage(err) ??",
  "      setFailed(true); setProblem(contentRejectedMessage(err) ??"
 ],
 [
  "a blocked coach is named",
  "src/screens/client/LeaderboardScreen.tsx",
  "chat.known && !chat.closed && first",
  "first"
 ],
 [
  "a name held to one line",
  "src/components/community/leaderboard/BoardParts.tsx",
  "<Text style={[s.name, own ? s.strong : null]}>",
  "<Text numberOfLines={1} style={[s.name, own ? s.strong : null]}>"
 ]
] as [string, string, string, string][])('red when undone: %s', (_n, file, from, to) => {
  const old = readFileSync(file, 'utf8');
  expect(old.split(from)).toHaveLength(2);
  try { writeFileSync(file, old.replace(from, () => to)); expect(run()).toMatch(/[1-9]\d* failed/); } finally { writeFileSync(file, old); }
});
