/**
 * STORE-CAPTURE-2-M: scripts/capture-screenshots-web.js, the real driver in its own process, against a stand-in for
 * Playwright. The stand-in keeps one page clock per frame (the driver's own init script sets it) and writes down, in
 * order, what the driver asks of the page, so these cases read the moment each picture is taken. What the page looks
 * like at that moment is the "Real app store frames" check's to show, in a real browser.
 *
 * STORE-CAPTURE-3-M: the four ways the LS seat of growth-project-mobile#1121 ended with a wrong picture and a green run
 * (btest/LS-1121-r1), and the main texts of 01, 04 and 06.
 *
 * STORE-CAPTURE-4-M: the ways the two seats of growth-project-mobile#1125 still did (btest/LS-1125-r1): a page that says
 * what did not load, a face or a font whose file is damaged, and a main part of any of the six pages that is not there.
 * The stand-in draws what a real browser drew: react-native-web takes an image that failed to decode off the page.
 */
import { spawn, spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { SCREENSHOT_SIZES, SCREENSHOT_TARGETS } from '../screens';

const FAKE_PLAYWRIGHT = `
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { FAKE_LOG, FAKE_MISSING_ON, FAKE_MISSING_TEXT, FAKE_ERROR_ON_MOVE, FAKE_IMAGE_ON, FAKE_IMAGE, FAKE_FONT_ON, FAKE_WORDS_ON, FAKE_WORDS } = process.env;
module.exports = { devices: { 'iPhone 13 Pro Max': {} }, chromium: { launch: async () => ({ close: async () => {}, newContext: async (options) => {
  const log = (step) => fs.appendFileSync(FAKE_LOG, JSON.stringify({ slug, ...step }) + '\\n');
  // Roman's face, on the three pages that draw it. On FAKE_IMAGE_ON it has not arrived ('late'), came back empty and is off the
  // page ('dropped'), came back cut in half ('half'), or is there while a second image is still on its way ('second late').
  const face = (state) => ({ complete: state !== 'late', naturalWidth: state === 'late' ? 0 : 96, currentSrc: 'face-' + state });
  const images = () => {
    if (['03-workout', '04-food', '05-messages', '07-shopping', '08-recipe', '09-book'].includes(slug)) return [];
    if (slug !== FAKE_IMAGE_ON) return [face('whole')];
    return { late: [face('late')], dropped: [], half: [face('half')], 'second late': [face('whole'), face('late')] }[FAKE_IMAGE];
  };
  const fonts = () => Object.assign([{ family: 'Inter', status: 'loaded' }, { family: 'Cormorant', status: 'unloaded' },
    { family: 'ionicons', status: slug === FAKE_FONT_ON ? 'error' : 'loaded' }], { ready: Promise.resolve() });
  const box = vm.createContext({ document: { get fonts() { return fonts(); }, get images() { return images(); } },
    fetch: async (src) => ({ blob: async () => src }),
    createImageBitmap: async (src) => { if (src === 'face-half') throw new Error('The source image could not be decoded.'); } });
  vm.runInContext('globalThis.window = globalThis', box);
  const clock = () => vm.runInContext('[Date.now(), new Date().getTime()]', box);
  const seen = {};
  let slug = null;
  let start = 0;
  const locator = (texts) => ({ texts, filter: ({ visible }) => { if (!visible) throw new Error('only what is in sight counts'); return locator(texts); }, first: () => locator(texts), or: (other) => locator([...texts, ...other.texts]),
    innerText: async () => (slug === FAKE_WORDS_ON ? 'Home\\n' + FAKE_WORDS + '\\nMessages' : 'Home\\nMessages'), waitFor: async () => {
      if (slug === FAKE_MISSING_ON && texts.includes(FAKE_MISSING_TEXT)) throw new Error('Timeout waiting for ' + texts);
      log({ step: 'waitFor', texts });
    } });
  const page = {
    on: (event, fn) => { seen[event] = fn; },
    addInitScript: async (fn) => { vm.runInContext('(' + fn + ')()', box); },
    goto: async (url) => { slug = url.split('/screenshot/')[1].split('?')[0]; start = clock()[0]; log({ step: 'goto', url, options, clock: clock() }); },
    getByTestId: (id) => locator([id]), getByText: (text) => locator([text]), locator: (css) => locator([css]), url: () => 'fake:' + slug,
    evaluate: async (fn, arg) => {
      const result = await vm.runInContext('(' + fn + ')(' + JSON.stringify(arg) + ')', box);
      if (clock()[0] !== start && slug === FAKE_ERROR_ON_MOVE) seen.pageerror(new Error('drawn with the clock moved on'));
      log({ step: 'evaluate', clock: clock() });
      return result;
    },
    waitForFunction: async (fn, arg) => {
      if (!(await vm.runInContext('(' + fn + ')(' + JSON.stringify(arg) + ')', box))) throw new Error('Timeout waiting for a function');
      log({ step: 'waitForFunction', clock: clock() });
    },
    waitForTimeout: async (ms) => { log({ step: 'wait', ms, clock: clock() }); },
    screenshot: async ({ path: file }) => {
      const [width, height] = path.basename(path.dirname(file)).split('x').map(Number);
      const png = Buffer.alloc(24);
      png.writeUInt32BE(width, 16);
      png.writeUInt32BE(height, 20);
      log({ step: 'picture', file: path.basename(file), clock: clock() });
      return png;
    },
  };
  return { newPage: async () => page, close: async () => {} };
} }) } };
`;

interface Step { slug: string; step: string; ms?: number; texts?: string[]; file?: string; clock: number[]; url?: string;
  options: { timezoneId?: string; locale?: string; viewport?: object; deviceScaleFactor?: number } }

let dir: string;
beforeAll(() => {
  // The system ends this name with six letters and numbers of its own, now and then a size such as 1x2. Always one here:
  // the size of a picture is the name of its own folder, never a number further up.
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capture-driver-1x2-'));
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

  // Google Play takes no picture over 2.3 times as high as wide, and asks for 9:16; its phones have a health app of their own.
  it('draws each size as a phone of its own, and tells the page which store the picture is for', () => {
    const { frames } = capture();
    const seen = frames.filter(([goto]) => goto.slug === '01-home').map(([{ options, url }]) => [options.viewport, options.deviceScaleFactor, url?.split('/screenshot/')[1]]);
    expect(seen).toEqual([[{ width: 440, height: 956 }, 3, '01-home'], [{ width: 402, height: 874 }, 3, '01-home'], [{ width: 432, height: 768 }, 2.5, '01-home?store=google']]);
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
    expect(pictures.filter((f) => f?.includes('FAILED'))).toEqual(SCREENSHOT_SIZES.map(() => '06-coach-overview-FAILED.png'));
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

  /** Every size of the page failed, with `why` as the reason, and no picture of it was taken. */
  function expectNoPicture({ run, frames }: ReturnType<typeof capture>, slug: string, why: string) {
    expect(run.status).toBe(1);
    for (const { width, height } of SCREENSHOT_SIZES) expect(run.stderr).toContain(`${slug} ${width}x${height}: ${why}`);
    const pictures = frames.map((steps) => steps[steps.length - 1].file);
    expect(pictures).not.toContain(`${slug}.png`);
    expect(pictures.filter((f) => f?.includes('FAILED'))).toEqual(SCREENSHOT_SIZES.map(() => `${slug}-FAILED.png`));
  }

  // Roman's face, four seconds late, was missing from seven pictures of eight, and the run was green (LS C2).
  // 'second late': one image that has arrived is not enough (LO N2, LS N2 of #1125).
  it.each(['late', 'second late'])('takes no picture of a page while an image on it is %s', (state) => {
    expectNoPicture(capture({ FAKE_IMAGE_ON: '02-roman', FAKE_IMAGE: state }), '02-roman', 'Timeout waiting for a function');
  });

  // An empty file, or a web page in its place: react-native-web takes the image off the page, and no image was left to look at.
  it.each(['01-home', '02-roman', '06-coach-overview'])(
    'takes no picture of %s without Roman\'s face (its file came back empty)', (slug) => {
      expectNoPicture(capture({ FAKE_IMAGE_ON: slug, FAKE_IMAGE: 'dropped' }), slug, 'Timeout waiting for a function');
    });

  it('takes no picture with half a face on it: the browser draws the part that came and calls the image complete', () => {
    expectNoPicture(capture({ FAKE_IMAGE_ON: '01-home', FAKE_IMAGE: 'half' }), '01-home', 'The source image could not be decoded.');
  });

  // An empty icon font left every sign off 01; an empty text font gave other letters. The page's fonts were still "ready".
  it.each(['01-home', '05-messages'])('takes no picture of %s when a font of it is damaged, and names the font', (slug) => {
    expectNoPicture(capture({ FAKE_FONT_ON: slug }), slug, 'A font did not load: ionicons');
  });

  // The first five stood on a picture of a green run, beside every text the script waits for (LO C2, LS C1 of #1125). The
  // rest hold the other ways the app says it, one at a time.
  it.each([
    ['06-coach-overview', 'Alerts did not load. Pull down to try again.'],
    ['06-coach-overview', "Roman's drafts could not load. Try again in a moment."],
    ['06-coach-overview', 'TGP could not check your Stripe status'],
    ['06-coach-overview', 'Finish setting up'],
    ['03-workout', 'Previous performance unavailable. Sets can still be logged.'],
    ['06-coach-overview', 'Your numbers did not load.'],
    ['04-food', "Couldn't load saved meals"],
    ['05-messages', 'Try again'],
  ])('takes no picture of %s while it says "%s", and says so', (slug, words) => {
    expectNoPicture(capture({ FAKE_WORDS_ON: slug, FAKE_WORDS: words }), slug, `The page says "${words}"`);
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

  /** Runs `body` while a program of another checkout holds port 8081: an Expo, or one that takes a call and says nothing. */
  async function whilePortIsTaken(program: 'an Expo' | 'a silent program', body: () => void) {
    const server = program === 'an Expo' ? 'require("http").createServer((q, r) => r.end("another checkout"))' : 'require("net").createServer(() => {})';
    const other = spawn(process.execPath, ['-e',
      `${server}.on("error", () => console.log("taken")).listen(8081, () => console.log("up"))`], { stdio: ['ignore', 'pipe', 'ignore'] });
    try {
      await new Promise((resolve) => { other.stdout.once('data', resolve); });
      body();
    } finally {
      other.kill();
    }
  }

  // Another checkout's Expo on port 8081 gave its own pictures for these, and the run was green (LS C3).
  it.each(['an Expo', 'a silent program'] as const)('stops when %s already answers on its port', (program) => whilePortIsTaken(program, () => {
    const { run, frames } = capture({ SCREENSHOT_WEB_URL: '' });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('Something already answers on port 8081');
    expect(frames).toEqual([]);
  }), 60000);

  it('does not mind who holds port 8081 when a server is named: it asks that one', () => whilePortIsTaken('an Expo', () => {
    const { run, frames } = capture();
    expect([run.status, run.stderr]).toEqual([0, '']);
    expect(frames).toHaveLength(FRAMES);
  }), 60000);

  // LS N2. The script's own pictures only: anything else in the folder stays.
  it.each(SCREENSHOT_SIZES.map(({ width, height }) => `${width}x${height}`))(
    'leaves no old picture of a frame that failed this time, nor an old failure of one that did not: %s', (size) => {
    const at = (file: string) => path.join(dir, 'out', size, file);
    fs.mkdirSync(path.dirname(at('')), { recursive: true });
    for (const file of ['06-coach-overview.png', '01-home-FAILED.png', 'notes.txt']) fs.writeFileSync(at(file), 'from an earlier run');
    const { run } = capture({ FAKE_MISSING_ON: '06-coach-overview', FAKE_MISSING_TEXT: 'win this week' });
    expect(run.status).toBe(1);
    expect(fs.existsSync(at('06-coach-overview.png'))).toBe(false);
    expect(fs.existsSync(at('01-home-FAILED.png'))).toBe(false);
    expect(fs.existsSync(at('notes.txt'))).toBe(true);
  });

  // LO N1, LS N1: with one of these reads empty or refused, the picture was taken without it, and the run was green.
  // STORE-CAPTURE-4-M: so it was for the workouts on 01, all of 03 and 05, "Sam's plan for today" and the last four of 06.
  const MAIN_TEXTS: Record<string, string[]> = {
    '01-home': ['930', '77 g', '0 of 8', 'Fat 34 g of 70', '67 of 100 oz', 'h asleep', 'lb in 30 days', 'Last fast', '2 of 3', '8,412'],
    '03-workout': ['Set 3 of 3', 'Last time'],
    '04-food': ['930 kcal and 77 g protein left', 'Salmon, sweet potato', '67 of 100 oz', "Sam's plan for today"],
    '05-messages': ['Sam Carter'],
    '06-coach-overview': ['win this week', '1 new message', 'REACH-OUTS', '2,850', 'Needs you, 1', '100%'],
    '07-shopping': ['days of your plan', 'Chicken breast'],
    '08-recipe': ['635', 'Salmon fillets', 'Add to shopping list'],
    '09-book': ['Riley Hartwell', 'Weekly call', 'Book Mon, May 11'],
    '10-program': ['Ask Roman', 'Assign to clients'],
  };
  it('waits for the main texts of the pages before their pictures', () => {
    const { frames } = capture();
    expect(frames).toHaveLength(FRAMES);
    for (const steps of frames) {
      const texts = steps.filter((s) => s.step === 'waitFor').flatMap((s) => s.texts);
      expect(texts).toEqual(expect.arrayContaining(MAIN_TEXTS[steps[0].slug] ?? []));
    }
  });
  it.each(Object.entries(MAIN_TEXTS).flatMap(([slug, texts]) => texts.map((text) => [slug, text])))(
    'takes no picture of %s without "%s"', (slug, text) => {
      expectNoPicture(capture({ FAKE_MISSING_ON: slug, FAKE_MISSING_TEXT: text }), slug, `Timeout waiting for ${text}`);
    });
});
