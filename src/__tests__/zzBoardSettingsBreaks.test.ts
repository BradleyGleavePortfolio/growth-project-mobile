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
it('a tick for a blank name the switch sent', () => {
  const text = readFileSync(P, 'utf8');
  expect(text.split('saved: enabled && (name || now.current.saving) ? name : null')).toHaveLength(2);
  try { writeFileSync(P, text.replace('saved: enabled && (name || now.current.saving) ? name : null', 'saved: name')); expect(run()).toMatch(/[1-9]\d* failed/); } finally { writeFileSync(P, text); }
});
