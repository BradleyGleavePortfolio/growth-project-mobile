/**
 * LS-1129 round 1: two ways scripts/capture-screenshots-web.js still ends with a wrong picture and exit 0. Both were seen in
 * the real browser at the head of growth-project-mobile#1129, with one answer of the demo day changed:
 * - a number that is not a number: the bell of 01 read "NaN", and 04 read "UP NEXT, DINNER NaN KCAL";
 * - an answer still on its way: the Roman card of 06 was two grey bars, beside every text the page waits for.
 */
import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { SCREENSHOT_TARGETS } from '../screens';

const FAKE_PLAYWRIGHT = `
const { FAKE_ON, FAKE_WORDS } = process.env;
module.exports = { devices: { 'iPhone 13 Pro Max': {} }, chromium: { launch: async () => ({ close: async () => {}, newContext: async () => {
  let slug = null;
  const box = require('vm').createContext({ document: { images: [{ complete: true, naturalWidth: 64 }],
    get fonts() { return Object.assign([{ status: 'loaded' }], { ready: Promise.resolve() }); } } });
  const vm = require('vm');
  vm.runInContext('globalThis.window = globalThis', box);
  const run = (fn, arg) => vm.runInContext('(' + fn + ')(' + JSON.stringify(arg) + ')', box);
  const locator = () => ({ first: locator, or: locator, waitFor: async () => {}, innerText: async () => (slug === FAKE_ON ? FAKE_WORDS : 'A good page') });
  const page = {
    on: () => {}, addInitScript: async (fn) => { run(fn); }, goto: async (url) => { slug = url.split('/screenshot/')[1]; },
    getByTestId: locator, getByText: locator, locator, url: () => 'fake:' + slug, evaluate: async (fn, arg) => run(fn, arg),
    waitForTimeout: async () => {}, waitForFunction: async (fn, arg) => { if (!(await run(fn, arg))) throw new Error('Timeout'); },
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
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-1129-'));
  fs.mkdirSync(path.join(dir, 'node_modules/playwright'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'node_modules/playwright/index.js'), FAKE_PLAYWRIGHT);
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

function capture(on: string, words: string) {
  const run = spawnSync(process.execPath, [path.resolve(__dirname, '../../../scripts/capture-screenshots-web.js')], {
    encoding: 'utf8',
    env: { NODE_ENV: 'test', PATH: process.env.PATH ?? '', NODE_PATH: path.join(dir, 'node_modules'), SCREENSHOT_SETTLE_MS: '1',
      SCREENSHOT_WEB_URL: 'data:,up', SCREENSHOT_OUT_DIR: path.join(dir, 'out'), FAKE_ON: on, FAKE_WORDS: words },
  });
  return [run.status, fs.existsSync(path.join(dir, 'out/1320x2868', `${on}.png`))];
}

describe('LS-1129: the store capture driver', () => {
  it('a good day: the picture is taken (the stand-in is fair)', () => {
    expect(capture('04-food', 'UP NEXT, DINNER 640 KCAL')).toEqual([0, true]);
  });

  it.each([
    ['01-home', 'NaN'],
    ['04-food', 'UP NEXT, DINNER NaN KCAL'],
  ])('takes no picture of %s while it says "%s"', (slug, words) => {
    expect(capture(slug, words)).toEqual([1, false]);
  });

  it('06 waits for the words of the Roman card, so its grey bars are no picture', () => {
    const target = SCREENSHOT_TARGETS.find((t) => t.slug === '06-coach-overview');
    expect((target?.alsoReadyText ?? []).filter((text) => 'Nothing to approve right now.'.includes(text))).not.toEqual([]);
  });
});
