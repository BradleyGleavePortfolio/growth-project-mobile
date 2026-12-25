/** One cure of the LO lens, never merged. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
jest.setTimeout(1400000);
const MF = 'src/utils/log/mealFoods.ts';
const was = readFileSync(MF, 'utf8');
afterEach(() => writeFileSync(MF, was));
it.each([['HEAD', '', ''], ['CURE', 'const grams = food.serving_size_grams ?? (perServing ? undefined : 100);', 'const grams = (perServing ? food.serving_size_grams || undefined : food.serving_size_grams ?? 100);']])('%s', (name, from, to) => {
  if (from) { expect(was.split(from)).toHaveLength(2); writeFileSync(MF, was.split(from).join(to)); }
  const env = { ...process.env }; delete env.JEST_WORKER_ID;
  const run = spawnSync('npx', ['jest', '--ci', 'src/utils/log/__tests__/mealFoods.typedIn.lo1241.test.ts', 'src/utils/log/__tests__/mealFoods.test.ts'], { encoding: 'utf8', env, maxBuffer: 1 << 28 });
  const out = `${run.stdout}${run.stderr}`;
  process.stderr.write(`\nBREAK ${name} | ${/Tests:.*/.exec(out)?.[0]}\n${out.split('\n').filter((l) => /^TYPED|^\s+● |^\s+[-+] +"/.test(l)).join('\n')}\n`);
});
