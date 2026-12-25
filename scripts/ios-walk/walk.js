/**
 * Walks the built app on a drawn iPhone, on a Mac: node scripts/ios-walk/walk.js
 * WALK_APP is the built .app; WALK_PHONE large, small or both; WALK_WHO all, client or coach; WALK_TEXT normal or large;
 * WALK_OUT the folder for what comes back. Exits 1 when a step was not found; the pictures so far are kept.
 */
'use strict';
const { execFileSync, spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { openHosts } = require('./setup');
const { APP, flowOf, roadsOf } = require('./roads');
const { report } = require('./report');

const { WALK_APP: app, WALK_PHONE: phone = 'both', WALK_WHO: who = 'all', WALK_TEXT: text = 'normal' } = process.env;
const out = path.resolve(process.env.WALK_OUT || 'walk');
const tmp = fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || '/tmp', 'walk-'));
// The small one is the 375 by 667 page, on the last iOS that drew it with a home button and square corners.
const PHONES = {
  large: { type: 'com.apple.CoreSimulator.SimDeviceType.iPhone-16-Pro-Max', ios: /^/ },
  small: { type: 'com.apple.CoreSimulator.SimDeviceType.iPhone-SE-3rd-generation', ios: /^18\./ },
};
const sim = (...args) => execFileSync('xcrun', ['simctl', ...args], { encoding: 'utf8', maxBuffer: 1 << 26, timeout: 600000 });
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const ended = (child) => new Promise((resolve) => (child.exitCode === null && child.signalCode === null
  ? child.once('exit', resolve) : resolve(child.exitCode)));

/** iOS gives a link ten seconds, too few on a busy machine: asked again, for up to four minutes. */
async function openPage(id, page, until = Date.now() + 240000) {
  for (;;) {
    try { sim('openurl', id, `tgp://screenshot/${page}`); return; } catch (error) { if (Date.now() > until) throw error; }
    await wait(5000);
  }
}

async function boot(size, again = true) {
  const { type, ios } = PHONES[size];
  const [runtime] = JSON.parse(sim('list', 'runtimes', '-j')).runtimes
    .filter((r) => r.isAvailable && r.platform === 'iOS' && ios.test(r.version) && r.supportedDeviceTypes.some((d) => d.identifier === type))
    .sort((a, b) => b.version.localeCompare(a.version, undefined, { numeric: true }));
  if (!runtime) throw new Error(`This machine has no iOS that draws the ${size} phone.`);
  const id = sim('create', `walk-${size}`, type, runtime.identifier).trim();
  console.log(`The ${size} phone: ${type.split('.').pop()}, iOS ${runtime.version}`);
  sim('boot', id);
  sim('bootstatus', id, '-b');
  sim('ui', id, 'appearance', 'light');
  sim('ui', id, 'content_size', text === 'large' ? 'extra-extra-extra-large' : 'large');
  // The hour of the made-up day (EXPO_PUBLIC_SCREENSHOT_CLOCK), and the keyboard without its first-time lesson.
  sim('status_bar', id, 'override', '--time', '2026-05-02T17:00:00.000+00:00', '--batteryState', 'charged', '--batteryLevel', '100', '--wifiBars', '3', '--cellularBars', '4');
  sim('spawn', id, 'defaults', 'write', 'com.apple.keyboard.preferences', 'DidShowContinuousPathIntroduction', '-bool', 'true');
  sim('install', id, app);
  // iOS asks "Open in ...?" once per app and sender; answered here.
  sim('spawn', id, 'defaults', 'write', 'com.apple.launchservices.schemeapproval', 'com.apple.CoreSimulator.CoreSimulatorBridge-->tgp', APP);
  try {
    sim('launch', id, APP); // the slow first start, over before the clock runs; nothing limits it, as the ten seconds of a link would
    await openPage(id, '01-home', Date.now() + 90000);
  } catch (error) {
    // Now and then a new phone answers no link at all. What stood on it is kept, and a second new one takes its place.
    sim('io', id, 'screenshot', '--type=png', path.join(out, `no-start-${size}${again ? '' : '-again'}.png`));
    sim('shutdown', id);
    if (!again) throw error;
    console.log(`The ${size} phone answered no link; a new one takes its place.`);
    return boot(size, false);
  }
  return { id, ios: runtime.version };
}

/** One walk on one phone: every road in one session of the walker, one video, one picture at the end of each step. */
async function walkOnce({ id, size, walk, steps }) {
  const base = steps.length;
  const mine = roadsOf(walk).flatMap((road) => road.steps.map((step) => ({ road: road.name, page: step.page, route: step.route,
    phone: size, walk, found: false, seconds: null, picture: null })));
  steps.push(...mine);
  let open = null; // the step that has begun and not ended
  let recorder = null;
  const picture = (n, end = '') => {
    const name = `${String(n - base + 1).padStart(2, '0')}-${walk}-${steps[n].page}-${size}${end}.png`;
    sim('io', id, 'screenshot', '--type=png', path.join(out, name));
    steps[n].picture = name;
  };
  const hear = async (what, which) => {
    const n = Number(which);
    if (what === 'open') {
      await openPage(id, which);
      // From the first page on: before it the walker wakes up for a minute, and nothing moves on the glass.
      recorder ??= spawn('xcrun', ['simctl', 'io', id, 'recordVideo', '--codec=h264', '--force', path.join(out, `${walk}-${size}.mp4`)], { stdio: 'ignore' });
      return;
    }
    if (what === 'begin') { open = { n, at: Date.now() }; return; }
    if (what === 'end') {
      steps[n].seconds = Math.round((Date.now() - open.at) / 100) / 10;
      await wait(800); // a fade or a slide ends
      picture(n);
      steps[n].found = true;
    } else if (open) picture(open.n, '-NOT-FOUND'); // the road is over and its last step never ended: what stood there instead
    open = null;
  };
  const helper = http.createServer((request, response) => {
    const [, what, n] = request.url.split('/');
    hear(what, n).then(() => response.end('ok'), (error) => { console.error(error.message); response.writeHead(500).end(); });
  });
  await new Promise((resolve) => helper.listen(0, '127.0.0.1', resolve));
  const flows = fs.mkdtempSync(path.join(tmp, 'flows-'));
  let first = base;
  const files = roadsOf(walk).map((road, i) => {
    const file = path.join(flows, `${String(i).padStart(2, '0')}-${road.name}.yaml`);
    fs.writeFileSync(file, flowOf(road, first, `http://127.0.0.1:${helper.address().port}`).flow);
    first += road.steps.length;
    return { file, steps: steps.slice(first - road.steps.length, first) };
  });
  const go = (roads, folder) => ended(spawn('maestro', ['--device', id, 'test', '--debug-output', path.join(out, 'walker', folder), '--flatten-debug-output',
    ...roads.map((road) => road.file)], { stdio: 'inherit' }));
  await go(files, `${walk}-${size}`);
  // A press can get lost on a busy machine. As a person would, the walk takes a road that stopped once more from its start;
  // only what stops twice is red, and the list names what stopped once (its picture ends in -NOT-FOUND).
  const stopped = files.filter((road) => road.steps.some((step) => !step.found));
  for (const { steps: all } of stopped) {
    const first = all.find((step) => !step.found);
    first.stoppedOnce = true;
    first.firstPicture = first.picture; // the second try puts another in its place
    for (const step of all) step.found = false;
  }
  if (stopped.length) await go(stopped, `${walk}-${size}-again`);
  recorder?.kill('SIGINT'); // it writes the end of the file, without which nothing opens it
  if (recorder) await ended(recorder);
  helper.close();
  // The phone's own log is 70 MB a road and says nothing of the app; the rest of what the walker saw stays.
  for (const file of fs.readdirSync(out, { recursive: true })) if (file.endsWith('device-simulator.log')) fs.rmSync(path.join(out, file));
}

const opens = (file) => fs.existsSync(file) && fs.readFileSync(file).includes('moov');

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const reachable = await openHosts();
  if (reachable.length) throw new Error(`The fence is open: ${reachable.join(', ')} can be reached from this machine. The app was not started.`);
  const steps = [];
  const ios = {};
  let log = '';
  for (const size of phone === 'both' ? ['large', 'small'] : [phone]) {
    const { id, ios: version } = await boot(size);
    ios[size] = version;
    const file = path.join(out, `app-${size}.log`);
    const lines = fs.openSync(file, 'w');
    const listener = spawn('xcrun', ['simctl', 'spawn', id, 'log', 'stream', '--level', 'debug', '--style', 'compact',
      '--predicate', 'subsystem == "com.facebook.react.log"'], { stdio: ['ignore', lines, 'ignore'] });
    for (const walk of who === 'all' ? ['client', 'coach'] : [who]) await walkOnce({ id, size, walk, steps });
    listener.kill('SIGINT');
    await ended(listener);
    log += fs.readFileSync(file, 'utf8');
    sim('shutdown', id);
  }
  const videos = fs.readdirSync(out).filter((f) => f.endsWith('.mp4') && opens(path.join(out, f)));
  const faults = report(out, { commit: process.env.GITHUB_SHA || 'this checkout', textSize: text, iOS: Object.entries(ios).map(([k, v]) => `${k} ${v}`).join(' and '), steps, videos, log });
  console.log(faults.length ? faults.join('\n') : `Every step was found: ${steps.length}.`);
  if (faults.length) process.exitCode = 1;
})().catch((error) => { console.error(error.message); process.exit(1); });
