/**
 * LS-1125 round 1: three ways scripts/capture-screenshots-web.js still ends with a wrong picture and a green run. Each case
 * is red at the head of growth-project-mobile#1125. The real driver runs in its own process against a stand-in for
 * Playwright that draws what a real browser drew in the same three runs:
 * - react-native-web takes the <img> of a picture that failed to decode off the page (Image/index.js, `hiddenImage`), so
 *   `document.images` is empty there, not a broken entry;
 * - a font file that came back empty leaves its FontFace with the status 'error', and `document.fonts.ready` still resolves;
 * - a card whose read was refused says so in words, beside every text the driver waits for.
 */
import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { SCREENSHOT_TARGETS } from '../screens';

const FAKE_PLAYWRIGHT = `
const vm = require('vm');
const { FAKE_ON, FAKE_FAULT, FAKE_WORDS } = process.env;
module.exports = { devices: { 'iPhone 13 Pro Max': {} }, chromium: { launch: async () => ({ close: async () => {}, newContext: async () => {
  let slug = null;
  const bad = (fault) => slug === FAKE_ON && FAKE_FAULT === fault;
  const faces = () => (bad('font') ? [{ status: 'loaded' }, { status: 'error' }] : [{ status: 'loaded' }]);
  const box = vm.createContext({ document: {
    get images() { return bad('face') || slug === '04-food' || slug === '05-messages' ? [] : [{ complete: true, naturalWidth: 64 }]; },
    get fonts() { return Object.assign(faces(), { ready: Promise.resolve() }); },
    body: { get innerText() { return bad('words') ? FAKE_WORDS : ''; } },
  } });
  vm.runInContext('globalThis.window = globalThis', box);
  const run = (fn, arg) => vm.runInContext('(' + fn + ')(' + JSON.stringify(arg) + ')', box);
  // A search for the error's own words finds it; a text the driver waits for is on the page, as it was in the real run.
  const found = (text) => (bad('words') && (text instanceof RegExp ? text.test(FAKE_WORDS) : FAKE_WORDS.includes(text)) ? [FAKE_WORDS] : []);
  const locator = (text) => ({ first: () => locator(text), or: () => locator(text), waitFor: async () => {},
    count: async () => found(text).length, allInnerTexts: async () => found(text), allTextContents: async () => found(text),
    isVisible: async () => found(text).length > 0, innerText: async () => (bad('words') ? FAKE_WORDS : '') });
  const page = {
    on: () => {}, addInitScript: async (fn) => { run(fn); }, goto: async (url) => { slug = url.split('/screenshot/')[1]; },
    getByTestId: () => locator(''), getByText: locator, locator: () => locator(''), url: () => 'fake:' + slug,
    evaluate: async (fn, arg) => run(fn, arg), waitForTimeout: async () => {},
    waitForFunction: async (fn, arg) => { if (!(await run(fn, arg))) throw new Error('Timeout waiting for a function'); },
    screenshot: async ({ path: file }) => {
      const [, width, height] = file.match(/(\\d+)x(\\d+)/).map(Number);
      const png = Buffer.alloc(24);
      png.writeUInt32BE(width, 16);
      png.writeUInt32BE(height, 20);
      require('fs').writeFileSync(file, png);
      return png;
    },
  };
  return { newPage: async () => page, close: async () => {} };
} }) } };
`;

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-1125-'));
  fs.mkdirSync(path.join(dir, 'node_modules/playwright'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'node_modules/playwright/index.js'), FAKE_PLAYWRIGHT);
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

function capture(env: Record<string, string> = {}) {
  const run = spawnSync(process.execPath, [path.resolve(__dirname, '../../../scripts/capture-screenshots-web.js')], {
    encoding: 'utf8',
    env: { NODE_ENV: 'test', PATH: process.env.PATH ?? '', NODE_PATH: path.join(dir, 'node_modules'), SCREENSHOT_SETTLE_MS: '1',
      SCREENSHOT_WEB_URL: 'data:,up', SCREENSHOT_OUT_DIR: path.join(dir, 'out'), ...env },
  });
  const taken = (slug: string) => fs.existsSync(path.join(dir, 'out/1320x2868', `${slug}.png`));
  return { status: run.status, taken };
}
const waits = (slug: string) => {
  const target = SCREENSHOT_TARGETS.find((t) => t.slug === slug);
  return [target?.readyText, ...(target?.alsoReadyText ?? [])];
};

describe('LS-1125: the store capture driver', () => {
  it('a good day: every picture is taken (the stand-in is fair)', () => {
    const { status, taken } = capture();
    expect([status, ...SCREENSHOT_TARGETS.map((t) => taken(t.slug))]).toEqual([0, ...SCREENSHOT_TARGETS.map(() => true)]);
  });

  it.each(['01-home', '02-roman', '03-workout', '06-coach-overview'])(
    'takes no picture of %s when Roman\'s face came back empty and the page dropped it', (slug) => {
      const { status, taken } = capture({ FAKE_ON: slug, FAKE_FAULT: 'face' });
      expect([status, taken(slug)]).toEqual([1, false]);
    });

  it('takes no picture of a page whose font came back empty (every sign on it is wrong)', () => {
    const { status, taken } = capture({ FAKE_ON: '01-home', FAKE_FAULT: 'font' });
    expect([status, taken('01-home')]).toEqual([1, false]);
  });

  it.each([
    'Alerts did not load. Pull down to try again.',
    "Roman's drafts could not load. Try again in a moment.",
    'TGP could not check your Stripe status',
  ])('takes no picture of the coach page while it says "%s"', (words) => {
    const { status, taken } = capture({ FAKE_ON: '06-coach-overview', FAKE_FAULT: 'words', FAKE_WORDS: words });
    expect([status, taken('06-coach-overview')]).toEqual([1, false]);
  });

  // Each of these was missing on a picture of a green run, with one read of the demo day refused. A part of it will do:
  // storeFrameRoutes.test.tsx looks for the same texts on the machine's own day, where the Train ring can read "0 of 4".
  it.each([
    ['01-home', '1 of 4'], // GET /workouts or GET /assignments/me: the Train ring reads a dash
    ['04-food', "Sam's plan for today"], // GET /v1/clients/me/coach
    ['06-coach-overview', 'Needs you, 1'], // GET /coach/command-center/action-queue; "1 new message" is also in the list below
  ])('waits for a main text of %s that can go missing: %s', (slug, text) => {
    expect([slug, waits(slug).filter((t) => t && text.includes(t))]).not.toEqual([slug, []]);
  });
});
