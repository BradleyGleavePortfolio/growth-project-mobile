// Throwaway, never committed: each guard undone alone must turn a test red.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
const FILES = ['src/__tests__/LeaderboardScreen.test.tsx', 'src/__tests__/reportAnyM.hold.test.tsx', 'src/components/community/__tests__/sharedLook985.test.tsx'];
const run = () => {
  const env = { ...process.env }; delete env.JEST_WORKER_ID;
  const r = spawnSync('npx', ['jest', ...FILES, '--runInBand', '--forceExit'], { env, encoding: 'utf8', timeout: 400000 });
  return /Tests:.*/.exec(r.stdout + r.stderr)?.[0] ?? 'NO RESULT';
};
jest.setTimeout(450000);
it('unbroken: all green', () => { const t = run(); expect(t).toMatch(/passed/); expect(t).not.toMatch(/failed/); });
it.each([
 [
  "the own row offers Block",
  "src/components/community/leaderboard/BoardParts.tsx",
  "{own || !hold ? (",
  "{!hold ? ("
 ],
 [
  "a hold opens the whole sheet, Report too",
  "src/screens/client/LeaderboardScreen.tsx",
  "holds.hold(item.userId, 'block')",
  "holds.hold(item.userId)"
 ],
 [
  "the shared hold takes no word where to go",
  "src/components/community/SafetyHold.tsx",
  "to === 'block' ? menu?.block() : menu?.open()",
  "menu?.open()"
 ],
 [
  "every hold blocks at once",
  "src/components/community/SafetyHold.tsx",
  "to === 'block' ? menu?.block() : menu?.open()",
  "menu?.block()"
 ],
 [
  "every page gets the bar of a chat",
  "src/components/community/CommunityPage.tsx",
  "voiceB={!!(subtitle || trailing)}",
  "voiceB"
 ],
 [
  "the screen reader has no way to block",
  "src/components/community/leaderboard/BoardParts.tsx",
  "if (e.nativeEvent.actionName === 'block') hold.onLongPress();",
  ""
 ],
 [
  "no own row invents a place",
  "src/screens/client/LeaderboardScreen.tsx",
  "{own ? <PlaceCard rank={own.rank} count={board.length} score={own.combinedScore} change={own.weekDelta} />",
  "{board.length > 1 ? <PlaceCard rank={own?.rank ?? 1} count={board.length} score={own?.combinedScore ?? 0} change={null} />"
 ]
] as [string, string, string, string][])('red when undone: %s', (_n, file, from, to) => {
  const old = readFileSync(file, 'utf8');
  expect(old.split(from)).toHaveLength(2);
  try { writeFileSync(file, old.replace(from, () => to)); expect(run()).toMatch(/[1-9]\d* failed/); } finally { writeFileSync(file, old); }
});
