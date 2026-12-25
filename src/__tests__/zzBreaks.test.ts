/** Breaks of the builder, never committed: each one is written into the page, the page's own tests must go red, and with nothing undone they are green. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
jest.setTimeout(1200000);
const FILE = 'src/ui/empty-states/EmptyStateNoClients.tsx';
const SPECS = ['src/__tests__/inviteStripeStop.inbox.test.tsx'];
const whole = readFileSync(FILE, 'utf8');
const MARK_S = 'if (result.action === Share.sharedAction) markShared();';
const COPY = 'await Clipboard.setStringAsync(link.code);\n      markShared();';
const HOOK = 'useShareStop(navigation, pulls)';
const STOP = 'if (stopped) return <View style={styles.container} testID="empty-no-clients">{intro}</View>;';
const BREAKS: Array<[string, string, string]> = [
  ['nothing undone', '', ''],
  ['Open invite codes stands while the first read runs', 'if (!waits && !link)', 'if (!link)'],
  ['no way to Codes without a link', 'if (!waits && !link)', 'if (false as boolean)'],
  ['the stop does not hold the page', STOP, ''],
  ['Open invite codes under the stop', STOP, 'if (stopped) return <View style={styles.container} testID="empty-no-clients">{intro}<Text testID="empty-no-clients-settings-btn">Open invite codes</Text></View>;'],
  ['a pull does not ask again', HOOK, 'useShareStop(navigation)'],
];
afterAll(() => writeFileSync(FILE, whole));
it.each(BREAKS)('%s', (name, from, to) => {
  if (from) expect(whole.includes(from)).toBe(true);
  writeFileSync(FILE, from ? whole.split(from).join(to) : whole);
  const env = { ...process.env }; delete env.JEST_WORKER_ID;
  const run = spawnSync('npx', ['jest', '--ci', '--maxWorkers=3', ...SPECS], { encoding: 'utf8', env, maxBuffer: 1 << 28 });
  const out = `${run.stdout}${run.stderr}`;
  const red = [...new Set(out.split('\n').filter((l) => /^\s+● (?!Console)/.test(l)).map((l) => l.trim()))];
  const count = /Tests:.*/.exec(out)?.[0] ?? 'no count';
  process.stderr.write(`\nBREAK ${name} | ${count} | ${red.slice(0, 4).join(' || ')}\n`);
  expect(out).not.toMatch(/Test suite failed to run|worker process was terminated|heap out of memory/);
  if (from) expect(red.length).toBeGreaterThan(0); else expect([run.status, red]).toEqual([0, []]);
});
