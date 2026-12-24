/** Never committed: undoes one part after the other and says which named cases turn red. */
import { spawnSync } from 'child_process';
import { existsSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
jest.setTimeout(1_400_000);
const root = join(__dirname, '..');
const list = JSON.parse(readFileSync(join(__dirname, 'mut.lane.json'), 'utf8')) as { id: string; file: string; from: string; to: string; spec: string; t?: string }[];
it.each(list.map((m) => [m.id, m] as const))('%s', (_id, m) => {
  const file = join(root, m.file);
  const before = readFileSync(file, 'utf8');
  expect([m.id, before.split(m.from).length]).toEqual([m.id, 2]);
  const out = join(root, `mut-${m.id}.json`);
  try {
    writeFileSync(file, before.replace(m.from, () => m.to));
    const { JEST_WORKER_ID: _w, NODE_ENV: _n, ...env } = process.env;
    const run = spawnSync('npx', ['jest', '--ci', '--json', `--outputFile=${out}`, ...m.spec.split(' '), ...(m.t ? ['-t', m.t] : [])], { cwd: root, env, encoding: 'utf8', timeout: 300_000, maxBuffer: 1e9 });
    const red = existsSync(out) ? (JSON.parse(readFileSync(out, 'utf8')).testResults as { message: string; assertionResults: { status: string; fullName: string }[] }[]).flatMap((r) => (r.assertionResults.length ? r.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName) : [`SUITE: ${r.message.slice(0, 200)}`])) : [`NO RESULT ${run.stderr.slice(-300)}`];
    process.stdout.write(`\nMUT ${m.id} -> ${red.length} red: ${red.slice(0, 6).join(' || ')}\n`);
    expect([m.id, red.length > 0]).toEqual([m.id, true]);
  } finally { writeFileSync(file, before); }
});
