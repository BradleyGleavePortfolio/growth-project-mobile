// Throwaway, never committed: each guard undone alone must turn a test red.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
const P = 'src/screens/client/LeaderboardSettingsScreen.tsx';
const FILES = ['src/__tests__/LeaderboardSettingsScreen.test.tsx', 'src/__tests__/leaderboardNameRejected.test.tsx', 'src/__tests__/leaderboardRedo.test.tsx', 'src/__tests__/clientName2.leaderboard.test.tsx'];
const run = () => {
  const env = { ...process.env }; delete env.JEST_WORKER_ID;
  const r = spawnSync('npx', ['jest', ...FILES, '--runInBand', '--forceExit'], { env, encoding: 'utf8', timeout: 400000 });
  return /Tests:.*/.exec(r.stdout + r.stderr)?.[0] ?? 'NO RESULT';
};
jest.setTimeout(450000);
it('unbroken: all green', () => { const t = run(); expect(t).toMatch(/passed/); expect(t).not.toMatch(/failed/); });
it.each([
 [
  "a private person's own score is drawn",
  "{page.shared ? (\n            <>",
  "{page.score !== null ? (\n            <>"
 ],
 [
  "the list decides who shares",
  "const shared = answer.viewer.is_opted_in;",
  "const shared = answer.entries.length > 0;"
 ],
 [
  "the row says yes before the server does",
  "put({ on, switching: true, problem: null });",
  "put({ on, shared: on, shown: usualNow.current, switching: true, problem: null });"
 ],
 [
  "a refused switch stays where it was put",
  "on: now.current.shared, failed:",
  "failed:"
 ],
 [
  "the row is not read again",
  "if (own && mine === saves.current) put({ shown: own.displayName, score: own.combinedScore });",
  "void own; void mine;"
 ],
 [
  "Member stands in the field",
  "shown === MEMBER || shown === usualNow.current ? '' : shown",
  "shown === usualNow.current ? '' : shown"
 ],
 [
  "the usual name stands in the field",
  "shown === MEMBER || shown === usualNow.current ? '' : shown",
  "shown === MEMBER ? '' : shown"
 ],
 [
  "Member is the field's hint",
  "placeholder={usual === MEMBER ? undefined : usual}",
  "placeholder={usual}"
 ],
 [
  "leaving the field saves nothing",
  "onBlur={() => { setInUse(false); void saveName(true); }}",
  "onBlur={() => { setInUse(false); }}"
 ],
 [
  "a name turns on what the switch turned off",
  "if (!now.current.shared || !now.current.on || name === now.current.name) return true;",
  "if (name === now.current.name) return true;"
 ],
 [
  "two saves at once",
  "const done = line.current.then(job);",
  "const done = job();"
 ],
 [
  "Back does not wait",
  "{page.shared && typed !== page.name && typed !== page.failed ? <HoldBack",
  "{false ? <HoldBack"
 ],
 [
  "a refused name shuts the way back",
  "typed !== page.name && typed !== page.failed ? <HoldBack",
  "typed !== page.name ? <HoldBack"
 ],
 [
  "Back goes although the name was refused",
  "if (saved && waiting.current) navigation",
  "if (waiting.current) navigation"
 ],
 [
  "a second Back waits as well",
  "if (!first) return navigation.dispatch(data.action);",
  "if (!first) return undefined;"
 ],
 [
  "a late answer goes back once more",
  "if (saved && waiting.current) navigation",
  "if (saved) navigation"
 ],
 [
  "another page in front saves nothing",
  "() => { void saveName(false); }), [navigation",
  "() => {}), [navigation"
 ],
 [
  "the keyboard's own key leaves the field in use",
  "() => field.current?.blur()",
  "() => {}"
 ],
 [
  "a refused name is shown as the board's",
  "failed: enabled ? name : now.current.failed,",
  "failed: enabled ? name : now.current.failed, shown: name,"
 ],
 [
  "the server's reason is lost",
  "problem: why ? { at: 'name', words: why } : otherwise",
  "problem: otherwise"
 ],
 [
  "the tick stays on a changed name",
  "page.saved !== null && page.saved === typed",
  "page.saved !== null"
 ],
 [
  "a percent number moves",
  "checkIns: 30, workouts: 25",
  "checkIns: 35, workouts: 25"
 ],
 [
  "a closed chat names the coach",
  "chat.known && !chat.closed && coachName",
  "coachName"
 ],
 [
  "what-counts leaves the reader at the top",
  "AccessibilityInfo.sendAccessibilityEvent(counts.current, 'focus');",
  "void 0;"
 ],
 [
  "a failed read draws the page as private",
  "if (!answer) return put({ phase: 'failed' });",
  "if (!answer) return put({ phase: 'ready' });"
 ],
 [
  "a font the app does not load",
  "small: { fontFamily: 'Inter_400Regular'",
  "small: { fontFamily: 'Inter-Regular'"
 ],
 [
  "a name held to one line",
  "<Text style={s.strong}>{page.shown}</Text>",
  "<Text numberOfLines={1} style={s.strong}>{page.shown}</Text>"
 ],
 [
  "the row is no switch for a finger",
  "onPress={() => turn(!page.on)} ",
  ""
 ],
 [
  "the reason is not said aloud",
  "useSpoken(page.problem?.words ?? null);",
  ""
 ]
] as string[][])('%s', (_name, was, broken) => {
  const text = readFileSync(P, 'utf8');
  expect(text.split(was)).toHaveLength(2);
  try { writeFileSync(P, text.replace(was, () => broken)); expect(run()).toMatch(/[1-9]\d* failed/); } finally { writeFileSync(P, text); }
});
