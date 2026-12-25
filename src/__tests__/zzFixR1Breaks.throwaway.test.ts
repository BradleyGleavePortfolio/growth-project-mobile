/** FIX-WALK-MENDS-M-1, a proof run only, never committed: one break for each line of the repair, and the trap of the order. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
jest.setTimeout(900000);
const FILE = 'src/screens/client/active-workout/styles.ts';
const OWN = "previousOwnLine: { flexBasis: '100%', alignItems: 'flex-start' }";
const BIN = "previousBesideBin: { flexGrow: 1, flexShrink: 1, alignItems: 'flex-start' }";
const BREAKS: [string, string, string, RegExp, RegExp | null][] = [
  ['point 1, the word out of previousOwnLine', OWN, "previousOwnLine: { flexBasis: '100%' }", /a later set .* › a finger on the empty rest/, /numbers open/],
  ['point 2, the word out of previousBesideBin', BIN, 'previousBesideBin: { flexGrow: 1, flexShrink: 1 }', /numbers open, .* › a finger on the empty rest/, /a later set|timed exercise/],
  ['the trap, the line no line of its own', OWN, "previousOwnLine: { alignItems: 'flex-start' }", /keep a line of their own/, null],
];
it.each(BREAKS)('%s: a named case turns red', (name, from, to, wanted, other) => {
  const src = readFileSync(FILE, 'utf8');
  expect(src.split(from).length).toBe(2);
  writeFileSync(FILE, src.replace(from, () => to));
  let out = '';
  try {
    const r = spawnSync('npx', ['jest', '--ci', '--runTestsByPath', 'src/__tests__/walkMendsM.previousTapArea.test.tsx'], { encoding: 'utf8', env: { ...process.env, CI: 'true' }, maxBuffer: 1 << 28 });
    out = `${r.stdout}\n${r.stderr}`.replace(/\u001b\[[0-9;]*m/g, '');
  } finally { writeFileSync(FILE, src); }
  const red = [...new Set([...out.matchAll(/^\s+● (.+ › .+)$/gm)].map((m) => m[1]))];
  console.log([`FIXBRK ${name}: ${/Tests:.*/.exec(out)?.[0] ?? 'no result'}`, ...red].join('\nFIXBRK   '));
  expect(red.some((l) => wanted.test(l))).toBe(true);
  if (other) expect(red.filter((l) => other.test(l))).toEqual([]);
});
