const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs'); const path = require('node:path');
const out = path.resolve(process.env.WALK_OUT || 'walk'); fs.mkdirSync(out, { recursive: true });
const app = process.env.WALK_APP; const APP = 'com.growthproject.app';
const t0 = Date.now(); const say = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1), ...a);
const sim = (...a) => { const r = spawnSync('xcrun', ['simctl', ...a], { encoding: 'utf8', timeout: 300000, maxBuffer: 1 << 28 }); return { ok: r.status === 0, text: `${r.stdout || ''}${r.stderr || ''}`.trim() }; };
const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const rt = JSON.parse(sim('list', 'runtimes', '-j').text).runtimes.filter((r) => r.isAvailable && r.platform === 'iOS').sort((a, b) => b.version.localeCompare(a.version, undefined, { numeric: true }))[0];
let shot = 0;
for (const [name, size, first] of [['big', 'extra-extra-extra-large', 'openurl'], ['normal', 'large', 'openurl'], ['biglaunch', 'extra-extra-extra-large', 'launch']]) {
  const id = sim('create', name, 'com.apple.CoreSimulator.SimDeviceType.iPhone-16-Pro-Max', rt.identifier).text;
  say('==', name, size, rt.version); sim('boot', id); sim('bootstatus', id, '-b'); say('booted');
  sim('ui', id, 'appearance', 'light'); sim('ui', id, 'content_size', size); sim('install', id, app); say('installed');
  sim('spawn', id, 'defaults', 'write', 'com.apple.launchservices.schemeapproval', 'com.apple.CoreSimulator.CoreSimulatorBridge-->tgp', APP);
  const pic = (w) => sim('io', id, 'screenshot', path.join(out, `${String(shot += 1).padStart(2, '0')}-${name}-${w}.png`));
  for (let i = 1; i <= 5; i += 1) {
    const r = first === 'launch' ? sim('launch', id, APP) : sim('openurl', id, 'tgp://screenshot/01-home');
    say(first, i, r.ok ? 'OK' : 'FAILED', r.text.split('\n')[0]); pic(`${first}-${i}`);
    say(sim('spawn', id, 'launchctl', 'list').text.split('\n').filter((l) => /growth/.test(l)).join(' | ') || 'the app does not run');
    if (r.ok) break;
    nap(5000);
  }
  if (first === 'openurl') { const r = sim('launch', id, APP); say('then launch', r.ok, r.text.split('\n')[0]); nap(8000); pic('then-launch'); }
  const r = sim('openurl', id, 'tgp://screenshot/01-home'); say('then openurl', r.ok, r.text.split('\n')[0]); nap(8000); pic('then-openurl');
  const log = sim('spawn', id, 'log', 'show', '--last', '4m', '--style', 'compact', '--predicate', 'eventMessage CONTAINS[c] "growthproject" OR eventMessage CONTAINS "tgp://" OR process == "TGPFitness"').text;
  fs.writeFileSync(path.join(out, `log-${name}.txt`), log.split('\n').slice(-6000).join('\n'));
  sim('shutdown', id);
}
