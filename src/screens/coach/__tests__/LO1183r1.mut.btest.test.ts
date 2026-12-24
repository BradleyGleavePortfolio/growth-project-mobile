/** LO lens, round 1 on #1183: one line undone at a time, and which named files notice. Only for a throwaway lane. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';

jest.setTimeout(22 * 60000);
const P = 'src/screens/coach/payments/';
const T = 'src/screens/coach/__tests__/';
const U = 'src/__tests__/';
const parts = `${T}coachPackagePartsStyleC.test.tsx`;
const adds = [`${U}packageContentAdd.test.tsx`, `${U}packageContentAdd.brokenChain.test.tsx`, `${U}packageContentAdd.emptyDayPlan.test.tsx`, `${U}packageContentAdd.lateUpload.test.tsx`];
const list = [`${T}packagesListNotLoaded.test.tsx`, `${T}coachPackagesStyleC.test.tsx`];
const page = `${P}CoachPackageContentsScreen.tsx`;
const run = (files: string[], only?: string) => {
  const env = { ...process.env, FORCE_COLOR: '0' } as Record<string, string | undefined>;
  delete env.JEST_WORKER_ID;
  const r = spawnSync('npx', ['jest', '--ci', '--silent', ...files, ...(only ? ['-t', only] : [])], { env: env as NodeJS.ProcessEnv, encoding: 'utf8', maxBuffer: 1 << 27 });
  const out = `${r.stdout}${r.stderr}`;
  return { red: [...new Set(out.split('\n').filter((l) => /^\s+● (?!Console)/.test(l)).map((l) => l.trim().slice(2)))], tail: (out.match(/^Tests:.*$/m) ?? ['NO RESULT ' + out.slice(-400)])[0] };
};
const MUTANTS: [string, string, string, string, string[]][] = [];

test('the head, my attacks, each line undone, and the cure for a held finger', () => {
  const said: string[] = [];
  const head = run([`${T}LO1183r1.attack.btest.test.tsx`]);
  said.push(`HEAD attacks: ${head.tail}`, ...head.red.map((r) => `   red: ${r}`));
  for (const [name, file, from, to, specs] of MUTANTS) {
    const was = readFileSync(file, 'utf8');
    if (was.split(from).length !== 2) { said.push(`NOT APPLIED ${name}: ${was.split(from).length - 1} places`); continue; }
    try {
      writeFileSync(file, was.replace(from, () => to));
      const r = run(specs);
      said.push(`${/NO RESULT/.test(r.tail) ? 'NO RESULT' : r.red.length ? 'CAUGHT' : 'LIVED'} ${name}: ${r.tail}`, ...r.red.slice(0, 2).map((x) => `   red: ${x.slice(0, 170)}`));
    } finally { writeFileSync(file, was); }
  }
  // The cure: a press is judged by the moment the finger comes down.
  const file = `${P}contents/PushConfirmModal.tsx`;
  const was = readFileSync(file, 'utf8');
  try {
    writeFileSync(file, was
      .replace('const takesTaps = useRef(false);', 'const takesTaps = useRef(false);\n  const early = useRef(false);')
      .replace('if (!takesTaps.current) return;', 'if (!takesTaps.current || early.current) {\n      early.current = false;\n      return;\n    }')
      .replace('onPress={handleConfirm}', 'onPressIn={() => { early.current = !takesTaps.current; }}\n            onPress={handleConfirm}'));
    const r = run([`${T}LO1183r1.attack.btest.test.tsx`, parts, `${U}PushConfirmModal.test.tsx`]);
    said.push(`CURE: ${r.tail}`, ...r.red.map((x) => `   red: ${x}`));
  } finally { writeFileSync(file, was); }
  // eslint-disable-next-line no-console
  console.log(said.map((l) => `LO> ${l}`).join('\n'));
});
