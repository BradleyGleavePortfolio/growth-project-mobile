/**
 * STORE-CAPTURE-2-M: scripts/capture-screenshots-web.js, the real driver in its own process, against a stand-in for
 * Playwright. The stand-in keeps one page clock per frame (the driver's own init script sets it) and writes down, in
 * order, what the driver asks of the page, so these cases read the moment each picture is taken. What the page looks
 * like at that moment is the "Real app store frames" check's to show, in a real browser.
 *
 * STORE-CAPTURE-3-M: the four ways the LS seat of growth-project-mobile#1121 ended with a wrong picture and a green run
 * (btest/LS-1121-r1), and the main texts of 01, 04 and 06.
 */
import { spawn, spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { SCREENSHOT_SIZES, SCREENSHOT_TARGETS } from '../screens';

const FAKE_PLAYWRIGHT = `
const fs = require('fs');
const vm = require('vm');
const { FAKE_LOG, FAKE_MISSING_ON, FAKE_MISSING_TEXT, FAKE_ERROR_ON_MOVE, FAKE_IMAGE_ON, FAKE_IMAGE } = process.env;
module.exports = { devices: { 'iPhone 13 Pro Max': {} }, chromium: { launch: async () => ({ close: async () => {}, newContext: async (options) => {
  const log = (step) => fs.appendFileSync(FAKE_LOG, JSON.stringify({ slug, ...step }) + '\\n');
  // One picture on every page (Roman's face). On FAKE_IMAGE_ON it has not arrived ('late') or came back empty ('broken').
  const image = { get complete() { return slug !== FAKE_IMAGE_ON || FAKE_IMAGE !== 'late'; },
    get naturalWidth() { return slug !== FAKE_IMAGE_ON ? 96 : 0; } };
  const box = vm.createContext({ document: { fonts: { ready: Promise.resolve() }, images: [image] } });
  vm.runInContext('globalThis.window = globalThis', box);
  const clock = () => vm.runInContext('[Date.now(), new Date().getTime()]', box);
  const seen = {};
  let slug = null;
  let start = 0;
  const locator = (texts) => ({ texts, first: () => locator(texts), or: (other) => locator([...texts, ...other.texts]),
    innerText: async () => '', waitFor: async () => {
      if (slug === FAKE_MISSING_ON && texts.includes(FAKE_MISSING_TEXT)) throw new Error('Timeout waiting for ' + texts);
      log({ step: 'waitFor', texts });
    } });
  const page = {
    on: (event, fn) => { seen[event] = fn; },
    addInitScript: async (fn) => { vm.runInContext('(' + fn + ')()', box); },
    goto: async (url) => { slug = url.split('/screenshot/')[1]; start = clock()[0]; log({ step: 'goto', options, clock: clock() }); },
    getByTestId: (id) => locator([id]), getByText: (text) => locator([text]), locator: (css) => locator([css]), url: () => 'fake:' + slug,
    evaluate: async (fn, arg) => {
      const result = await vm.runInContext('(' + fn + ')(' + JSON.stringify(arg) + ')', box);
      if (clock()[0] !== start && slug === FAKE_ERROR_ON_MOVE) seen.pageerror(new Error('drawn with the clock moved on'));
      log({ step: 'evaluate', clock: clock() });
      return result;
    },
    waitForFunction: async (fn, arg) => {
      if (!vm.runInContext('(' + fn + ')(' + JSON.stringify(arg) + ')', box)) throw new Error('Timeout waiting for a function');
      log({ step: 'waitForFunction', clock: clock() });
    },
    waitForTimeout: async (ms) => { log({ step: 'wait', ms, clock: clock() }); },
    screenshot: async ({ path: file }) => {
      const [, width, height] = file.match(/(\\d+)x(\\d+)/).map(Number);
      const png = Buffer.alloc(24);
      png.writeUInt32BE(width, 16);
      png.writeUInt32BE(height, 20);
      log({ step: 'picture', file: require('path').basename(file), clock: clock() });
      return png;
    },
  };
  return { newPage: async () => page, close: async () => {} };
} }) } };
`;

interface Step { slug: string; step: string; ms?: number; texts?: string[]; file?: string; clock: number[]; options: { timezoneId?: string; locale?: string } }

let dir: string;
beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capture-driver-'));
  fs.mkdirSync(path.join(dir, 'node_modules/playwright'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'node_modules/playwright/index.js'), FAKE_PLAYWRIGHT);
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

function capture(env: Record<string, string> = {}) {
  const log = path.join(dir, 'steps.jsonl');
  fs.writeFileSync(log, '');
  const run = spawnSync(process.execPath, [path.resolve(__dirname, '../../../scripts/capture-screenshots-web.js')], {
    encoding: 'utf8',
    env: { NODE_ENV: 'test', PATH: process.env.PATH ?? '', NODE_PATH: path.join(dir, 'node_modules'), FAKE_LOG: log,
      SCREENSHOT_WEB_URL: 'data:,up', SCREENSHOT_OUT_DIR: path.join(dir, 'out'), ...env },
  });
  const steps = fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line) as Step);
  const frames: Step[][] = [];
  for (const s of steps) {
    if (s.step === 'goto') frames.push([]);
    frames[frames.length - 1].push(s);
  }
  return { run, frames };
}

const FRAMES = SCREENSHOT_SIZES.length * SCREENSHOT_TARGETS.length;
const FIVE_PM = Date.parse('2026-05-02T17:00:00Z'); // storeFrameFacts.test.ts, FRAME_CLOCK

describe('the store capture driver', () => {
  it('opens every frame in UTC, at 5:00 pm on May 2', () => {
    const { run, frames } = capture({ TZ: 'America/New_York' });
    expect([run.status, run.stderr]).toEqual([0, '']);
    expect(frames).toHaveLength(FRAMES);
    for (const [goto] of frames) {
      expect(goto.options.timezoneId).toBe('UTC');
      expect(goto.clock).toEqual([FIVE_PM, FIVE_PM]);
    }
  });

  it('lets a fade end before the picture: settles, moves the page\'s clock on 900 ms, waits for it to draw', () => {
    const { frames } = capture({ SCREENSHOT_SETTLE_MS: '1500' });
    expect(frames).toHaveLength(FRAMES);
    for (const steps of frames) {
      const settled = steps.findIndex((s) => s.step === 'wait' && s.ms === 1500);
      const moved = steps.findIndex((s) => s.step === 'evaluate' && s.clock[0] !== FIVE_PM);
      const drew = steps.findIndex((s, i) => i > moved && s.step === 'wait' && (s.ms ?? 0) >= 100);
      const picture = steps.findIndex((s) => s.step === 'picture');
      expect(settled).toBeGreaterThan(0);
      expect(moved).toBeGreaterThan(settled);
      expect(drew).toBeGreaterThan(moved);
      expect(picture).toBeGreaterThan(drew);
      // Both ways a page reads the time move together, by less than the second that 03's 14:32 would show.
      expect(steps[picture].clock).toEqual([FIVE_PM + 900, FIVE_PM + 900]);
      expect(steps[picture].file).toBe(`${steps[0].slug}.png`);
    }
  });

  it('fails the coach frame when its win is not on the page', () => {
    const { run, frames } = capture({ FAKE_MISSING_ON: '06-coach-overview', FAKE_MISSING_TEXT: 'win this week' });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('06-coach-overview 1320x2868: Timeout waiting for win this week');
    const pictures = frames.map((steps) => steps[steps.length - 1].file);
    expect(pictures.filter((f) => f?.includes('FAILED'))).toEqual(['06-coach-overview-FAILED.png', '06-coach-overview-FAILED.png']);
    expect(pictures).not.toContain('06-coach-overview.png');
  });

  it('still fails a frame on an error that comes up once the clock has moved', () => {
    const { run, frames } = capture({ FAKE_ERROR_ON_MOVE: '03-workout' });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('03-workout 1320x2868: drawn with the clock moved on');
    expect(frames.map((steps) => steps[steps.length - 1].file)).not.toContain('03-workout.png');
  });

  // Opened in German, 01 read "SAMSTAG, 2. MAI" and 06 "2.850 $", and the run was green (LS C1).
  it('opens every frame in US English, on a machine set to another language', () => {
    const { run, frames } = capture({ LANG: 'de_DE.UTF-8', LC_ALL: 'de_DE.UTF-8', TZ: 'Asia/Tokyo' });
    expect(run.status).toBe(0);
    expect(frames.map(([goto]) => goto.options.locale)).toEqual(Array(FRAMES).fill('en-US'));
  });

  // Roman's face, four seconds late, was missing from seven pictures of eight, and the run was green (LS C2).
  it.each(['late', 'broken'])('takes no picture of a page while an image on it is %s', (state) => {
    const { run, frames } = capture({ FAKE_IMAGE_ON: '02-roman', FAKE_IMAGE: state });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('02-roman 1320x2868: Timeout waiting for a function');
    const pictures = frames.map((steps) => steps[steps.length - 1].file);
    expect(pictures).not.toContain('02-roman.png');
    expect(pictures.filter((f) => f?.includes('FAILED'))).toEqual(['02-roman-FAILED.png', '02-roman-FAILED.png']);
  });

  it('looks for the images once the page has settled, so one that comes up late is waited for too', () => {
    const { frames } = capture({ SCREENSHOT_SETTLE_MS: '1500' });
    expect(frames).toHaveLength(FRAMES);
    for (const steps of frames) {
      const settled = steps.findIndex((s) => s.step === 'wait' && s.ms === 1500);
      const images = steps.findIndex((s) => s.step === 'waitForFunction');
      const moved = steps.findIndex((s) => s.step === 'evaluate' && s.clock[0] !== FIVE_PM);
      expect(images).toBeGreaterThan(settled);
      expect(moved).toBeGreaterThan(images);
    }
  });

  // Another checkout's Expo on port 8081 gave its own pictures for these, and the run was green (LS C3).
  it('stops when something else already answers on its port', async () => {
    const other = spawn(process.execPath, ['-e',
      'require("http").createServer((q, r) => r.end("another checkout")).on("error", () => console.log("taken")).listen(8081, () => console.log("up"))'],
    { stdio: ['ignore', 'pipe', 'ignore'] });
    try {
      await new Promise((resolve) => { other.stdout.once('data', resolve); });
      const { run, frames } = capture({ SCREENSHOT_WEB_URL: '' });
      expect(run.status).toBe(1);
      expect(run.stderr).toContain('Something already answers on port 8081');
      expect(frames).toEqual([]);
    } finally {
      other.kill();
    }
  }, 60000);

  // LS N2. The script's own pictures only: anything else in the folder stays.
  it('leaves no old picture of a frame that failed this time, nor an old failure of one that did not', () => {
    const at = (file: string) => path.join(dir, 'out/1320x2868', file);
    fs.mkdirSync(path.dirname(at('')), { recursive: true });
    for (const file of ['06-coach-overview.png', '01-home-FAILED.png', 'notes.txt']) fs.writeFileSync(at(file), 'from an earlier run');
    const { run } = capture({ FAKE_MISSING_ON: '06-coach-overview', FAKE_MISSING_TEXT: 'win this week' });
    expect(run.status).toBe(1);
    expect(fs.existsSync(at('06-coach-overview.png'))).toBe(false);
    expect(fs.existsSync(at('01-home-FAILED.png'))).toBe(false);
    expect(fs.existsSync(at('notes.txt'))).toBe(true);
  });

  // LO N1, LS N1: with one of these reads empty or refused, the picture was taken without it, and the run was green.
  const MAIN_TEXTS: Record<string, string[]> = {
    '01-home': ['930', 'h asleep', '67 of 100 oz', 'lb in 30 days', 'Last fast', '2 of 3', '8,412'],
    '04-food': ['930 kcal and 77 g protein left', 'Salmon, sweet potato', '67 / 100 oz'],
    '06-coach-overview': ['win this week', '1 new message', 'REACH-OUTS', '2,850'],
  };
  it('waits for the main texts of 01, 04 and 06 before their pictures', () => {
    const { frames } = capture();
    expect(frames).toHaveLength(FRAMES);
    for (const steps of frames) {
      const texts = steps.filter((s) => s.step === 'waitFor').flatMap((s) => s.texts);
      expect(texts).toEqual(expect.arrayContaining(MAIN_TEXTS[steps[0].slug] ?? []));
    }
  });
  it.each(Object.entries(MAIN_TEXTS))('takes no picture of %s without its last main text', (slug, texts) => {
    const { run, frames } = capture({ FAKE_MISSING_ON: slug, FAKE_MISSING_TEXT: texts[texts.length - 1] });
    expect(run.status).toBe(1);
    expect(frames.map((steps) => steps[steps.length - 1].file)).not.toContain(`${slug}.png`);
  });
});
