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
  "the row is not read again",
  "if (own && mine === saves.current) put({ shown: own.displayName, score: own.combinedScore });",
  "void own; void mine;"
 ],
 [
  "two saves at once",
  "const done = line.current.then(job);",
  "const done = job();"
 ],
 [
  "the tick stays on a changed name",
  "page.saved !== null && page.saved === typed",
  "page.saved !== null"
 ],
 [
  "no score is a nought",
  "page.score === null ? null : <Text",
  "<Text"
 ],
 [
  "a failed second read takes the row away",
  "}).catch(() => undefined); // the row stays as saved",
  "}).catch(() => put({ phase: 'failed' }));"
 ],
 [
  "the switch asks for the old name",
  "saved: enabled && (name || now.current.saving) ? name : null",
  "saved: name"
 ]
] as string[][])('%s', (_name, was, broken) => {
  const text = readFileSync(P, 'utf8');
  expect(text.split(was)).toHaveLength(2);
  try { writeFileSync(P, text.replace(was, () => broken)); expect(run()).toMatch(/[1-9]\d* failed/); } finally { writeFileSync(P, text); }
});
