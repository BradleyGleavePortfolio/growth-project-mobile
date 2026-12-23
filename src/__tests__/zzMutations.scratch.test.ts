/** Scratch, never committed: undoes one part at a time and names the cases that go red. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync, writeSync } from 'fs';
const P = 'src/screens/coach/payments/', C = 'src/screens/coach/__tests__/', U = 'src/__tests__/';
const page = `${P}CoachPackageContentsScreen.tsx`, last = `${P}contents/PushConfirmModal.tsx`, form = `${P}contents/ContentAttachForm.tsx`, day = `${P}contents/useToday.ts`, edit = `${P}CoachPackageEditScreen.tsx`, people = `${P}CoachPackageSubscribersScreen.tsx`, lists = 'src/screens/coach/programs/ProgramAssetPicker.tsx', shown = 'src/screens/client/packageDetail/PackageDetailSurface.tsx';
const parts = `${C}coachPackagePartsStyleC.test.tsx`, phone = `${C}coachPackagesOnPhone.test.tsx`, add = `${U}packageContentAdd.test.tsx`, screen = `${U}CoachPackageContentsScreen.test.tsx`, lock = `${U}CoachPackageEditScreen.lockPreview.test.tsx`;
const note = /        \{pricingLocked \? \([\s\S]*?\) : null\}\n/;
type M = [name: string, file: string, from: string | RegExp, to: string | ((s: string) => string), tests: string, only?: string];
const ALL: M[] = [
  ['row: a long day does not turn inside its room', page, 'rowWhen: { flexShrink: 1 }', 'rowWhen: {}', parts, 'the dot stands'],
  ['row: the dot is not cut off', page, "rowMetaEdge: { overflow: 'hidden' }", 'rowMetaEdge: {}', parts, 'the dot stands'],
];
const jest_ = (tests: string, only?: string) => {
  const env = { ...process.env }; delete env.JEST_WORKER_ID; delete env.NODE_ENV;
  const r = spawnSync('npx', ['jest', '--ci', '--json', '--silent', '--maxWorkers=3', ...tests.split(' '), ...(only ? ['-t', only] : [])], { encoding: 'utf8', env, maxBuffer: 1 << 28 });
  const j = JSON.parse(r.stdout.slice(r.stdout.indexOf('{"')));
  return { red: j.testResults.flatMap((f: { assertionResults: { status: string; title: string }[]; message: string; status: string }) => f.assertionResults.filter((a) => a.status === 'failed').map((a) => a.title).concat(f.status === 'failed' && !f.assertionResults.length ? ['THE FILE DOES NOT RUN'] : [])) as string[], green: j.numPassedTests as number };
};
it('every part undone turns a named case red', () => {
  const say = (s: string) => writeSync(2, `MUT ${s}\n`);
  const t0 = Date.now();
  const base = jest_(parts);
  say(`BASE red ${base.red.length} green ${base.green} ${base.red.join(' | ')}`);
  for (const [name, file, from, to, tests, only] of ALL) {
    if (Date.now() - t0 > 19 * 60e3) { say(`NOT RUN ${name}`); continue; }
    const was = readFileSync(file, 'utf8');
    const now = typeof to === 'function' ? to(was) : was.replace(from, () => to as string);
    if (now === was) { say(`NO CHANGE ${name}`); continue; }
    writeFileSync(file, now);
    try { const r = jest_(tests, only); say(`${r.red.length ? 'CAUGHT' : 'LIVED'} | ${name} | ${r.red.length} | ${r.red.slice(0, 3).join(' ; ').slice(0, 260)}`); } catch (e) { say(`ERROR ${name} ${String(e).slice(0, 200)}`); } finally { writeFileSync(file, was); }
  }
  say(`DONE in ${Math.round((Date.now() - t0) / 1000)} s`);
}, 22 * 60e3);
