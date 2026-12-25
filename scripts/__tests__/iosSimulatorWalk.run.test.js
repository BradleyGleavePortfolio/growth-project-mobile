/**
 * IOS-SIMULATOR-WALK-M, fix round 1: walk.js itself, on any machine. Apple's tool and the walker are two small stand-ins
 * that write down what they are asked; the walker loses the last step of one road at its first try and finds it at the second.
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const XCRUN = `
const fs = require('fs');
const [what, , which, ...rest] = process.argv.slice(3); // after "simctl"
fs.appendFileSync(process.env.TOLD, process.argv.slice(3).join(' ') + '\\n');
const stay = (end) => { process.on('SIGINT', () => { end(); process.exit(0); }); setInterval(() => {}, 1000); };
const type = 'com.apple.CoreSimulator.SimDeviceType.iPhone-SE-3rd-generation';
if (what === 'list') console.log(JSON.stringify({ runtimes: [{ isAvailable: true, platform: 'iOS', version: '18.6', identifier: 'ios', supportedDeviceTypes: [{ identifier: type }] }] }));
if (what === 'create') console.log('the-phone');
if (which === 'screenshot') fs.writeFileSync(rest.at(-1), 'a picture');
if (which === 'recordVideo') stay(() => fs.writeFileSync(rest.at(-1), 'moov'));
if (which === 'log') { console.log('[stand-in] sign-in kept: no'); console.log('[stand-in] sign-in kept: yes'); stay(() => {}); }
`;
const MAESTRO = `
const fs = require('fs');
const again = process.argv.some((word) => word.endsWith('-again'));
const tell = async ({ runScript }) => { if (!(await fetch(runScript.env.TELL)).ok) process.exit(1); };
(async () => {
  for (const file of process.argv.filter((word) => word.endsWith('.yaml'))) {
    const [head, commands] = fs.readFileSync(file, 'utf8').split('\\n---\\n').map((part) => JSON.parse(part));
    const said = commands.filter((command) => command.runScript);
    if (!again && file.endsWith('coach-messages.yaml')) said.pop(); // the last step begins and never ends
    for (const command of said) await tell(command);
    await tell(head.onFlowComplete[0]);
  }
})();
`;
// The live hosts end on this machine, and no wait is long.
const QUICK = `
require('node:dns').promises.lookup = async () => [{ address: '127.0.0.1' }];
const real = setTimeout;
globalThis.setTimeout = (then, ms, ...rest) => real(then, ms / 100, ...rest);
`;

describe('a walk whose last step of a road is found at the second try', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'walk-run-'));
  const out = path.join(dir, 'out');
  let run;
  let told;

  beforeAll(() => {
    for (const [name, code] of [['xcrun', XCRUN], ['maestro', MAESTRO]]) fs.writeFileSync(path.join(dir, name), `#!${process.execPath}\n${code}`, { mode: 0o755 });
    fs.writeFileSync(path.join(dir, 'quick.js'), QUICK);
    run = spawnSync(process.execPath, ['--require', path.join(dir, 'quick.js'), path.resolve(__dirname, '../ios-walk/walk.js')], { encoding: 'utf8', timeout: 100000, env: {
      ...process.env, PATH: `${dir}:${process.env.PATH}`, TOLD: path.join(dir, 'told'), RUNNER_TEMP: dir, WALK_OUT: out, WALK_APP: 'the.app', WALK_PHONE: 'small', WALK_WHO: 'coach' } });
    told = fs.readFileSync(path.join(dir, 'told'), 'utf8').split('\n');
  }, 120000);
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('is green and names the step', () => {
    expect([run.status, run.stdout + run.stderr]).toEqual([0, expect.stringContaining('Every step was found')]);
    expect(JSON.parse(fs.readFileSync(path.join(out, 'walk.json'), 'utf8')).secondTime).toEqual([
      'coach-messages: "coach-message-sent" did not come up on the small phone at first; the second time it did']);
  });

  it('links the picture of what stood there the first time', () => {
    const [, link] = fs.readFileSync(path.join(out, 'index.html'), 'utf8').match(/href="([^"]*coach-message-sent-small-NOT-FOUND\.png)"/) ?? [];
    expect(link).toBeDefined();
    expect(fs.existsSync(path.join(out, link))).toBe(true);
  });

  it('starts the one video with the first page that is opened, not while the walker wakes up', () => {
    const starts = told.flatMap((line, i) => (line.includes('recordVideo') ? [i] : []));
    expect(starts).toHaveLength(1);
    expect(told.slice(0, starts[0]).join('\n')).toContain('openurl the-phone tgp://screenshot/06-coach-overview');
  });
});
