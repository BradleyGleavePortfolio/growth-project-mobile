/**
 * LS-1121 round 1: four ways scripts/capture-screenshots-web.js ends with a wrong picture. Each case is red at the head of
 * growth-project-mobile#1121. The real driver runs in its own process against a stand-in for Playwright.
 */
import { spawn, spawnSync } from 'child_process';
import type { ChildProcess } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

const FAKE_PLAYWRIGHT = `
const fs = require('fs');
const vm = require('vm');
const { FAKE_LOG, FAKE_IMAGE, FAKE_MISSING_ON, FAKE_MISSING_TEXT } = process.env;
module.exports = { devices: { 'iPhone 13 Pro Max': {} }, chromium: { launch: async () => ({ close: async () => {}, newContext: async (options) => {
  fs.appendFileSync(FAKE_LOG, JSON.stringify(options) + '\\n');
  const image = { complete: FAKE_IMAGE !== 'late', naturalWidth: FAKE_IMAGE === 'late' ? 0 : 96, addEventListener: () => {},
    decode: async () => { if (FAKE_IMAGE === 'late') throw new Error('image not loaded'); } };
  const box = vm.createContext({ document: { fonts: { ready: Promise.resolve() }, images: [image] } });
  vm.runInContext('globalThis.window = globalThis', box);
  const run = (fn, arg) => vm.runInContext('(' + fn + ')(' + JSON.stringify(arg) + ')', box);
  let slug = null;
  const locator = (texts) => ({ texts, first: () => locator(texts), or: (other) => locator([...texts, ...other.texts]),
    innerText: async () => '', waitFor: async () => {
      if (slug === FAKE_MISSING_ON && texts.includes(FAKE_MISSING_TEXT)) throw new Error('Timeout waiting for ' + texts);
    } });
  const page = {
    on: () => {}, addInitScript: async (fn) => { run(fn); }, goto: async (url) => { slug = url.split('/screenshot/')[1]; },
    getByTestId: (id) => locator([id]), getByText: (text) => locator([text]), locator: (css) => locator([css]), url: () => 'fake:' + slug,
    evaluate: async (fn, arg) => run(fn, arg), waitForTimeout: async () => {},
    waitForFunction: async (fn, arg) => { if (!(await run(fn, arg))) throw new Error('Timeout waiting for function'); },
    screenshot: async ({ path: file }) => {
      const [, width, height] = file.match(/(\\d+)x(\\d+)/).map(Number);
      const png = Buffer.alloc(24);
      png.writeUInt32BE(width, 16);
      png.writeUInt32BE(height, 20);
      fs.writeFileSync(file, png);
      return png;
    },
  };
  return { newPage: async () => page, close: async () => {} };
} }) } };
`;

let dir: string;
let out: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ls-1121-'));
  out = path.join(dir, 'out');
  fs.mkdirSync(path.join(dir, 'node_modules/playwright'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'node_modules/playwright/index.js'), FAKE_PLAYWRIGHT);
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

function capture(env: Record<string, string>) {
  const log = path.join(dir, 'contexts.jsonl');
  fs.writeFileSync(log, '');
  const run = spawnSync(process.execPath, [path.resolve(__dirname, '../../../scripts/capture-screenshots-web.js')], {
    encoding: 'utf8',
    env: { NODE_ENV: 'test', PATH: process.env.PATH ?? '', NODE_PATH: path.join(dir, 'node_modules'), FAKE_LOG: log,
      SCREENSHOT_OUT_DIR: out, ...env },
  });
  const contexts = fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line) as { locale?: string });
  return { run, contexts };
}
const UP = { SCREENSHOT_WEB_URL: 'data:,up' };

describe('LS-1121: the store capture driver', () => {
  it('names the page\'s language, so a machine set to German does not draw "SAMSTAG, 2. MAI" and "2.850 $"', () => {
    const { contexts } = capture(UP);
    expect(contexts.length).toBeGreaterThan(0);
    expect(contexts.filter((c) => c.locale !== 'en-US')).toEqual([]);
  });

  it('takes no picture while an image on the page (Roman\'s face) has not loaded', () => {
    const { run } = capture({ ...UP, FAKE_IMAGE: 'late' });
    expect(run.status).not.toBe(0);
  });

  it('does not take the pictures from a server it did not start', async () => {
    // Another checkout's Expo still holds port 8081. The one the driver starts then leaves at once.
    const other: ChildProcess = spawn(process.execPath, ['-e',
      'require("http").createServer((q, r) => r.end("another checkout")).on("error", () => {}).listen(8081, () => console.log("up"))'],
    { stdio: ['ignore', 'pipe', 'ignore'] });
    try {
      await new Promise<void>((resolve) => { other.stdout?.once('data', () => resolve()); setTimeout(resolve, 3000); });
      expect(capture({}).run.status).not.toBe(0);
    } finally {
      other.kill();
    }
  }, 60000);

  it('leaves no old picture of a frame that failed this time', () => {
    const old = path.join(out, '1320x2868/06-coach-overview.png');
    fs.mkdirSync(path.dirname(old), { recursive: true });
    fs.writeFileSync(old, 'from an earlier run');
    const { run } = capture({ ...UP, FAKE_MISSING_ON: '06-coach-overview', FAKE_MISSING_TEXT: 'win this week' });
    expect(run.status).toBe(1);
    expect(fs.existsSync(old)).toBe(false);
  });
});
