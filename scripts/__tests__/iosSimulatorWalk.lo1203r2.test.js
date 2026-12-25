/** Seat LO, round 2 of growth-project-mobile#1203: attacks on the walk that a green page must survive. Not for the pull request. */
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { TROUBLE, roadsOf } = require('../ios-walk/roads');

const source = fs.readFileSync(path.join(__dirname, 'iosSimulatorWalk.run.test.js'), 'utf8');
const part = (name) => source.match(new RegExp(`const ${name} = \`\\n([\\s\\S]*?)\\n\`;`))[1].replace(/\\\\n/g, '\\n');
// The walker of the builder's test, with the places where it stops given from outside: {"first":{road:n},"again":{road:n}} steps that are told to have ended.
const MAESTRO = `
const fs = require('fs');
const plan = JSON.parse(process.env.STOPS);
if (plan.dead) process.exit(1);
const again = process.argv.some((word) => word.endsWith('-again'));
const stops = (again ? plan.again : plan.first) ?? {};
const tell = async ({ runScript }) => { if (!(await fetch(runScript.env.TELL)).ok) process.exit(1); };
(async () => {
  for (const file of process.argv.filter((word) => word.endsWith('.yaml'))) {
    const [head, commands] = fs.readFileSync(file, 'utf8').split('\\n---\\n').map((p) => JSON.parse(p));
    let said = commands.filter((command) => command.runScript);
    const road = file.replace(/^.*\\/\\d\\d-|\\.yaml$/g, '');
    if (road in stops) said = said.slice(0, 1 + 2 * stops[road] + 1); // open, the ended steps, one begin
    for (const command of said) await tell(command);
    await tell(head.onFlowComplete[0]);
  }
})();
`;

function walk(stops) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'walk-lo2-'));
  const out = path.join(dir, 'out');
  for (const [name, code] of [['xcrun', part('XCRUN')], ['maestro', MAESTRO]]) fs.writeFileSync(path.join(dir, name), `#!${process.execPath}\n${code}`, { mode: 0o755 });
  fs.writeFileSync(path.join(dir, 'quick.js'), part('QUICK'));
  const run = spawnSync(process.execPath, ['--require', path.join(dir, 'quick.js'), path.resolve(__dirname, '../ios-walk/walk.js')], { encoding: 'utf8', timeout: 100000, env: {
    ...process.env, STOPS: JSON.stringify(stops), PATH: `${dir}:${process.env.PATH}`, TOLD: path.join(dir, 'told'), RUNNER_TEMP: dir, WALK_OUT: out, WALK_APP: 'the.app', WALK_PHONE: 'small', WALK_WHO: 'coach' } });
  const get = (file) => { try { return fs.readFileSync(path.join(out, file), 'utf8'); } catch { return null; } };
  return { status: run.status, said: run.stdout + run.stderr, page: get('index.html'), json: JSON.parse(get('walk.json') ?? 'null'), files: fs.existsSync(out) ? fs.readdirSync(out) : [] };
}
jest.setTimeout(120000);

it('A1: the control, nothing stops: green', () => {
  const r = walk({});
  expect([r.status, r.json?.faults, r.json?.secondTime]).toEqual([0, [], []]);
  expect(r.page).toContain('Every step was found.');
});

it('A2: a road that stops twice at the same step is red, by name, with its picture', () => {
  const r = walk({ first: { 'coach-client': 2 }, again: { 'coach-client': 2 } });
  expect(r.status).toBe(1);
  expect(r.json.faults).toEqual(['coach-client: "client-food" (ClientDetail) did not come up on the small phone']);
  expect(r.page).not.toContain('Every step was found.');
  expect(r.files).toContain('14-coach-client-food-small-NOT-FOUND.png');
});

it('A3: a road that stops at its first step, then at a later one: red for the later, the first is linked', () => {
  const r = walk({ first: { 'coach-client': 0 }, again: { 'coach-client': 2 } });
  expect(r.status).toBe(1);
  expect(r.json.faults).toEqual(['coach-client: "client-food" (ClientDetail) did not come up on the small phone']);
  expect(r.page).toMatch(/href="12-coach-clients-small-NOT-FOUND\.png">what stood there at first/);
  expect(r.files).toContain('12-coach-clients-small-NOT-FOUND.png');
});

it('A4: a walker that never opens a page is red, and says that there is no video', () => {
  const r = walk({ dead: true });
  expect(r.status).toBe(1);
  expect(r.json.faults.join('\n')).toMatch(/video coach-small\.mp4 is missing/);
  expect(r.json.faults).toHaveLength(r.json.steps.length + 1);
});

const waits = (command) => Boolean(command.extendedWaitUntil);
it('A5: every step of every road ends on a wait, but the ends of the six pages', () => {
  const open = ['client', 'coach'].flatMap((who) => roadsOf(who)).flatMap((road) => road.steps)
    .filter(({ page, do: all }) => !/^\d\d-.*-end$/.test(page) && !waits(all.at(-1))).map(({ page }) => page);
  expect(open).toEqual([]);
});

it('A6: the offline line of the coach\'s own Calendar is a word of trouble', () => {
  const line = fs.readFileSync(path.resolve(__dirname, '../../src/screens/coach/calendar/WeekPage.tsx'), 'utf8').match(/\{`(You\\u2019re offline[^`$]*)/)[1].replace('\\u2019', '\u2019');
  expect([line, new RegExp(TROUBLE, 'i').test(line)]).toEqual([line, true]);
});
