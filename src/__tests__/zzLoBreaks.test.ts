/** LO round 2 on growth-project-mobile#1245: breaks of the seat, one at a time, and one trial of a mend. Never merge. */
import { spawnSync } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
const C = 'src/components/messaging/ChatPhotos.tsx'; const B = 'src/components/messaging/StyleBThread.tsx'; const P = 'src/components/messaging/threadPage.ts';
const SUITES = ['src/__tests__/chatPhotosPage.test.tsx', 'src/components/messaging/__tests__/chatPhotos.test.tsx', 'src/components/messaging/__tests__/chatPhotosCloseSeen.test.tsx'];
const BREAKS: [string, string, [string, string][]][] = [
  ['b1 a failed full size alone is not asked for again', C, [['items.some((p) => !p.url || !p.full)', 'items.some((p) => !p.url)']]],
  ['b2 its own row answered without a link: still the plain place', P, [['withLinks(m, withPhotos(m, answer.v2.photos))', 'withLinks(m, withPhotos(m, { ...answer.v2.photos, kept: m.v2.photos.kept }))']]],
  ['b3 the page was read and brought no link: still the plain place', P, [['return withPhotos(now, { ...fresh, items: kept,', 'return withPhotos(now, { ...fresh, kept: old.kept, items: kept,']]],
  ['b4 a link that failed reads as not answered yet', P, [['...(url ? {} : { kept: true }), ', 'kept: true, ']]],
  ['b5 photos over words wider than a bubble', B, [["overWords: { maxWidth: '80%', marginBottom: 4 }", 'overWords: { marginBottom: 4 }']]],
  ['b6 photos lie on their words', B, [["overWords: { maxWidth: '80%', marginBottom: 4 }", "overWords: { maxWidth: '80%' }"]]],
  ['b7 Close under the clock of the phone', C, [['[s.close, { top: top + spacing.sm }', '[s.close, { top: 0 }']]],
  ['b8 the full size shows what the page shows', C, [['links={items.map((p) => p.full)}', 'links={items.map((p) => p.url)}']]],
];
const run = (files: string[]) => { const r = spawnSync(process.execPath, ['node_modules/jest/bin/jest.js', '--ci', ...files], { encoding: 'utf8', maxBuffer: 1 << 28 }); const text = r.stdout + r.stderr;
  return { code: r.status, text, red: [...new Set(text.split('\n').filter((l) => /^\s+● /.test(l) && !/Console/.test(l)).map((l) => l.trim()))] }; };
const changed = (file: string, changes: [string, string][], then: () => void) => {
  const was = readFileSync(file, 'utf8');
  try {
    writeFileSync(file, changes.reduce((text, [from, to]) => { expect([from, text.split(from).length]).toEqual([from, 2]); return text.split(from).join(to); }, was));
    then();
  } finally { writeFileSync(file, was); }
};
jest.setTimeout(1500000);
it.each(BREAKS)('%s', (name, file, changes) => changed(file, changes, () => {
  const r = run(SUITES);
  process.stdout.write(`LOBREAK ${name}: exit ${r.code}, ${r.red.length} red: ${r.red.slice(0, 2).join(' // ')}\n`);
}));
it('TRIAL the small picture stays on its link while that has not failed on the page', () => changed(C, [['const url = p.url ?? lost[i]?.full ?? null;', 'const url = (lost[i]?.full !== lost[i]?.small ? lost[i]?.full : undefined) ?? p.url;']], () => {
  const r = run([...SUITES, 'src/__tests__/lo1245r2.test.tsx']);
  process.stdout.write(`LOTRIAL exit ${r.code}, ${r.red.length} red: ${r.red.join(' // ')}\n`);
  r.text.split('\n').filter((l) => /LO2 A[1246]/.test(l)).forEach((l) => process.stdout.write(`LOTRIAL ${l}\n`));
}));
