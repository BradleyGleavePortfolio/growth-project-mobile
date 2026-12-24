const { spawnSync } = require('child_process');
const fs = require('fs');
const P = 'src/screens/community/', T = P + '__tests__/';
const [C, E, L, H] = ['CommunityComposerScreen', 'CommunityEventDetailScreen', 'CommunityDmListScreen', 'CommunityThreadScreen'].map((f) => `${P}${f}.tsx`);
const [SIGHT, PAGES, LIST, REPLY] = ['communityAnswersInSight', 'communityPagesStyleC', 'COMMUNITYCM.unsent', 'sentReplyInView'].map((f) => `${T}${f}.test.tsx`);
const M = [
  ['3a the list goes when /community/me fails again', L, ' && (!me.data || isRefused(me.error))', '', [LIST, T + 'FIX1085.dmListRouted.test.tsx', T + 'CommunityDmListScreen.test.tsx'], 'COMMUNITY-C-3-M|FIX-1085-1|prerequisite'],
  ['3b a refusal does not close it', L, '(!me.data || isRefused(me.error))', '!me.data', [LIST, T + 'FIX1085.dmListRouted.test.tsx', T + 'CommunityDmListScreen.test.tsx'], 'COMMUNITY-C-3-M|FIX-1085-1|prerequisite'],
  ['3c a request too many closes it', L, ' && status !== 429', '', [LIST, T + 'FIX1085.dmListRouted.test.tsx', T + 'CommunityDmListScreen.test.tsx'], 'COMMUNITY-C-3-M|FIX-1085-1|prerequisite'],
  ['3d a first read that fails says nothing', L, '(!me.data || isRefused(me.error))', 'isRefused(me.error)', [LIST, T + 'FIX1085.dmListRouted.test.tsx', T + 'CommunityDmListScreen.test.tsx'], 'COMMUNITY-C-3-M|FIX-1085-1|prerequisite'],
  ['3e the part of the tab closes as before', L, '(usingOwnMe ? me.isError : (prerequisiteErrorProp ?? false)) && (!me.data || isRefused(me.error))', '(usingOwnMe ? me.isError && (!me.data || isRefused(me.error)) : (prerequisiteErrorProp ?? false))', [LIST, T + 'FIX1085.dmListRouted.test.tsx', T + 'CommunityDmListScreen.test.tsx'], 'COMMUNITY-C-3-M|FIX-1085-1|prerequisite'],
];
jest.setTimeout(1_300_000);
it('each part undone alone', () => {
  const say = [];
  for (const [name, file, from, to, specs, t] of M) {
    const was = fs.readFileSync(file, 'utf8');
    if (was.split(from).length !== 2) { say.push(`MUT ${name} | NOT APPLIED ${was.split(from).length - 1}`); continue; }
    fs.writeFileSync(file, was.replace(from, () => to));
    const r = spawnSync('npx', ['jest', '--ci', ...specs, '-t', t], { encoding: 'utf8', maxBuffer: 1e9, env: { ...process.env, JEST_WORKER_ID: undefined } });
    fs.writeFileSync(file, was);
    const all = `${r.stdout}\n${r.stderr}`.replace(/\x1b\[[0-9;]*m/g, '');
    const red = [...new Set(all.split('\n').filter((l) => /^  ● /.test(l) && !/● Console/.test(l)).map((l) => l.slice(4)))];
    say.push(`MUT ${name} | ${red.length ? 'RED' : 'GREEN'} | ${(all.match(/^Tests:.*$/m) || ['no count'])[0]}`, ...red.map((x) => `MUT    red: ${x}`));
  }
  fs.writeSync(1, `${say.join('\n')}\n`);
});
