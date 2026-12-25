import { readFileSync, writeFileSync } from 'fs';
import { spawnSync } from 'child_process';
const PAGE = 'src/screens/coach/ClientMessagesScreen.tsx';
const BAR = 'src/components/messaging/ChatBar.tsx';
const PARTS = 'src/components/messaging/ThreadV2Parts.tsx';
const NEW = 'src/screens/coach/__tests__/clientMessagesStyleC.test.tsx';
const V2 = 'src/screens/coach/__tests__/ClientMessagesScreenV2.test.tsx';
const breaks: [string, string, [string, string][], string][] = [
  ['the letters grow out of the ring', BAR, [[' maxFontSizeMultiplier={1}', '']], NEW],
  ['the card on the bubbles', PAGE, [['paddingTop: 16, paddingBottom: 8 },\n  errorCard', 'paddingTop: 16 },\n  errorCard']], NEW],
];
it('nothing broken: green', () => {
  const r = spawnSync('npx', ['jest', '--ci', '--watchman=false', NEW, V2], { encoding: 'utf8' });
  process.stderr.write(`\nWHOLE: ${r.status} ${(r.stderr.match(/^Tests:.*$/m) ?? [])[0]}\n`);
  expect(r.status).toBe(0);
}, 120000);
it.each(breaks)('BREAK %s', (name, file, changes, test) => {
  const was = readFileSync(file, 'utf8');
  try {
    let now = was;
    for (const [from, to] of changes) { expect([from, was.split(from).length]).toEqual([from, 2]); now = now.replace(from, () => to); }
    writeFileSync(file, now);
    const r = spawnSync('npx', ['jest', '--ci', '--watchman=false', test], { encoding: 'utf8' });
    const red = [...new Set((r.stderr + r.stdout).split('\n').filter((l) => /^\s+● /.test(l) && !/● Console/.test(l)).map((l) => l.trim()))];
    process.stderr.write(`\nBROKE ${name}: ${red.length} red: ${red.slice(0, 3).map((l) => l.slice(0, 150)).join(' | ')}\n`);
    expect(red.length).toBeGreaterThan(0);
  } finally { writeFileSync(file, was); }
}, 120000);
