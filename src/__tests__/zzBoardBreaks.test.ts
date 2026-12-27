// Throwaway, never committed: each guard undone alone must turn a test red.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
const FILES = ['LeaderboardSettingsScreen', 'leaderboardSettingsLostAnswer', 'boardSettingsLostAnswer', 'LeaderboardScreen', 'leaderboardWayBack', 'leaderboardNameRejected', 'leaderboardRedo'].map((f) => `src/__tests__/${f}.test.tsx`);
const run = () => {
  const env = { ...process.env }; delete env.JEST_WORKER_ID;
  const r = spawnSync('npx', ['jest', ...FILES, '--forceExit'], { env, encoding: 'utf8', timeout: 400000, maxBuffer: 1 << 28 });
  return /Tests:.*/.exec(r.stdout + r.stderr)?.[0] ?? 'NO RESULT';
};
jest.setTimeout(450000);
it('unbroken: all green', () => { const t = run(); expect(t).toMatch(/passed/); expect(t).not.toMatch(/failed/); });
it.each([
 [
  "src/screens/client/LeaderboardSettingsScreen.tsx",
  "no second look after a failure",
  "board = await getLeaderboard().catch(() => null);\n      const taken",
  "board = null;\n      const taken"
 ],
 [
  "src/screens/client/LeaderboardSettingsScreen.tsx",
  "private stands while it looks",
  "if (enabled && !now.current.shared) put({ phase: 'loading' });",
  ""
 ],
 [
  "src/screens/client/LeaderboardSettingsScreen.tsx",
  "no answer of the look reads as private",
  "end(unknown ? { phase: 'failed' } :",
  "end(unknown ? { phase: 'ready', failed, problem: { at: by, words: NOT_SAVED[by] } } :"
 ],
 [
  "src/screens/client/LeaderboardSettingsScreen.tsx",
  "any answer counts as taken",
  "const taken = board?.viewer.is_opted_in === enabled &&",
  "const taken = !!board &&"
 ],
 [
  "src/screens/client/LeaderboardSettingsScreen.tsx",
  "an old name counts as taken",
  "(by === 'switch' || ownRow(board)?.displayName === (name || usualNow.current))",
  "true"
 ],
 [
  "src/screens/client/LeaderboardSettingsScreen.tsx",
  "the look does not reach the row",
  "if (board) show(board);\n",
  ""
 ],
 [
  "src/screens/client/LeaderboardSettingsScreen.tsx",
  "the name moves the switch",
  "if (by === 'switch' || !now.current.switching) put(",
  "put("
 ],
 [
  "src/screens/client/LeaderboardSettingsScreen.tsx",
  "a name behind a failed stop is sent",
  "if (behind && !before) return false;",
  ""
 ],
 [
  "src/screens/client/LeaderboardSettingsScreen.tsx",
  "the waiting name is not kept back later",
  "const failed = enabled ? name : now.current.typed.trim();",
  "const failed = enabled ? name : now.current.failed;"
 ],
 [
  "src/screens/client/LeaderboardSettingsScreen.tsx",
  "leaving the field sends it after a failed stop",
  "(!again || now.current.problem?.at === 'switch')",
  "!again"
 ],
 [
  "src/screens/client/LeaderboardSettingsScreen.tsx",
  "typing keeps the name back",
  "failed: waits ? null : failed",
  "failed"
 ],
 [
  "src/screens/client/LeaderboardSettingsScreen.tsx",
  "typing takes the reason of the switch away",
  "problem: waits ? problem : null",
  "problem: null"
 ],
 [
  "src/screens/client/LeaderboardSettingsScreen.tsx",
  "Back does not wait for the switch",
  "page.switching || (page.shared &&",
  "(page.shared &&"
 ],
 [
  "src/screens/client/LeaderboardSettingsScreen.tsx",
  "Back is free during the look",
  "<CommunityPage {...BAR}>\n        {hold}",
  "<CommunityPage {...BAR}>"
 ],
 [
  "src/screens/client/LeaderboardSettingsScreen.tsx",
  "a second tap counts",
  "if (now.current.switching) return;",
  ""
 ],
 [
  "src/screens/client/LeaderboardSettingsScreen.tsx",
  "an older look writes over a newer name",
  "if (row && mine === saves.current)",
  "if (row)"
 ],
 [
  "src/screens/client/LeaderboardSettingsScreen.tsx",
  "the typed name goes with a new read",
  "typed: typed.trim() === before ? name : typed",
  "typed: name"
 ],
 [
  "src/screens/client/LeaderboardSettingsScreen.tsx",
  "the field stays marked in use",
  "useEffect(() => { if (page.phase !== 'ready') setInUse(false); }, [page.phase]);",
  ""
 ],
 [
  "src/screens/client/LeaderboardSettingsScreen.tsx",
  "a refused name's reason at the switch",
  "problem: { at: 'name', words: why }",
  "problem: { at: by, words: why }"
 ],
 [
  "src/screens/client/LeaderboardScreen.tsx",
  "answers land under the settings page",
  "if (mine !== asked.current || inSettings.current) return undefined;",
  "if (mine !== asked.current) return undefined;"
 ],
 [
  "src/screens/client/LeaderboardScreen.tsx",
  "an overtaken wait never ends",
  "    setLoading(false);\n    if (answer)",
  "    if (answer)"
 ],
 [
  "src/screens/client/LeaderboardScreen.tsx",
  "the error page stays over a new board",
  "{ setData(answer); setFailed(false); }",
  "setData(answer);"
 ],
 [
  "src/screens/client/LeaderboardScreen.tsx",
  "the private card stands",
  "setData(null);\n",
  "setData((old) => (old?.viewer.is_opted_in ? null : old));\n"
 ],
 [
  "src/screens/client/LeaderboardScreen.tsx",
  "no board and no answer waits for ever",
  "if (failed || (!loading && !data)) {",
  "if (failed) {"
 ],
 [
  "src/screens/client/LeaderboardScreen.tsx",
  "the way back does not wait",
  "      setLoading(true);\n      setFull(false);",
  "      setFull(false);"
 ]
] as string[][])('%s: %s', (file, _name, was, broken) => {
  const text = readFileSync(file, 'utf8');
  expect(text.split(was)).toHaveLength(2);
  try { writeFileSync(file, text.replace(was, () => broken)); expect(run()).toMatch(/[1-9]\d* failed/); } finally { writeFileSync(file, text); }
});
